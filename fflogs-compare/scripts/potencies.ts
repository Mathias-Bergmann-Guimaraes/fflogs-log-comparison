// Reads every job's potencies at level 100 from the official job guide and writes src/constants/potencies.ts.
// Run after a patch that changes them, and set the job's date in validSince by the patch notes: npm run potencies
import { writeFile } from 'node:fs/promises'
import type { ActionPotency } from '../src/constants/potencies.ts'
import { jobsByRole } from '../src/constants/jobs.ts'

const GUIDE = 'https://na.finalfantasyxiv.com/jobguide'

// Since when the guide's potencies are in the game, from the official patch notes. Nothing that deals damage changed in 7.55-7.58.
const PATCH_7_4 = '2025-12-16T10:00:00Z'
const PATCH_7_5 = '2026-04-28T10:00:00Z'
const validSince: Record<string, string> = {
  Warrior: PATCH_7_5,
  Samurai: PATCH_7_5,
  Reaper: PATCH_7_5,
  Viper: PATCH_7_5,
  Summoner: PATCH_7_5,
  Sage: PATCH_7_5,
}

// A Viper's finishers are always combos, whose potency without one (160) the guide leaves out. It's only needed for the bonus
// FF Logs gives the hit.
const VIPER_FINISHERS = ['hindsting strike', 'hindsbane fang', 'flanksting strike', 'flanksbane fang']
const VIPER_FINISHER_BASE = 160

const number = (text: string) => Number(text.replace(/,/g, ''))
// What FF Logs gives as a hit's bonusPercent: how much of its potency came from a combo or from where the player stood
const bonusOf = (potency: number, base: number) => Math.floor(((potency - base) / potency) * 100)

const entities: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ' }
const toText = (html: string) =>
  html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&(\w+);/g, (all, name: string) => entities[name] ?? all)
    .replace(/’/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()

// Name and description of a job's PvE actions
function actionsOf(page: string) {
  return [...page.matchAll(/<tr[^>]*id="pve_\w+"(.*?)<\/tr>/gs)].flatMap(([, row]) => {
    const name = row!.match(/<strong>(.*?)<\/strong>/s)?.[1]
    const cells = [...row!.matchAll(/<td[^>]*>(.*?)<\/td>/gs)]
    return name && cells.length ? [{ name: toText(name).toLowerCase(), text: toText(cells.at(-1)![1]!) }] : []
  })
}

function parse(name: string, text: string): ActionPotency | undefined {
  // The guide misses some line breaks ("with a potency of 400.Divine Might Potency: 500")
  const all = text.replace(/(\d|\.)(?=(?:[A-Z][\w']* )+(?:Potency|Effect|Bonus)\b)/g, '$1\n')
  const lines = all.split('\n').filter((line) => !/cure|heal|HP/i.test(line) || /potency of [\d,]+ (?:for|to)/.test(line))
  const find = (pattern: RegExp) => {
    for (const line of lines) if (pattern.test(line)) return number(line.match(pattern)![1]!)
    return undefined
  }

  // It grows with a gauge, and the logs don't have those
  if (/Potency increases|Potency is increased by|maximum of \d+ charges? .*potency/i.test(all)) return undefined

  const less = all.match(/(\d+)% less for all remaining/)
  const rest = less ? { rest: 1 - Number(less[1]) / 100 } : {}

  const overTime = lines.findIndex((line) => /over time|windstorm|Effect: (Venom|Poison)$/i.test(line))
  const tickLine = overTime < 0 ? undefined : lines.slice(overTime).find((line) => /^Potency: \d/.test(line))
  const tick = tickLine ? { tick: number(tickLine.slice(9)) } : {}

  const base = find(/(?:potency|ot?ency) of ([\d,]+)/i)
  if (!base) return tickLine ? { hit: [], ...tick } : undefined
  // What's put on the ground only ticks
  if (lines[0]!.startsWith('Creates a patch of')) return { hit: [], tick: base }

  const combo = find(/^Combo Potency: ([\d,]+)/)
  const sided = find(/^([\d,]+) when executed from a target's/)
  const sidedCombo = find(/^(?:Rear|Flank) Combo Potency: ([\d,]+)/)
  // Under an effect, by name: "Requiescat Potency: 700"
  const boosted = lines.flatMap((line) => {
    const found = line.match(/^(?!Combo|Rear|Flank)[A-Z][\w' -]* Potency: ([\d,]+)/) ?? line.match(/[Pp]otency is increased to ([\d,]+)/)
    return found ? [number(found[1]!)] : []
  })
  const sidedBoosted = find(/^(?:Rear|Flank) (?!Combo)[\w' -]*Potency: ([\d,]+)/)
  const more = find(/^Potencies are increased by ([\d,]+) while/)

  const hit = new Set([base, ...boosted])
  const bonus: Record<number, number[]> = {}
  const add = (potency: number | undefined, without: number) => {
    if (potency) bonus[bonusOf(potency, without)] = [...new Set([...(bonus[bonusOf(potency, without)] ?? []), potency])]
  }
  const withBonus = (extra: number) => {
    const plain = VIPER_FINISHERS.includes(name) ? VIPER_FINISHER_BASE : base
    if (plain !== base) add(base + extra, plain + extra)
    for (const potency of [sided, combo, sidedCombo]) add(potency && potency + extra, plain + extra)
  }
  withBonus(0)
  if (more) {
    hit.add(base + more)
    withBonus(more)
  }
  if (sidedBoosted) add(sidedBoosted, boosted[0]!)
  return { hit: [...hit].sort((a, b) => a - b), ...(Object.keys(bonus).length && { bonus }), ...rest, ...tick }
}

// Actions that the logs name differently, or that the guide describes as part of another
function others(actions: { name: string; text: string }[]): [string, ActionPotency][] {
  const textOf = (name: string) => actions.find((action) => action.name === name)?.text ?? ''
  const found: [string, ActionPotency][] = []
  // "Inferno Effect: Deals fire damage to ... with a potency of 800 for the first enemy, and 50% less for all remaining enemies"
  for (const { text } of actions.filter((action) => action.name.startsWith('summon '))) {
    for (const [, name, potency, less] of text.matchAll(/^([\w ]+) Effect: Deals .*?potency of ([\d,]+) for the first enemy, and (\d+)% less/gm))
      found.push([name!.toLowerCase(), { hit: [number(potency!)], rest: 1 - Number(less) / 100 }])
  }
  // A dance's finish, by how many of its steps were right
  for (const dance of ['standard finish', 'technical finish']) {
    const text = textOf(dance)
    const rest = 1 - Number(text.match(/(\d+)% less/)?.[1]) / 100
    for (const [, steps, potency] of text.matchAll(/^(\d) Steps?: ([\d,]+)$/gm)) {
      const count = ['', 'single ', 'double ', 'triple ', 'quadruple '][Number(steps)]
      found.push([`${count}${dance}`, { hit: [number(potency!)], rest }])
    }
  }
  const repertoire = [...textOf('pitch perfect').matchAll(/^\d Repertoire Stacks?: ([\d,]+)/gm)].map((match) => number(match[1]!))
  if (repertoire.length) found.push(['pitch perfect', { hit: repertoire, rest: 0.5 }])
  for (const [, name, potency] of textOf('earthly star').matchAll(/(Stellar \w+) dealing .*?potency of ([\d,]+)/g))
    found.push([name!.toLowerCase(), { hit: [number(potency!)] }])
  // The shadows of these two copy their master's actions with potencies of their own
  const bunshin = textOf('bunshin')
  if (bunshin) {
    const area = { hit: [number(bunshin.match(/Area Attack Potency: ([\d,]+)/)![1]!)] }
    found.push(['bunshin/*', { hit: [number(bunshin.match(/Melee Attack Potency: ([\d,]+)/)![1]!)] }])
    found.push(['bunshin/death blossom', area], ['bunshin/hakke mujinsatsu', area])
    found.push(['bunshin/phantom kamaitachi', parse('', textOf('phantom kamaitachi'))!])
  }
  const shadow = textOf('living shadow')
  if (shadow) {
    found.push(['living shadow/*', { hit: [number(shadow.match(/Simulacrum Attack Potency: ([\d,]+)/)![1]!)] }])
    for (const [, name, potency, less] of shadow.matchAll(/^(\w+) Potency: ([\d,]+) for the first enemy, and (\d+)% less/gm))
      found.push([`living shadow/${name!.toLowerCase()}`, { hit: [number(potency!)], rest: 1 - Number(less) / 100 }])
  }
  return found
}

const potencies: Record<string, Record<string, ActionPotency>> = {}
for (const job of jobsByRole.flatMap((role) => role.jobs)) {
  const res = await fetch(`${GUIDE}/${job.toLowerCase()}/`)
  if (!res.ok) throw new Error(`${job}: the job guide returned ${res.status}`)
  const actions = actionsOf(await res.text())
  const parsed = actions.flatMap(({ name, text }): [string, ActionPotency][] => {
    const potency = parse(name, text)
    return potency ? [[name, potency]] : []
  })
  if (!parsed.length) throw new Error(`${job}: found no potencies, the job guide must have changed`)
  potencies[job] = Object.fromEntries([...parsed, ...others(actions)])
}

await writeFile(
  'src/constants/potencies.ts',
  `// Generated by scripts/potencies.ts from the official job guide. Don't edit by hand.

// hit: its potency. Several when an effect changes it.
// bonus: with a combo or a positional, by the share of it (%) that came from that. rest: the share (0-1) every enemy but the
// first takes. tick: of each tick of its damage over time.
export type ActionPotency = { hit: number[]; bonus?: Record<number, number[]>; rest?: number; tick?: number }

// Since when a job's potencies are these
export const potenciesSince: Record<string, string> = ${JSON.stringify(
    Object.fromEntries(Object.keys(potencies).map((job) => [job, validSince[job] ?? PATCH_7_4])),
  )}

// By job and the action's name in lower case, at level 100. A pet's are after its own name if they differ (* for any other).
export const potencies: Record<string, Record<string, ActionPotency>> = ${JSON.stringify(potencies)}
`,
)
