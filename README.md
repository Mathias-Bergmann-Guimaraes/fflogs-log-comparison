# fflogs-log-comparison

A Vue 3 web app for comparing FFXIV combat logs: paste an [FF Logs](https://www.fflogs.com) report
URL (or open one of your own logs), pick a player from the fight, and compare them against the
world's top-ranked players of the same job, or any other log of the same encounter — DPS breakdowns
(rDPS/aDPS/nDPS/cDPS), the biggest differences per ability, how much of the gap is crit luck, both
rotations on one timeline, and damage-over-time graphs, per phase. The comparison is in the page's
URL, so it can be shared as a link.

The log comparison talks straight to the FF Logs v2 GraphQL API from the browser, and to
[XIVAPI](https://v2.xivapi.com) for action cooldowns. A small API
server in [`fflogs-compare/server/`](fflogs-compare/server) (Hono + SQLite) handles user accounts
and stores each user's BiS tracker progress.

## Quick start

The app lives in [`fflogs-compare/`](fflogs-compare), one level down:

```sh
cd fflogs-compare
npm install
npm run setup   # optional: a local account with a character, see below
npm run dev
```

`npm run dev` first runs `npm run codegen` (offline, no credentials needed), then starts both Vite (default <http://localhost:5173>) and the API server on port 3000;
Vite proxies `/api` to it.

### Local account

`npm run setup` ([`scripts/setup.ts`](fflogs-compare/scripts/setup.ts)) gets a fresh clone ready to log in to. In the
local database (`fflogs-compare/data/app.db`) it:

1. makes the account `admin` and prints its password, **once**;
2. claims [Ki To (Moogle)](https://eu.finalfantasyxiv.com/lodestone/character/16487377/) for it, with the name, world and
   portrait read from the Lodestone. It becomes the account's FF Logs character, so **Logs Comparison → My logs** shows its
   logs (once the FF Logs credentials below are in `.env`).

Then run `npm run dev` and log in at <http://localhost:5173/login>.

| Command | What it does |
| --- | --- |
| `npm run setup` | The above |
| `npm run setup -- <Lodestone link or id>` | Claims that character instead of Ki To |
| `npm run setup -- --reset-password` | Also gives an existing `admin` account a new password |

- To choose the password, put `ADMIN_PASSWORD=...` (at least 8 characters) in `.env` before running it.
- Running it again is safe, also with the dev server up: it only adds what's missing. It keeps the password, other claimed
  characters and the FF Logs character already picked.
- If the Lodestone is down, the account is still made; run it again later to add the character.
- **Development only.** It skips the check that the character is yours (see [Claiming characters](#claiming-characters)),
  so it refuses to run with `NODE_ENV=production` or a `DB_PATH` outside the project. On the live site, claim characters
  in the profile.
- `admin` is an ordinary account: the name gives it no extra rights. Features such as the hunt tracker are switched on
  with `npm run admin -- enable admin hunts` or on the [admin page](#admin-page).

### Requirements

- **Node** `>=22.12.0` (enforced by `engines` in `package.json`). The server uses Node's built-in
  `node:sqlite`, which doesn't exist on Node 20.
- **FF Logs API client credentials (optional, but needed for the log comparison)** — create a v2
  client at <https://www.fflogs.com/api/clients/>, then put them in `fflogs-compare/.env`:

  ```ini
  VITE_FFLOGS_CLIENT_ID=your_client_id
  VITE_FFLOGS_CLIENT_SECRET=your_client_secret
  ```

  `.env` is gitignored, so every clone needs its own. Without them the app still loads and
  everything that doesn't talk to FF Logs (login, BiS tracker, hunts, ...) works; the log
  comparison page shows a "credentials not configured" notice instead of the report form. Vite
  reads `.env` at startup, so restart `npm run dev` after adding them.

- **Google login (optional)**: without these vars the "Continue with Google" button is hidden and
  username/password login still works. Create an OAuth client in Google Cloud Console (APIs &
  Services → Credentials → *Web application*), add
  `http://localhost:5173/api/auth/google/callback` (and your production URL's equivalent) as an
  authorised redirect URI, then add to the same `.env`:

  ```ini
  GOOGLE_CLIENT_ID=...apps.googleusercontent.com
  GOOGLE_CLIENT_SECRET=...
  # Public origin the browser uses; defaults to http://localhost:5173 (Vite in dev)
  APP_URL=https://yourdomain
  ```

  These have no `VITE_` prefix, so they're read only by the server and never bundled into the
  frontend. Set the OAuth consent screen to *In production*: in *Testing* only manually added test
  users can log in.

- **Hunt Tracker (optional)**: only for accounts it's switched on for (see [Admin page](#admin-page)). The *Hunt Tracker* page shows the messages of one Discord channel,
  stored by [`server/hunts.ts`](fflogs-compare/server/hunts.ts). Messages reach it in one of two
  ways:

  **Push (a bot that can see the channel sends them to us).** Set a long random secret:

  ```ini
  # At least 16 characters, e.g. from: node -e "console.log(crypto.randomUUID())"
  HUNT_INGEST_SECRET=...
  ```

  The bot sends Discord's raw message object, the `d` of a `MESSAGE_CREATE` or `MESSAGE_UPDATE`
  gateway event, with an `Authorization: Bearer <secret>` header:

  - `POST /api/hunts/ingest` with one message, or an array of them for a backfill. Sending a
    message again replaces it, which is how edits work.
  - `DELETE /api/hunts/ingest/<message id>` removes a deleted message.

  With discord.py, for example. It uses the raw gateway events, so the bot sends exactly what
  Discord sent:

  ```python
  import json
  import os

  import aiohttp

  # Channel IDs as strings: raw gateway data has them as strings, not ints
  HUNT_CHANNELS = {'...', '...'}
  INGEST_URL = 'http://localhost:3000/api/hunts/ingest'

  # enable_debug_events=True is what makes on_socket_raw_receive fire
  bot = commands.Bot(command_prefix='!', intents=intents, enable_debug_events=True)

  session: aiohttp.ClientSession | None = None

  async def send(method, path='', body=None):
      global session
      if session is None:
          session = aiohttp.ClientSession(headers={'Authorization': f"Bearer {os.environ['HUNT_INGEST_SECRET']}"})
      try:
          async with session.request(method, INGEST_URL + path, json=body) as res:
              if res.status >= 400:
                  print('Hunt ingest failed:', res.status, await res.text())
      except aiohttp.ClientError as e:
          print('Hunt ingest failed:', e)

  @bot.listen('on_socket_raw_receive')
  async def forward_hunts(msg):
      event = json.loads(msg)
      t, d = event.get('t'), event.get('d')
      if not isinstance(d, dict) or d.get('channel_id') not in HUNT_CHANNELS:
          return
      if t in ('MESSAGE_CREATE', 'MESSAGE_UPDATE'):
          # channel_name isn't part of Discord's message; it's what the page shows and filters by
          channel = bot.get_channel(int(d['channel_id']))
          await send('POST', body={**d, 'channel_name': channel.name if channel else None})
      elif t == 'MESSAGE_DELETE':
          await send('DELETE', f"/{d['id']}")
  ```

  `MESSAGE_UPDATE` can carry a partial message, such as an embed-only update. A partial without
  `author` is rejected with a 400, which is harmless.

  **Poll (we read the channel ourselves).** Set `DISCORD_BOT_TOKEN` and
  `DISCORD_HUNT_CHANNEL_ID`, and optionally `DISCORD_POLL_SECONDS` (default 20). This only works if
  your own bot is a member of the server holding the channel. Turn on **Message Content Intent** for
  it in the developer portal, or message text comes through empty.

  Only the 20 newest messages from S rank channels are shown; older ones are hidden, not deleted.
  A channel counts as S rank when its name contains "s-rank" (`chaos-s-ranks`) or starts with "S"
  plus a separator (`S Light`). It counts as A rank on the same rule with "a", or when the name
  contains "train" (`light-trains`). The rules are `RANK_PATTERNS` in `server/hunts.ts`, and they
  also decide what the EU A-Rank and EU S-Rank pages show. Change the count with `S_RANK_KEEP`.

  Either way, role pings come through as raw ids. Name them with the page's *Name pings* button.

  The *Train dashboard* page reads the A rank posts: the world is the first bracketed EU world in the
  text (`**[Twintania]** Hunt train starting …`), the start time is the post's `<t:…>` timestamp, and
  the expansion comes from the role ping. Name the expansion roles `7.0`, `6.0`, `5.0` and `Old` (or
  `Dawntrail`, `EW`, `ShB`, …; see `TRAIN_TYPES` in
  [`trains.ts`](fflogs-compare/src/views/hunts/dashboard/trains.ts)) for the dashboard to tell them apart.

- **Fashion Report guide (optional)**: the *Weekly* page's Fashion Report card shows whether judging
  is open (Friday 08:00 UTC to the Tuesday 08:00 UTC reset) and when it next opens. Under that, it
  shows this week's guide image (Kaiyoko's), stored by
  [`server/fashion.ts`](fflogs-compare/server/fashion.ts). The guide is the image of an imgur link
  posted in a Discord channel. Only the newest one is kept, and deleting the Discord message doesn't
  remove it, so it stays up for the whole window. If none was posted since the last reset, the card
  shows no image at all. The image arrives the same two ways as the hunts:

  **Push.** With `HUNT_INGEST_SECRET` set, the bot sends each `MESSAGE_CREATE` and `MESSAGE_UPDATE`
  of that channel to `POST /api/fashion/ingest`, one message per request, with the same header as
  above. Partial updates are fine: the one where Discord adds the link's embed has no `author`.
  The server answers:

  - 204: stored, or the message is older than the stored one
  - 422: the message has no imgur image (text, albums, other links); it's ignored
  - 502: the image couldn't be downloaded

  **Poll.** Set `DISCORD_BOT_TOKEN` and `DISCORD_FASHION_CHANNEL_ID`. Every 15 minutes, the server
  takes the newest message in that channel that has an imgur image.

> [!IMPORTANT]
> The generated file `src/api/__generated__/graphql.ts` is gitignored, and nothing type-checks or
> builds without it. `npm run dev` and `npm run build` regenerate it automatically (`predev` /
> `prebuild` hooks); to run `npm run type-check` or use the IDE on a fresh clone, run
> `npm run codegen` once. Codegen reads the committed schema snapshot
> [`schema.graphql`](fflogs-compare/schema.graphql), so it needs neither credentials nor network.
> Only `npm run schema:update`, which refreshes that snapshot from the live API, needs credentials.

## Scripts

Run all of these from `fflogs-compare/`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server (HMR + Vue DevTools), the admin page's Vite server on 5174, and the API server in watch mode |
| `npm run setup` | Makes a local `admin` account with a claimed character (see [Local account](#local-account)) |
| `npm run codegen` | Regenerates `src/api/__generated__/graphql.ts` from `schema.graphql` (runs before `dev` and `build`) |
| `npm run schema:update` | Re-introspects the live FF Logs schema into `schema.graphql` (needs `.env` credentials) |
| `npm run build` | Type-check and production build (parallel, via `npm-run-all2`) |
| `npm run build-only` | Production build, skipping type-check |
| `npm run type-check` | `vue-tsc --build` |
| `npm run lint` | `oxlint --fix` then `eslint --fix` |
| `npm run format` | Prettier over `src/` |
| `npm run preview` | Serves the built `dist/` locally (no API, so login won't work) |
| `npm start` | Production server: API plus the built `dist/`, and the admin server on `127.0.0.1:3001`, one process |
| `npm run admin -- …` | Admin from a shell on the server: `users`, `enable <username> <feature>`, `disable <username> <feature>` |

## Deploying

```sh
cd fflogs-compare
npm ci
npm run build   # runs codegen first
NODE_ENV=production PORT=3000 DB_PATH=/var/lib/ffxiv-companion/app.db npm start
```

- `DB_PATH` defaults to `./data/app.db` (gitignored). That one file is all the user data, so back it
  up (with WAL mode, copy it while the server is stopped, or use `sqlite3 app.db ".backup out.db"`).
- With `NODE_ENV=production` the session cookie is `Secure`, so serve over HTTPS (for example
  behind Caddy or nginx). Logins over plain HTTP won't stick.
- Run it under systemd, pm2, or similar so it restarts on crash and reboot.
- Set `APP_URL` to the public HTTPS origin, or Google will reject the redirect URI.
- `.env`'s FF Logs secret is still bundled into the frontend at build time; see Gotchas.

## Admin page

[`server/admin.ts`](fflogs-compare/server/admin.ts) is a second server in the same process: a list of every
account, with switches for features only some accounts get, plus log out everywhere, set password and delete.
It has **no login**. It's private because it listens on `127.0.0.1:3001` only, which nothing outside the machine
can reach. To use it, open an SSH tunnel from your own computer and browse to it:

```sh
ssh -L 3001:localhost:3001 you@your-server
# then open http://localhost:3001
```

Rules for keeping it private:

- **Never forward it.** No reverse proxy entry (nginx, Caddy, Cloudflare Tunnel) and no firewall rule for 3001.
  Don't move these routes onto the public app with an "is it localhost" check: behind a proxy, every public
  request arrives from 127.0.0.1.
- It answers only requests whose `Host` is `localhost`, `127.0.0.1` or `[::1]` (against DNS rebinding) and runs
  Hono's CSRF check.
- `ADMIN_PORT` (default `3001`) and `ADMIN_HOST` (default `127.0.0.1`) change where it listens. Only change
  `ADMIN_HOST` inside a container: `ADMIN_HOST=0.0.0.0` there, and publish it as `127.0.0.1:3001:3001`, never
  `3001:3001`.
- The page is built separately (`vite.admin.config.ts` → `dist-admin/`, part of `npm run build`), so the public
  server has no copy of it.

**Per-user features.** `FEATURES` in [`server/features.ts`](fflogs-compare/server/features.ts) lists them (only
`hunts` so far), and table `user_features` holds who has what. An account without a feature doesn't see it at
all: the menu entry is gone, the route redirects home, and its API answers 404 (`requireFeature`). To gate
another feature, add its name to `FEATURES`, put `requireFeature('<name>')` on its routes, and give its route
`meta.feature`. The admin page shows a column for it automatically; add a label in `FEATURE_LABELS` in
[`src/admin/AdminApp.vue`](fflogs-compare/src/admin/AdminApp.vue).

Without a tunnel, the CLI does the main things: `npm run admin -- users`, `npm run admin -- enable alice hunts`.

## Game plugin

A game plugin (Dalamud or similar) can send character data straight from the client: jobs, equipped gear, gearsets,
inventory counts, weekly progress, duty clears and loot. It logs in with a token made under **Settings → Game plugin**
and POSTs to `/api/plugin/ingest`. [`server/plugin.ts`](fflogs-compare/server/plugin.ts) stores the latest snapshot of
each kind per character. Everything it accepts is in [`PLUGIN_API.md`](PLUGIN_API.md).

### Claiming characters

Under **Profile → Characters**, a user pastes their character's Lodestone link and gets a code (`XIVC-…`, valid for a
day). They put it anywhere in the character's Lodestone profile text and click **I've updated my Lodestone**;
[`server/characters.ts`](fflogs-compare/server/characters.ts) reads the Lodestone page and, if the code is there, the
character is claimed by that account. A character belongs to one account at a time: verifying it from another account
moves it. The plugin's ingest refuses data for a character (by name and home world) that another account has claimed.

Claiming is also the only way to link FF Logs: the profile's FF Logs character is one of the account's claimed
characters (the first claim, until another is picked), and FF Logs finds it by its Lodestone id
(`fflogs.com/character/lodestone-id/<id>`, or `lodestoneID` in the API). So nobody can link someone else's logs.

The header shows that character's Lodestone portrait (or the first claimed one's) as the account's avatar. It's read
along with the name and world, and the refresh button next to a claimed character reads all three again.

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Vue 3 (`<script setup>`, Composition API) |
| Build | Vite 8 + TypeScript |
| State | Pinia |
| UI | Ant Design Vue 4 (dark theme) + Tailwind CSS 4 |
| Charts | ECharts 6 via `vue-echarts` (registered globally as `<VChart>`) |
| API types | GraphQL Code Generator (`typescript`, `typescript-operations`) |
| Lint/format | oxlint + ESLint + Prettier (no semicolons, single quotes, 150 cols) |

ECharts is tree-shaken: only the renderers, charts, and components listed in
[`src/main.ts`](fflogs-compare/src/main.ts) are registered. Using a new chart type means adding it
to that `use([...])` call.

## Project layout

```
fflogs-compare/
├─ codegen.ts                # GraphQL codegen config; reads schema.graphql
├─ schema.graphql            # committed FF Logs schema snapshot (refresh: npm run schema:update)
├─ vite.config.ts            # vue + devtools + tailwind plugins; '@' → ./src
├─ src/
│  ├─ main.ts                # app bootstrap: Pinia, router, Antd, ECharts registration
│  ├─ App.vue                # dark-theme config provider + <router-view>
│  ├─ api/
│  │  ├─ auth.ts             # OAuth2 client-credentials token fetch
│  │  ├─ fflogs.ts           # thin fetch wrapper: POSTs GraphQL, throws on body errors
│  │  ├─ useQuery.ts         # one typed wrapper function per .graphql document
│  │  ├─ queries/*.graphql   # the query documents themselves
│  │  └─ __generated__/      # codegen output (gitignored)
│  ├─ stores/
│  │  ├─ fflogsStore.ts      # the app's brain: fetching, caching, DPS math
│  │  └─ fflogsUtils.ts      # parseReportURL
│  ├─ types/fflogs.ts        # flattens nested codegen types into reusable aliases
│  ├─ constants/            # per-job damage constants (e.g. RDM drop-off)
│  ├─ assets/               # job icon PNGs + jobIcons.ts lookup, main.css
│  ├─ router/index.ts        # / → HomeView (landing), /compare → fflogsComparison/CompareView
│  └─ views/                 # HomeView (landing); fflogsComparison/: CompareView → PlayerPicker / TopPlayers → PlayerCard / BigPlayerCard
└─ .env                      # optional FF Logs / Google credentials (gitignored)
```

## How the API layer works

There is no GraphQL client library. The chain is deliberately thin:

1. [`auth.ts`](fflogs-compare/src/api/auth.ts) exchanges the client ID/secret for a bearer token
   via the OAuth 2.0 **client credentials** flow — no user login, public data only. The store
   caches the token and fetches it lazily on first use. It also exports `hasFFLogsCredentials`,
   which `CompareView` checks to show a notice instead of the form when the env vars are missing.
2. [`fflogs.ts`](fflogs-compare/src/api/fflogs.ts) POSTs `{ query, variables }` to
   `https://www.fflogs.com/api/v2/client`. FF Logs returns HTTP 200 even for GraphQL errors, so the
   wrapper inspects `json.errors` and throws.
3. `.graphql` files are imported as strings with Vite's `?raw` suffix and paired with their
   generated types in [`useQuery.ts`](fflogs-compare/src/api/useQuery.ts).
4. [`types/fflogs.ts`](fflogs-compare/src/types/fflogs.ts) unwraps the deeply nested generated
   shapes with index access (`ReportMetaQuery['reportData']['report']`) so they stay in sync with
   codegen automatically.

Codegen runs with `maybeValue: 'T'`, i.e. nullability is stripped from generated types. That is only
sound because the query layer throws on errors — a successful response won't carry null fields.

### Adding a query

1. Drop a new document in `src/api/queries/<name>.graphql`.
2. `npm run codegen` (offline). If the query uses fields newer than the snapshot, run
   `npm run schema:update` first (requires `.env` + network) and commit the new `schema.graphql`.
3. Add a typed wrapper in `src/api/useQuery.ts`.
4. Call it from `fflogsStore.ts`, caching the result by report code where it makes sense.

## State and caching

[`fflogsStore.ts`](fflogs-compare/src/stores/fflogsStore.ts) is a setup-style Pinia store. Report
metadata, players, fight events, summaries, and top-player rankings are all cached in records keyed
by **report code**, so navigating around doesn't re-spend API points. It also owns the DPS math:
`parseAllEvents` walks paginated damage events, `calcDPS` divides by combat time minus damage
downtime, and `curatePlayerSummary` turns raw table data into the numbers the cards display.

### Rate limits

FF Logs bills queries in **points per hour**. `rateLimitData` is queried alongside normal requests
and surfaced as a progress bar in [`CompareView.vue`](fflogs-compare/src/views/fflogsComparison/CompareView.vue) with a
reset countdown. Worth watching while developing — paginating events over a long fight is
expensive, and hitting the ceiling makes the app look broken until the hour rolls over.

## Gotchas

- **The report input needs a full URL, not a bare code.** The placeholder text in
  [`PlayerPicker.vue`](fflogs-compare/src/views/fflogsComparison/PlayerPicker.vue) says "paste report code", but
  [`parseReportURL`](fflogs-compare/src/stores/fflogsUtils.ts) runs `new URL(input)` and returns
  `{ code: "0", fightIDs: [] }` when that throws. Paste the whole
  `https://www.fflogs.com/reports/<code>?fight=1` URL; the `fight` param accepts `.`-separated IDs.
- **The client secret ships in the bundle.** Anything prefixed `VITE_` is inlined into the built JS
  by Vite. Fine for local development, but a public deployment would expose the FF Logs secret — a
  real deploy needs a small token-minting proxy instead.
- **Routing is shallow.** [`router/index.ts`](fflogs-compare/src/router/index.ts) has a landing page
  at `/` and the comparison page at `/compare`; navigation *within* the comparison (report → player →
  top players) is still component state inside `CompareView`, so it's lost on reload.
- **Leftovers.** `src/views/fflogsComparison/junk` and `junk2` are extensionless scratch files, and
  `src/stores/counter.ts` is the unused store from the Vue template. Nothing imports any of them.

## Editor setup

VS Code with the extensions in [`.vscode/extensions.json`](fflogs-compare/.vscode/extensions.json):
Vue (Official / Volar — disable Vetur), ESLint, EditorConfig, oxc, and Prettier. For
format-on-save, set Prettier as the default formatter and enable `source.fixAll` on save — the
local `.vscode/settings.json` does this, but it's gitignored, so a fresh clone won't have it.

Browser-side, the Vue DevTools extension plus "Custom Object Formatters" in DevTools makes Pinia
state and refs much easier to read.
