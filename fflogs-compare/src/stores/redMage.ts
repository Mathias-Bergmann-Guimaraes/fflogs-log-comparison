// What sets one Red Mage apart from another: melee combos, procs and mana
import { formatSeconds, groupBy } from '@/stores/fflogsUtils'
import type { Cast, PhaseRange, PlayerFight, RedMageLog, ReportEvent, TableData } from '@/types/fflogs'
import { toNum } from '@/types/typesUtils'

// The steps of the melee combo, single target and AoE, and what each costs of both manas
const COSTS: Record<string, number> = {
  'Enchanted Riposte': 20,
  'Enchanted Zwerchhau': 15,
  'Enchanted Redoublement': 15,
  'Enchanted Moulinet': 20,
  'Enchanted Moulinet Deux': 15,
  'Enchanted Moulinet Trois': 15,
}
const COMBO_STARTS = ['Enchanted Riposte', 'Enchanted Moulinet']
const COMBO_END = 'Resolution'
const COMBO_STEPS = new Set([...Object.keys(COSTS), 'Verflare', 'Verholy', 'Scorch', COMBO_END])

// Black and white mana gained
const GAINS: Record<string, [black: number, white: number]> = {
  'Verthunder III': [6, 0],
  'Veraero III': [0, 6],
  'Verthunder II': [7, 0],
  'Veraero II': [0, 7],
  Verfire: [5, 0],
  Verstone: [0, 5],
  Verflare: [11, 0],
  Verholy: [0, 11],
  Scorch: [4, 4],
  Resolution: [4, 4],
  'Jolt III': [2, 2],
  Impact: [3, 3],
  'Grand Impact': [3, 3],
}
const MAX_MANA = 100
// With a bigger difference than this between the two, the lower one fills half as fast
const MAX_IMBALANCE = 30
// The steps Manafication makes free
const FREE_STEPS = 3

const EMBOLDEN = 20_000
const GCD = 2500
// These take 5 seconds, unless Dualcast, Swiftcast or Acceleration makes them instant
const LONG_SPELLS = ['Verthunder III', 'Veraero III', 'Impact']
// A proc is used up this close to its spell landing
const PROC_DELAY = 1500

// The spells that give each proc
const PROC_SOURCES: Record<string, string[]> = {
  Verfire: ['Verthunder III', 'Verflare'],
  Verstone: ['Veraero III', 'Verholy'],
}

const inRange = (time: number, { startTime, endTime }: PhaseRange) => time >= startTime && time < endTime

// Mana lost to a full gauge. The logs don't have the gauge, so this replays it from the casts of the whole fight.
function overcaps(casts: Cast[], deaths: number[]): Overcap[] {
  const lost: Overcap[] = []
  let black = 0
  let white = 0
  let free = 0
  let died = 0
  for (const cast of casts) {
    const { name, start } = cast
    for (; died < deaths.length && deaths[died]! < start; died++) black = white = free = 0

    if (name === 'Manafication') free = FREE_STEPS
    const cost = COSTS[name] ?? (name === 'Enchanted Reprise' ? 5 : 0)
    if (COSTS[name] && free) free--
    else {
      black = Math.max(0, black - cost)
      white = Math.max(0, white - cost)
    }

    const [blackGain, whiteGain] = GAINS[name] ?? [0, 0]
    const newBlack = black + (white - black > MAX_IMBALANCE ? Math.floor(blackGain / 2) : blackGain)
    const newWhite = white + (black - white > MAX_IMBALANCE ? Math.floor(whiteGain / 2) : whiteGain)
    black = Math.min(MAX_MANA, newBlack)
    white = Math.min(MAX_MANA, newWhite)
    const mana = newBlack - black + newWhite - white
    if (mana) lost.push({ ...momentOf(cast, `${name}, ${mana} too much`), mana })
  }
  return lost
}

// Each melee combo's steps
function meleeCombos(casts: Cast[]): Cast[][] {
  const combos: Cast[][] = []
  for (const cast of casts) {
    if (COMBO_STARTS.includes(cast.name)) combos.push([cast])
    else if (COMBO_STEPS.has(cast.name)) combos.at(-1)?.push(cast)
  }
  return combos
}

// When Embolden was up during a phase, also from one cast just before it. No other job has it.
export const emboldenTimes = (casts: Cast[], range: PhaseRange) =>
  casts
    .filter((c) => c.name === 'Embolden' && c.start < range.endTime && c.start + EMBOLDEN > range.startTime)
    .map((c) => ({ cast: c, start: Math.max(c.start, range.startTime), end: Math.min(c.start + EMBOLDEN, range.endTime) }))

// The Red Mage's own buff, for 10% more magic damage. The party gets another one.
const EMBOLDEN_BUFF = '1001239'
const EMBOLDEN_BONUS = 1.1

// How long after the cast (ms) to look for what it boosted. A spell counts from when it's cast, and can land after the
// buff is gone; a DoT from the party keeps ticking with it.
export const EMBOLDEN_HITS = EMBOLDEN + 4000
export const EMBOLDEN_PARTY = EMBOLDEN + 40_000

// Of the spells at level 100 since patch 7.4, which also gave Embolden its 10%. From the official job guide.
const POTENCIES: Record<string, number> = {
  'Jolt III': 360,
  'Verthunder III': 440,
  'Veraero III': 440,
  Verfire: 380,
  Verstone: 380,
  'Verthunder II': 140,
  'Veraero II': 140,
  Impact: 210,
  'Grand Impact': 600,
  'Enchanted Riposte': 340,
  'Enchanted Zwerchhau': 190,
  'Enchanted Redoublement': 190,
  'Enchanted Reprise': 420,
  'Enchanted Moulinet': 130,
  'Enchanted Moulinet Deux': 140,
  'Enchanted Moulinet Trois': 150,
  Verflare: 650,
  Verholy: 650,
  Scorch: 750,
  Resolution: 850,
  'Vice of Thorns': 950,
  Prefulgence: 1200,
}
const COMBO_POTENCIES: Record<string, number> = { 'Enchanted Zwerchhau': 380, 'Enchanted Redoublement': 560 }
// These do 55% less to every enemy but the first
const FALLOFF_SPELLS = ['Grand Impact', 'Verflare', 'Verholy', 'Scorch', 'Resolution', 'Vice of Thorns', 'Prefulgence']
const FALLOFF = 0.45
const ACCELERATION = 20_000
const ACCELERATED_IMPACT = 50
const ACCELERATED = ['Verthunder III', 'Veraero III', 'Impact']
// Single target spells without a combo, cast all fight long
const FILLERS = ['Jolt III', 'Verthunder III', 'Veraero III', 'Verfire', 'Verstone']

export type BoostedAbility = { name: string; icon: string; uses: number; damage: number; added: number }
export type EmboldenBoost = {
  abilities: BoostedAbility[] // biggest first
  casts: Cast[] // the ones it boosted
  damage: number // of those, with the bonus
  added: number // how much of it was the bonus
  party: number // damage it added for everyone else
  // The same in potency, without the bonus in damage's. Missing when it isn't known for every ability, or below level 96.
  potency?: { damage: number; added: number; party?: number }
}

// Whether Acceleration made an Impact stronger: it goes to the first of these spells after it
function isAccelerated(impact: Cast, casts: Cast[]) {
  const last = casts.filter((c) => c.start < impact.start && (c.name === 'Acceleration' || ACCELERATED.includes(c.name))).at(-1)
  return last?.name === 'Acceleration' && impact.start - last.start < ACCELERATION
}

// Of an ability's hits by these casts of it
function potencyOf(name: string, hits: ReportEvent[], own: Cast[], casts: Cast[]): number | undefined {
  const potency = POTENCIES[name]
  if (!potency) return
  if (FALLOFF_SPELLS.includes(name)) return potency * (own.length + FALLOFF * (hits.length - own.length))
  const combo = COMBO_POTENCIES[name]
  // FF Logs gives the hits of a combo a bonus
  if (combo) return hits.reduce((sum, hit) => sum + (hit.bonusPercent ? combo : potency), 0)
  if (name !== 'Impact') return potency * hits.length
  return hits.reduce((sum, hit) => {
    const cast = own.filter((c) => c.end <= hit.timestamp).at(-1)
    return sum + potency + (cast && isAccelerated(cast, casts) ? ACCELERATED_IMPACT : 0)
  }, 0)
}

// What a potency of theirs does without Embolden, over the whole fight so that one lucky crit doesn't matter
function damagePerPotency({ casts, phases }: PlayerFight) {
  const emboldens = casts.filter((c) => c.name === 'Embolden')
  const isBoosted = (cast: Cast) => emboldens.some((e) => cast.end >= e.start && cast.end < e.start + EMBOLDEN)
  const fillers = casts.filter((c) => FILLERS.includes(c.name))
  const potency = fillers.reduce((sum, c) => sum + POTENCIES[c.name]! * (isBoosted(c) ? EMBOLDEN_BONUS : 1), 0)
  const entries = Object.values(phases).flatMap((phase) => phase.entries)
  return potency && entries.filter((e) => FILLERS.includes(e.name)).reduce((sum, e) => sum + e.total, 0) / potency
}

// What an Embolden added, by the buffs FF Logs lists for each hit: physical ones never have it, and neither does a spell
// that was already on its way when it was cast.
export function emboldenBoost(fight: PlayerFight, events: ReportEvent[], table: TableData): EmboldenBoost {
  const hits = events.filter((e) => e.type === 'damage' && e.buffs?.split('.').includes(EMBOLDEN_BUFF))
  const { casts } = fight
  const boosted = new Set<Cast>()
  // Lower levels have other potencies, and no Grand Impact
  let potency: number | undefined = casts.some((c) => c.name === 'Grand Impact') ? 0 : undefined
  const abilities = [...groupBy(hits, (hit) => hit.ability.name)].map(([name, group]): BoostedAbility => {
    // Each hit is of the last cast before it landed. One cast can hit several enemies.
    const own = new Set(group.flatMap((hit) => casts.filter((c) => c.name === name && c.end <= hit.timestamp).at(-1) ?? []))
    own.forEach((cast) => boosted.add(cast))
    const ofAbility = potencyOf(name, group, [...own], casts)
    potency = potency === undefined || ofAbility === undefined ? undefined : potency + ofAbility
    const damage = group.reduce((sum, hit) => sum + hit.amount, 0)
    return { name, icon: group[0]!.ability.abilityIcon, uses: own.size, damage, added: damage - damage / EMBOLDEN_BONUS }
  })
  const given = (table.entries ?? []).filter((entry) => entry.name === 'Embolden')
  const party = given.reduce((sum, entry) => sum + toNum(entry.totalRDPSGiven), 0)
  const perPotency = damagePerPotency(fight)
  return {
    abilities: abilities.sort((a, b) => b.damage - a.damage),
    casts: [...boosted],
    damage: abilities.reduce((sum, a) => sum + a.damage, 0),
    added: abilities.reduce((sum, a) => sum + a.added, 0),
    party,
    potency:
      potency === undefined
        ? undefined
        : { damage: potency, added: potency * (EMBOLDEN_BONUS - 1), party: perPotency ? party / perPotency : undefined },
  }
}

// What went wrong in each Embolden: the other spells cast in it, and the steps that came after it
function emboldenMoment(embolden: Cast, casts: Cast[], combos: Cast[][]): Embolden {
  const end = embolden.start + EMBOLDEN
  const during = casts.filter((c) => c.start >= embolden.start && c.start < end)
  const steps = during.filter((c) => COMBO_STEPS.has(c.name)).length
  const others = during.filter((c) => c.name in GAINS && !COMBO_STEPS.has(c.name))
  const late = combos.filter((combo) => during.includes(combo[0]!)).flatMap((combo) => combo.filter((c) => c.start >= end))
  const text = [
    `${steps} combo ${steps === 1 ? 'step' : 'steps'}`,
    others.length && `also cast ${listNames(others)}`,
    late.length && `${listNames(late)} came after it ended`,
  ]
  return { ...momentOf(embolden, text.filter(Boolean).join(', ')), steps }
}

// "Jolt III, Verfire ×2"
const listNames = (casts: Cast[]) =>
  [...groupBy(casts, (c) => c.name)].map(([name, { length }]) => (length > 1 ? `${name} ×${length}` : name)).join(', ')

const spellOf = (proc: RedMageLog['procs'][number]) => proc.ability.name.replace(' Ready', '')

// Procs that were replaced by a new one, or ran out
function wastedProcs(casts: Cast[], { procs, deaths }: RedMageLog, range: PhaseRange): Moment[] {
  const near = (time: number, timestamp: number) => Math.abs(time - timestamp) < PROC_DELAY
  return procs.flatMap((proc, i) => {
    const { type, timestamp } = proc
    if (!inRange(timestamp, range)) return []
    const spell = spellOf(proc)
    const icon = casts.find((c) => c.name === spell)?.icon
    if (type === 'refreshbuff') {
      const source = casts.filter((c) => PROC_SOURCES[spell]?.includes(c.name) && near(c.end, timestamp)).at(-1)
      const text = `${spell} was still ready when ${source?.name ?? 'a spell'} gave another`
      return { time: Math.max(range.startTime, source?.start ?? timestamp), text, icon }
    }
    if (type !== 'removebuff' || casts.some((c) => c.name === spell && near(c.end, timestamp))) return []
    if (deaths.some((death) => near(death, timestamp))) return { time: timestamp, text: `${spell} lost by dying`, icon }
    const gained = procs
      .slice(0, i)
      .filter((p) => p.type !== 'removebuff' && spellOf(p) === spell)
      .at(-1)
    const after = gained ? ` after ${Math.round((timestamp - gained.timestamp) / 1000)}s` : ''
    return { time: timestamp, text: `${spell} ran out${after}`, icon }
  })
}

// The procs that were there for the whole of a cast. One that goes during it was used by the spell before.
function readyProcs({ start, end }: Cast, { procs }: RedMageLog): string[] {
  return Object.keys(PROC_SOURCES).filter((spell) => {
    const own = procs.filter((p) => spellOf(p) === spell)
    const last = own.filter((p) => p.timestamp <= start).at(-1)
    return last && last.type !== 'removebuff' && !own.some((p) => p.type === 'removebuff' && p.timestamp > start && p.timestamp <= end)
  })
}

// When something happened, in the report's time (ms), and what
export type Moment = { time: number; text: string; icon?: string }
type Overcap = Moment & { mana: number }
type Embolden = Moment & { steps: number }

const momentOf = ({ start, icon }: Cast, text: string): Moment => ({ time: start, text, icon })

export type RedMageStats = {
  combos: Moment[]
  cutShort: Moment[]
  emboldens: Embolden[]
  procs: number
  wastedProcs: Moment[]
  jolts: Moment[]
  overcaps: Overcap[]
  hardcasts: Moment[]
}

// One phase of a Red Mage's fight. Undefined for any other job.
export function redMageStats({ casts, ranges, redMage }: PlayerFight, range: PhaseRange): RedMageStats | undefined {
  if (!redMage) return undefined
  const fightEnd = ranges.at(-1)!.endTime
  const here = casts.filter((c) => inRange(c.start, range))
  const allCombos = meleeCombos(casts)
  const combos = allCombos.filter(([first]) => inRange(first!.start, range))
  return {
    combos: combos.map(([first]) => momentOf(first!, first!.name)),
    // One that was still going when the fight ended wasn't dropped
    cutShort: combos
      .filter((c) => !c.some((step) => step.name === COMBO_END) && c.at(-1)!.start + 2 * GCD < fightEnd)
      .map((c) => momentOf(c.at(-1)!, `Stopped after ${c.at(-1)!.name}`)),
    emboldens: here.filter((c) => c.name === 'Embolden').map((c) => emboldenMoment(c, casts, allCombos)),
    procs: redMage.procs.filter((p) => p.type !== 'removebuff' && inRange(p.timestamp, range)).length,
    wastedProcs: wastedProcs(casts, redMage, range),
    jolts: here
      .filter((c) => c.name === 'Jolt III')
      .map((c) => {
        const ready = readyProcs(c, redMage)
        return momentOf(c, ready.length ? `${ready.join(' and ')} ${ready.length > 1 ? 'were' : 'was'} ready` : 'No proc was ready')
      }),
    overcaps: overcaps(casts, redMage.deaths).filter((o) => inRange(o.time, range)),
    hardcasts: here
      .filter((c) => LONG_SPELLS.includes(c.name) && c.end - c.start > GCD)
      .map((c) => momentOf(c, `${c.name}, ${formatSeconds(c.end - c.start)}`)),
  }
}
