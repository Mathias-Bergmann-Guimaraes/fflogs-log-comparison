import type {
  Ability,
  AbilityEvent,
  Cast,
  Death,
  EncounterPhases,
  Fight,
  FoundReport,
  GraphData,
  HitDetail,
  HitRates,
  LoggedHit,
  PhaseRange,
  PlayerSummary,
  ReportEvent,
  ReportURL,
  TableData,
  TableEntry,
} from '@/types/fflogs'
import { toNum } from '@/types/typesUtils'

// Accepts a report link (fight in ?fight= or, as older links have it, #fight=) or a bare report code
export function parseReportURL(input: string): ReportURL | undefined {
  const text = input.trim()
  if (/^(a:)?[a-z0-9]{16}$/i.test(text)) return { code: text }

  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return undefined
  }
  if (!/(^|\.)fflogs\.com$/i.test(url.hostname)) return undefined
  const code = url.pathname.match(/\/reports\/((?:a:)?[a-z0-9]+)/i)?.[1]
  if (!code) return undefined

  const fight = url.searchParams.get('fight') ?? new URLSearchParams(url.hash.slice(1)).get('fight')
  if (fight === 'last') return { code, fight }
  // Several fights are joined with dots: the comparison is of one fight, so the first
  const id = parseInt(fight ?? '', 10)
  return id > 0 ? { code, fight: id } : { code }
}

// The fight a link points at. A link to the whole report gets its last boss kill, or else its last pull of a boss.
// Fights without an encounterID are trash, which has no rankings to compare with.
export function pickFight(fights: Fight[], wanted?: number | 'last'): Fight | undefined {
  if (typeof wanted === 'number') return fights.find((f) => f.id === wanted)
  const bosses = fights.filter((f) => f.encounterID)
  if (wanted === 'last') return bosses.at(-1)
  return bosses.filter((f) => f.kill).at(-1) ?? bosses.at(-1)
}

// Phase ids are FF Logs': the same id is the same phase in every log of the fight. Only fights with phases have any.
// names: the report's phase names, by encounter
export function phaseRanges(fight: Fight, names: EncounterPhases[] | null = []): PhaseRange[] {
  const named = names?.find((e) => e.encounterID === fight.encounterID)?.phases ?? []
  const phases = (fight.phaseTransitions as Fight['phaseTransitions'] | null) ?? []
  if (!phases.length) return [{ id: 0, name: 'Full fight', startTime: fight.startTime, endTime: fight.endTime }]
  return phases.map(({ id, startTime }, i) => ({
    id,
    name: named.find((p) => p.id === id)?.name ?? `P${id}`,
    startTime,
    endTime: phases[i + 1]?.startTime ?? fight.endTime,
  }))
}

// Milliseconds FF Logs divides damage by for DPS: the fight without its downtime
export const activeTime = (table: TableData) => table.combatTime - (table.damageDowntime ?? 0)

export const perSecond = (total: number, ms: number) => (ms > 0 ? (total / ms) * 1000 : 0)

export const countHits = (details: HitDetail[] = []) => details.reduce((sum, hit) => sum + hit.count, 0)

export const isCrit = (hit: HitDetail) => hit.type.startsWith('Critical')

// An ability's hits, for crit and direct hit rates. FF Logs can't see which ticks of a DoT crit and lists them all as
// plain (it can for ground effects), so those are left out: they'd count as bad luck.
export function ratedHits(entry: TableEntry) {
  const others = entry.hitdetails ?? []
  // hitdetails are the hits that weren't direct hits, multistrikedetails the ones that were
  const direct = entry.multistrikedetails ?? []
  const marked = [...direct, ...others.filter(isCrit)].some((hit) => hit.type.endsWith('Tick'))
  return { others: marked ? others : others.filter((hit) => hit.type !== 'Tick'), direct }
}

export function summarize(table: TableData): PlayerSummary {
  const entries = table.entries ?? []
  const sum = (value: (entry: TableEntry) => number) => entries.reduce((total, entry) => total + value(entry), 0)
  const time = activeTime(table)

  const rated = entries.map(ratedHits)
  const directHits = countHits(rated.flatMap((r) => r.direct))
  const all = rated.flatMap((r) => [...r.direct, ...r.others])
  const hits = countHits(all)
  const crits = countHits(all.filter(isCrit))

  return {
    activeTime: time,
    totalDamage: sum((e) => e.total),
    rDPS: perSecond(
      sum((e) => toNum(e.totalRDPS)),
      time,
    ),
    aDPS: perSecond(
      sum((e) => toNum(e.totalADPS)),
      time,
    ),
    nDPS: perSecond(
      sum((e) => toNum(e.totalNDPS)),
      time,
    ),
    cDPS: perSecond(
      sum((e) => toNum(e.totalCDPS)),
      time,
    ),
    crit: hits ? crits / hits : 0,
    directHit: hits ? directHits / hits : 0,
  }
}

// The "Total" series as [seconds into the phase, DPS]. The gap between points depends on the phase's length, so two
// logs only line up by time, never by index.
export function totalGraph(graph: GraphData): [number, number][] {
  const total = graph.series?.find((series) => series.name === 'Total')
  return total?.data.map((dps, i) => [(i * total.pointInterval) / 1000, dps]) ?? []
}

// Without the hits that did nothing: to an enemy that couldn't be hurt, or the ticks of a DoT on one that's already dead
export const parseHits = (events: ReportEvent[], playerID: number): LoggedHit[] =>
  events
    .filter((e) => e.type === 'damage' && e.amount)
    .map((e) => ({
      name: e.ability.name,
      time: e.timestamp,
      own: e.sourceID === playerID,
      damage: Math.round(e.unmitigatedAmount / (e.multiplier || 1)),
      ...(e.hitType === 2 && { isCrit: true }),
      ...(e.directHit && { directHit: true }),
      ...(e.tick && { tick: true }),
      ...(e.bonusPercent && { bonusPercent: e.bonusPercent }),
      packet: e.packetID,
    }))

export type CastEvent = { type: string; timestamp: number; ability: Ability }

// A cast with a cast time is two events, begincast and cast; an interrupted one has only the first and isn't listed
export function parseCasts(events: CastEvent[]): Cast[] {
  const casts: Cast[] = []
  let begun: CastEvent | undefined
  for (const event of events) {
    const { guid, name, abilityIcon: icon } = event.ability
    if (event.type === 'begincast') begun = event
    else if (event.type === 'cast') {
      casts.push({ guid, name, icon, start: begun?.ability.guid === guid ? begun.timestamp : event.timestamp, end: event.timestamp })
      begun = undefined
    }
  }
  return casts
}

// died, raised: when the player did and was. Not every way to get up has to show as a raise, but acting takes being up.
export function deathTimes(died: number[], raised: number[], casts: Cast[], fightEnd: number): Death[] {
  const ups = [...raised, ...casts.map((c) => c.start)].sort((a, b) => a - b)
  const deaths: Death[] = []
  for (const start of [...died].sort((a, b) => a - b)) {
    if (start < (deaths.at(-1)?.end ?? 0)) continue
    deaths.push({ start, end: ups.find((time) => time > start) ?? fightEnd })
  }
  return deaths
}

// The part of each that's in a phase, in ms from its start
export const deathsIn = (deaths: Death[] = [], { startTime, endTime }: PhaseRange): Death[] =>
  deaths
    .filter((d) => d.start < endTime && d.end > startTime)
    .map((d) => ({ start: Math.max(d.start, startTime) - startTime, end: Math.min(d.end, endTime) - startTime }))

export type CombatantInfo = { level?: number; simulatedCrit?: number; simulatedDirectHit?: number }

// The chance to crit and direct hit FF Logs works out from the gear
export const gearRates = (info: CombatantInfo | undefined): HitRates | undefined =>
  info?.simulatedCrit && info.simulatedDirectHit !== undefined ? { crit: info.simulatedCrit, directHit: info.simulatedDirectHit } : undefined

export function formatClock(ms: number) {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// The same for what can go past an hour: "1:43:41"
export function formatLongClock(ms: number) {
  const seconds = Math.round(ms / 1000)
  if (seconds < 3600) return formatClock(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}

export const deathLabel = (name: string, { start, end }: Death) =>
  `${name} dead, ${formatClock(start)} to ${formatClock(end)} (${formatSeconds(end - start)})`

// The Savage and Normal versions of a boss have the same encounter ID and name
type Boss = { encounterID: number; difficulty: number }
export const sameBoss = (a: Boss, b: Boss) => a.encounterID === b.encounterID && a.difficulty === b.difficulty

// FF Logs' Savage difficulties: raids and criterion dungeons. Everything else, extremes and ultimates too, is "Normal" there.
const SAVAGE = [101, 11]
export const isSavage = (difficulty: number) => SAVAGE.includes(difficulty)
export const bossName = ({ name, difficulty }: { name: string; difficulty: number }) => (isSavage(difficulty) ? `${name} (Savage)` : name)

// A boss at one difficulty as a single value, for a select
export const bossKey = (encounterID: number, difficulty: number) => `${encounterID}.${difficulty}`

export const formatDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export const formatTime = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

// The ids a report has for the character. It names its uploader's character a second time without a server. After a world
// transfer it still has the old server: then go by the name alone.
export function playerIDs(report: FoundReport, character: { name?: string; server?: string }): Set<number> {
  const named = (report.masterData?.actors ?? []).filter((a) => a.name === character.name)
  const sameServer = named.filter((a) => !a.server || a.server === character.server)
  return new Set((sameServer.length ? sameServer : named).flatMap((a) => a.id ?? []))
}

// The fights of a report the character was in: a report has everything its uploader logged, also without them.
// Without their name in it (they may have been renamed since) there's no telling, so keep them all.
export function fightsWith(report: FoundReport, character: { name: string; server?: string }): FoundReport['fights'] {
  const fights = report.fights ?? []
  const ids = playerIDs(report, character)
  if (!ids.size) return fights
  return fights.filter((f) => f.friendlyPlayers?.some((id) => ids.has(id)))
}

// Whether the character's player uploaded the report: their FF Logs account can have another name, but then the character
// is still the one a report names without a server
export const isUploader = (report: FoundReport, name: string) =>
  report.owner?.name === name || !!report.masterData?.actors?.some((a) => a.name === name && !a.server)

export function groupBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  return groups
}

export const formatSeconds = (ms: number | undefined) => (ms === undefined ? '–' : `${(ms / 1000).toFixed(1)}s`)

const roundTo = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals

export const formatNumber = (value: number, decimals = 0) =>
  value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

// A signed, rounded rDPS or potency difference
export function formatGap(value: number | undefined, decimals = 0) {
  if (value === undefined) return '–'
  const rounded = roundTo(value, decimals)
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${formatNumber(Math.abs(rounded), decimals)}`
}

// Ant's text type for one: green ahead, red behind
export function gapType(value: number | undefined, decimals = 0) {
  const rounded = roundTo(value ?? 0, decimals)
  return rounded > 0 ? 'success' : rounded < 0 ? 'danger' : undefined
}

export const castsIn = (casts: Cast[], range: PhaseRange) => casts.filter((c) => c.start >= range.startTime && c.start < range.endTime)

// MARK: V2 (work in progress, not used yet)

export function parseAllEvents(allEvents: ReportEvent[]) {
  const eventsByAbility = new Map<number, AbilityEvent>()

  for (const event of allEvents) {
    // all abilities are doubled with damage calculated (snapshot) and damage (actual damage dealt)
    // here we will focus only on calculateddamage
    if (event.type !== 'calculateddamage') continue

    const abilityID = event.ability.guid
    // TODO: for an ability already stored, tell first from second target (by how far its damage is from the stored one),
    // and calculate the ratio between {first target, second target} Base and {Crit, DH, direct Crit}
    if (eventsByAbility.has(abilityID)) continue

    const normalizedDamage = event.amount / event.multiplier
    eventsByAbility.set(abilityID, {
      abilityID,
      event: [event],
      count: 1,
      name: event.ability.name,
      // whether to populate crit or base
      ...(event.hitType === 1
        ? { totalOne: normalizedDamage, baseDamageToCritDHRatio: -1 }
        : { totalCritDHOne: normalizedDamage, baseDamageToCritDHRatio: -1 }),
    })
  }
  return eventsByAbility
}
