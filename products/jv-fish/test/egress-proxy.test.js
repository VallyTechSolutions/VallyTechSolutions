"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { isPublicAddress } = require("../security/egress-proxy");

test("public IPv4 and IPv6 addresses are accepted", () => {
  assert.equal(isPublicAddress("1.1.1.1"), true);
  assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
});

test("private, loopback, link-local, mapped-private and reserved addresses are rejected", () => {
  for (const address of [
    "127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1",
    "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1"
  ]) assert.equal(isPublicAddress(address), false, address);
});
