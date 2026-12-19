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