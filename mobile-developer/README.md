# VallyTech Mobile Developer

A standalone VallyTechSolutions product workspace. It is not part of BizAssist.

## Current foundation
- Mobile-first VallyTech workspace with editable HTML, CSS and JavaScript starter files.
- Build, Debug, Explain, Review and isolated Preview modes.
- Reusable structural diagnostics for web starter files and Expo native projects, including entry points, dependency declarations and Android/iOS identifiers.
- Automated Node.js unit tests for the diagnostics (run npm test).
- Isolated browser preview in a sandboxed iframe with a restrictive Content Security Policy.
- Save and reload starter files in the same browser using local storage.

## Honest capability boundary
This is still a front-end foundation, not a complete AI mobile development platform. The Build action creates a local starter template; it does not generate an application with an AI model. The preview is a web preview, not an Android/iPhone emulator. Current diagnostics are structural checks, not a native compiler, dependency installer, full test runner, accessibility audit or security certification.

Not yet implemented or connected: approved model credentials, dedicated production database and API deployment, isolated build workers, dependency installation, native Android/iOS compilation, device testing, signed release packages, store publishing and release approvals. See NATIVE_BUILD_RELEASE.md for the required release gates.

## Product boundaries
- Independent VallyTechSolutions product and deployment.
- No BizAssist runtime, database, credentials, AI routing or billing dependency.
- No payment collection or subscription checkout.
- VallyTech Cloud remains separate; any future integration requires separate design and approval.
- Publishing must require explicit owner/customer confirmation.

## Automated checks
Run npm test from the repository root. The suite uses Node's built-in test runner and has no third-party package dependency.

## Neon Function API adapter (review branch)

A Web-standard Neon Functions adapter now mirrors the standalone Node API routes for health, account registration/sign-in/out, authenticated project CRUD/export, and server-side AI generation. It uses the independent Mobile Developer Postgres database and exact-origin credentialed CORS. Project file validation is shared with the Node API implementation.

The adapter is in review only. It has not been deployed to Neon, and no public function URL is active. The Neon project remains on the Free plan. Before deployment, confirm the function bundle, runtime behavior, CORS origin, database connection, and Free-plan usage safeguards. Do not add model credentials until a no-cost provider is explicitly approved; without provider configuration, generation returns HTTP 503 rather than a fake result.

Automated tests use a fake in-memory database and do not contact Neon or an AI provider. The export endpoint is covered by the same ownership check as project reads; native archive behavior still requires an integration test in the Neon runtime before production release.
