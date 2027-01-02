import { defineStore } from 'pinia'
import { ref } from 'vue'
import { NotVisibleError } from '@/api/fflogs'
import { cacheEra, readCache, removeFromCache, removeReports, writeCache, type Kept } from '@/api/fflogsCache'
import { characterArgs, characterKey, characterLabel, fflogsToken, type FFLogsCharacter } from '@/api/fflogsCharacter'
import * as ql from '@/api/useQuery'
import {
  activeTime,
  deathTimes,
  fightsWith,
  gearRates,
  isUploader,
  parseCasts,
  parseHits,
  phaseRanges,
  totalGraph,
  type CastEvent,
  type CombatantInfo,
} from '@/stores/fflogsUtils'
import { EMBOLDEN_HITS, EMBOLDEN_PARTY, emboldenBoost, type EmboldenBoost } from '@/stores/redMage'
import type {
  Cast,
  CharacterRankings,
  DamageLog,
  EncounterPhases,
  EncounterZone,
  Fight,
  FoundReport,
  GraphData,
  OpponentFilters,
  Parse,
  PhaseData,
  PhaseRange,
  PlayerDetails,
  PlayerFight,
  RateLimitData,
  RecentReport,
  RecentReports,
  RedMageLog,
  ReportEvent,
  ReportMeta,
  ReportPlayersDetails,
  ReportPlayersRoles,
  TableData,
  TopPlayerDto,
  WholeReport,
} from '@/types/fflogs'

const TOP_PLAYERS = 5
const LOGS_AT_ONCE = 10

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// How long an answer is used before FF Logs is asked again. Rankings and percentiles change with everyone's kills.
const PARSES_AGE = 10 * MINUTE
const RANKINGS_AGE = HOUR
const ZONES_AGE = DAY
// A pull that's over doesn't change, but its log can be deleted or made private
const FIGHT_AGE = 7 * DAY
// A pull that ended this recently may still be uploading
const SETTLED_AFTER = 10 * MINUTE

// error: why it couldn't be updated, when it's older than it should be
export type Answer<T> = Kept<T> & { error?: string }

type ReportList = { logs: { code: string; mark: string }[]; capped: boolean; shown: number }
type KeptLog = { mark: string; report: RecentReport }
const listKey = (character: FFLogsCharacter) => `logs:${characterKey(character)}`
const logKey = (character: FFLogsCharacter, code: string) => `log:${characterKey(character)}:${code}`

// Every fetch here throws on failure: the component that asked shows the error next to what it was loading
export const useFFLogsStore = defineStore('fflogs', () => {
  // FFLogs rate limit state — useful for showing the user how many API points remain
  const quota = ref<RateLimitData | null>(null)

  // The player picked from the user's report, whom the others are compared with
  const selectedPlayer = ref<PlayerFight>()
  const selectedPlayerLoading = ref(false)
  const selectedPlayerError = ref<string>()
  let selection = 0

  // Runs a query that also asks for rateLimitData, and keeps that
  async function tracked<T extends { rateLimitData: RateLimitData }>(run: (token: string) => Promise<T>): Promise<T> {
    const data = await run(await fflogsToken())
    quota.value = data.rateLimitData
    return data
  }

  // The same thing asked for twice at the same time is one request
  const running = new Map<string, Promise<unknown>>()
  function once<T>(key: string, run: () => Promise<T>): Promise<T> {
    const current = (running.get(key) as Promise<T> | undefined) ?? run().finally(() => running.delete(key))
    running.set(key, current)
    return current
  }

  // What's kept under a key while it's at most maxAge old, or else FF Logs' answer. When that fails, what's kept however old
  // it is, unless FF Logs says it can't be seen any more. code: the report it's from. keep: whether to keep the answer.
  async function kept<T>(
    key: string,
    maxAge: number,
    ask: () => Promise<T>,
    { code, keep = () => true }: { code?: string; keep?: (value: T) => boolean } = {},
  ): Promise<Answer<T>> {
    const [stored] = await readCache<T>([key])
    if (stored && Date.now() - stored.at < maxAge) return stored
    try {
      return await once(key, async () => {
        const since = cacheEra()
        const value = await ask()
        if (keep(value)) await writeCache([{ key, code, value }], since)
        return { value, at: Date.now() }
      })
    } catch (e) {
      if (e instanceof NotVisibleError) await removeFromCache([key])
      else if (stored) return { ...stored, error: errorMessage(e) }
      throw e
    }
  }

  // Something from one fight of a report, by what was asked
  async function ofFight<T, V extends { code: string }>(name: string, variables: V, ask: (variables: V) => Promise<T>): Promise<T> {
    const { value } = await kept(`${name}:${JSON.stringify(variables)}`, FIGHT_AGE, () => ask(variables), { code: variables.code })
    return value
  }

  // Title, times and all fights of a report. Always asked for: it's cheap, a live log grows, and it tells whether what's kept
  // from the report still holds. error: it's what was kept, as FF Logs couldn't be reached.
  async function fetchReport(code: string): Promise<ReportMeta & { error?: string }> {
    const key = `report:${code}`
    const [before] = await readCache<ReportMeta>([key])
    try {
      const { value, error } = await kept(
        key,
        0,
        async () => {
          const { report } = (await tracked((token) => ql.fetchReportMeta(token, { code, fightIDs: [] }))).reportData
          // Exported again: any of its fights can be different
          if (before && before.value.revision !== report.revision) await removeReports([code])
          return report
        },
        { code },
      )
      return { ...value, error }
    } catch (e) {
      if (e instanceof NotVisibleError) await removeReports([code])
      throw e
    }
  }

  // A report with every boss pull in it, how far each got and who was in it. Always asked for, as a live log grows.
  const fetchWholeReport = (code: string): Promise<Answer<WholeReport>> =>
    kept(
      `whole:${code}`,
      0,
      async () => {
        const ask = async () => {
          const report = (await tracked((token) => ql.fetchLoggedReports(token, [code]))).reportData.r0
          if (!report) throw new NotVisibleError("That report doesn't exist or is private")
          return report
        }
        const first = await ask()
        // FF Logs can leave out the fights of a report it hasn't loaded recently
        const report = first.fights?.length ? first : await ask()
        return { ...report, fights: report.fights ?? [], own: false }
      },
      { code },
    )

  // One fight of a report and who was in it
  async function fetchFight(code: string, fightID: number): Promise<{ fight: Fight; phaseNames: EncounterPhases[] } & ReportPlayersRoles> {
    const { value } = await kept(
      `fight:${code}:${fightID}`,
      FIGHT_AGE,
      async () => (await tracked((token) => ql.fetchPlayerDetails(token, { code, fightIDs: [fightID] }))).reportData.report,
      {
        code,
        keep: ({ startTime, fights: [found], playerDetails: players }) =>
          !!found &&
          startTime + found.endTime < Date.now() - SETTLED_AFTER &&
          Object.keys((players as ReportPlayersDetails).data.playerDetails).length > 0,
      },
    )
    const { fights, phases, playerDetails } = value
    const fight = fights[0]
    if (!fight) throw new Error(`The report has no fight ${fightID}`)
    const roles = (playerDetails as ReportPlayersDetails).data.playerDetails as Partial<ReportPlayersRoles>
    return { fight, phaseNames: phases, tanks: roles.tanks ?? [], healers: roles.healers ?? [], dps: roles.dps ?? [] }
  }

  // One player's damage by ability, over the whole fight or one phase of it
  async function fetchPlayerTable(
    code: string,
    fight: Fight,
    playerID: number,
    range: Pick<PhaseRange, 'startTime' | 'endTime'> = fight,
  ): Promise<TableData> {
    const { startTime, endTime } = range
    const data = await ofFight('table', { code, fightIDs: [fight.id], startTime, endTime, sourceID: playerID }, (v) =>
      tracked((token) => ql.fetchReportPlayerSummary(token, v)),
    )
    return (data.reportData.report.table as { data: TableData }).data
  }

  async function fetchPlayerGraph(code: string, fight: Fight, playerID: number, range: PhaseRange): Promise<GraphData> {
    const { startTime, endTime } = range
    const data = await ofFight('graph', { code, fightIDs: [fight.id], startTime, endTime, sourceID: playerID }, (v) =>
      tracked((token) => ql.fetchPlayerGraph(token, v)),
    )
    return (data.reportData.report.graph as { data: GraphData }).data
  }

  async function fetchCasts(code: string, fight: Fight, playerID: number): Promise<Pick<PlayerFight, 'casts' | 'rates'>> {
    const { startTime, endTime } = fight
    const data = await ofFight('casts', { code, fightIDs: [fight.id], startTime, endTime, sourceID: playerID }, (v) =>
      tracked((token) => ql.fetchPlayerCasts(token, v)),
    )
    const { casts, combatantInfo } = data.reportData.report
    return { casts: parseCasts(casts.data as CastEvent[]), rates: gearRates((combatantInfo.data as CombatantInfo[])[0]) }
  }

  async function fetchRedMage(code: string, fight: Fight, playerID: number): Promise<RedMageLog> {
    const { startTime, endTime } = fight
    const data = await ofFight('redMage', { code, fightIDs: [fight.id], startTime, endTime, playerID }, (v) =>
      tracked((token) => ql.fetchRedMage(token, v)),
    )
    const { procs, deaths } = data.reportData.report
    const own = (deaths.data as { timestamp: number; targetID: number }[]).filter((d) => d.targetID === playerID)
    return { procs: procs.data as RedMageLog['procs'], deaths: own.map((d) => d.timestamp) }
  }

  // When everyone in a fight died and got up. Without it the comparison still works, so it's undefined when it can't be loaded.
  async function fetchDeaths(code: string, { id, startTime, endTime }: Fight) {
    try {
      const data = await ofFight('deaths', { code, fightIDs: [id], startTime, endTime }, (v) => tracked((token) => ql.fetchDeaths(token, v)))
      const { deaths, raised } = data.reportData.report
      const times = (events: unknown, type: string, playerID: number) =>
        (events as { type: string; timestamp: number; targetID: number }[])
          .filter((e) => e.type === type && e.targetID === playerID)
          .map((e) => e.timestamp)
      return (playerID: number, casts: Cast[]) =>
        deathTimes(times(deaths.data, 'death', playerID), times(raised.data, 'applybuff', playerID), casts, endTime)
    } catch {
      return undefined
    }
  }

  // Every hit of a player's fight
  async function fetchHits({ source, ranges }: PlayerFight): Promise<DamageLog> {
    const { code, fightID, playerID } = source
    const variables = { code, fightIDs: [fightID], startTime: ranges[0]!.startTime, endTime: ranges.at(-1)!.endTime, sourceID: playerID }
    return ofFight('hits', variables, async (v) => {
      const log: DamageLog = { start: 0, hits: [] }
      let startTime: number | null = v.startTime
      while (startTime !== null) {
        const from: number = startTime
        const { report } = (await tracked((token) => ql.fetchHits(token, { ...v, startTime: from }))).reportData
        // The level is only at the fight's start
        if (from === v.startTime) {
          log.start = report.startTime + from
          log.region = (report.region as typeof report.region | null)?.compactName
          log.level = (report.combatantInfo.data as CombatantInfo[])[0]?.level
        }
        log.hits.push(...parseHits(report.hits.data as ReportEvent[], playerID))
        startTime = report.hits.nextPageTimestamp as number | null
      }
      return log
    })
  }

  // What one Embolden of a Red Mage added
  async function fetchEmbolden(player: PlayerFight, embolden: Cast): Promise<EmboldenBoost> {
    const { source, ranges } = player
    const { code, fightID, playerID } = source
    const until = (ms: number) => Math.min(embolden.start + ms, ranges.at(-1)!.endTime)
    const variables = { startTime: embolden.start, hitsEndTime: until(EMBOLDEN_HITS), endTime: until(EMBOLDEN_PARTY) }
    const data = await ofFight('embolden', { code, fightIDs: [fightID], sourceID: playerID, ...variables }, (v) =>
      tracked((token) => ql.fetchEmbolden(token, v)),
    )
    const { hits, table } = data.reportData.report
    return emboldenBoost(player, hits.data as ReportEvent[], (table as { data: TableData }).data)
  }

  async function fetchPlayerFight(
    code: string,
    fight: Fight,
    phaseNames: EncounterPhases[],
    player: { id: number; name: string; type: string },
  ): Promise<PlayerFight> {
    const ranges = phaseRanges(fight, phaseNames)
    const [casts, deathsOf, redMage, ...phases] = await Promise.all([
      fetchCasts(code, fight, player.id),
      fetchDeaths(code, fight),
      player.type === 'RedMage' ? fetchRedMage(code, fight, player.id) : undefined,
      ...ranges.map(async (range): Promise<[number, PhaseData]> => {
        const [table, graph] = await Promise.all([fetchPlayerTable(code, fight, player.id, range), fetchPlayerGraph(code, fight, player.id, range)])
        return [range.id, { entries: table.entries ?? [], activeTime: activeTime(table), graph: totalGraph(graph) }]
      }),
    ])
    const source = { code, fightID: fight.id, playerID: player.id }
    const deaths = deathsOf?.(player.id, casts.casts)
    return { name: player.name, job: player.type, source, ranges, phases: Object.fromEntries(phases), redMage, deaths, ...casts }
  }

  async function selectPlayer(code: string, fight: Fight, player?: PlayerDetails) {
    const current = ++selection
    selectedPlayer.value = undefined
    selectedPlayerError.value = undefined
    selectedPlayerLoading.value = !!player
    if (!player) return
    try {
      const loaded = await fetchPlayerFight(code, fight, [], player)
      // Another player was picked while this one loaded
      if (current === selection) selectedPlayer.value = loaded
    } catch (e) {
      if (current === selection) selectedPlayerError.value = errorMessage(e)
    } finally {
      if (current === selection) selectedPlayerLoading.value = false
    }
  }

  // The best ranked players of a job on a fight, at that fight's difficulty (FF Logs ranks the highest one by default),
  // and the patches that can be filtered by
  async function fetchTopPlayers(
    job: string,
    fight: Fight,
    { region, patch, time }: OpponentFilters = {},
    maxAge = RANKINGS_AGE,
  ): Promise<Answer<{ players: TopPlayerDto[]; patches: { id: number; name: string }[] }>> {
    if (!fight.encounterID) throw new Error("This fight isn't ranked on FF Logs, so there's nobody to compare with")
    const seconds = (fight.endTime - fight.startTime) / 1000
    const variables = {
      specName: job,
      encounterID: fight.encounterID,
      difficulty: fight.difficulty,
      serverRegion: region ?? null,
      partition: patch ?? null,
      filter: time ? `duration.${Math.max(0, Math.floor(seconds - time))}.${Math.ceil(seconds + time)}` : null,
    }
    return kept(`rankings:${JSON.stringify(variables)}`, maxAge, async () => {
      // Codegen's maybeValue: 'T' types every variable as required
      const data = await tracked((token) => ql.fetchTopPlayers(token, variables as Parameters<typeof ql.fetchTopPlayers>[1]))
      const { characterRankings, zone } = data.worldData.encounter
      const rankings = characterRankings as CharacterRankings
      if (rankings.error) throw new Error(`FF Logs: ${rankings.error}`)

      const players = (rankings.rankings ?? []).slice(0, TOP_PLAYERS).map(({ name, spec, server, amount, report }) => ({
        name,
        spec,
        server: server?.name,
        amount,
        report,
      }))
      // A patch is listed once for the global servers, then again for the Chinese and Korean ones. Newest first.
      const patches = (zone.partitions ?? [])
        .filter((p, i, all) => all.findIndex((other) => other.compactName === p.compactName) === i)
        .map((p) => ({ id: p.id, name: p.compactName }))
        .reverse()
      return { players, patches }
    })
  }

  // What's kept of a character's newest reports, without asking FF Logs
  async function keptRecentReports(character: FFLogsCharacter): Promise<RecentReports | undefined> {
    const [list] = await readCache<ReportList>([listKey(character)])
    if (!list) return undefined
    const { logs, capped, shown } = list.value
    const found = await readCache<KeptLog>(logs.slice(0, shown).map(({ code }) => logKey(character, code)))
    // Without gaps: up to the first that isn't kept any more. Then it counts as old, so it's completed right away.
    const missing = found.findIndex((log) => !log)
    const reports = (missing < 0 ? found : found.slice(0, missing)).map((log) => log!.value.report)
    if (!reports.length && logs.length) return undefined
    return { reports, listed: logs.length, capped, at: missing < 0 ? list.at : 0 }
  }

  // A character's newest reports, at most count, each with only the boss fights they were in. Asks for the list of them, and
  // for what's in those that are new or have changed. Those gone from the list (deleted, made private) are dropped.
  // Throws when FF Logs doesn't know or show the character.
  const fetchRecentReports = (character: FFLogsCharacter, count: number): Promise<RecentReports> =>
    once(`${listKey(character)}:${count}`, async () => {
      const since = cacheEra()
      const [before] = await readCache<ReportList>([listKey(character)])
      const data = await tracked((token) =>
        ql.fetchCharacterRecentReports(token, characterArgs(character) as unknown as Parameters<typeof ql.fetchCharacterRecentReports>[1]),
      )
      const at = Date.now()
      let found: (typeof data)['characterData']['character']
      try {
        found = visible(character, data.characterData.character)
      } catch (e) {
        const known = before?.value.logs ?? []
        await removeFromCache([listKey(character), ...known.map(({ code }) => logKey(character, code))])
        throw e
      }

      const who = { name: found.name, server: found.server?.name }
      // A report uploaded between the two pages can be on both
      const listed = new Map([...(found.newest?.data ?? []), ...(found.older?.data ?? [])].map((r) => [r.code, r]))
      const logs = [...listed.values()].map(({ code, revision, segments, endTime }) => ({
        code,
        mark: [revision, segments, endTime, who.name, who.server].join('|'),
      }))
      const wanted = logs.slice(0, count)
      const reports = new Map<string, RecentReport>()
      // FF Logs can leave out the fights of a report it hasn't loaded recently: one without any is only believed the second time
      const emptyMark = (mark: string) => `${mark}|empty`
      const doubted = new Set<string>()
      const stored = await readCache<KeptLog>(wanted.map(({ code }) => logKey(character, code)))
      stored.forEach((log, i) => {
        if (log?.value.mark === wanted[i]!.mark) reports.set(wanted[i]!.code, log.value.report)
        else if (log?.value.mark === emptyMark(wanted[i]!.mark)) doubted.add(wanted[i]!.code)
      })

      const changed = wanted.filter(({ code }) => !reports.has(code))
      const parts = Array.from({ length: Math.ceil(changed.length / LOGS_AT_ONCE) }, (_, i) =>
        changed.slice(i * LOGS_AT_ONCE, (i + 1) * LOGS_AT_ONCE),
      )
      const gone = new Set<string>()
      await Promise.all(
        parts.map(async (part) => {
          const { reportData } = await tracked((token) =>
            ql.fetchLoggedReports(
              token,
              part.map(({ code }) => code),
            ),
          )
          const loaded = part.flatMap(({ code, mark }, i) => {
            const report = reportData[`r${i}`]
            if (report) return [{ mark: report.fights?.length || doubted.has(code) ? mark : emptyMark(mark), report: ownPart(report, who) }]
            gone.add(code)
            return []
          })
          for (const { report } of loaded) reports.set(report.code, report)
          // Each part on its own, so if another fails, trying again needs only that one
          await writeCache(
            loaded.map((value) => ({ key: logKey(character, value.report.code), code: value.report.code, value })),
            since,
          )
        }),
      )

      const left = logs.filter(({ code }) => !gone.has(code))
      const capped = (found.newest?.total ?? 0) > listed.size
      await removeReports([...gone, ...(before?.value.logs ?? []).map(({ code }) => code).filter((code) => !listed.has(code))])
      await writeCache([{ key: listKey(character), value: { logs: left, capped, shown: count } satisfies ReportList }], since)
      return { reports: wanted.flatMap(({ code }) => reports.get(code) ?? []), listed: left.length, capped, at }
    })

  // A character's ranked kills of a boss at one difficulty, on every job and patch, oldest first
  function fetchParses(character: FFLogsCharacter, encounterID: number, difficulty: number, maxAge = PARSES_AGE): Promise<Answer<Parse[]>> {
    return kept(`parses:${characterKey(character)}:${encounterID}.${difficulty}`, maxAge, async () => {
      const variables = { ...characterArgs(character), encounterID, difficulty } as unknown as Parameters<typeof ql.fetchCharacterParses>[1]
      const data = await tracked((token) => ql.fetchCharacterParses(token, variables))
      const rankings = visible(character, data.characterData.character).encounterRankings as { ranks?: Parse[]; error?: string } | null
      if (rankings?.error) throw new Error(`FF Logs: ${rankings.error}`)
      return [...(rankings?.ranks ?? [])].sort((a, b) => a.startTime - b.startTime)
    })
  }

  // The bosses of every expansion by zone, the current expansion first
  async function fetchExpansionZones(): Promise<EncounterZone[][]> {
    const { value } = await kept('expansions', ZONES_AGE, async () => {
      const data = await tracked(ql.fetchEncounters)
      return data.worldData.expansions.map(({ zones }) => zones.filter((zone) => zone.encounters.length))
    })
    return value
  }

  // Those of the current expansion
  const fetchEncounterZones = async (): Promise<EncounterZone[]> => (await fetchExpansionZones())[0] ?? []

  // FFLogs paginates events via nextPageTimestamp, null on the last page — this loops until all pages are collected.
  async function fetchAllEvents(code: string, fight: Fight): Promise<ReportEvent[]> {
    const token = await fflogsToken()
    const allEvents: ReportEvent[] = []
    let startTime: number | null = fight.startTime
    while (startTime !== null) {
      const data = await ql.fetchReportFightEvents(token, { code, fightIDs: [fight.id], startTime, endTime: fight.endTime })
      const { data: events, nextPageTimestamp } = data.reportData.report.events
      allEvents.push(...(events as ReportEvent[]))
      startTime = nextPageTimestamp as number | null
    }
    return allEvents
  }

  return {
    quota,
    selectedPlayer,
    selectedPlayerLoading,
    selectedPlayerError,
    fetchReport,
    fetchWholeReport,
    fetchFight,
    fetchPlayerTable,
    fetchPlayerFight,
    fetchHits,
    fetchEmbolden,
    selectPlayer,
    fetchTopPlayers,
    keptRecentReports,
    fetchRecentReports,
    fetchParses,
    fetchExpansionZones,
    fetchEncounterZones,
    fetchAllEvents,
  }
})

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Unknown error')

function visible<T extends { name: string; hidden: boolean }>(character: FFLogsCharacter, found: T | null): T {
  if (!found) throw new NotVisibleError(`${characterLabel(character)} isn't on FF Logs`)
  if (found.hidden) throw new NotVisibleError(`${found.name} has their logs hidden on FF Logs`)
  return found
}

// A report as one of the character's
function ownPart({ masterData, fights, ...report }: FoundReport, who: { name: string; server?: string }): RecentReport {
  const all = { ...report, masterData, fights }
  return { ...report, fights: fightsWith(all, who).map(({ friendlyPlayers: _others, ...fight }) => fight), own: isUploader(all, who.name) }
}
