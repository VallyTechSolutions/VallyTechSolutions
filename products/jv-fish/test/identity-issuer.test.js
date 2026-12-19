"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { createIdentityIssuer } = require("../security/identity-issuer");

test("identity issuer accepts only signed EdDSA sessions with verified workspace membership", { timeout: 15000 }, async () => {
  const jose = await import("jose");
  const { publicKey, privateKey } = await jose.generateKeyPair("EdDSA");
  const jwk = await jose.exportJWK(publicKey);
  jwk.kid = "jv-fish-test-key";
  jwk.alg = "EdDSA";
  jwk.use = "sig";
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const issuer = "https://identity.test";
  const audience = issuer;
  const workspaceId = "616a9383-b41f-4a5a-9cb4-3960ae57ba7c";
  const signingSecret = crypto.randomBytes(32).toString("base64url");
  let membershipAllowed = true;
  const handler = createIdentityIssuer({
    issuer, audience,
    jwksUrl: "http://127.0.0.1:" + server.address().port + "/jwks.json",
    signingSecret,
    resolveMembership: async (userId, selectedWorkspace) =>
      membershipAllowed && userId === "test-user-123" && selectedWorkspace === workspaceId
  });
  try {
    const token = await new jose.SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg: "EdDSA", kid: "jv-fish-test-key" })
      .setSubject("test-user-123")
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const response = {};
    const res = {
      status(code) { response.status = code; return this; },
      json(body) { response.body = body; return this; }
    };
    await handler({ headers: { authorization: "Bearer " + token }, body: { workspaceId } }, res);
    assert.equal(response.status, undefined);
    assert.equal(response.body.success, true);
    const expected = crypto.createHmac("sha256", signingSecret).update(response.body.identity).digest("hex");
    assert.equal(response.body.signature, expected);
    const assertion = JSON.parse(Buffer.from(response.body.identity, "base64url").toString("utf8"));
    assert.equal(assertion.userId, "test-user-123");
    assert.equal(assertion.workspaceId, workspaceId);

    membershipAllowed = false;
    const denied = {};
    await handler({ headers: { authorization: "Bearer " + token }, body: { workspaceId } }, {
      status(code) { denied.status = code; return this; },
      json(body) { denied.body = body; return this; }
    });
    assert.equal(denied.status, 403);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
