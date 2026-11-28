import assert from "node:assert/strict";
import { before, test } from "node:test";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
} from "jose";
import { verifyCloudflareAccessRequest } from "../src/lib/auth/cloudflare-access-jwt.js";

const issuer = "https://saop-test.cloudflareaccess.com";
const audience = "saop-local-test-audience";
let privateKey;
let keySet;
let otherPrivateKey;

before(async () => {
  const generated = await generateKeyPair("RS256", { modulusLength: 2048 });
  privateKey = generated.privateKey;
  const publicJwk = await exportJWK(generated.publicKey);
  publicJwk.kid = "local-test-key";
  publicJwk.alg = "RS256";
  publicJwk.use = "sig";
  keySet = createLocalJWKSet({ keys: [publicJwk] });
  const other = await generateKeyPair("RS256", { modulusLength: 2048 });
  otherPrivateKey = other.privateKey;
});

async function createToken(overrides = {}, signingKey = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: "local-test-subject-001",
    email: "admin@example.invalid",
    iat: now,
    exp: now + 300,
    ...overrides,
  };
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key", typ: "JWT" })
    .setIssuer(issuer)
    .setAudience(audience)
    .sign(signingKey);
}

function requestWithToken(token) {
  return new Request("https://local.example.invalid/admin", {
    headers: token ? { "cf-access-jwt-assertion": token } : {},
  });
}

const config = { teamDomain: issuer, audience };

test("accepts a correctly signed user token with matching issuer and audience", async () => {
  const token = await createToken();
  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });

  assert.equal(result.ok, true);
  assert.equal(result.identity.issuer, issuer);
  assert.equal(result.identity.subject, "local-test-subject-001");
  assert.equal(result.identity.email, "admin@example.invalid");
  assert.equal(typeof result.identity.issuedAt, "number");
  assert.equal(typeof result.identity.expiresAt, "number");
});

test("rejects a missing assertion header even if an unsigned email header is present", async () => {
  const request = new Request("https://local.example.invalid/admin", {
    headers: { "cf-access-authenticated-user-email": "admin@example.invalid" },
  });
  const result = await verifyCloudflareAccessRequest(request, config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "missing-or-invalid-token" });
});

test("rejects a token signed by a key outside the configured JWKS", async () => {
  const token = await createToken({}, otherPrivateKey);
  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects a token with the wrong issuer", async () => {
  const token = await new SignJWT({
    sub: "local-test-subject-001",
    email: "admin@example.invalid",
    exp: Math.floor(Date.now() / 1000) + 300,
  })
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key" })
    .setIssuer("https://attacker.cloudflareaccess.com")
    .setAudience(audience)
    .sign(privateKey);

  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects a token with the wrong audience", async () => {
  const token = await new SignJWT({
    sub: "local-test-subject-001",
    email: "admin@example.invalid",
    exp: Math.floor(Date.now() / 1000) + 300,
  })
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key" })
    .setIssuer(issuer)
    .setAudience("another-application-audience")
    .sign(privateKey);

  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});


test("rejects algorithms other than RS256", async () => {
  const token = await new SignJWT({
    sub: "local-test-subject-001",
    email: "admin@example.invalid",
    exp: Math.floor(Date.now() / 1000) + 300,
  })
    .setProtectedHeader({ alg: "HS256", kid: "local-test-key" })
    .setIssuer(issuer)
    .setAudience(audience)
    .sign(new TextEncoder().encode("local-only-test-secret"));

  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects missing subject, missing email and missing expiry claims", async () => {
  for (const claims of [
    { sub: "", email: "admin@example.invalid" },
    { sub: "local-test-subject-001", email: "" },
    { sub: "local-test-subject-001", email: "admin@example.invalid", exp: undefined },
  ]) {
    const token = await createToken(claims);
    const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
    assert.deepEqual(result, { ok: false, reason: "invalid-token" });
  }
});

test("rejects an expired token", async () => {
  const token = await createToken({ exp: Math.floor(Date.now() / 1000) - 60 });
  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects a token whose not-before time is in the future", async () => {
  const token = await createToken({ nbf: Math.floor(Date.now() / 1000) + 120 });
  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects a service token without a human email identity", async () => {
  const token = await createToken({ email: undefined, common_name: "local-service-token" });
  const result = await verifyCloudflareAccessRequest(requestWithToken(token), config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects malformed or missing configuration", async () => {
  const token = await createToken();
  const request = requestWithToken(token);
  const invalidConfigs = [
    undefined,
    {},
    { teamDomain: "http://saop-test.cloudflareaccess.com", audience },
    { teamDomain: "https://attacker.example", audience },
    { teamDomain: issuer, audience: " " },
  ];

  for (const invalidConfig of invalidConfigs) {
    const result = await verifyCloudflareAccessRequest(request, invalidConfig, { keySet });
    assert.deepEqual(result, { ok: false, reason: "not-configured" });
  }
});

test("rejects oversized assertion values", async () => {
  const request = requestWithToken("x".repeat(16_385));
  const result = await verifyCloudflareAccessRequest(request, config, { keySet });
  assert.deepEqual(result, { ok: false, reason: "missing-or-invalid-token" });
});
