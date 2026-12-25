# MyReiki

Practice management for Reiki practitioners. Previously named MyHolpra; the
schema retains generic treatments for future modalities.

The working tree now uses Next.js 16, React 19, MUI 9, Better Auth, Valibot with
React Hook Form, Neon/PostgreSQL and an owner-scoped Dexie offline store. Bun
1.5.0 manages dependencies, tasks, quality checks and unit tests.
Node 24 runs the server. Loom 2.8.0 supplies
shared auth, database, PWA, Lingui tooling and client identity primitives.

Production is live at [www.myreiki.app](https://www.myreiki.app) on the modern
SQL stack. The production import, release workflow, deployed browser checks and
operator's existing-account Google sign-in/record check passed. The dedicated
Mongo user is deleted and its old credential is verified unusable. Both the
apex and old Vercel hostname redirect to the canonical domain.
See [production acceptance](plans/008-production-acceptance.md),
[implementation evidence](plans/001-modernization.md),
[dependency decisions](plans/002-upgrade-ledger.md) and
[release/recovery boundaries](plans/003-release-and-recovery.md).

The release workflow uses GitHub OIDC Trusted Sources for protected
HTTP checks, with a read-only `oidc-smoke` operation separate from deployment.
Live HTTP identity acceptance passed and the old persistent bypass is retired. See
[OIDC implementation and acceptance](plans/009-oidc-implementation.md).

```sh
bun run install:checked
bun run loom init
bun run dev
```

Use Node 24 and configure `.env.local` from `.env.example`. Local development
and Vercel Preview use an independent synthetic Neon root. Patient backup data
belongs only in the protected rehearsal and approved Production target. Next
loads its own environment; standalone tools use `bun run loom env -- <command>`.

```sh
bun run check
bun run build
bun run loom skills check
bun run check:production
# After a production build, with a compatible Chromium installed:
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium bun run test:browser
```

Use `bun run format` before `bun run check`. The gate includes `bun run lint`
and `bun run format:check`. The lint script uses `loom quality json` to check
JSON and JSONC for duplicate keys. The React probe enforces Hooks, accessibility and Next.js regressions. Review changes to the esbuild and sharp lifecycle allowlist and compare bootstrap scripts with the installed Loom package. After `bun run schema:gen` format generated
TypeScript and inspect its diff. For VS Code install the recommended Simple
LSP Client, ensure Bun 1.5.0 is on the editor PATH and reload. Save uses
`bun fmt` on the whole file. Use the **Bun: lint** task for Problems.
Keep import organization and automatic fixes off to protect bootstrap order.

Use `bun run test` for isolated native tests with four workers, or
`bun run test:watch` during development. Both compile translations first.
Keep Vitest imports and run `bun run test:vitest` to compare on Node.
Bun loads the shared Lingui transform via `tests/bun-preload.mjs`.
Keep Playwright separate and run production scripts with Node.

The browser harness refuses every database except the approved synthetic root.
The browser task gives Node one second per address during automatic IPv4/IPv6
selection. Node 24's shorter default can expire before a valid connection
completes. Existing `NODE_OPTIONS` come last so an explicit setting wins.
This applies only to this task and its children. For connection failures,
verify the fixture target, DNS, TCP and TLS hostname before tuning the
attempt. Keep TLS verification and Playwright timeouts intact.

Its test-only Better Auth instance creates session cookies without adding
production HTTP bypasses. `/dev-login` is separately opt-in, development-only
and loopback-only. The operator confirmed real Google sign-in locally and on the production domain.

The offline store preserves edits across reloads and account switches. Sign-out
locks access and retains pending work for the same account; reconnecting freshly
authorizes every replay. There is no app-imposed offline expiry. Browser storage
can still be removed by the browser or operating system. Account settings offer
persistent-storage requests, private device export and explicit device removal.
Old Gongo pending work is outside the requested recovery scope.

English is the source language; Japanese is available from the language selector
below About in the menu drawer.
The saved device preference wins over browser language negotiation. Both catalogs
are bundled for offline switching, which preserves open form drafts and unsynced
work. User-entered names and notes are never translated. Dates and picker controls
follow the selected language; stored dates and treatment type codes stay unchanged.

For copy changes, use `<Trans>` from `@lingui/react/macro`, or `msg` from
`@lingui/core/macro` and the component's `useLingui()` instance. Server Components
that use translation macros must call `initRequestI18n()` in their own render.
Never use the global `t` macro in client components. Run `bun run i18n:extract`,
translate missing Japanese entries in `src/locales/ja/messages.po`, then run
`bun run check` and `bun run build`. Generated ESM `.mjs` catalogs are ignored and
compiled before development, validation and builds. See
[localization decisions and evidence](plans/005-localization.md).

Drizzle schemas are in `src/db/schema`; use `bun run db:generate` and
`bun run schema:gen`. Migrations require `pg_uuidv7`. The app's pg adapter
verifies Neon TLS and required SCRAM channel binding. The app-owned `db:migrate` uses this same transport; its intentional Loom task
override is advisory. The initial data import is complete.
Pushes to `main` use the staged Actions release. Set the **repository**
variable `MYREIKI_PRODUCTION_RELEASE_PAUSED=true` before a maintenance
window to pause new promotions. It does not cancel work already running.
The default manual `oidc-smoke` stays read-only while paused. The manual
`release` option respects the pause too. Keep direct Vercel Git deployment
disabled for `main`. Production auth/data routes also require the exact
completed import receipt. Passing local checks alone does not activate production.

MongoDB remains a development dependency for backup inventory/import tools.
Runtime Gongo, the Mongo relay and experimental uploads are retired. The dump
contains no files collection or domain attachment references; no object-store
recovery claim is made.

Copyright (c) 2024 Gadi Cohen. [MIT Licensed](LICENSE.txt).

## Release identity and cutover

Before the first push to `main`, use the `loom-release-oidc` skill. Review a
single-project CLI policy for `gadicc/myreiki`, its immutable repository ID,
`refs/heads/main`, the exact `.github/workflows/release.yml` workflow ref
and GitHub environment `Production`. Use the CLI audience
`https://vercel.com/gadicc/myreiki/production-release`.
Use ten-minute access tokens. Review production pull, env listing, build,
deploy, promote and the derived project, deployment and alias reads.
Set `VERCEL_CLI_POLICY_ID` in the GitHub `Production` environment alongside
`VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. Never supply a stored token as fallback.

Keep the existing production HTTP rule. The old HTTP bypass is already retired.
For a smoke-only first push, set the repository pause variable before merging.
After the allowed and denied checks pass, clear the pause and dispatch
`release` against the reviewed head of `main`.
Preserve the dedicated Neon role, SQL import receipt and recovery procedures.

Use the default manual `oidc-smoke` operation to test identity without deployment.
A push to `main` can deploy. Check staged readiness, migration, promotion and
canonical results, then verify the recovery path. Inventory all other users
of the old GitHub `VERCEL_TOKEN` and its issuer token before retiring both.
Match the issuer token against `LOOM_VERCEL_TOKEN_ID` and
`LOOM_VERCEL_TOKEN_SCOPE` in `Production`. After revocation, remove those
two variables and `LOOM_VERCEL_TOKEN_EXPIRES_AT`.
Re-run `oidc-smoke` after cleanup. Keep migration and runtime secrets separate.

Treat every script and dependency in the release job as privileged. The
external production build needs the pulled settings. Its job can also request
an identity. Review lockfile, build script and workflow changes before
merging. Do not save the production cache or upload the settings as artifacts.
A failed promotion may still have moved a domain. Inspect the final alias
verification and the actual production deployment before retrying.
