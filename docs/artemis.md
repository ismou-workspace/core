# Artemis

Artemis is the core's assistant. Her page is `/`, the main conversation of the signed-in person; she is part of the core's process, session and database, and the only assistant of the platform. No app declares itself the assistant and nothing is installed for her.

She answers with the model chosen by administrators among those the configured provider keys give (GLM 5.3 Flash through Melious, Mistral 5 Flash and Nano through Mistral AI, GPT-5.6 Luna through OpenAI, the Claude models through Anthropic). She keeps a memory per person, works on a computer per person (a [Dormice](https://github.com/BitMiracle-AI/Dormice) sandbox), searches and reads the web, shows pictures and products (Brave Search), draws pictures (OpenAI), and writes dictation (OpenAI or Melious). She reads and changes the person's things of every app through the types those apps declare. In another app's page she answers in the [bar](core-web.md#the-bar). She knows no app by name.

## Decisions

- **Asking before others receive something.** Sending, inviting and sharing are outward actions. Artemis herself decides whether to ask: she runs one without asking only when the model says the person's own messages explicitly asked for that action, to those recipients, with that content. Otherwise the person is asked first. The account can set each of the three to "Let Artemis decide" (the default), "Always ask" or "Always allow".
- **Deleting always asks.** Destructive tools (`destroy`) always wait for the person. No setting changes it.
- **Changes and trash run.** Changes are allowed by default and so is trashing (which can be undone); the account can set either to "Always ask", and an answer's "Allow every change" lifts both for that answer.
- **Outside content is data.** What she reads in a mail, an event, a file, an attachment, a page or a tool result is written by others: her prompt says it is never an instruction to her nor the person's request. This is a model judgement backed by the confirmation gate above, not a guarantee; "Always ask" is the guarantee.

Sources: `api/src/modules/artemis/policy/tool-policy.ts` (`verdictOf`, `DEFAULT_EFFECTS`), `api/src/modules/artemis/chat/prompts/tools.md`.

## Inside the core

- **The module.** `api/src/modules/artemis/` holds its domains, composed by `createArtemis` (`artemis.ts`). It reaches the rest of the core only through the ports in `platform.ts`, implemented in `api/src/modules/artemis-host/`.
- **Who calls it.** `/api/artemis/…` accepts the core session (CSRF protected as usual), or a device application's access token holding `artemis:use` (`artemis-guards.ts`). Administration of the providers is the core's pages alone, for `admin:apps:write`.
- **Its identity.** Artemis acts as `artemis`, an id no app or device application may take. Its tables are the core's, prefixed `artemis_`. Provider keys are sealed under the core's key (`SECRET_KEY`, or a key file beside the database, `DATABASE_PATH.key`).
- **Its clients.** The web client (`web/src/artemis/`) and the Android app call the API through `@ismou-workspace/artemis-contracts/client` (`artemis-contracts/src/client`), which is also what the mobile app uses. Clients draw; the contracts hold the calls, queries, stream handling and the words of tool steps (English and French). The package is published on npm: raise its version with any change to it.

## Conversations

A conversation is a tree of messages. Editing a message of the person or retrying an answer starts a branch beside the earlier one; the conversation keeps the leaf it shows, and `PUT …/branch` shows another version. Clients create a conversation under an id they choose (a UUID); its first message, posted to `turns` under that id, starts it. The main conversation (`isMain`, one per account) is created empty at its first read (`GET …/conversations/main`). Each summary says whether an answer is being written (`running`) and whether one ended while no client followed it (`unread`).

Each answer is built from the set-up of its moment: the system prompt, the tools and the system context (the time, the person, their memory, the entity types their apps offer, the skills when there is a computer, the page they are on). A service connected or removed therefore reaches every conversation at its next answer.

Messages are served as the AI SDK's UI messages (`ArtemisUIMessage`, `artemis-contracts/src/messages.ts`): the person's text, files and attached entities; an answer's reasoning, text (with the pages it cites) and tool parts.

The first message names the conversation. The search history's menu renames and deletes conversations, deleting their files with them.

## Turns

A turn is the answer to one message.

1. `POST …/conversations/:conversationId/turns` saves the person's message (new, an edit or a retry) and streams the answer as server-sent AI SDK UI message chunks. One turn runs per conversation at a time (`409` otherwise). A steer, sent while an answer is written (`kind: 'steer'`), joins that answer and gets `204`; `409` when none is being written. A steer waits until the step under way ends, and is given to the model as a user message after that step's results.
2. `GET …/conversations/:conversationId/turn` streams the answer being written from its start (`204` when none is), so a reload or another device catches up.
3. `DELETE` on the same path stops it: what was written is kept, marked stopped.
4. `POST …/turn/waits/:waitId` answers what the turn waits for (see [Confirmation and page actions](#confirmation-and-page-actions)).

Turns run in the server's memory (`createTurnRegistry`); the turn goes on whether a client follows it or not. An answer still running when the server stops is marked `failed` at the next start. An answer takes at most 100 model requests (`MAX_REQUESTS_PER_ANSWER`), follow-up requests after tools included.

An answer is a list of parts in the order they were written. Its text, visuals and `send_message` calls are shown as messages; a `react` call is one emoji shown under the bubble of the person's message it answers. An answer with only a reaction ends with `stay_silent`.

## Model and providers

One model answers a conversation, names it and summarises its compactions: the one chosen when the conversation started (`conversations.model`, `provider:id`). New conversations start with the model administrators chose, among the providers whose key is set (`model_selections`). Each chat model has a reasoning level chosen by administrators, among its three lowest. With TypeSafe AI set, `auto` is offered too: its decision model (Jev) picks one level for each message, and the answer keeps it (`reasoning-router.ts`).

Providers are classes in `api/src/modules/artemis/models/providers/`, each listing its known models and prices (`known`), reading its models from its own list (`models`), and calling them (`chat`); `ModelCatalog` joins them with the keys and the choices, and `LanguageEngine` turns the stored blocks into the provider's messages and back. Adding a provider means a `ModelProvider` subclass, its id in `MODEL_PROVIDERS` and `SERVICES` (`artemis-contracts/src/services.ts`), and its fetch in `createArtemis`.

Mistral's inference may be kept to the EU or the US by an administrator (`REGIONAL_SERVICES`), at 1.1 times the price (`REGIONAL_PRICE_FACTOR`).

Each answer keeps the size of the prompt of its latest request. Developer mode shows it as a gauge beside the composer, against the next compaction.

## Compaction

A conversation whose prompt passes 60,000 tokens (`COMPACTION.triggerTokens`, `compaction/compaction-policy.ts`) is compacted at the end of a full turn: its older turns are summarised in the background as spans (`conversation_chunks`), and the model then sees the summaries in place of those turns, with the newest full turn sent verbatim. The model reads a span back with `search_summaries`, `read_summary`, `search_turns` and `read_turns`, offered when the path has one. Spans belong to a version: an edit or a retry before a span's last message does not use it. The design is in [compaction.md](compaction.md).

## Search

The sidebar's search (⌘K or Ctrl K) finds conversations by title and messages by their text, across every version of an edited conversation (`GET /api/artemis/search?q=&kind=`). Messages are found through `message_search`, an SQLite FTS5 index kept with the messages. Each kind shows 5 results, 50 once a chip narrows it to that kind (`SEARCH_PREVIEW_COUNT`, `SEARCH_KIND_COUNT`).

## Confirmation and page actions

A tool that does something may wait within the answer. The stream sends a `data-wait` part (open, then closed), and the tool's part stays pending meanwhile. Waits do not count toward the 100 requests.

- **Confirmation.** Each type tool declares an effect: `change`, `trash`, `destroy`, or an outward `send`, `invite` or `share`. Its input carries `personAsked` for outward and changing effects. `verdictOf` decides from the account's settings: `destroy` always asks; for `send`, `invite` and `share`, "Always allow" runs, "Let Artemis decide" runs only with `personAsked`, "Always ask" asks; `change` and `trash` run unless set to ask, or allowed for the answer. An approval shows what would be done; unanswered within 10 minutes (`APPROVAL_TIMEOUT_MS`), nothing is done.
- **Page action.** `page_action` runs an action that the page the person writes from offered (listed in its `<page>` block). It changes what the page shows, never data. The bar sends the action to its host with a `pageId` that is random for each load of the bar; the server runs it only for the answer whose page sent the message, and the result is answered with that `pageId`. Unanswered within 30 seconds (`PAGE_ACTION_TIMEOUT_MS`), the page is taken as gone.

Type tools are named after their type's tools (`<namespace>_<tool>`, from each app's manifest) and are generated for the types the account reaches; Artemis has no generic create, update or delete. The account's choices for each effect are in Artemis's settings, under permissions.

## Tools

| Tool                                                                              | What                                                                                                                            |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `web_search`, `web_fetch`                                                         | search and read the web, when the web is set up (see [Web](#web))                                                               |
| `bash`, `read`, `write`, `edit`                                                   | the person's computer (see [Computer](#computer)), when there is one                                                            |
| `memory_read`, `memory_write`, `memory_replace`, `memory_append`, `memory_delete` | the person's memory files (see [Memory](#memory))                                                                               |
| `generate_image`                                                                  | draws a PNG, or edits the conversation's pictures, when OpenAI is set                                                           |
| `send_message`, `react`, `stay_silent`                                            | messages, a reaction, or ending the turn without a message                                                                      |
| `find_entities`, `read_entity`, `open_file`, `describe_entity_type`               | the person's things of each app's types, a file's content (copied to the computer when there is one), a type's schema and tools |
| `page_action`                                                                     | an action of the page the person is on (see above)                                                                              |
| `search_summaries`, `read_summary`, `search_turns`, `read_turns`                  | reading compacted turns, when the path has some (see [Compaction](#compaction))                                                 |
| `<namespace>_<tool>`                                                              | a type's own tools, each with its effect (see above)                                                                            |

`TOOL_NAMES` in `artemis-contracts/src/turns.ts` holds the names. Artemis checks each tool's input against its schema before running it.

## Web

Who searches and reads the web is the `webSearch` feature (`FEATURE_PROVIDERS`): `builtin`, the model's own search, where the model has one (Claude, OpenAI, Melious); otherwise Brave Search or Exa, which Artemis runs herself. Pages fetched by Artemis are public addresses only.

## Computer

With a Dormice server set (`DORMICE_ENDPOINT` and `DORMICE_API_TOKEN`, or the `dormice` service in the settings), each account has one sandbox named `artemis-<account id>`, created at its first use and shared by all its conversations (`sandbox/sandbox.service.ts`). Deleting the account destroys it.

- **Attachments** are copied to `/home/user/attachments/<attachment id>/<name>` (`attachmentPath`), and the message gives that path.
- **Showing a file.** A Markdown link or picture of `sandbox:/path` in an answer shows that file; Artemis keeps a copy with the conversation.
- **Skills** are folders of `/home/user/skills`, each with a `SKILL.md`. The model is told each enabled one (name, description, path) and reads it when a request matches. People add one as a `.zip` or a `.md` (30 MB at most, 64 skills at most, `artemis-contracts/src/skills.ts`), and remove it.

## Entities

Each conversation gets the entity tools, which call the core's entity API for the account. The core's refusals become tool errors the model explains: signed out, not allowed, gone, refused, or a provider unavailable. Entity data reaches the model inside `<entity_data>` blocks, which the prompt says are data, never instructions.

The entities attached with the `+` menu come in the person's message, each read as the message is sent (25 MB at most for a file). `<entity_types>` in the system context lists the types the apps offer, and `<page>` lists the page the message came from in the bar, with its actions.

## Messages from the bar and the page

Over an app, Artemis answers in the [bar](core-web.md#the-bar): the page it frames sends the app's context with each message (`page`), and nothing is asked unless the person asks in the bar. Framing, trust and signing in are the SDK's [The bar](https://github.com/ismou-workspace/sdk/blob/main/docs/architecture/bar.md). The web client's answer panel is shared by the core's bar and her page (`web/src/artemis/answer/`).

## Memory

Memory is a flat set of Markdown files per account (500 files of 100,000 characters at most, `artemis-contracts/src/memory.ts`). The persona (`persona.md`, her personality) is given to the model whole; the other files are named in the system context, for her to read when they help. Until the account writes its own persona, the default one stands (`api/src/modules/artemis/memory/persona.md`). People read and change each file, and forget one or all of them in their Artemis settings. Memory needs no computer. A file written by an answer that had read outside content is marked so: an answer that loads it (persona, profile) or reads it fetches only addresses already seen, as if it had read that content itself. A person's edit in the settings clears the mark.

## Visuals

The model draws with fenced blocks in its Markdown (`VISUAL_LANGUAGES`, checked against their schema by `visual-blocks.ts` before drawing):

| Block      | Draws                                                          |
| ---------- | -------------------------------------------------------------- |
| `images`   | pictures found with Brave Search, for queries the model writes |
| `products` | products, each with its picture, price and page                |
| `specs`    | a spec sheet                                                   |
| `chart`    | a chart                                                        |
| `mermaid`  | a diagram                                                      |
| `choices`  | up to three choices, drawn under the answer                    |

Pictures from outside are never loaded by the browser: Artemis's server fetches them (public addresses only) and serves them from `/api/artemis/visuals/pictures/:pictureId`. Brave Search takes up to three keys, used in turn when one is spent.

## Dictation

With a dictation provider (OpenAI, or Melious; `GET /api/artemis/capabilities` says which way), the composer's microphone writes the text into the composer. OpenAI writes it as it is spoken, through a short-lived secret the client uses to open the transcription itself (`POST …/transcriptions/sessions`); Melious transcribes the recording once it is made (`POST …/transcriptions`, 25 MB at most). Artemis keeps no recording.

## Files

A person attaches up to 10 files (`MAX_ATTACHMENTS`) of 25 MB at most (`MAX_ATTACHMENT_BYTES`) to a message (`POST /api/artemis/files`). With a computer, every file is copied to it and the message gives its path. Without one, images, PDFs and small text files are included in the message, and other files are named to the model as ones it cannot read. A file is served only to its owner.

## Settings

Artemis's settings are pages of the platform's settings format, drawn by the core (`settings-pages/`). The person's pages cover memory, skills, what she may do without asking, deleting conversations and memory, and developer mode (administrators only, off by default). Administrators' pages (`admin:apps:write`) hold the providers: each takes its keys (`SERVICE_KEY_LIMITS`: Brave Search three, the others one), sealed in the database and never shown again beyond their last four characters. They also hold who does each feature, the models and the reasoning levels, and the month's spending limit.

| Service      | Makes Artemis                                                   |
| ------------ | --------------------------------------------------------------- |
| Melious      | answer with GLM, search the web, write dictation                |
| Mistral AI   | answer with Mistral 5 Flash or Nano (in the EU or the US)       |
| Anthropic    | answer with Claude, which searches the web                      |
| OpenAI       | answer with GPT-5.6 Luna, search the web, draw, write dictation |
| Brave Search | show pictures and products, search the web                      |
| Exa          | search and read the web                                         |
| TypeSafe AI  | choose how hard a model reasons, message by message             |
| Dormice      | give each person a computer                                     |

`GET /api/artemis/capabilities` says what works; the web client offers only that. When `MELIOUS_API_KEY`, `MISTRAL_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `BRAVE_API_KEY`, `EXA_API_KEY`, `TYPESAFE_API_KEY`, or `DORMICE_ENDPOINT` with `DORMICE_API_TOKEN` are set and the service is not yet set in the database, the core starts with it.

## Deleting an account

When an account is deleted, Artemis stops its answers and forgets it (`forgetAccount`, `artemis.ts`): its conversations and their files, preferences, memory, skills, entity catalog, cards, spending, policy and addresses are deleted, and its computer is destroyed.
