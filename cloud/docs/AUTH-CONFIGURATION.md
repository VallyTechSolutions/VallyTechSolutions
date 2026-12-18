# VallyTech Cloud Auth URL configuration

**Status: expected settings documented; Supabase Dashboard values have not been read or changed, and email confirmation has not been tested.**

Supabase project: `vallytech-cloud`  
Dashboard: https://supabase.com/dashboard/project/ygwukwgwejjbfajtkjix/auth/url-configuration

## Exact production settings

In **Authentication → URL Configuration**:

- **Site URL:** `https://vallytechsolutions-website.onrender.com/`
- **Additional Redirect URLs:** add the exact URL `https://vallytechsolutions-website.onrender.com/cloud/`

Do not add broad wildcards or staging URLs. The Cloud sign-up code passes the current Cloud page URL as `emailRedirectTo`, so the exact `/cloud/` path must be allow-listed.

Supabase reference: https://supabase.com/docs/guides/auth/redirect-urls

## Confirmation flow to verify

1. Keep email confirmation enabled for customer signup.
2. Confirm the project's Site URL and exact Additional Redirect URL above.
3. Review the confirmation email template. If a custom template uses `{{ .SiteURL }}` as the confirmation destination, follow Supabase's guidance for `emailRedirectTo` and use `{{ .RedirectTo }}` where appropriate. Do not paste tokens or confirmation links into chat.
4. Create the owner account from the Cloud page using the owner's email address and a password chosen privately by the owner.
5. Open the confirmation email and verify that the browser returns to `https://vallytechsolutions-website.onrender.com/cloud/`.
6. Verify the confirmed session is recognized by the Cloud app, sign out, and sign in again.
7. Only then proceed with owner-bootstrap configuration and owner-role verification.

## What must not happen

- Do not disable email confirmation to make the test pass.
- Do not use a broad `**` wildcard in production.
- Do not create or confirm an account on behalf of the owner.
- Do not place passwords, access tokens, confirmation tokens or service-role keys in GitHub, this repository, or chat.

## Current blocker

The intended owner email has no Supabase Auth user record at the last read-only check. The redirect allow-list and Site URL have not been verified through the Supabase Auth settings interface. No authentication redirect test has passed. These are explicit blockers, not completed work.
