# VallyTech Cloud owner bootstrap

This function is intentionally source-only in this pull request. It is not deployed.

Before deployment, configure these Edge Function secrets in the Supabase project:
- `OWNER_EMAIL`: `vallytechsolutions.bizassist26@outlook.com`
- Supabase's automatically provided `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS` (the project must expose the default keys)

The function verifies the caller's bearer JWT with Supabase Auth, requires a confirmed email that exactly matches the server-side allow-list, and only then assigns `app_metadata.role = owner`. The browser never receives the secret key. It does not trust an email or user ID supplied in the request body.

Deploy only after verifying the production Cloud origin and configuring the secrets. Do not enable owner controls from `user_metadata`.
