"use strict";

const crypto = require("node:crypto");
const { createRemoteJWKSet, jwtVerify } = require("jose");

function createIdentityIssuer({ issuer, audience, jwksUrl, signingSecret }) {
  if (!issuer || !audience || !jwksUrl || !signingSecret || Buffer.byteLength(signingSecret) < 32) {
    throw new Error("OIDC issuer, audience, JWKS URL and a 32-byte JV Fish signing secret are required.");
  }
  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  return async function issueAssertion(req, res) {
    const authorization = String(req.headers.authorization || "");
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return res.status(401).json({ success: false, error: "A verified VallyTechSolutions sign-in token is required." });
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer, audience, algorithms: ["RS256", "ES256"], clockTolerance: 5
      });
      if (typeof payload.sub !== "string" || !payload.sub ||
          typeof payload.jv_workspace_id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.jv_workspace_id)) {
        return res.status(403).json({ success: false, error: "The verified account is not mapped to a JV Fish workspace." });
      }
      const identity = {
        userId: payload.sub,
        workspaceId: payload.jv_workspace_id,
        issuedAt: Math.floor(Date.now() / 1000),
        nonce: crypto.randomBytes(24).toString("base64url")
      };
      const encoded = Buffer.from(JSON.stringify(identity)).toString("base64url");
      const signature = crypto.createHmac("sha256", signingSecret).update(encoded).digest("hex");
      return res.json({ success: true, identity: encoded, signature, expiresIn: 300 });
    } catch {
      return res.status(401).json({ success: false, error: "The sign-in token is invalid, expired or not issued by the configured identity provider." });
    }
  };
}

module.exports = { createIdentityIssuer };
