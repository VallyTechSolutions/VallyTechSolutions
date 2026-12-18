# VallyTech Cloud — Pricing and Launch Readiness

**Status:** Internal proposal only. No price is published, no subscription is available, and no payment is being collected.

## Commercial principle

VallyTech Cloud should enter the South African market with an intentionally affordable founding offer. The current working hypothesis is **R19 per month** for a tightly limited founding tier. This is a target to validate, not an approved or advertised price.

We must compete on affordability without selling storage, availability, backup, sharing, or support that the current infrastructure cannot reliably provide.

## Proposed tier structure

| Tier | Working position | Release condition |
| --- | --- | --- |
| Free | Small trial allowance; no promise of permanent or unlimited storage | Quota enforcement, abuse controls, and clear retention policy |
| Founding Starter | R19/month candidate; low fixed storage allowance | Capacity model, quota enforcement, payment lifecycle, receipts, cancellation, and support cost review |
| Business | Price to be determined; larger allowance and business-oriented features | Measured infrastructure costs, tested sharing/permissions, recovery process, and support model |

Do not publish storage amounts until they are enforced server-side and tested. Do not offer unlimited storage.

## Current technical constraints

- Supabase Free currently provides 1 GB total file storage for the project and a 50 MB per-file limit.
- The bucket is private, but the project has no customer quota enforcement yet.
- No scheduled, encrypted off-site backup or successful restore has been demonstrated.
- Two-customer isolation SQL tests have been written but not run in a disposable environment.
- Authentication redirect and full browser signup/sign-in/upload/download/version tests remain outstanding.
- Subscription billing, payment webhooks, receipts, cancellation, grace periods, and paid-plan entitlement enforcement are not implemented.
- The owner-bootstrap Edge Function is source-only and has not been deployed; the owner Auth account and owner role are not present.

These constraints mean the service is not ready to accept customer files or paid subscriptions.

## Pricing validation before launch

1. Measure the actual storage, egress, database, hosting, payment, tax/accounting, and support cost per active customer.
2. Decide a strict storage allowance for each tier and enforce it on the server, not only in the browser.
3. Model low, normal, and heavy-use customers, including file replacement/version retention and downloads.
4. Include payment processing fees and any recurring-billing/tokenisation charges in the margin calculation.
5. Keep a sustainable margin while retaining a clear price advantage over comparable offerings.
6. Revisit the R19 candidate if the cost model cannot support it safely.

## Required paid-launch controls

- Verified account ownership and secure authentication.
- Tenant isolation tests passing for reads, writes, updates, and deletes.
- Backup schedule, encrypted off-site copies, and a successful restore drill.
- Server-enforced per-plan quotas and upload limits.
- Payment provider selected and explicitly approved by the owner.
- Hosted checkout; never collect or store raw card details in this application.
- Verified payment webhook signatures before granting entitlements.
- Subscription status, renewal, cancellation, refund handling, and grace-period rules.
- Clear terms, privacy notice, support contact, and data-retention/deletion process.
- End-to-end tests for signup through paid entitlement and cancellation.

## Launch communication

Until the above controls pass, communications must describe VallyTech Cloud as an **early-access project in development** and invite expressions of interest only. Do not state that paid plans, customer storage, backups, or subscription billing are live.

## Owner approval gates

No paid infrastructure upgrade, payment-provider account, recurring fee, public price commitment, PR merge, or production deployment may proceed without the owner's explicit approval.
