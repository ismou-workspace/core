# The core web client

The core web client (`web/`) is the core's own interface: it shares the core's server and browser session, with no OIDC between them.

| Interface | Addresses                                                               | Source            | For                                                                                                                                                                                                                                                                                                                                                     |
| --------- | ----------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artemis   | `/`                                                                     | `src/artemis/`    | The assistant's page, where a signed-in person lands (see [Artemis](artemis.md)). The thread of a conversation, its composer (files, things from apps, dictation; a search field while Artemis sleeps), the conversations and developer mode. It has no bar: `Ctrl J` focuses the composer, `Ctrl K` and `/` open the search of everything in a dialog. |
| Settings  | `/settings/…`                                                           | `src/settings/`   | Every setting of Ismou: the account's, each app's, the sources, and administration.                                                                                                                                                                                                                                                                     |
| Sign-in   | `/sign-in`, `/register`, `/password-reset`, `/consent/:uid`, `/setup/…` | `src/sign-in/`    | Signing in, creating an account, setting up the platform, and the consent an app asks for.                                                                                                                                                                                                                                                              |
| The bar   | `/bar`, `/bar/signed-in`                                                | `src/shared/bar/` | The page apps frame, and the bar of the core's own pages.                                                                                                                                                                                                                                                                                               |

The interfaces never import each other; `src/shared/` holds what they truly share (session gate, the bar, search, what the bar and the answer panel share, the launcher, notifications). The addresses are contracts, `CORE_PAGE_PATHS` of `@ismou-workspace/core-contracts`: the server and the apps link to them. Screens are built from `@ismou-workspace/ui`; their words are in `src/translations/`, in English and French.

## Two entries

- `index.html` (`main.tsx`, `app.router.tsx`) holds Artemis, Settings and the sign-in pages. Each page is loaded on demand.
- `bar.html` (`bar.tsx`, `bar.router.tsx`) holds the bar apps frame, and nothing else: it reaches neither sign-in nor the settings. The server serves it at `/bar` and `/bar/signed-in`, and the development server does the same.

Both are built with `base: '/'`. `public/push/worker.js` is the push worker, served at `/push/worker.js`: its scope is `/push/`, so it controls no page and caches nothing.

## Routes

`SessionGate` sends anyone signed out to sign-in, coming back afterwards. The sign-in, registration, reset and consent pages are outside it.

| Address                                                                              | Page                                                                                                                   |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `/`, `/conversations/new`, `/conversations/:conversationId`                          | Artemis: the main conversation, a side one (`?message=` opens at a message)                                            |
| `/settings`, `/settings/account/:page`                                               | The account: its photo, name and email (a click changes each), then Ismou's own settings (preferences, security, data) |
| `/settings/apps`, `…/:appId`, `…/:appId/:page`                                       | A card per app with settings of the account's own, then that app's pages                                               |
| `/settings/sources`, `…/storage`, `…/:appId`, `…/:appId/:page`                       | What this server and the linked services hold; storage; a source's pages                                               |
| `/settings/admin`                                                                    | A card per thing this account may look after                                                                           |
| `/settings/admin/people`, `…/backup`, `…/services/:appId`, `…/services/:appId/:page` | People, backups, an app's server settings                                                                              |
| `/settings/admin/apps`, `…/apps/:appId`                                              | The apps (`?enroll=<app url>` adds one), and one app (`?review`: its pending update)                                   |
| `/settings/admin/store`                                                              | The repositories' apps                                                                                                 |
| `/settings/admin/ismou`                                                              | Ismou's version and updates                                                                                            |
| `/settings/admin/activity`                                                           | The activity log                                                                                                       |
| `/setup/artemis`, `/setup/apps`                                                      | Steps 2 and 3 of setting up, for `admin:apps:write`                                                                    |

Settings' frame (`settings/features/layout`) has four places at the top (Account, Apps, Sources, Admin), the account menu, and the bar at the bottom. A person arriving from an app (`?from=<app id>`) gets "Back to <App>". `Esc` goes up a page unless a dialog or a field has it.

## The renderer

Most of Settings is drawn from descriptions, in the format of the SDK's [Settings](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/settings.md): Ismou's own pages are described by the core with the handler apps use (`api/src/modules/settings/pages/`), an app's by the app, through the gateway (`settings.gateway.ts`). `settings/features/renderer/settings-page.tsx` takes one `SettingsPage` and draws its blocks, fields and dialogs. The store, Ismou's updates and the activity log are written by hand, as are the dialogs that add an app (`features/enrollment`) and review its update (`features/apps`).

- `use-settings-page.ts` reads a page, again on focus and every `refreshAfter`. A change shows at once and is sent after the ones before it, never two at a time; the answered page replaces what is on screen.
- A refused value (`422`) shows under its field, what was typed kept. A `409` on `revision` reads the page again and says it changed elsewhere. Offline, the page stays and nothing can be changed.
- An action chains its steps in one dialog (`actions/`): a pick, a form, a confirmation, the Ismou password, the app's next form, something revealed once. An `undo` shows in the toast.
- A `custom` block frames the app's own page, sandboxed, and draws its `fallback` when it says nothing for 10 seconds. The page of the frame is kept in `?frame=`.
- `?field=<id>` scrolls to a field and lights it: how a result of the bar opens. `?of=` names what a page is about, `?item=<list>:<item>` an item read on a page of its own.
- A piece this Ismou doesn't know draws a line saying it needs a newer version.

## The bar

One bar for the core's pages and for the page apps frame (`core-bar.tsx`, `shared/bar/bar-view.tsx`). Its bridge with the app framing it, and who trusts whom, are the SDK's [The bar](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/bar.md).

- **Results**, best match first: the host page's own, commands, things by type (the host's app first), settings. Each group shows as it arrives, five rows at most, and never moves a row already selected. Search starts at two characters, 150 ms after the last key.
- **Keys**: arrows choose, `Enter` opens (`Ctrl Enter` in a new tab), `Tab` asks Artemis with the text, `Esc` empties then closes.
- **Asking**: `BarView` takes Artemis's answer panel as its `answer` prop (`shared/answer/answer-props.ts`). `CoreBar` gives it `AnswerPanel` of `artemis/answer/`, loaded on demand. That folder holds how an answer is drawn (text, cards, blocks, approvals, traces), for the panel and for Artemis's page alike.
- **A page of the core** puts words in its bar, unsent, with `fillBar`.
- **Framed**, a confirmation takes no click during its first 500 ms, nor in a frame under 320 × 200 (`confirmation-guard.tsx`). Signed out, the bar opens sign-in in a window, which ends on `/bar/signed-in` and closes itself.

## Sign-in and setup

- With no account yet, sign-in sends to the register page, which creates the administrator's account, then goes through the two setup steps: the key of one AI provider (or later), and the apps to install. Both can be left and found again.
- Afterwards the register page takes an invitation, or an account is open to anyone when an administrator allows it (Settings › Admin › People).
- A reset link carries its token in the fragment (`/password-reset#<token>`), which reaches no server.
- Consent shows the app, or the device application and each app it calls, what each receives, and what is new. It is all or nothing.

## What the server adds

The launcher (`GET /api/launcher`) lists Artemis, the listed apps, then Settings; apps that are sources are left out. Settings › Sources still rows each of those the account never opened: its button goes to `/api/apps/:appId/sign-in`, which leads to the app's own sign-in, and so to the consent screen. The core serves its own icons at `/brand/*.svg` and a copy of every app's at `/api/apps/:appId/icon`, so a stopped app keeps its icon. `/open?url=` sends an address (`mailto:`) to the first app that opens its scheme, else to Settings › Apps.

The core depends on no app's code: entity types, their permissions and their words reach it in the apps' manifests, as data.
