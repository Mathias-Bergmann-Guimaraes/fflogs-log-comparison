// What makes two players' damage differ: casts, crit and direct hit luck, time without a GCD, cooldowns held
import type { ActionInfo } from '@/api/xivActions'
import { countHits, groupBy, isCrit, perSecond, ratedHits } from '@/stores/fflogsUtils'
import type { Cast, HitRates, PhaseData, TableEntry } from '@/types/fflogs'
import { toNum } from '@/types/typesUtils'

// A direct hit does 25% more. A crit does 35% more plus the crit rate: both come from the same gear stat.
export const DIRECT_HIT = 1.25
export const critMultiplier = (rate: number) => 1.35 + rate
// For splitting a bar when the gear's crit rate isn't known
const TYPICAL_CRIT_RATE = 0.25

// damage: the share (0-1) of the damage these hits did, as some ticks can't be told crits from (see ratedHits)
type Counts = { hits: number; crits: number; directHits: number; both: number; damage: number }

function hitCounts(entries: TableEntry[]): Counts {
  const rated = entries.map(ratedHits)
  const direct = rated.flatMap((r) => r.direct)
  const others = rated.flatMap((r) => r.others)
  const totalOf = (details: { total: number }[]) => details.reduce((sum, d) => sum + d.total, 0)
  const total = totalOf(entries.flatMap((e) => [...(e.hitdetails ?? []), ...(e.multistrikedetails ?? [])]))
  const both = countHits(direct.filter(isCrit))
  const directHits = countHits(direct)
  return {
    hits: countHits(others) + directHits,
    crits: countHits(others.filter(isCrit)) + both,
    directHits,
    both,
    damage: total ? totalOf([...direct, ...others]) / total : 0,
  }
}

// How much more these hits did on average than if none had been a crit or direct hit
function actualMultiplier({ hits, crits, directHits, both }: Counts, critRate: number): number {
  if (!hits) return 1
  const crit = critMultiplier(critRate)
  const plain = hits - crits - directHits + both
  return (plain + (crits - both) * crit + (directHits - both) * DIRECT_HIT + both * crit * DIRECT_HIT) / hits
}

// The share of these entries' damage that came from crits and direct hits (0-1)
export function critShare(entries: TableEntry[], rates?: HitRates): number {
  const counts = hitCounts(entries)
  return counts.damage * (1 - 1 / actualMultiplier(counts, rates?.crit ?? TYPICAL_CRIT_RATE))
}

// The same action can be several entries (a hit and its DoT), so comparisons go by name
const byName = (entries: TableEntry[]) => groupBy(entries, (entry) => entry.name)

// Abilities compared as one. A Red Mage's pairs differ only in the mana they give: which of the two they cast is up to their
// procs and gauge, so more of one and less of the other is no difference between players.
const groups: Record<string, string[]> = {
  'Verthunder / Veraero': ['Verthunder', 'Veraero'],
  'Verthunder II / Veraero II': ['Verthunder II', 'Veraero II'],
  'Verthunder III / Veraero III': ['Verthunder III', 'Veraero III'],
  'Verfire / Verstone': ['Verfire', 'Verstone'],
  'Melee combo': [
    'Enchanted Riposte',
    'Enchanted Zwerchhau',
    'Enchanted Redoublement',
    'Enchanted Moulinet',
    'Enchanted Moulinet Deux',
    'Enchanted Moulinet Trois',
  ],
  Finishers: ['Verflare', 'Verholy', 'Scorch', 'Resolution'],
}
const groupNames = new Map(Object.entries(groups).flatMap(([group, names]) => names.map((name) => [name, group])))

export type AbilityPair = { name: string; own: TableEntry[]; their: TableEntry[]; parts: AbilityPair[] }

// Both players' entries side by side: an ability each, or a group with its abilities as the parts
export function pairAbilities(own: TableEntry[], their: TableEntry[]): AbilityPair[] {
  const pair = (nameOf: (name: string) => string, mine: TableEntry[], theirs: TableEntry[]) => {
    const ownNamed = groupBy(mine, (entry) => nameOf(entry.name))
    const theirNamed = groupBy(theirs, (entry) => nameOf(entry.name))
    const names = [...new Set([...theirNamed.keys(), ...ownNamed.keys()])]
    return names.map((name) => ({ name, own: ownNamed.get(name) ?? [], their: theirNamed.get(name) ?? [], parts: [] as AbilityPair[] }))
  }
  return pair((name) => groupNames.get(name) ?? name, own, their).map((ability) => {
    const order = groups[ability.name]
    if (!order) return ability
    const parts = pair((name) => name, ability.own, ability.their).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
    // Only one of them was used, so there's nothing to group
    return parts.length > 1 ? { ...ability, parts } : parts[0]!
  })
}

export type Guaranteed = { crit: Set<string>; directHit: Set<string> }

// Abilities that always crit or direct hit, which is no luck. The logs don't say which do, so: those that did on (nearly)
// every hit of the given fights, with enough hits that chance alone would hardly do it.
const ENOUGH_HITS = 5
const NEARLY_ALL = 0.9
export function guaranteedHits(fights: { phases: Record<number, PhaseData> }[]): Guaranteed {
  const guaranteed: Guaranteed = { crit: new Set(), directHit: new Set() }
  const entries = fights.flatMap((f) => Object.values(f.phases).flatMap((p) => p.entries))
  for (const [name, group] of byName(entries)) {
    const { hits, crits, directHits } = hitCounts(group)
    if (hits < ENOUGH_HITS) continue
    if (crits >= hits * NEARLY_ALL) guaranteed.crit.add(name)
    if (directHits >= hits * NEARLY_ALL) guaranteed.directHit.add(name)
  }
  return guaranteed
}

// Buffs that make the next uses of some abilities a sure crit (and direct hit), by FF Logs' action names
const sureHits: { buff: string; uses: number; directHit: boolean; on: Set<string> }[] = [
  { buff: 'Inner Release', uses: 3, directHit: true, on: new Set(['Fell Cleave', 'Decimate']) },
  {
    buff: 'Reassemble',
    uses: 1,
    directHit: true,
    on: new Set([
      'Drill',
      'Bioblaster',
      'Hot Shot',
      'Air Anchor',
      'Chain Saw',
      'Excavator',
      'Spread Shot',
      'Scattergun',
      'Auto Crossbow',
      'Split Shot',
      'Slug Shot',
      'Clean Shot',
      'Heated Split Shot',
      'Heated Slug Shot',
      'Heated Clean Shot',
      'Heat Blast',
      'Blazing Shot',
    ]),
  },
  {
    buff: 'Life Surge',
    uses: 1,
    directHit: false,
    on: new Set([
      'True Thrust',
      'Raiden Thrust',
      'Vorpal Thrust',
      'Lance Barrage',
      'Disembowel',
      'Spiral Blow',
      'Full Thrust',
      "Heavens' Thrust",
      'Chaos Thrust',
      'Chaotic Spring',
      'Fang and Claw',
      'Wheeling Thrust',
      'Drakesbane',
      'Piercing Talon',
      'Doom Spike',
      'Draconian Fury',
      'Sonic Thrust',
      'Coerthan Torment',
    ]),
  },
]

// The share (0-1) of an ability's hits that were sure to crit and to direct hit
function sureShare(name: string, casts: Cast[], guaranteed: Guaranteed): HitRates {
  let used = 0
  const sure = { crit: 0, directHit: 0 }
  const left = sureHits.map(() => 0)
  for (const cast of casts) {
    if (cast.name === name) used++
    sureHits.forEach(({ buff, uses, directHit, on }, i) => {
      if (cast.name === buff) left[i] = uses
      else if (left[i] && on.has(cast.name)) {
        left[i]!--
        if (cast.name !== name) return
        sure.crit++
        if (directHit) sure.directHit++
      }
    })
  }
  return {
    crit: guaranteed.crit.has(name) ? 1 : used ? sure.crit / used : 0,
    directHit: guaranteed.directHit.has(name) ? 1 : used ? sure.directHit / used : 0,
  }
}

const rdpsOf = (entries: TableEntry[], time: number) =>
  perSecond(
    entries.reduce((sum, e) => sum + toNum(e.totalRDPS), 0),
    time,
  )

// One player in one phase
export type Side = { phase: PhaseData; casts: Cast[]; rates?: HitRates }

// rDPS an ability did above (or below) what its hits do on average with this gear
function abilityLuck(name: string, entries: TableEntry[], { phase, casts }: Side, rates: HitRates, guaranteed: Guaranteed): number {
  const counts = hitCounts(entries)
  if (!counts.hits) return 0
  const sure = sureShare(name, casts, guaranteed)
  const crit = sure.crit + (1 - sure.crit) * rates.crit
  const directHit = sure.directHit + (1 - sure.directHit) * rates.directHit
  const expected = (1 + crit * (critMultiplier(rates.crit) - 1)) * (1 + directHit * (DIRECT_HIT - 1))
  return rdpsOf(entries, phase.activeTime) * counts.damage * (1 - expected / actualMultiplier(counts, rates.crit))
}

export type Luck = { rdps: number; expected: HitRates; actual: HitRates }

// Crit and direct hit luck over a phase. Undefined when the gear's rates aren't known or nothing hit.
export function luck(side: Side, guaranteed: Guaranteed): Luck | undefined {
  const { rates } = side
  if (!rates) return undefined
  let rdps = 0
  // Only the hits that could have gone either way
  const crit = { of: 0, hits: 0 }
  const directHit = { of: 0, hits: 0 }
  for (const [name, entries] of byName(side.phase.entries)) {
    rdps += abilityLuck(name, entries, side, rates, guaranteed)
    const counts = hitCounts(entries)
    const sure = sureShare(name, side.casts, guaranteed)
    crit.of += counts.hits * (1 - sure.crit)
    crit.hits += Math.max(0, counts.crits - counts.hits * sure.crit)
    directHit.of += counts.hits * (1 - sure.directHit)
    directHit.hits += Math.max(0, counts.directHits - counts.hits * sure.directHit)
  }
  if (!crit.of || !directHit.of) return undefined
  return { rdps, expected: rates, actual: { crit: crit.hits / crit.of, directHit: directHit.hits / directHit.of } }
}

export type Discrepancy = {
  name: string
  casts: number
  theirCasts: number
  rdps: number
  // Parts of the rDPS gap, where they can be told: from casting it more or less often, and from luck
  fromCasts?: number
  fromLuck?: number
  children?: Discrepancy[] // the abilities of a group. The table shows them when it's expanded.
}

export const phaseRdps = (phase: PhaseData) => rdpsOf(phase.entries, phase.activeTime)
export const phaseAdps = ({ entries, activeTime }: PhaseData) =>
  perSecond(
    entries.reduce((sum, e) => sum + toNum(e.totalADPS), 0),
    activeTime,
  )

// Phases this close in length are the same stretch of the fight
export const sameLength = (a: number, b: number) => Math.abs(a / b - 1) < 0.05

type Timed = { phase: PhaseData; length: number }

// Whether most of a phase's rDPS gap is one player needing less time for about the same damage. In a fight with timed phases
// the faster group kills the boss sooner and then waits, which FF Logs leaves out as downtime.
const MATTERS = 0.01
export function isSpeedGap(own: Timed, their: Timed): boolean {
  if (!sameLength(own.length, their.length)) return false
  const gap = phaseRdps(own.phase) - phaseRdps(their.phase)
  // The gap if both had needed the same time
  const time = (own.phase.activeTime + their.phase.activeTime) / 2
  const fromDamage = rdpsOf(own.phase.entries, time) - rdpsOf(their.phase.entries, time)
  return Math.abs(fromDamage) <= Math.abs(gap) / 2 && Math.abs(gap - fromDamage) >= phaseRdps(their.phase) * MATTERS
}

// Each ability's rDPS gap (negative: the selected player did less), biggest first
export function discrepancies(own: Side, their: Side, guaranteed: Guaranteed): Discrepancy[] {
  const luckOf = (entries: TableEntry[], side: Side, rates: HitRates) =>
    [...byName(entries)].reduce((sum, [name, group]) => sum + abilityLuck(name, group, side, rates, guaranteed), 0)

  const compare = ({ name, own: mine, their: theirs, parts }: AbilityPair): Discrepancy => {
    const names = parts.length ? parts.map((part) => part.name) : [name]
    const casts = own.casts.filter((c) => names.includes(c.name)).length
    const theirCasts = their.casts.filter((c) => names.includes(c.name)).length
    const theirRdps = rdpsOf(theirs, their.phase.activeTime)
    // Casts per second, so that a longer fight's extra casts aren't a gap
    const castRatio = perSecond(casts, own.phase.activeTime) / perSecond(theirCasts, their.phase.activeTime)
    return {
      name,
      casts,
      theirCasts,
      rdps: rdpsOf(mine, own.phase.activeTime) - theirRdps,
      fromCasts: Number.isFinite(castRatio) ? theirRdps * (castRatio - 1) : undefined,
      fromLuck: own.rates && their.rates ? luckOf(mine, own, own.rates) - luckOf(theirs, their, their.rates) : undefined,
      children: parts.length ? parts.map(compare) : undefined,
    }
  }
  return pairAbilities(own.phase.entries, their.phase.entries)
    .map(compare)
    .sort((a, b) => Math.abs(b.rdps) - Math.abs(a.rdps))
}

// MARK: Casts

export type Actions = Record<number, ActionInfo>

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0

// The usual time between GCDs (ms). The median, so neither the faster ones nor the pauses count.
export const gcdPace = (gcds: Cast[]) => median(gcds.slice(1).map((c, i) => c.start - gcds[i]!.start))

// Less than this between GCDs is latency and animation lock
const IDLE_FROM = 700

export type Idle = { start: number; end: number }

// When the player could have pressed a GCD and didn't. The GCD is taken from their own pace, so skill speed counts.
export function idleTimes(casts: Cast[], actions: Actions): Idle[] {
  const gcds = casts.filter((c) => actions[c.guid]?.gcd)
  const pace = gcdPace(gcds)
  return gcds.slice(1).flatMap((next, i) => {
    const cast = gcds[i]!
    // Some GCDs are longer than the others, and a long cast can outlast its GCD
    const gcd = actions[cast.guid]!.gcd!
    const free = Math.max(cast.start + Math.max(pace, gcd > 2500 ? gcd : 0), cast.end)
    return next.start - free > IDLE_FROM ? [{ start: free, end: next.start }] : []
  })
}

export const totalTime = (times: Idle[]) => times.reduce((sum, t) => sum + t.end - t.start, 0)

export type Cooldown = { guid: number; name: string; icon: string; uses: number; theirUses: number; held?: number; theirHeld?: number }

// GCDs with a cooldown shorter than this are just the rotation
const COOLDOWN_FROM = 20_000

// Abilities with a real cooldown: how often each player used them, and how long they sat ready between uses.
// all: both players' casts of the whole fight, whose shortest gap shows cooldowns that traits have shortened.
export function cooldowns(own: Cast[], their: Cast[], all: Cast[][], actions: Actions): Cooldown[] {
  const gaps = (casts: Cast[], guid: number) => {
    const uses = casts.filter((c) => c.guid === guid)
    return uses.slice(1).map((c, i) => c.start - uses[i]!.start)
  }
  const byGuid = new Map([...their, ...own].map((c) => [c.guid, c]))
  return [...byGuid.values()]
    .filter(({ guid }) => (actions[guid]?.recast ?? 0) >= COOLDOWN_FROM)
    .map(({ guid, name, icon }) => {
      const { recast, charges } = actions[guid]!
      const cooldown = Math.min(recast, ...all.flatMap((casts) => gaps(casts, guid)))
      const held = (casts: Cast[]) => {
        const between = gaps(casts, guid)
        return charges || !between.length ? undefined : between.reduce((sum, gap) => sum + gap - cooldown, 0)
      }
      return {
        guid,
        name,
        icon,
        uses: own.filter((c) => c.guid === guid).length,
        theirUses: their.filter((c) => c.guid === guid).length,
        held: held(own),
        theirHeld: held(their),
      }
    })
    .sort((a, b) => a.uses - a.theirUses - (b.uses - b.theirUses) || (b.held ?? 0) - (a.held ?? 0))
}
