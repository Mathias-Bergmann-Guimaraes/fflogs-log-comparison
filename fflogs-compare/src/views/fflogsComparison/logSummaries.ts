// The user's recent logs as the My logs views show them
import { parseColor, parseTextColor } from '@/constants/parseColors'
import { ultimates } from '@/constants/ultimates'
import { bossKey, bossName, groupBy, isSavage } from '@/stores/fflogsUtils'
import type { EncounterZone, Parse, RecentReport } from '@/types/fflogs'

export type PhaseColor = 'kill' | 'gold' | 'purple' | 'blue' | 'green' | 'gray'

export interface PullResult {
  kill: boolean
  phase?: string // "P4", or "P4–5" for the intermission between them. Only fights with phases have one
  phaseName?: string
  phaseIndex?: number // where that phase comes in the fight, intermissions included. Of a kill, the last phase
  health?: number // percentage the boss had left in that phase
  color: PhaseColor
}

export interface PullSummary {
  code: string // the report it's in
  id: number // and its fight there
  startTime: number
  duration: number
  result: PullResult
  done: number // how far it got, as a percentage of the fight
  parse?: Parse // of a kill, if it's ranked
}

// The pulls of a boss that ended in the same phase, or that killed it
export interface PullGroup {
  label: string
  name?: string
  kills: boolean
  duration: number // of all of them together
  pulls: { pull: PullSummary; number: number }[] // number: which pull of the session it was
}

// How one session went on one boss
export interface BossSummary {
  key: string // the same boss at the same difficulty has the same one in every session
  name: string
  pulls: PullSummary[]
  kills: number
  bestParse?: Parse // of those kills
  best: PullResult
  done: number // how far the best pull got, as a percentage of the fight
  open: PullSummary // what Open opens: the last kill, or else the pull that got furthest
  viewed: boolean // the fight opened last is one of its pulls
}

export interface Upload {
  code: string
  title: string
  uploader?: string
  pulls: number
}

// The logs that share pulls, as one: everyone in the party may upload the same evening
export interface SessionSummary {
  key: string
  title: string
  zone?: string
  uploads: Upload[] // the player's own first, then by most pulls
  // Of the character's own pulls: a report can go on for hours without them
  startTime: number
  endTime: number
  bosses: BossSummary[]
}

// Tailwind finds classes in the source, so they're written out
export const phaseColors: Record<PhaseColor, { badge: string; bar: string; tile: string }> = {
  // Solid, to stand out from the wipes. Green, or the parse's colour where --kill (and --kill-text, on it) is set
  kill: {
    badge: 'bg-[color:var(--kill,#22c55e)] text-[color:var(--kill-text,black)]',
    bar: 'bg-[color:var(--kill,#22c55e)]',
    tile: 'border-[color:var(--kill,#22c55e)]/60 bg-[color:var(--kill,#22c55e)]/15 hover:border-[color:var(--kill,#22c55e)] hover:bg-[color:var(--kill,#22c55e)]/25 shadow-[0_0_10px_var(--kill-glow,transparent)]',
  },
  gold: {
    badge: 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/60',
    bar: 'bg-amber-400',
    tile: 'border-amber-400/40 bg-amber-400/8 hover:border-amber-400 hover:bg-amber-400/20',
  },
  purple: {
    badge: 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-400/60',
    bar: 'bg-purple-500',
    tile: 'border-purple-400/40 bg-purple-400/10 hover:border-purple-400 hover:bg-purple-400/20',
  },
  blue: {
    badge: 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/60',
    bar: 'bg-blue-500',
    tile: 'border-blue-400/40 bg-blue-400/10 hover:border-blue-400 hover:bg-blue-400/20',
  },
  green: {
    badge: 'bg-green-700/20 text-green-500 ring-1 ring-green-700/70',
    bar: 'bg-green-700',
    tile: 'border-green-700/50 bg-green-700/10 hover:border-green-600 hover:bg-green-700/25',
  },
  gray: {
    badge: 'bg-gray-500/20 text-gray-300 ring-1 ring-gray-400/60',
    bar: 'bg-gray-500',
    tile: 'border-slate-300/35 bg-slate-300/5 hover:border-slate-300 hover:bg-slate-300/15',
  },
}

// From the last phase back; every phase before these is gray
const COUNTDOWN: PhaseColor[] = ['gold', 'purple', 'blue', 'green']

type Fight = RecentReport['fights'][number]
type Phases = RecentReport['phases'][number]['phases']

function pullResult(fight: Fight, phases: Phases): PullResult {
  const health = fight.bossPercentage === null ? undefined : Math.ceil(fight.bossPercentage)
  const ended = phases[fight.lastPhaseAsAbsoluteIndex]
  if (fight.kill) return { kill: true, phaseIndex: phases.length ? phases.length - 1 : undefined, health, color: 'kill' }
  if (!ended) return { kill: false, health, color: 'gray' }
  // Intermissions are phases to FF Logs too, but not in what players call P1, P2, ...
  const real = (list: Phases) => list.filter((p) => !p.isIntermission).length
  const number = real(phases.slice(0, fight.lastPhaseAsAbsoluteIndex + 1))
  return {
    kill: false,
    phase: ended.isIntermission ? `P${number}–${number + 1}` : `P${number}`,
    phaseName: ended.name,
    phaseIndex: fight.lastPhaseAsAbsoluteIndex,
    health,
    color: COUNTDOWN[real(phases) - number] ?? 'gray',
  }
}

type Pull = { report: RecentReport; fight: Fight; start: number }

// Copies of a pull in different uploads start within half a second of each other, and the next pull is much later
const SAME_PULL_MS = 10_000
const isSamePull = (a: Pull, b: Pull) =>
  a.fight.encounterID === b.fight.encounterID && a.fight.difficulty === b.fight.difficulty && Math.abs(a.start - b.start) < SAME_PULL_MS

// An upload can miss the end of a pull: the copy with the kill, or else a clearly longer one, is the better one
const length = ({ endTime, startTime }: Fight) => endTime - startTime
const isBetterCopy = (a: Fight, b: Fight) => (a.kill !== b.kill ? a.kill : length(a) > length(b) + 1000)

// The reports by session, newest first, each session's pulls once and in order
function mergeReports(reports: RecentReport[]): { reports: RecentReport[]; pulls: Pull[] }[] {
  // The biggest first, so equal copies come from as few reports as possible
  const sorted = [...reports].sort((a, b) => b.fights.length - a.fights.length)
  const sessions = new Map(sorted.map((report) => [report, { reports: [report], pulls: [] as Pull[] }]))
  const all = sorted.flatMap((report) => report.fights.map((fight) => ({ report, fight, start: report.startTime + fight.startTime })))
  const kept: Pull[] = []
  for (const pull of all.sort((a, b) => a.start - b.start)) {
    const i = kept.findIndex((k) => isSamePull(k, pull))
    if (i < 0) {
      kept.push(pull)
      continue
    }
    const [into, from] = [sessions.get(kept[i]!.report)!, sessions.get(pull.report)!]
    if (into !== from) {
      into.reports.push(...from.reports)
      for (const report of from.reports) sessions.set(report, into)
    }
    const size = (p: Pull) => p.report.fights.length
    if (isBetterCopy(pull.fight, kept[i]!.fight) || (!isBetterCopy(kept[i]!.fight, pull.fight) && size(pull) > size(kept[i]!))) kept[i] = pull
  }
  for (const pull of kept) sessions.get(pull.report)!.pulls.push(pull)
  const start = ({ reports, pulls }: { reports: RecentReport[]; pulls: Pull[] }) => pulls[0]?.start ?? reports[0]!.startTime
  return [...new Set(sessions.values())].sort((a, b) => start(b) - start(a))
}

// parses: the character's ranked kills by bossKey, as far as they're known
export function summarizeSessions(
  reports: RecentReport[],
  viewed?: { code: string; fight: number },
  parses?: Map<string, Parse[]>,
): SessionSummary[] {
  return mergeReports(reports).map((session) => {
    const main = session.reports.reduce((a, b) => (b.fights.length > a.fights.length ? b : a))
    const uploads = [...session.reports]
      .sort((a, b) => Number(b.own) - Number(a.own) || b.fights.length - a.fights.length)
      .map((report) => ({ code: report.code, title: report.title, uploader: report.owner?.name, pulls: report.fights.length }))
    const last = session.pulls.at(-1)
    return {
      key: main.code,
      title: main.title,
      zone: main.zone?.name,
      uploads,
      startTime: session.pulls[0]?.start ?? main.startTime,
      endTime: last ? last.start + length(last.fight) : main.endTime,
      bosses: [...groupBy(session.pulls, ({ fight }) => `${fight.encounterID}.${fight.difficulty}`)].map(([key, pulls]) =>
        summarizeBoss(key, pulls, viewed, parses?.get(key)),
      ),
    }
  })
}

function summarizeBoss(key: string, pulls: Pull[], viewed?: { code: string; fight: number }, parses: Parse[] = []): BossSummary {
  const kills = pulls.filter(({ fight }) => fight.kill)
  // fightPercentage is what's left of the whole fight
  const left = ({ fight }: Pull) => fight.fightPercentage ?? 100
  const done = (pull: Pull) => (pull.fight.kill ? 100 : 100 - left(pull))
  const best = kills.at(-1) ?? pulls.reduce((a, b) => (left(b) < left(a) ? b : a))
  const summary = (pull: Pull): PullSummary => {
    const { report, fight, start } = pull
    return {
      code: report.code,
      id: fight.id,
      startTime: start,
      duration: length(fight),
      result: pullResult(fight, report.phases?.find((e) => e.encounterID === fight.encounterID)?.phases ?? []),
      done: done(pull),
      parse: fight.kill ? parseOf(pull, parses) : undefined,
    }
  }
  const open = summary(best)
  const summaries = pulls.map(summary)
  const ranked = summaries.flatMap(({ parse }) => parse ?? [])
  return {
    key,
    name: bossName(best.fight),
    pulls: summaries,
    kills: kills.length,
    bestParse: ranked.length ? ranked.reduce((a, b) => (b.historicalPercent > a.historicalPercent ? b : a)) : undefined,
    best: open.result,
    done: open.done,
    open,
    viewed: pulls.some(({ report, fight }) => report.code === viewed?.code && fight.id === viewed.fight),
  }
}

// A fight as its card in the list names it: how it ended and which pull of the session it was
export function pullLabel(reports: RecentReport[], code: string, id: number): string | undefined {
  for (const { bosses } of summarizeSessions(reports)) {
    for (const { pulls } of bosses) {
      const i = pulls.findIndex((pull) => pull.code === code && pull.id === id)
      if (i < 0) continue
      const { kill, phase, health } = pulls[i]!.result
      const wipe = [phase, health !== undefined && `${health}% left`].filter(Boolean).join(' ') || 'Wipe'
      return `${kill ? 'Kill' : wipe}, pull ${i + 1}`
    }
  }
}

// Hardest content first: ultimates, Savage, extremes, Unreal, then the rest. In each, as they were.
// FF Logs doesn't say what kind of content a fight is, so this goes by its zone's name. Without zones, only ultimates and
// the newer Savage fights are told apart.
export function byContent(bosses: BossSummary[], zones: EncounterZone[]): BossSummary[] {
  const rank = ({ key, name }: BossSummary) => {
    const [encounterID, difficulty] = key.split('.').map(Number) as [number, number]
    const zone = zones.find(({ encounters }) => encounters.some((e) => e.id === encounterID))?.name ?? ''
    if (zone.startsWith('Ultimates') || ultimates.some((u) => u.name === name)) return 0
    if (isSavage(difficulty) || zone.endsWith('(Savage)')) return 1
    if (zone.endsWith('(Extreme)')) return 2
    if (zone.endsWith('(Unreal)')) return 3
    return 4
  }
  return [...bosses].sort((a, b) => rank(a) - rank(b))
}

// The pulls by the phase they ended in, kills first and then from the first phase on. Without phases, all wipes are one group.
export function groupPulls(pulls: PullSummary[]): PullGroup[] {
  const order = ({ kill, phaseIndex }: PullResult) => (kill ? -Infinity : (phaseIndex ?? -1))
  const numbered = pulls.map((pull, i) => ({ pull, number: i + 1 }))
  return [...groupBy(numbered, ({ pull }) => order(pull.result))]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, group]) => {
      const { kill, phase, phaseName } = group[0]!.pull.result
      return {
        label: kill ? 'Kills' : (phase ?? 'Wipes'),
        // Some of FF Logs' names start with the phase's number already
        name: kill ? undefined : phaseName?.replace(/^(P|Phase )\d+\s*[:–-]\s*/i, ''),
        kills: kill,
        duration: group.reduce((sum, { pull }) => sum + pull.duration, 0),
        pulls: group,
      }
    })
}

// The ranking of a kill, if it has one. FF Logs ranks one upload of it, which may not be the one shown.
const parseOf = ({ report, fight, start }: Pull, parses: Parse[]) =>
  parses.find((parse) => parse.report.code === report.code && parse.report.fightID === fight.id) ??
  parses.find((parse) => Math.abs(parse.startTime - start) < SAME_PULL_MS)

// What gives phaseColors.kill the parse's colour, on the element with those classes or one around it. Only a 99 or 100 glows.
export function parseColors(parse?: Parse) {
  if (!parse) return undefined
  const percent = parse.historicalPercent
  const color = parseColor(percent)
  return { '--kill': color, '--kill-text': parseTextColor(percent), '--kill-glow': percent >= 99 ? color : 'transparent' }
}

export interface DaySummary {
  day: number // its midnight
  boss: BossSummary
}

// A raid past midnight belongs to the evening it started on: a day lasts until this hour of the next
const DAY_ENDS_AT = 6
function raidDay(ms: number): number {
  const start = new Date(ms)
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() - (start.getHours() < DAY_ENDS_AT ? 1 : 0)).getTime()
}

// How each day on one boss (a bossKey) went, newest first
export function bestByDay(reports: RecentReport[], key: string): DaySummary[] {
  const ofBoss = reports.map((report) => ({ ...report, fights: report.fights.filter((f) => bossKey(f.encounterID, f.difficulty) === key) }))
  const pulls = mergeReports(ofBoss.filter((report) => report.fights.length)).flatMap((session) => session.pulls)
  return [...groupBy(pulls, ({ start }) => raidDay(start))]
    .map(([day, ofDay]) => ({ day, boss: summarizeBoss(key, ofDay) }))
    .sort((a, b) => b.day - a.day)
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
