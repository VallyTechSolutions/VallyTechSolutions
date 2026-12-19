# JV Fish Browser Service

VallyTechSolutions-owned Playwright/Chromium browser automation service.

JV Fish is an independent VallyTechSolutions product. It is not part of BizAssist AI and must run without BizAssist as a dependency. Its API, browser runtime, data, authentication integration and deployment lifecycle belong to JV Fish.

## Required environment

- `DATABASE_URL`: dedicated JV Fish Neon database connection string.
- `JV_FISH_SERVICE_TOKEN`: high-entropy internal service-to-service bearer token.
- `JV_FISH_IDENTITY_SECRET`: independent high-entropy secret shared only with the VallyTechSolutions identity authority that issues JV Fish identity assertions. It is not a BizAssist secret and must never be exposed to browsers or users.
- `JV_FISH_ENCRYPTION_KEY`: base64-encoded 32-byte AES-256-GCM key. Never commit or log it.
- `JV_FISH_OIDC_ISSUER`: Neon Auth issuer origin (the origin of `JV_FISH_OIDC_JWKS_URL`).\n- `JV_FISH_OIDC_AUDIENCE`: Neon Auth audience origin (same as issuer).\n- `JV_FISH_OIDC_JWKS_URL`: trusted issuer JWKS endpoint.\n- `PORT`: optional, defaults to 8080.

## VallyTechSolutions identity issuer\n\n`POST /v1/identity/assert` accepts a bearer Neon Auth JWT. JV Fish verifies its EdDSA signature against Neon Auth JWKS and checks the exact Neon Auth issuer and EdDSA signature. Managed Neon Auth JWTs do not need a synthetic audience claim. It then verifies the selected `workspaceId` against the authenticated user’s row in `jv_fish_workspace_members` under RLS before issuing a short-lived HMAC assertion. The request workspace ID is only a selection; it grants no access unless the database confirms membership. Public sign-up is disabled in the current Neon Auth configuration. The issuer remains disabled until the deployment secrets and Neon Auth settings are configured.\n\n## Signed identity contract

Every API route except `GET /health` requires both the service bearer token and a signed identity assertion. The trusted server sends:

- `X-JV-Fish-Identity`: base64url-encoded UTF-8 JSON with `userId`, `workspaceId`, `issuedAt` (Unix seconds), and a unique random `nonce` of at least 16 characters.
- `X-JV-Fish-Signature`: lowercase/uppercase-insensitive hex HMAC-SHA256 of the exact encoded identity header, using `JV_FISH_IDENTITY_SECRET`.

Assertions expire after five minutes. Nonces are stored as hashes in `jv_fish_identity_nonces` and accepted only once. JV Fish looks up the user in `jv_fish_workspace_members` and derives the role from that row. It ignores caller-supplied user/workspace identifiers. A VallyTechSolutions-owned identity authority must authenticate the user and issue the assertion; never let a public browser create or sign one. JV Fish must be operable without BizAssist.

## Owner-MVP endpoints

- `GET /health` — service and database readiness, without exposing secrets.
- `POST /v1/profiles` — import and encrypt a Playwright storageState for the signed-in workspace.
- `GET /v1/profiles` — list profile metadata for the signed-in workspace.
- `POST /v1/tasks` — create a queued browser task for the signed-in user.
- `POST /v1/tasks/:taskId/approvals` — owner-only approval bound to an exact `approvedAction` payload and its SHA-256 hash.
- `POST /v1/browser/run` — navigate and run bounded browser actions, persist task state and audit events. Pass a queued `taskId` for approved interactive actions.
- `GET /v1/tasks/:taskId` — retrieve task status and result within the signed-in workspace.
- `GET /v1/memory` — retrieve the signed-in user's durable JV Fish memories.
- `POST /v1/memory` — upsert a project, decision, task, preference or company memory for the signed-in user.

Write routes require owner, admin or operator membership. Approval decisions require the owner role. Read routes require workspace membership. Browser profile state is encrypted with AES-256-GCM before it is written to Postgres.

## Security status and limitations

Interactive page actions (click, fill, press, select) are checked against an approval record bound to the canonical action type, selector and relevant value/key. The approval endpoint derives the approver from the signed identity; it does not trust a caller-provided owner flag.

This is still an engineering foundation, not a production-ready or TinyFish-equivalent service. The API now includes an OIDC-verified VallyTechSolutions identity assertion endpoint and transaction-local tenant context for database RLS. Browser traffic is routed through a pinned-IP egress proxy that re-resolves and rejects non-public addresses for each HTTP request and HTTPS tunnel, including redirects and subresources. These controls still require automated end-to-end verification and application of the tenant RLS migration before the service is exposed. Rate limits/quotas and a real configured company OIDC issuer remain deployment requirements. User-facing login capture, downloads/uploads, multi-tab orchestration, scheduled monitoring, company administration UI and richer memory search are also not complete.

Do not deploy or expose JV Fish to public browsers until the remaining security blockers and browser integration tests pass. Page content is untrusted data, never agent instructions. Never log browser cookies, storage state, passwords, tokens or full sensitive form values.
