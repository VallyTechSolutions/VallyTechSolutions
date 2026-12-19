"use strict";

const http = require("node:http");
const net = require("node:net");
const tls = require("node:tls");
const dns = require("node:dns/promises");
const ipaddr = require("ipaddr.js");

function isPublicAddress(address) {
  try {
    const parsed = ipaddr.parse(address);
    if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) {
      return parsed.toIPv4Address().range() === "unicast";
    }
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

async function resolvePinned(hostname) {
  const host = hostname.toLowerCase().replace(/\\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") ||
      host === "metadata.google.internal") {
    throw new Error("Local and metadata destinations are blocked.");
  }
  const literal = net.isIP(host);
  const addresses = literal
    ? [{ address: host, family: literal }]
    : await dns.lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) {
    throw new Error("The destination resolves to a private or reserved address.");
  }
  return addresses[0];
}

function parseTarget(raw) {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      (url.port && !["80", "443"].includes(url.port))) {
    throw new Error("Only credential-free HTTP(S) on ports 80 and 443 is allowed.");
  }
  return url;
}

function createPinnedEgressProxy() {
  const server = http.createServer(async (req, res) => {
    let upstream;
    try {
      const target = parseTarget(req.url);
      const pinned = await resolvePinned(target.hostname);
      const port = Number(target.port || (target.protocol === "https:" ? 443 : 80));
      const transport = target.protocol === "https:" ? httpsTransport() : httpTransport();
      upstream = transport.request({
        hostname: pinned.address, port, method: req.method,
        path: target.pathname + target.search,
        headers: { ...req.headers, host: target.host },
        servername: target.protocol === "https:" ? target.hostname : undefined,
        rejectUnauthorized: true,
        checkServerIdentity: (_hostname, certificate) => tls.checkServerIdentity(target.hostname, certificate),
        timeout: 30000
      }, upstreamResponse => {
        res.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
        upstreamResponse.pipe(res);
      });
      upstream.on("timeout", () => upstream.destroy(new Error("Upstream timeout")));
      upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      req.pipe(upstream);
    } catch {
      res.writeHead(403, { "content-type": "text/plain", "connection": "close" });
      res.end("JV Fish blocked this network destination.");
    }
  });

  server.on("connect", async (req, clientSocket, head) => {
    let upstream;
    try {
      const target = new URL("https://" + req.url);
      if (target.username || target.password || (target.port && target.port !== "443")) {
        throw new Error("Only HTTPS CONNECT on port 443 is allowed.");
      }
      const pinned = await resolvePinned(target.hostname);
      upstream = net.connect({ host: pinned.address, port: 443 });
      upstream.setTimeout(30000);
      upstream.once("connect", () => {
        clientSocket.write("HTTP/1.1 200 Connection Established\\r\\n\\r\\n");
        if (head?.length) upstream.write(head);
        clientSocket.pipe(upstream);
        upstream.pipe(clientSocket);
      });
      upstream.on("error", () => clientSocket.destroy());
      upstream.on("timeout", () => upstream.destroy());
      clientSocket.on("error", () => upstream.destroy());
      clientSocket.on("close", () => upstream.destroy());
    } catch {
      clientSocket.end("HTTP/1.1 403 Forbidden\\r\\nConnection: close\\r\\n\\r\\n");
    }
  });

  return {
    async listen() {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      return "http://127.0.0.1:" + server.address().port;
    },
    async close() {
      await new Promise(resolve => server.close(() => resolve()));
    }
  };
}

function httpTransport() { return require("node:http"); }
function httpsTransport() { return require("node:https"); }

module.exports = { createPinnedEgressProxy, resolvePinned, isPublicAddress };
