# Game plugin API

A game plugin (Dalamud or similar) reads data straight from the client and sends it to this app. This page lists
everything the app accepts: endpoints, authentication, every field, the limits, and the errors.

The server side is [`server/plugin.ts`](fflogs-compare/server/plugin.ts) and the shared types are
[`src/types/plugin.ts`](fflogs-compare/src/types/plugin.ts). **If you change what the server accepts, update this page
too.**

- [Setup](#setup)
- [Endpoints](#endpoints)
- [The request](#the-request)
- [Snapshots](#snapshots): [`jobs`](#jobs) · [`gear`](#gear) · [`gearsets`](#gearsets) · [`inventory`](#inventory) · [`weekly`](#weekly)
- [Events](#events): [`dutyCompleted`](#dutycompleted) · [`loot`](#loot)
- [Responses and errors](#responses-and-errors)
- [Limits](#limits)
- [When to send](#when-to-send)
- [C# example](#c-example)
- [Reading the data back](#reading-the-data-back)
- [Adding a new kind](#adding-a-new-kind)

## Setup

1. Log in to the app, open **Settings → Game plugin** and click **New token**. Copy the token: it's shown only once.
   It starts with `xivc_`.
2. In the plugin, set two values:
   - **Server**: the app's origin, for example `https://yourdomain` (`http://localhost:5173` in dev, which Vite
     proxies to the API).
   - **Token**: the one you copied.
3. Call [`GET /api/plugin/ping`](#get-apipluginping) to check the token, then start sending to
   [`POST /api/plugin/ingest`](#post-apipluginingest).

A token belongs to one account and works until it's revoked on the Settings page. Each account can have up to 10.
Make one per computer so you can revoke them separately. The Settings page shows when each token was last used and
what has been received per character.

The data is stored **per account and per character**. Alts sent with the same token are kept apart by their content id.

## Endpoints

Every request from the plugin carries this header:

```
Authorization: Bearer xivc_...
```

Without it, or with a revoked token, the answer is `401 {"error": "Missing, invalid or revoked plugin token"}`.
There's no cookie and no CSRF check on these two routes, and CORS doesn't apply because the plugin isn't a browser.

### `GET /api/plugin/ping`

Checks the token. Answers `200 {"username": "<account name>"}`. Use it for a "Test connection" button.

### `POST /api/plugin/ingest`

Sends data. Body: JSON (`Content-Type: application/json`), at most 1 MB. One request can carry any mix of snapshots
and events for **one** character. The whole request is checked before anything is stored, so a single bad field
rejects all of it and nothing is half-saved.

## The request

```jsonc
{
  "character": {
    "contentId": "18014498565293279", // required: the game's content id, as a decimal STRING (it's a ulong)
    "name": "Alka Zolka",             // required, up to 40 characters
    "world": "Twintania",             // required: the HOME world, not the current one
    "dataCenter": "Light"             // optional
  },
  "sentAt": 1761400000000,            // optional: when the data was read, in ms since the Unix epoch (UTC)
  "snapshots": { /* any of: jobs, gear, gearsets, inventory, weekly */ },
  "events": [ /* any number of events, up to 200 */ ]
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `character.contentId` | string | yes | Decimal digits only, not `0`. Dalamud: `IClientState.LocalContentId.ToString()`. A JSON number would lose precision, so it's a string. |
| `character.name` | string | yes | Dalamud: `LocalPlayer.Name.TextValue` |
| `character.world` | string | yes | Home world. Dalamud: `LocalPlayer.HomeWorld.Value.Name` |
| `character.dataCenter` | string | no | `LocalPlayer.HomeWorld.Value.DataCenter.Value.Name` |
| `sentAt` | integer (ms) | no | Defaults to the time the server received it. It may be up to 30 days in the past and 5 minutes in the future. Snapshots are ordered by it: one with an older `sentAt` than the stored one is ignored, so a retried request can't overwrite newer data. |
| `snapshots` | object | no | Keys are snapshot kinds. An unknown key is an error, so typos show up. |
| `events` | array | no | Up to 200 per request |

`character` is saved on every request as the character's own snapshot (name, world, data center), so the app always
knows who a content id is.

Every request has to include `character`, so `{"character": {...}}` alone is a valid heartbeat.

**Conventions used below**

- **Job**: the in-game three-letter abbreviation in capitals: `PLD`, `WHM`, `BLM`, `CRP`, `MIN`, ... Dalamud:
  `ClassJob.Value.Abbreviation`. Classes (`GLA`, `CNJ`, ...) are fine too.
- **Item id**: the base row id of the `Item` sheet, from 1 to 999,999. Send HQ as `hq: true`, and **don't** add the
  game's +1,000,000 HQ offset. The same goes for collectables (+500,000).
- **Optional fields**: leave them out or send `null`, it's the same.
- **Times**: integers in ms since the Unix epoch.

## Snapshots

A snapshot is the current state of one thing. The latest of each kind, per character, replaces the one before.
Send a kind whenever it changes, or send all of them on a timer: sending the same thing again is harmless.

### `jobs`

The job being played, and every job's level.

```json
"jobs": {
  "current": "WHM",
  "levels": { "WHM": 100, "PLD": 90, "CRP": 50 }
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `current` | job | yes | `LocalPlayer.ClassJob.Value.Abbreviation` |
| `levels` | object: job → integer 1-200 | yes | Unlocked jobs only (leave out level 0). At most 50 entries. `PlayerState.Instance()->ClassJobLevels[classJob.ExpArrayIndex]` |

### `gear`

What's equipped right now.

```json
"gear": {
  "job": "WHM",
  "itemLevel": 760,
  "items": [
    { "slot": "mainHand", "itemId": 49581, "hq": false, "materia": [41772, 41772] },
    { "slot": "head",     "itemId": 49582 },
    { "slot": "ring1",    "itemId": 49600, "materia": [41766] }
  ]
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `job` | job | yes | The job the gear is equipped on |
| `itemLevel` | integer 1-9999 | no | The average item level, as the Character window shows it |
| `items` | array of [gear items](#gear-item) | yes | Empty slots are left out. Each slot appears at most once. |

#### Gear item

Used by both `gear` and `gearsets`.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `slot` | slot name | yes | See the table below |
| `itemId` | item id | yes | |
| `hq` | boolean | no | Default `false` |
| `materia` | array of item ids, up to 5 | no | The **item** ids of the melded materia, in meld order (for example *Quickarm Materia XII*). The game stores each meld as a materia type and a grade, so turn it into an item id through the `Materia` sheet: `Materia.GetRow(type).Item[grade]`. |

**Slot names** and where they are in the game's `InventoryType.EquippedItems` container:

| Slot | Container index | | Slot | Container index |
| --- | --- | --- | --- | --- |
| `mainHand` | 0 | | `earrings` | 8 |
| `offHand` | 1 | | `necklace` | 9 |
| `head` | 2 | | `bracelets` | 10 |
| `body` | 3 | | `ring1` | 11 (right ring) |
| `hands` | 4 | | `ring2` | 12 (left ring) |
| `legs` | 6 | | `soulCrystal` | 13 |
| `feet` | 7 | | | |

Index 5 is the old waist slot, which is always empty: skip it.

### `gearsets`

The gearsets saved in the game's Gear Set list.

```json
"gearsets": {
  "sets": [
    { "index": 0, "name": "WHM BiS", "job": "WHM", "itemLevel": 765, "items": [ { "slot": "head", "itemId": 49582 } ] }
  ]
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `sets` | array, up to 100 | yes | Send them all every time: this snapshot replaces the whole list |
| `sets[].index` | integer 0-99 | yes | The gearset's number, 0-based (the game shows it 1-based) |
| `sets[].name` | string, up to 50 | yes | |
| `sets[].job` | job | yes | |
| `sets[].itemLevel` | integer 1-9999 | no | |
| `sets[].items` | array of [gear items](#gear-item) | yes | |

Source: `RaptureGearsetModule.Instance()`, the entries whose `Flags` include `Exists`.

### `inventory`

How many of each item the character holds.

```json
"inventory": {
  "items": [
    { "itemId": 1,     "count": 5000000 },
    { "itemId": 28,    "count": 1230 },
    { "itemId": 47,    "count": 1200 },
    { "itemId": 46036, "count": 3 }
  ]
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `items` | array, up to 5,000 | yes | Replaces the whole list each time, so an item left out counts as not held |
| `items[].itemId` | item id | yes | |
| `items[].count` | integer 0-999,999,999 | yes | NQ plus HQ. If the same `itemId` appears more than once, the counts are added together, so you can send one entry per bag. |

You don't have to send everything. The app cares about these:

- **Currencies**: gil (`1`), tomestones (Poetics `28` and the current ones), MGP (`29`), seals, Allied and Centurio
  Seals, Sacks of Nuts. These live in the currency container: use `InventoryManager.Instance()->GetTomestoneCount(id)`,
  `GetGil()`, or `GetInventoryItemCount(id)` for the rest.
- **BiS materials**: raid floor books, twine, glaze, solvent, coffers.
- **Gear**: every piece of gear held, armoury chest included. The gear sets mark a slot Acquired when its item turns up
  here, in `gear` or in a `gearsets` set.
- **Weapon materials**: relic stage items and ultimate totems.

Sum the inventory, armoury chest, saddlebags (if loaded) and currency for each item. For example:
`GetInventoryItemCount(id, false) + GetInventoryItemCount(id, true)`.

### `weekly`

This week's progress. **Every part is optional**: send only what you can read. Whatever you send replaces the
previous weekly snapshot as a whole, so send all the parts you know each time.

```json
"weekly": {
  "tomestones":       { "itemId": 48, "earned": 250, "cap": 450 },
  "wondrousTails":    { "stickers": 7, "secondChancePoints": 2 },
  "customDeliveries": { "allowancesLeft": 4 },
  "activities":       { "savage": 5, "fauxHollows": 1, "carnivale": 7 }
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `tomestones.itemId` | item id, optional | The capped tomestone this week's count is for |
| `tomestones.earned` | integer 0-10,000 | Earned this week. `InventoryManager.GetWeeklyAcquiredTomestoneCount()` |
| `tomestones.cap` | integer 0-10,000 | The week's limit (450, or 900 while it's doubled). `InventoryManager.GetLimitedTomestoneWeeklyLimit()` |
| `wondrousTails.stickers` | integer 0-16 | Stickers placed. `PlayerState.Instance()->WeeklyBingoNumPlacedStickers` |
| `wondrousTails.secondChancePoints` | integer 0-9 | `PlayerState.Instance()->WeeklyBingoNumSecondChancePoints` |
| `customDeliveries.allowancesLeft` | integer 0-12 | `SatisfactionSupplyManager.Instance()->GetRemainingAllowances()` |
| `activities` | object: activity id → integer | The Weekly page's checklist, using the numbers it saves itself (see below). At most 50 entries. |

**`activities`** uses the ids in
[`src/constants/weeklyActivities.ts`](fflogs-compare/src/constants/weeklyActivities.ts). For an activity with
*parts*, the value is a bitmask: bit 0 is the first part, bit 1 the second, and so on. For one with a *count*, it's how
many times it was done. For a plain checkbox, it's `1` for done.

| Id | Value |
| --- | --- |
| `savage` | Bitmask of floors cleared: bit 0 = M9S ... bit 3 = M12S |
| `normalRaid` | Bitmask, bit 0 = M9 ... bit 3 = M12 |
| `alliance` | Bitmask, bit 0 = the current alliance raid |
| `fauxHollows` | Count, 0-2 |
| `tomestones` | `1` when the cap is reached |
| `eliteMarks` | Bitmask of Hunt Boards: bit 0 = ARR (Grand Company), 1 = HW, 2 = SB, 3 = ShB, 4 = EW, 5 = DT |
| `carnivale` | Bitmask: bit 0 = Novice, 1 = Moderate, 2 = Advanced |
| `wondrousTails` | `1` when turned in |
| `challengeLog` | `1` when done |
| `customDeliveries` | Count, 0-12 |
| `domanEnclave` | `1` when done |
| `islandSanctuary` | `1` when done |
| `fashionReport` | `1` when done |
| `jumboCactpot` | Count, 0-3 |

The weekly reset is Tuesday 08:00 UTC. A snapshot sent before the reset still describes the old week, so send a fresh
one after it.

## Events

An event is something that happened. Events are **appended**, not replaced, and the newest 1,000 per account are kept.

```jsonc
"events": [
  {
    "type": "dutyCompleted",      // required: the event type
    "id": "3f2b6c1e-...",         // optional but recommended: your own unique id, up to 64 characters
    "occurredAt": 1761400000000,  // optional: ms; defaults to the request's sentAt (or now)
    "data": { /* depends on the type */ }
  }
]
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | string | yes | `dutyCompleted` or `loot` |
| `id` | string, up to 64 | no | An event whose `id` is already stored is skipped. Give every event a GUID and you can safely resend a request that timed out. |
| `occurredAt` | integer (ms) | no | Up to 30 days back and 5 minutes ahead, so a queue filled while offline can be sent later |
| `data` | object | yes | See below |

### `dutyCompleted`

A duty was cleared.

```json
{ "type": "dutyCompleted", "id": "...", "data": { "territoryId": 1257, "contentId": 1010, "name": "AAC Heavyweight M1 (Savage)", "durationMs": 480000 } }
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `territoryId` | integer 1-65,535 | yes | `IClientState.TerritoryType` |
| `contentId` | integer 1-65,535 | no | The `ContentFinderCondition` row. `GameMain.Instance()->CurrentContentFinderConditionId` |
| `name` | string, up to 100 | yes | The duty's name |
| `durationMs` | integer, up to 24 h | no | From `IDutyState.DutyStarted` to `DutyCompleted` |

Dalamud: `IDutyState.DutyCompleted`.

### `loot`

An item was obtained.

```json
{ "type": "loot", "id": "...", "data": { "itemId": 49590, "count": 1, "hq": false, "dutyName": "AAC Heavyweight M1 (Savage)" } }
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `itemId` | item id | yes | |
| `count` | integer, at least 1 | no | Default `1` |
| `hq` | boolean | no | Default `false` |
| `dutyName` | string, up to 100 | no | Where it dropped, if it came from a duty |

There's no single game event for this. Plugins usually read the "You obtain ..." system messages
(`IChatGui.ChatMessage`) or compare the inventory before and after.

## Responses and errors

| Status | When | Body |
| --- | --- | --- |
| `200` | Stored | `{"stored": {"snapshots": ["character", "gear", ...], "events": 2, "duplicateEvents": 0}}` |
| `400` | The body isn't JSON, or a field is wrong | `{"error": "snapshots.gear.items[0].slot: expected one of mainHand, offHand, ..."}` |
| `401` | No token, a wrong one, or a revoked one | `{"error": "Missing, invalid or revoked plugin token"}` |
| `403` | Another account has claimed the character through the Lodestone (`character.name` on `character.world`) | `{"error": "Alka Zolka (Twintania) is claimed by another account"}` |
| `413` | The body is over 1 MB | |
| `5xx` | Server trouble | Retry later |

In a `200` answer:

- `stored.snapshots` lists only the snapshots that were actually written. A snapshot older than the stored one is
  left out.
- `stored.events` is how many events were new.
- `stored.duplicateEvents` is how many were skipped because their `id` was already stored.

The `400` message always names the field (`events[3].data.hq: expected true or false`). Log it: it means the plugin
is sending something this page says it shouldn't. **Don't retry a 400, 401 or 403**: the same request will fail again.
A `403` lasts until the character's claim is removed or moved to this token's account (Profile → Characters).
Retry other failures with backoff, and keep the same event ids.

## Limits

| What | Limit |
| --- | --- |
| Body size | 1 MB |
| Events per request | 200 |
| Events kept per account | 1,000 newest |
| Tokens per account | 10 |
| Inventory entries | 5,000 |
| Gearsets | 100 |
| Jobs in `levels` | 50 |
| Activities in `weekly.activities` | 50 |
| Item ids | 1-999,999 |
| Counts | 0-999,999,999 |

## When to send

- **On login** (`IClientState.Login`, once `LocalPlayer` isn't null): `jobs`, `gear`, `gearsets`, `inventory`,
  `weekly`.
- **On a change**, debounced by a few seconds:
  - `gear` and `jobs` on a job or gear change
  - `inventory` on `IGameInventory.InventoryChanged`
  - `gearsets` after one is saved
- **Events** as they happen. Queue them and send them in batches every few seconds.
- **No faster than about once every 5 seconds** overall. Snapshots replace each other, so if several are waiting,
  send only the latest of each.
- **Off the game thread.** Read game memory on the framework thread (`IFramework.Update` or `RunOnFrameworkThread`),
  then send the HTTP request from a background task. Never block the game on the network.
- **When offline**, keep the event queue, and send it when the server is back. Events may be up to 30 days old.

## C# example

A minimal sender for a Dalamud plugin. Build the payload on the framework thread, then call `SendAsync` without
awaiting it there.

```csharp
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

public sealed class CompanionClient : IDisposable
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(15) };

    public CompanionClient(string server, string token)
    {
        http.BaseAddress = new Uri(server.TrimEnd('/') + "/api/plugin/");
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }

    // For a "Test connection" button: the account name, or null if the token is rejected
    public async Task<string?> PingAsync()
    {
        var res = await http.GetAsync("ping");
        if (!res.IsSuccessStatusCode) return null;
        var body = await res.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("username").GetString();
    }

    // payload: { character, sentAt, snapshots, events }, see PLUGIN_API.md
    public async Task<bool> SendAsync(object payload)
    {
        try
        {
            var res = await http.PostAsJsonAsync("ingest", payload, Json);
            if (res.IsSuccessStatusCode) return true;
            // 400 / 401 / 403 won't get better on retry: log and drop
            Plugin.Log.Warning($"Companion ingest {(int)res.StatusCode}: {await res.Content.ReadAsStringAsync()}");
            return (int)res.StatusCode is 400 or 401 or 403;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            return false; // offline or timed out: keep the queue and retry later
        }
    }

    public void Dispose() => http.Dispose();
}
```

Building a request (on the framework thread):

```csharp
var player = ClientState.LocalPlayer!;
var payload = new
{
    character = new
    {
        contentId = ClientState.LocalContentId.ToString(),
        name = player.Name.TextValue,
        world = player.HomeWorld.Value.Name.ExtractText(),
        dataCenter = player.HomeWorld.Value.DataCenter.Value.Name.ExtractText(),
    },
    sentAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
    snapshots = new
    {
        jobs = new { current = player.ClassJob.Value.Abbreviation.ExtractText(), levels = ReadJobLevels() },
    },
    events = pendingEvents.ToArray(), // each: new { type = "loot", id = Guid.NewGuid().ToString(), occurredAt, data = new { itemId, count, hq } }
};
_ = Task.Run(() => client.SendAsync(payload));
```

Check the property names against your Dalamud API level. They've changed between versions (for example, `Value` on
sheet row references).

## Reading the data back

For the app's own pages. These routes use the logged-in session, not a token.

| Route | What it does |
| --- | --- |
| `GET /api/plugin/data` | Everything received: `{ characters: [{ contentId, snapshots: { <kind>: { data, capturedAt, receivedAt } } }], events: [{ type, characterId, occurredAt, data }] }`. Characters come most recently heard from first; events newest first. Typed as `PluginData`. |
| `DELETE /api/plugin/data` | Forgets everything received. Tokens stay. |
| `GET /api/plugin/tokens` | The account's tokens, without the secrets |
| `POST /api/plugin/tokens` | Body `{ "name": "Desktop" }`. Makes a token; the answer is the only time it's shown. |
| `DELETE /api/plugin/tokens/:id` | Revokes one |

The app's pages use it through [`src/stores/pluginStore.ts`](fflogs-compare/src/stores/pluginStore.ts), for the
character heard from most recently. Each new snapshot is copied in once; whatever the user changes by hand after that
stays until the next snapshot. A value that came from the plugin carries a cyan plug mark (`PluginMark.vue`), with the
character and the time it was read in its tooltip, until it's changed by hand. With **Settings → Game plugin marks → Show what the plugin
can track** on, everything it could fill in but hasn't gets a gray plug ("The game plugin can track this").

| Data | Goes to |
| --- | --- |
| `inventory` | The stock card: tomestones held (the item in `weekly.tomestones.itemId`, else the current one), raid books, twine, glaze, coffers. Item ids are in `constants/tomeCosts.ts`, `raidFloors.ts` and `coffers.ts`: update them each tier. |
| `inventory`, `gear`, `gearsets` | The gear sets: a slot whose item the character has is marked Acquired (linked jobs follow) and shows the plug. When both rings are after the same ring, only the first counts. |
| `weekly.tomestones.earned` | Tomestones earned this week (stock card and the Weekly page) |
| `weekly.activities`, `weekly.customDeliveries` | The Weekly checklist (Custom Deliveries: 12 minus the allowances left) |
| `weekly.wondrousTails` | Shown on the Wondrous Tails card |

A weekly snapshot from before the last reset is ignored. `jobs` and the events aren't used yet.

## Adding a new kind

1. Add its type to `PluginSnapshots` or `PluginEvents` in [`src/types/plugin.ts`](fflogs-compare/src/types/plugin.ts).
2. Add a validator for it to `SNAPSHOTS` or `EVENTS` in [`server/plugin.ts`](fflogs-compare/server/plugin.ts). It must
   return a clean copy of the data, not the input itself, so no unchecked fields get stored. TypeScript will complain
   until it exists.
3. Document it on this page.

No migration is needed: snapshots and events are stored as JSON, keyed by kind or type.
