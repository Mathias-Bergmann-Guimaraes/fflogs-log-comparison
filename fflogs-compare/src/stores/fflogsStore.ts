import { defineStore } from 'pinia'
import { ref } from 'vue'
import { characterArgs, characterLabel, fflogsToken, type FFLogsCharacter } from '@/api/fflogsCharacter'
import * as ql from '@/api/useQuery'
import {
  activeTime,
  fightsWith,
  gearRates,
  isUploader,
  parseCasts,
  phaseRanges,
  totalGraph,
  type CastEvent,
  type CombatantInfo,
} from '@/stores/fflogsUtils'
import { EMBOLDEN_HITS, EMBOLDEN_PARTY, emboldenBoost, type EmboldenBoost } from '@/stores/redMage'
import type {
  Cast,
  CharacterRankings,
  EncounterPhases,
  EncounterZone,
  Fight,
  GraphData,
  OpponentFilters,
  Parse,
  PhaseData,
  PhaseRange,
  PlayerDetails,
  PlayerFight,
  RateLimitData,
  RecentReport,
  RedMageLog,
  ReportEvent,
  ReportMeta,
  ReportPlayersDetails,
  ReportPlayersRoles,
  TableData,
  TopPlayerDto,
} from '@/types/fflogs'

const TOP_PLAYERS = 5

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

  // Title, times and all fights of a report
  async function fetchReport(code: string): Promise<ReportMeta> {
    const data = await tracked((token) => ql.fetchReportMeta(token, { code, fightIDs: [] }))
    return data.reportData.report
  }

  // One fight of a report and who was in it
  async function fetchFight(code: string, fightID: number): Promise<{ fight: Fight; phaseNames: EncounterPhases[] } & ReportPlayersRoles> {
    const data = await tracked((token) => ql.fetchPlayerDetails(token, { code, fightIDs: [fightID] }))
    const { fights, phases, playerDetails } = data.reportData.report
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
    const data = await tracked((token) => ql.fetchReportPlayerSummary(token, { code, fightIDs: [fight.id], startTime, endTime, sourceID: playerID }))
    return (data.reportData.report.table as { data: TableData }).data
  }

  async function fetchPlayerGraph(code: string, fight: Fight, playerID: number, range: PhaseRange): Promise<GraphData> {
    const { startTime, endTime } = range
    const data = await tracked((token) => ql.fetchPlayerGraph(token, { code, fightIDs: [fight.id], startTime, endTime, sourceID: playerID }))
    return (data.reportData.report.graph as { data: GraphData }).data
  }

  async function fetchCasts(code: string, fight: Fight, playerID: number): Promise<Pick<PlayerFight, 'casts' | 'rates'>> {
    const { startTime, endTime } = fight
    const data = await tracked((token) => ql.fetchPlayerCasts(token, { code, fightIDs: [fight.id], startTime, endTime, sourceID: playerID }))
    const { casts, combatantInfo } = data.reportData.report
    return { casts: parseCasts(casts.data as CastEvent[]), rates: gearRates((combatantInfo.data as CombatantInfo[])[0]) }
  }

  async function fetchRedMage(code: string, fight: Fight, playerID: number): Promise<RedMageLog> {
    const { startTime, endTime } = fight
    const data = await tracked((token) => ql.fetchRedMage(token, { code, fightIDs: [fight.id], startTime, endTime, playerID }))
    const { procs, deaths } = data.reportData.report
    const own = (deaths.data as { timestamp: number; targetID: number }[]).filter((d) => d.targetID === playerID)
    return { procs: procs.data as RedMageLog['procs'], deaths: own.map((d) => d.timestamp) }
  }

  // What one Embolden of a Red Mage added
  async function fetchEmbolden({ source, casts, ranges }: PlayerFight, embolden: Cast): Promise<EmboldenBoost> {
    const { code, fightID, playerID } = source
    const until = (ms: number) => Math.min(embolden.start + ms, ranges.at(-1)!.endTime)
    const variables = { startTime: embolden.start, hitsEndTime: until(EMBOLDEN_HITS), endTime: until(EMBOLDEN_PARTY) }
    const data = await tracked((token) => ql.fetchEmbolden(token, { code, fightIDs: [fightID], sourceID: playerID, ...variables }))
    const { hits, table } = data.reportData.report
    return emboldenBoost(casts, hits.data as ReportEvent[], (table as { data: TableData }).data)
  }

  async function fetchPlayerFight(
    code: string,
    fight: Fight,
    phaseNames: EncounterPhases[],
    player: { id: number; name: string; type: string },
  ): Promise<PlayerFight> {
    const ranges = phaseRanges(fight, phaseNames)
    const [casts, redMage, ...phases] = await Promise.all([
      fetchCasts(code, fight, player.id),
      player.type === 'RedMage' ? fetchRedMage(code, fight, player.id) : undefined,
      ...ranges.map(async (range): Promise<[number, PhaseData]> => {
        const [table, graph] = await Promise.all([fetchPlayerTable(code, fight, player.id, range), fetchPlayerGraph(code, fight, player.id, range)])
        return [range.id, { entries: table.entries ?? [], activeTime: activeTime(table), graph: totalGraph(graph) }]
      }),
    ])
    const source = { code, fightID: fight.id, playerID: player.id }
    return { name: player.name, source, ranges, phases: Object.fromEntries(phases), redMage, ...casts }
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
  ): Promise<{ players: TopPlayerDto[]; patches: { id: number; name: string }[] }> {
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
  }

  // A page of a character's newest public reports. Throws when FF Logs doesn't know or show the character.
  // The character's newest reports, each with only the boss fights they were in. FF Logs doesn't go past page 5.
  async function fetchRecentReports(character: FFLogsCharacter, page = 1): Promise<{ total: number; reports: RecentReport[] }> {
    const variables = { ...characterArgs(character), page } as unknown as Parameters<typeof ql.fetchCharacterRecentReports>[1]
    const data = await tracked((token) => ql.fetchCharacterRecentReports(token, variables))
    const found = visible(character, data.characterData.character)
    const who = { name: found.name, server: found.server?.name }
    const reports = (found.recentReports?.data ?? []).map((report) => ({
      ...report,
      fights: fightsWith(report, who),
      own: isUploader(report, who.name),
    }))
    return { total: found.recentReports?.total ?? 0, reports }
  }

  // A character's ranked kills of a boss at one difficulty, on every job and patch, oldest first
  async function fetchParses(character: FFLogsCharacter, encounterID: number, difficulty: number): Promise<Parse[]> {
    const variables = { ...characterArgs(character), encounterID, difficulty } as unknown as Parameters<typeof ql.fetchCharacterParses>[1]
    const data = await tracked((token) => ql.fetchCharacterParses(token, variables))
    const rankings = visible(character, data.characterData.character).encounterRankings as { ranks?: Parse[]; error?: string } | null
    if (rankings?.error) throw new Error(`FF Logs: ${rankings.error}`)
    return [...(rankings?.ranks ?? [])].sort((a, b) => a.startTime - b.startTime)
  }

  // The bosses of the current expansion, by zone
  let zones: Promise<EncounterZone[]> | undefined
  function fetchEncounterZones(): Promise<EncounterZone[]> {
    zones ??= tracked(ql.fetchEncounters)
      .then((data) => data.worldData.expansions[0]?.zones.filter((zone) => zone.encounters.length) ?? [])
      .catch((err) => {
        zones = undefined
        throw err
      })
    return zones
  }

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
    fetchFight,
    fetchPlayerTable,
    fetchPlayerFight,
    fetchEmbolden,
    selectPlayer,
    fetchTopPlayers,
    fetchRecentReports,
    fetchParses,
    fetchEncounterZones,
    fetchAllEvents,
  }
})

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Unknown error')

function visible<T extends { name: string; hidden: boolean }>(character: FFLogsCharacter, found: T | null): T {
  if (!found) throw new Error(`${characterLabel(character)} isn't on FF Logs`)
  if (found.hidden) throw new Error(`${found.name} has their logs hidden on FF Logs`)
  return found
}
