# Native build and release pipeline

## Target project format
The generator returns Expo React Native projects written in TypeScript. Android is the first build target; iOS follows on a macOS/Xcode-capable runner.

## Required gates before a build
1. Validate the project file map and Expo configuration.
2. Resolve dependencies from a lockfile in a disposable build environment.
3. Run expo-doctor and TypeScript checks.
4. Run project unit tests and static security checks.
5. Create a clean native prebuild.
6. Build Android artifacts (.apk for device testing and .aab for store submission).
7. Run install/device smoke tests before any release candidate is marked ready.
8. Repeat the equivalent pipeline on macOS for iOS (.ipa) after Android is proven.

## Isolation and secrets
- Never execute generated customer code inside the account/API process.
- Each build must run in an isolated, short-lived worker/container with CPU, memory, time and disk limits.
- Do not mount the API database or expose model-provider credentials to build jobs.
- Restrict outbound network access to approved package registries and build endpoints.
- Signing credentials belong in a dedicated secret store and are injected only into the final signing step.
- Scrub environment values and tokens from logs and artifacts.

## Release gate
A build artifact is not a release. Before distribution, show the owner/customer the app name, version, target platform, build/test report and exact artifact. Require a separate explicit confirmation before signing, uploading to an app store, or publishing any public release.

## Current status
The project diagnostics and provider-neutral generation API are implemented in code. The isolated build worker, dependency installation, Expo Doctor, native compilation, device tests, signing, artifact storage and store submission are not implemented or connected yet. No credentials or paid build service have been provisioned.
