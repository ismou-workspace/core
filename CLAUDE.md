# Ismou core

The core of Ismou: its API (`api/`), web client (`web/`), image (`Dockerfile`) and production compose file (`deploy/`).

Each document lives in one repository, never copied: link to it. The platform's documentation (architecture, conventions, design system) is the SDK's: https://github.com/ismou-workspace/sdk/tree/main/docs. Read it before changing anything: its conventions are binding. This repository's own documentation: `docs/core-web.md` (Account, Admin and the sign-in pages).

## UI in one breath

The web client only assembles `@ismou-workspace/ui` components; anything visual used twice, or missing a feature, goes into the design system (the SDK), never into a one-off here. Spacing comes from `Stack` / `Inline` gaps, never from margins. Tailwind's scale only, no arbitrary values, no workaround styling.

## Toolchain

Node 26 LTS (`.node-version`), pnpm 11. On this Windows machine Node 26 isn't the default. In Git Bash, `source ../scripts/env.sh` (the workspace folder's) puts it first, and pnpm works; in PowerShell, prefix commands with:

```powershell
$env:PATH="$env:APPDATA\fnm\node-versions\v26.14.0\installation;$env:PATH"
```

The workspace folder also has `scripts/status.sh` (every repository's state), `scripts/ship.sh` (push `main`, then the tag) and `scripts/bump-catalog.sh`; see its `CLAUDE.md`.

## Commands

- `pnpm install`
- `pnpm dev`: the API (4000) and the web client (http://localhost:5173, proxying the API) in watch mode. Apps run next to it from their own repositories, and enroll from their address
- `pnpm typecheck` / `pnpm test` / `pnpm lint` / `pnpm format`
- `pnpm build`, then `pnpm start`: the built server (`PUBLIC_URL`)
- `pnpm --filter @ismou-workspace/core-api db:generate`: generates migrations after changing entities

## Good to know

- Biome also formats Markdown: run `pnpm format` before `pnpm lint`, docs included.
- Tests hash passwords at Argon2's smallest cost (`passwordHashing` in `test/support/test-core.ts`); the web suites share one worker (`isolate: false`), so a test must clean up what it changes globally.
- The core knows no app and no entity: apps bring entity types, provide entities, and use every provider's through the core.
- The platform's packages come from npm (`@ismou-workspace/*`, versions in `pnpm-workspace.yaml`'s catalog): a change to them goes to the SDK first and is released. `.github/workflows/sdk-refresh.yml` takes releases within the catalog's ranges by itself, hourly, and publishes the result as a patch version of its image (calling `release.yml`: a tag pushed with `GITHUB_TOKEN` triggers no workflow); a release out of a range is bumped in the catalog by hand.
- The marketplace runs apps inside the core (child processes, served at `/apps/<id>`). To try it locally: `pnpm build && pnpm package` in an app, serve its `dist/` over HTTP, add that address as a repository.
- The GitHub remotes are SHA-256 repositories: a fresh clone is fine, but a repository created with `git init` must use `--object-format=sha256` to push there.
