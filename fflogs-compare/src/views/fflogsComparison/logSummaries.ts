// The user's recent logs as the My logs views show them
import { bossKey, bossName, groupBy } from '@/stores/fflogsUtils'
import type { RecentReport } from '@/types/fflogs'

export type PhaseColor = 'kill' | 'gold' | 'purple' | 'blue' | 'green' | 'gray'

export interface PullResult {
  kill: boolean
  phase?: string // "P4", or "P4–5" for the intermission between them. Only fights with phases have one
  phaseName?: string
  health?: number // percentage the boss had left in that phase
  color: PhaseColor
}

export interface PullSummary {
  code: string // the report it's in
  id: number // and its fight there
  startTime: number
  duration: number
  result: PullResult
}

// How one session went on one boss
export interface BossSummary {
  key: string // the same boss at the same difficulty has the same one in every session
  name: string
  pulls: PullSummary[]
  kills: number
  best: PullResult
  done: number // how far the best pull got, as a percentage of the fight
  open: PullSummary // what Open opens: the last kill, or else the pull that got furthest
  opening: boolean // the page is loading one of its pulls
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
export const phaseColors: Record<PhaseColor, { badge: string; bar: string }> = {
  // Solid and glowing, to stand out from a wipe in the last phase
  kill: { badge: 'bg-amber-400 text-black shadow-[0_0_10px] shadow-amber-400/60', bar: 'bg-amber-400 shadow-[0_0_10px] shadow-amber-400/60' },
  gold: { badge: 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/60', bar: 'bg-amber-400' },
  purple: { badge: 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-400/60', bar: 'bg-purple-500' },
  blue: { badge: 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/60', bar: 'bg-blue-500' },
  green: { badge: 'bg-green-500/20 text-green-300 ring-1 ring-green-400/60', bar: 'bg-green-500' },
  gray: { badge: 'bg-gray-500/20 text-gray-300 ring-1 ring-gray-400/60', bar: 'bg-gray-500' },
}

// From the last phase back; every phase before these is gray
const COUNTDOWN: PhaseColor[] = ['gold', 'purple', 'blue', 'green']

type Fight = RecentReport['fights'][number]
type Phases = RecentReport['phases'][number]['phases']

function pullResult(fight: Fight, phases: Phases): PullResult {
  const health = fight.bossPercentage === null ? undefined : Math.ceil(fight.bossPercentage)
  const ended = phases[fight.lastPhaseAsAbsoluteIndex]
  if (fight.kill || !ended) return { kill: fight.kill, health, color: fight.kill ? 'kill' : 'gray' }
  // Intermissions are phases to FF Logs too, but not in what players call P1, P2, ...
  const real = (list: Phases) => list.filter((p) => !p.isIntermission).length
  const number = real(phases.slice(0, fight.lastPhaseAsAbsoluteIndex + 1))
  return {
    kill: false,
    phase: ended.isIntermission ? `P${number}–${number + 1}` : `P${number}`,
    phaseName: ended.name,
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

export function summarizeSessions(reports: RecentReport[], opening?: { code: string; fight: number }): SessionSummary[] {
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
        summarizeBoss(key, pulls, opening),
      ),
    }
  })
}

function summarizeBoss(key: string, pulls: Pull[], opening?: { code: string; fight: number }): BossSummary {
  const kills = pulls.filter(({ fight }) => fight.kill)
  // fightPercentage is what's left of the whole fight
  const left = ({ fight }: Pull) => fight.fightPercentage ?? 100
  const best = kills.at(-1) ?? pulls.reduce((a, b) => (left(b) < left(a) ? b : a))
  const summary = ({ report, fight, start }: Pull): PullSummary => ({
    code: report.code,
    id: fight.id,
    startTime: start,
    duration: length(fight),
    result: pullResult(fight, report.phases?.find((e) => e.encounterID === fight.encounterID)?.phases ?? []),
  })
  const open = summary(best)
  return {
    key,
    name: bossName(best.fight),
    pulls: pulls.map(summary),
    kills: kills.length,
    best: open.result,
    done: best.fight.kill ? 100 : 100 - left(best),
    open,
    opening: pulls.some(({ report, fight }) => report.code === opening?.code && fight.id === opening.fight),
  }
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
