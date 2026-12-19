# VallyTech Web Agent

An independent, VallyTech-owned browser automation and web research service. It replaces the dependency on TinyFish for the first, controlled capability: visiting public websites, reading their visible page content, and returning useful links.

## First release scope

- Playwright Chromium browser automation.
- One isolated browser context per research request; no saved cookies or login sessions.
- Public HTTP/HTTPS pages only.
- Extract page title, final URL, HTTP status, visible text and up to 40 useful links.
- Bearer-token-protected API.
- URL validation and request interception to block localhost, private/internal IP ranges, non-web protocols and optional out-of-scope domains.
- No form submission, purchases, account changes, authenticated browsing, downloads, or destructive actions.

## Run locally

Requires Node.js 20+.

```bash
npm install
npm run install:browser
cp .env.example .env
# Set WEB_AGENT_TOKEN to a long random value in .env
npm start
```

Health check: `GET /health`

Research: `POST /api/research` with `Authorization: Bearer <WEB_AGENT_TOKEN>` and JSON body `{"url":"https://example.com"}`.

## Deployment boundary

This branch is a development foundation only. It is not deployed, has no public endpoint, and must not be connected to production credentials until reviewed. The first hosting target should be an isolated service with a domain allowlist and low resource limits. Browser binaries and memory use must be measured before selecting a hosting plan; no paid service is created by this commit.

## Next engineering milestones

1. Add source citations, structured extraction and multi-page research jobs.
2. Add a job queue, bounded concurrency, request budgets and audit logs.
3. Add operator-approved interactions (click/fill) behind per-domain policies and explicit confirmation gates.
4. Add encrypted, user-owned browser sessions only after a separate security review.
5. Integrate the agent with Mobile Developer and JV through narrow service APIs.
6. Add integration tests against a controlled test website, browser traces and abuse/SSRF tests.

## Security notes

Never expose the bearer token to browser JavaScript. Store it as a server-side secret. Do not add secrets to Git. Authenticated browsing is intentionally not part of this first release. Network restrictions must be re-tested in the actual hosting environment before public exposure.
