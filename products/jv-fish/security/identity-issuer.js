"use strict";

const crypto = require("node:crypto");


function createIdentityIssuer({ issuer, audience, jwksUrl, signingSecret, resolveMembership }) {
  if (!issuer || !jwksUrl || !signingSecret || Buffer.byteLength(signingSecret) < 32) {
    throw new Error("OIDC issuer, audience, JWKS URL and a 32-byte JV Fish signing secret are required.");
  }
  const jwksPromise = import("jose").then(({ createRemoteJWKSet }) => createRemoteJWKSet(new URL(jwksUrl)));
  return async function issueAssertion(req, res) {
    const authorization = String(req.headers.authorization || "");
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return res.status(401).json({ success: false, error: "A verified Neon Auth sign-in token is required." });
    let payload;
    try {
      const [{ jwtVerify }, jwks] = await Promise.all([import("jose"), jwksPromise]);
      ({ payload } = await jwtVerify(token, jwks, {
        issuer, ...(audience ? { audience } : {}), algorithms: ["EdDSA"], clockTolerance: 5
      }));
    } catch {
      return res.status(401).json({ success: false, error: "The Neon Auth token is invalid, expired or not issued by the configured identity provider." });
    }
    const workspaceId = String(req.body?.workspaceId || "");
    if (typeof payload.sub !== "string" || !payload.sub ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
      return res.status(400).json({ success: false, error: "A valid JV Fish workspace selection is required." });
    }
    let isMember;
    try { isMember = await resolveMembership(payload.sub, workspaceId); }
    catch { return res.status(503).json({ success: false, error: "JV Fish could not verify workspace membership." }); }
    if (!isMember) return res.status(403).json({ success: false, error: "The verified account is not a member of that JV Fish workspace." });
    const identity = {
      userId: payload.sub,
      workspaceId,
      issuedAt: Math.floor(Date.now() / 1000),
      nonce: crypto.randomBytes(24).toString("base64url")
    };
    const encoded = Buffer.from(JSON.stringify(identity)).toString("base64url");
    const signature = crypto.createHmac("sha256", signingSecret).update(encoded).digest("hex");
    return res.json({ success: true, identity: encoded, signature, expiresIn: 300 });
  };
}

module.exports = { createIdentityIssuer };
