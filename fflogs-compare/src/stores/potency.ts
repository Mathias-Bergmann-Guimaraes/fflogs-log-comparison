// The potency of a player's hits. The logs only have damage, so it's by the job guide, and by what FF Logs says of each hit.
import { potencies, potenciesSince, type ActionPotency } from '@/constants/potencies'
import { critMultiplier, DIRECT_HIT } from '@/stores/fflogsAnalysis'
import { groupBy } from '@/stores/fflogsUtils'
import type { DamageLog, LoggedHit, PhaseRange, PlayerFight } from '@/types/fflogs'

// The level the job guide's potencies are for. Traits raise many of them on the way there.
const GUIDE_LEVEL = 100
// These servers get the patches later
const LATE_REGIONS = ['CN', 'KR']
const TYPICAL_CRIT_RATE = 0.25
// Enough hits to tell how much damage a potency does
const ENOUGH_HITS = 5

// Pets whose hits FF Logs' table has under the pet's name
const pets: Record<string, string> = {
  Ninja: 'Bunshin',
  DarkKnight: 'Living Shadow',
  Machinist: 'Automaton Queen',
  Astrologian: 'Earthly Star',
}

// A Reaper's pairs make each other stronger by too little to tell from the damage, so that goes by the last one used
type Pair = { sides: [string[], string[]]; lasts: number }
const pairs: Pair[] = [
  { sides: [['Void Reaping'], ['Cross Reaping']], lasts: 30_000 },
  {
    sides: [
      ['Gibbet', "Executioner's Gibbet"],
      ['Gallows', "Executioner's Gallows"],
    ],
    lasts: 60_000,
  },
]

// Whether the other one of its pair came before this hit's cast. Undefined when it isn't in a pair.
function isEnhanced({ name, time }: LoggedHit, casts: PlayerFight['casts']): boolean | undefined {
  const pair = pairs.find(({ sides }) => sides.flat().includes(name))
  if (!pair) return undefined
  const used = casts.filter((c) => pair.sides.flat().includes(c.name) && c.end <= time)
  const cast = used.map((c) => c.name).lastIndexOf(name)
  const before = used[cast - 1]
  const own = pair.sides.find((side) => side.includes(name))!
  return !!before && !own.includes(before.name) && used[cast]!.end - before.end < pair.lasts
}

const closest = (options: number[], value: number) =>
  options.reduce((best, option) => (Math.abs(Math.log(option / value)) < Math.abs(Math.log(best / value)) ? option : best))

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

// What its potency can be. More than one when an effect changes it that the logs don't show.
function options({ hit, bonus, tick }: ActionPotency, { tick: isTick, bonusPercent }: LoggedHit): number[] {
  if (isTick) return tick ? [tick] : []
  const all = new Set([...hit, ...Object.values(bonus ?? {}).flat()])
  return bonusPercent && all.size > 1 ? (bonus?.[bonusPercent] ?? []) : hit
}

// row: the ability it counts for in FF Logs' table. potency: missing when it isn't known.
export type PotencyHit = { row: string; time: number; potency?: number }

// Why the potency of a log's hits isn't known, as what comes after "the log is "
function unknownReason(job: string, { start, region, level }: DamageLog): string | undefined {
  const since = potenciesSince[job]
  if (!since) return "of a job whose potencies aren't known"
  if (level !== undefined && level < GUIDE_LEVEL) return `synced to level ${level}, and potencies are only known for level ${GUIDE_LEVEL}`
  if (region && LATE_REGIONS.includes(region)) return 'from a region that gets its patches at another time'
  if (start < Date.parse(since)) return 'from before the patch that set the current potencies'
  return undefined
}

export type PotencyLog = { hits: PotencyHit[]; unknown?: string }

export function hitPotencies({ job, casts, rates }: Pick<PlayerFight, 'job' | 'casts' | 'rates'>, log: DamageLog): PotencyLog {
  const unknown = unknownReason(job, log)
  if (unknown) return { hits: [], unknown }

  const pet = pets[job]
  const known = potencies[job]!
  const actionOf = ({ name, own }: LoggedHit): ActionPotency | undefined => {
    const action = name.toLowerCase()
    const petName = pet?.toLowerCase()
    return (!own && petName && (known[`${petName}/${action}`] ?? known[`${petName}/*`])) || known[action]
  }

  // Each hit's damage without buffs, crits and direct hits
  const crit = critMultiplier(rates?.crit ?? TYPICAL_CRIT_RATE)
  const plainDamage = ({ damage, isCrit, directHit }: LoggedHit) => damage / (isCrit ? crit : 1) / (directHit ? DIRECT_HIT : 1)

  // How much of that one potency does, by the hits that can only have one
  const sure = log.hits.flatMap((hit) => {
    const action = actionOf(hit)
    if (!hit.own || hit.tick || !action || action.rest) return []
    const [potency, ...more] = options(action, hit)
    return potency && !more.length ? [plainDamage(hit) / potency] : []
  })
  const perPotency = sure.length >= ENOUGH_HITS ? median(sure) : undefined

  function potencyOf(hit: LoggedHit, action: ActionPotency): number | undefined {
    const possible = options(action, hit)
    if (possible.length < 2) return possible[0]
    const enhanced = isEnhanced(hit, casts)
    if (enhanced !== undefined) return enhanced ? Math.max(...possible) : Math.min(...possible)
    return perPotency && closest(possible, plainDamage(hit) / perPotency)
  }

  // One use can hit several enemies, and only the first may take all of it: the one it did the most to
  const uses = groupBy(log.hits, (hit) => (hit.tick || hit.packet === undefined ? hit : `${hit.packet} ${hit.name} ${hit.own}`))
  const hits = [...uses.values()].flatMap((group): PotencyHit[] => {
    const sorted = [...group].sort((a, b) => plainDamage(b) - plainDamage(a))
    const action = actionOf(sorted[0]!)
    const full = action?.rest ? potencyOf(sorted[0]!, action) : undefined
    return sorted.map((hit, i) => ({
      row: pet && !hit.own ? pet : hit.name,
      time: hit.time,
      potency: action && (action.rest && !hit.tick ? full && full * (i ? action.rest : 1) : potencyOf(hit, action)),
    }))
  })
  return { hits }
}

// Those in a phase. One at the moment a phase ends is in the next, so that none is in two.
export function hitsIn(hits: PotencyHit[], { id, startTime, endTime }: PhaseRange, ranges: PhaseRange[]): PotencyHit[] {
  const isLast = ranges.at(-1)?.id === id
  return hits.filter(({ time }) => time >= startTime && (isLast || time < endTime))
}

// The potency of each ability. It's undefined when that of any of its hits isn't known.
export const potencyByAbility = (hits: PotencyHit[]): Map<string, number | undefined> =>
  new Map(
    [...groupBy(hits, (hit) => hit.row)].map(([row, group]) => [
      row,
      group.reduce<number | undefined>((sum, { potency }) => (sum === undefined || potency === undefined ? undefined : sum + potency), 0),
    ]),
  )

// Of all of them, and the abilities it leaves out because their potency isn't known
export function totalPotency(hits: PotencyHit[]): { potency: number; without: string[] } {
  return {
    potency: hits.reduce((sum, hit) => sum + (hit.potency ?? 0), 0),
    without: [...new Set(hits.filter((hit) => hit.potency === undefined).map((hit) => hit.row))],
  }
}
