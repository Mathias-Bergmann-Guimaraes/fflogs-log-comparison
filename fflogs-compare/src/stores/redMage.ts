// What sets one Red Mage apart from another: melee combos, procs and mana
import type { Cast, PhaseRange, PlayerFight, RedMageLog } from '@/types/fflogs'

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

const inRange = (time: number, { startTime, endTime }: PhaseRange) => time >= startTime && time < endTime

// Mana lost to a full gauge. The logs don't have the gauge, so this replays it from the casts of the whole fight.
function overcaps(casts: Cast[], deaths: number[]): { time: number; mana: number }[] {
  const lost: { time: number; mana: number }[] = []
  let black = 0
  let white = 0
  let free = 0
  let died = 0
  for (const { name, start, end } of casts) {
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
    if (newBlack > black || newWhite > white) lost.push({ time: end, mana: newBlack - black + newWhite - white })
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

// Procs that were replaced by a new one, or ran out
function wastedProcs(casts: Cast[], { procs }: RedMageLog) {
  return procs.filter(({ type, timestamp, ability }) => {
    if (type !== 'removebuff') return type === 'refreshbuff'
    const spell = ability.name.replace(' Ready', '')
    return !casts.some((c) => c.name === spell && Math.abs(c.end - timestamp) < PROC_DELAY)
  })
}

export type RedMageStats = {
  combos: number
  cutShort: number
  perEmbolden?: number // combo steps in each Embolden; missing without one
  procs: number
  wastedProcs: number
  jolts: number
  overcapped: number
  hardcasts: number
}

// One phase of a Red Mage's fight. Undefined for any other job.
export function redMageStats({ casts, ranges, redMage }: PlayerFight, range: PhaseRange): RedMageStats | undefined {
  if (!redMage) return undefined
  const fightEnd = ranges.at(-1)!.endTime
  const here = casts.filter((c) => inRange(c.start, range))
  const combos = meleeCombos(casts).filter(([first]) => inRange(first!.start, range))
  const emboldens = here.filter((c) => c.name === 'Embolden')
  const emboldened = casts.filter((c) => COMBO_STEPS.has(c.name) && emboldens.some((e) => c.start >= e.start && c.start < e.start + EMBOLDEN))
  return {
    combos: combos.length,
    // One that was still going when the fight ended wasn't dropped
    cutShort: combos.filter((c) => !c.some((step) => step.name === COMBO_END) && c.at(-1)!.start + 2 * GCD < fightEnd).length,
    perEmbolden: emboldens.length ? emboldened.length / emboldens.length : undefined,
    procs: redMage.procs.filter((p) => p.type !== 'removebuff' && inRange(p.timestamp, range)).length,
    wastedProcs: wastedProcs(casts, redMage).filter((p) => inRange(p.timestamp, range)).length,
    jolts: here.filter((c) => c.name === 'Jolt III').length,
    overcapped: overcaps(casts, redMage.deaths)
      .filter((o) => inRange(o.time, range))
      .reduce((sum, o) => sum + o.mana, 0),
    hardcasts: here.filter((c) => LONG_SPELLS.includes(c.name) && c.end - c.start > GCD).length,
  }
}
