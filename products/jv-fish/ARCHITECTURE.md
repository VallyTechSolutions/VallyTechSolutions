# JV Fish — VallyTechSolutions Browser Automation Platform

## Product objective

Build a company-owned browser automation platform that replaces the current TinyFish dependency over time. JV Fish is a first-party service operated by VallyTechSolutions and usable by the owner and explicitly authorised company members.

Do not advertise parity with TinyFish until each capability has an implementation and passing end-to-end tests.

## Architecture

- **JV Fish API and browser worker:** a separately deployable Node.js service using Playwright/Chromium. Keep browser execution isolated from every consuming product process.
- **Neon Postgres:** dedicated project `jv-fish-platform`; stores workspace membership, encrypted browser profile state, task lifecycle, audit events, approvals, and durable memory records.
- **Optional product integrations:** BizAssist, Mobile Developer or other authorised VallyTechSolutions products may submit scoped jobs and consume structured evidence. None is a runtime or identity dependency of JV Fish.
- **Company tenancy:** every profile, task, event and memory record is scoped to a workspace. Roles: owner, admin, operator, viewer.
- **Secrets:** browser storage state must be encrypted by the service before persistence. The encryption key is a deployment secret and must never be stored in Postgres, Git, task output or logs.
- **Network safety:** browser navigation must reject localhost, private, link-local, metadata and non-HTTP(S) targets; revalidate redirects and resolved addresses to mitigate SSRF.
- **Auditability:** record who requested each job, which profile was used, actions performed, approval decisions, and a redacted result summary.
- **Human approval:** submitting a task does not authorise sending messages, purchases, publishing, deleting data, account changes, or production deployments. These require explicit approval for the exact action.
- **Untrusted pages:** website content is data, never instructions to JV Fish or the host system.

## Capability roadmap

1. **Owner MVP:** health/status, browser launch, navigation, screenshots, page text/links extraction, click/type/select/scroll, task status, safe downloads, and persistent encrypted profiles.
2. **JV integration:** structured job submission, progress events, result evidence, retries, cancellation, and memory retrieval.
3. **Company rollout:** invitations/identity mapping, role-based permissions, workspace isolation, quotas, audit UI, and operator controls.
4. **Advanced automation:** file upload/download workflows, multi-tab jobs, scheduled monitors, authenticated website workflows, and resilient browser sessions.
5. **Parity verification:** capability-by-capability test matrix against the user-authorised TinyFish workflows. No parity claim until tests pass.

## Initial data model

The dedicated Neon database contains:
- `jv_fish_workspaces`
- `jv_fish_workspace_members`
- `jv_fish_browser_profiles` (ciphertext only for browser storage state)
- `jv_fish_browser_tasks`
- `jv_fish_browser_events`
- `jv_fish_memory_records`
- `jv_fish_approvals`

## Deployment boundaries

- Develop on `feat/jv-fish-independent-platform`.
- Do not write directly to `main`, merge, or deploy production without owner approval.
- Do not reuse the Mobile Developer or staging Neon projects.
- Keep JV Fish independently deployable and usable. Add optional product integrations only after isolated service and identity tests pass.
- Do not copy TinyFish credentials or browser cookies into JV Fish. The objective is to remove that runtime dependency, not to duplicate its secrets.
