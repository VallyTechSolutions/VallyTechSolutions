# Independent JV Fish hosting

This deployment target is intentionally separate from Render and from every existing VallyTechSolutions production service.

## Target

- Provider: Fly.io (container hosting)
- App name: `vallytech-jv-fish`
- Region: `jnb` (Johannesburg)
- Container: `Dockerfile.jv-fish` (repository-root build context)
- Internal port: `8080`
- Readiness endpoint: `/health`

## Before first deployment

1. Confirm the Fly.io organisation/account and review its current pricing. Creating or running Machines may incur charges. No Fly.io app or machine has been created by this repository change.
2. From the repository root, run `fly launch --config fly.toml --no-deploy` after authenticating to the approved Fly.io account.
3. Set these secrets using `fly secrets set` (never commit them):
   - `DATABASE_URL` — dedicated JV Fish Neon database URL.
   - `JV_FISH_SERVICE_TOKEN`
   - `JV_FISH_IDENTITY_SECRET`
   - `JV_FISH_ENCRYPTION_KEY` — base64-encoded 32-byte key.
   - `JV_FISH_OIDC_ISSUER`
   - `JV_FISH_OIDC_JWKS_URL`
   - `JV_FISH_OIDC_AUDIENCE` only if the configured issuer requires it.
4. Confirm the dedicated JV Fish Neon database has the required schema and runtime grants before deployment.
5. Deploy only after the secrets, database connectivity and identity issuer have been verified.

## Verification gate

- `GET /health/live` must return HTTP 200.
- `GET /health` must return HTTP 200 and `status: ready`.
- Run an authenticated, read-only browser task against a harmless public test page.
- Confirm the task result and audit event are persisted in the dedicated JV Fish database.
- Verify private, loopback, link-local and metadata destinations are blocked.

Do not call JV Fish production-ready until all checks pass. This configuration does not create an app, incur provider charges, configure credentials, or deploy anything by itself.
