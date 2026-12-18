# VallyTech Cloud Auth URL configuration

**Verified:** the intended owner Auth user exists, its email is confirmed, and its server-side `app_metadata.role` is `owner`. The `owner-bootstrap` Edge Function is deployed and active (version 2) with JWT verification enabled. The deployed function currently verifies the confirmed owner session and role; it does not grant or change roles.

**Still to verify:** the Supabase Auth Site URL, exact redirect allow-list, email template destination, and a real confirmation-link round trip through the live Cloud page.

Supabase project: `vallytech-cloud`  
Dashboard: https://supabase.com/dashboard/project/ygwukwgwejjbfajtkjix/auth/url-configuration

## Exact production settings

In **Authentication → URL Configuration**:

- **Site URL:** `https://vallytechsolutions-website.onrender.com/`
- **Additional Redirect URLs:** include the exact URL `https://vallytechsolutions-website.onrender.com/cloud/`

Do not add broad wildcards or staging URLs. The proposed Cloud sign-up code pins `emailRedirectTo` to `https://vallytechsolutions-website.onrender.com/cloud/`, so the exact `/cloud/` path must be allow-listed.

Supabase reference: https://supabase.com/docs/guides/auth/redirect-urls

## Confirmation flow to verify

1. Keep email confirmation enabled for customer signup.
2. Confirm the project's Site URL and exact Additional Redirect URL above.
3. Review the confirmation email template. If a custom template uses `{{ .SiteURL }}` as the confirmation destination, follow Supabase's guidance for `emailRedirectTo` and use `{{ .RedirectTo }}` where appropriate. Do not paste tokens or confirmation links into chat.
4. Sign in using the existing owner account; do not create another owner account.
5. Request a fresh confirmation only if the existing account's status requires it. Open the email and verify the browser returns to `https://vallytechsolutions-website.onrender.com/cloud/`.
6. Verify the confirmed session is recognized by the Cloud app, sign out, and sign in again.
7. Confirm the owner dashboard is shown only after the server verifies the confirmed owner session and owner role.

## What must not happen

- Do not disable email confirmation to make the test pass.
- Do not use a broad `**` wildcard in production.
- Do not create or confirm an account on behalf of the owner.
- Do not place passwords, access tokens, confirmation tokens or service-role keys in GitHub, this repository, or chat.

## Current blocker

The owner identity and owner role are present, and the owner-verification function is active. The proposed code now targets the production `/cloud/` URL explicitly. Auth URL settings still need to be inspected in the Supabase Dashboard, and a fresh test signup/confirmation email round trip must pass after the change is deployed. Do not mark authentication end-to-end complete until that test passes.
