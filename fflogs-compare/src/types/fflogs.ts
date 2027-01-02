import type { EncountersQuery, LoggedReportFragment, ReportMetaQuery, ReportPlayerDetailsQuery } from '@/api/__generated__/graphql'

// Unwrap deeply nested query shapes into flat, reusable types.
// Using index access keeps these in sync with codegen — no manual updates needed.
export type ReportMeta = ReportMetaQuery['reportData']['report']
export type Fight = ReportMeta['fights'][number]
export type EncounterPhases = ReportPlayerDetailsQuery['reportData']['report']['phases'][number]
export type FoundReport = LoggedReportFragment
// A report as one of a character's: only the fights they were in, so who else was isn't kept
// own: the character's player uploaded it
export type RecentReport = Omit<FoundReport, 'masterData' | 'fights'> & {
  fights: Omit<FoundReport['fights'][number], 'friendlyPlayers'>[]
  own: boolean
}
// A report with every boss fight in it, and who was in each
export type WholeReport = FoundReport & { own: boolean }
// A character's newest reports
export interface RecentReports {
  reports: RecentReport[]
  listed: number // how many of them FF Logs lists
  capped: boolean // there are more than those
  at: number // when FF Logs was last asked for the list
}
export type EncounterZone = EncountersQuery['worldData']['expansions'][number]['zones'][number]
export type RateLimitData = ReportMetaQuery['rateLimitData']
type IncompleteReportPlayersDetails = ReportPlayerDetailsQuery['reportData']['report']['playerDetails']

// MARK: JSON helpers
// since the API returs data as raw JSON and no given structure there is adjustment needed to
// bring it into a organized way
export interface ReportPlayersDetails extends Omit<IncompleteReportPlayersDetails, 'playerDetails'> {
  data: {
    playerDetails: ReportPlayersRoles
  }
}

// Non-GraphQL domain type used for parsing report URLs
export interface ReportURL {
  code: string
  fight?: number | 'last' // missing when the link points at the whole report
}

export interface ReportEvent {
  timestamp: number
  type: 'damage' | 'calculateddamage' // calculateddamage = snapshot, damage = when it lands
  packetID: number
  sourceID: number // actor ID of who dealt it
  targetID: number // actor ID of who received it
  ability: Ability // the ability used
  fight: number // fight ID
  hitType: 1 | 2 // 1 = normal, 2 = crit
  amount: number // actual damage dealt
  unmitigatedAmount: number // damage before mitigation
  directHit?: boolean // was it a direct hit
  multiplier: number // buff multiplier e.g. 1.05 = 5% buff active
  bonusPercent?: number // how much of its potency came from a combo or positional
  buffs?: string // dot-separated list of active buff IDs e.g. "1000049.1000851."
  tick?: boolean // true = DoT tick
}

export interface Ability {
  name: string
  guid: number
  type: number
  abilityIcon: string
}

export interface AbilityEvent {
  abilityID: number
  event: ReportEvent[]
  baseDamageToCritDHRatio: number
  totalOne?: number // either first target or second depends on wich is preocessed first
  totalTwo?: number
  isOneFirstTargert?: boolean
  totalCritDHOne?: number
  totalCritDHTwo?: number
  isCritDHOneFirstTargert?: boolean
  count: number
  name: string
}

export interface AbilityEventDto {
  abilityID: number
  event: ReportEvent[]
  baseDamageToCritDHRatio: number
  totalOne?: number // either first target or second depends on wich is preocessed first
  totalTwo?: number
  isOneFirstTargert?: boolean
  totalCritOne?: number
  totalCritTwo?: number
  isCritOneFirstTargert?: boolean
  totalDHOne?: number
  totalDHTwo?: number
  isDHOneFirstTargert?: boolean
  totalCritDHOne?: number
  totalCritDHTwo?: number
  isCritDHOneFirstTargert?: boolean
  count: number
  name: string
}

export interface TableBuff {
  guid: number
  name: string
  total: string | number
  type: string
  abilityIcon: string
}

export interface HitDetail {
  type: 'Hit' | 'Critical Hit' | 'Tick' | 'Critical Tick' // ticks are DoT and ground effect damage
  total: number
  count: number
  absorbOrOverheal: number
  min: number
  max: number
}

export interface TableEntry {
  name: string
  guid: number
  actor?: number
  actorName?: string
  actorIcon?: string
  actorType?: string
  type: number
  total: number
  abilityIcon: string
  composite?: boolean // true = grouped ability (e.g. Veraero III has subentries)
  subentries?: TableEntry[] // composite entries contain the real per-actor data here
  totalRDPS: string | number
  totalADPS: string | number
  totalNDPS: string | number
  totalCDPS: string | number
  totalRDPSGiven: string | number
  totalRDPSTaken: string | number
  given: TableBuff[]
  taken: TableBuff[]
  uses: number
  hitCount: number
  critHitCount: number
  multistrikeHitCount: number
  missCount: number
  tickCount: number
  hitdetails: HitDetail[]
  multistrikedetails: HitDetail[]
  missdetails: HitDetail[]
  targets: TargetDetail[]
}

export interface TargetDetail {
  name: string
  total: number
  type: string | 'Boss'
}

export interface TableData {
  entries: TableEntry[]
  totalTime: number
  combatTime: number
  damageDowntime?: number
  logVersion: number
  gameVersion: number
}

export interface PlayerSummary {
  activeTime: number // ms the player could deal damage
  totalDamage: number
  rDPS: number
  aDPS: number
  nDPS: number
  cDPS: number
  crit: number //crit%
  directHit: number //DH%
}

export interface TopPlayerReport {
  code: string
  fightID: number
  startTime: number
}

interface Guild {
  id: number
  name: string
  faction: number
}

interface Server {
  id: number
  name: string
  region: string
}

export interface RankingEntry {
  name: string
  class: string
  spec: string
  amount: number
  hardModeLevel: number
  duration: number
  startTime: number
  report: TopPlayerReport
  lodestoneID: number
  guild?: Guild
  server?: Server // missing for anonymous players
  bracketData: number
  aDPS: number
  rDPS: number
  nDPS: number
  cDPS: number | string
  pDPS: number | string
}

export interface CharacterRankings {
  page: number
  hasMorePages: boolean
  count: number
  rankings?: RankingEntry[]
  error?: string
}

export interface TopPlayerDto {
  name: string
  spec: string
  server?: string
  amount: number // what they're ranked by: rDPS, or the kill time for content ranked by speed
  report: TopPlayerReport
}

// Someone to compare the selected player with: a ranked player, or one picked by hand from any log (by id in its report)
export interface Opponent {
  code: string
  fightID: number
  playerID?: number
  ranked?: TopPlayerDto
}

export interface OpponentFilters {
  region?: string
  patch?: number // FF Logs' partition id
  time?: number // only kills at most this many seconds shorter or longer
}

// A stretch of a fight. A fight without phases is one range with id 0.
export interface PhaseRange {
  id: number
  name: string
  startTime: number
  endTime: number
}

// One player's damage in one phase
export interface PhaseData {
  entries: TableEntry[]
  activeTime: number // ms the player could deal damage
  graph: [seconds: number, dps: number][]
}

// When an action was used, in the report's time (ms). A cast time starts it earlier than it lands.
export interface Cast {
  guid: number
  name: string
  icon: string
  start: number
  end: number
}

export interface HitRates {
  crit: number
  directHit: number
}

// One player's whole fight, as the comparison needs it
export interface PlayerFight {
  name: string
  job: string
  // Where it's from, to load more of it
  source: { code: string; fightID: number; playerID: number }
  ranges: PhaseRange[]
  phases: Record<number, PhaseData>
  casts: Cast[]
  rates?: HitRates // expected from their gear; missing when FF Logs doesn't know
  redMage?: RedMageLog // only for that job
  deaths?: Death[] // missing when they couldn't be loaded
}

// From dying until getting back up, or the end of the fight, in the report's time (ms)
export interface Death {
  start: number
  end: number
}

// A hit of a player or their pet, as their potency needs it
export interface LoggedHit {
  name: string
  time: number
  own: boolean // false: their pet's
  damage: number // without buffs and mitigation
  isCrit?: boolean
  directHit?: boolean
  tick?: boolean
  bonusPercent?: number // how much of its potency came from a combo or positional
  packet?: number // the same for everything one use hit
}

// Every hit of one player's fight
export interface DamageLog {
  start: number // when the fight was
  region?: string // of the report
  level?: number // the one the fight synced them to
  hits: LoggedHit[]
}

export interface RedMageLog {
  // Verfire Ready and Verstone Ready gained (applybuff), replaced by a new one (refreshbuff) and gone (removebuff)
  procs: { type: string; timestamp: number; ability: { name: string } }[]
  deaths: number[]
}

// A ranked kill of a character, from encounterRankings
export interface Parse {
  spec: string
  amount: number
  duration: number
  startTime: number
  historicalPercent: number
  bracketData: number // patch
  report: TopPlayerReport
}

// MARK: GRAPH

export interface GraphDowntime {
  startTime: number
  endTime: number
}

export interface GraphSeriesItem {
  name: string
  guid: number
  type: number
  pointStart: number
  pointInterval: number
  total: number
  data: number[]
}

export interface GraphTotalSeriesItem {
  name: 'Total'
  type: 'Total'
  id: 'Total'
  pointStart: number
  pointInterval: number
  data: number[]
}

export type GraphSeries = GraphSeriesItem | GraphTotalSeriesItem

export interface GraphData {
  downtime: GraphDowntime[]
  series: GraphSeries[]
  startTime: number
  endTime: number
}

// MARK: PLAYER

export interface ReportPlayersRoles {
  tanks: PlayerDetails[]
  healers: PlayerDetails[]
  dps: PlayerDetails[]
}

export interface PlayerDetails {
  name: string
  id: number
  guid: number
  type: string
  server: string
  icon: string
  potionUse: number
  healthstoneUse: number
  combatInfo: string[]
}

// The user's report as the page shows it: one fight, its players in two columns
export interface LoadedReport {
  code: string
  title: string
  fight: Fight
  columns: { player: PlayerDetails; summary: PlayerSummary }[][]
}
