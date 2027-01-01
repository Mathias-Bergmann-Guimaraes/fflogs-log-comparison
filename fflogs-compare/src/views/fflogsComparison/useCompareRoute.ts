import { computed } from 'vue'
import { useRoute, useRouter, type LocationQueryValue } from 'vue-router'
import type { OpponentFilters } from '@/types/fflogs'

// A hand-picked opponent: a player by their id in a report
export type PickedOpponent = { code: string; fightID: number; playerID: number }

// The pages of the comparison (see the router). A fight stays on the one it was opened from
export type ComparePage = 'compareReport' | 'compareLogs' | 'compareProgress'

// What the page compares. It all lives in the URL, so a link shows someone else the same comparison and Back works.
export type Comparison = {
  page: ComparePage
  report?: string
  fight?: number | 'last'
  player?: number
  vs: PickedOpponent[]
  filters: OpponentFilters
}

type QueryValue = LocationQueryValue | LocationQueryValue[] | undefined

const CODE = /^(a:)?[a-z0-9]+$/i
const first = (value: QueryValue) => (Array.isArray(value) ? value[0] : value) ?? undefined
const positive = (value: QueryValue) => (/^\d{1,9}$/.test(first(value) ?? '') ? Number(first(value)) || undefined : undefined)

function parsePicked(value: LocationQueryValue): PickedOpponent[] {
  const [code = '', fight, player] = (value ?? '').split('.')
  const fightID = positive(fight)
  const playerID = positive(player)
  return CODE.test(code) && fightID && playerID ? [{ code, fightID, playerID }] : []
}

export const samePick = (a: PickedOpponent, b: PickedOpponent) => a.code === b.code && a.fightID === b.fightID && a.playerID === b.playerID

export function useCompareRoute() {
  const route = useRoute()
  const router = useRouter()

  const comparison = computed<Comparison>(() => {
    const { report, fight, player, vs, region, patch, time } = route.query
    const code = first(report)
    return {
      page: route.name === 'compareLogs' || route.name === 'compareProgress' ? route.name : 'compareReport',
      report: code && CODE.test(code) ? code : undefined,
      fight: first(fight) === 'last' ? 'last' : positive(fight),
      player: positive(player),
      vs: [vs ?? []].flat().flatMap(parsePicked),
      filters: { region: first(region), patch: positive(patch), time: positive(time) },
    }
  })

  function to(changes: Partial<Comparison>) {
    const { page, report, fight, player, vs, filters } = { ...comparison.value, ...changes }
    return { name: page, query: { report, fight, player, vs: vs.map((v) => `${v.code}.${v.fightID}.${v.playerID}`), ...filters } }
  }

  // replace: for filling in what the user didn't choose, which Back shouldn't stop at
  function update(changes: Partial<Comparison>, { replace = false } = {}) {
    return router[replace ? 'replace' : 'push'](to(changes))
  }

  // For someone else, whose own logs the other pages would lead to
  const shareLink = () => new URL(router.resolve(to({ page: 'compareReport' })).href, window.location.origin).href

  return { comparison, to, update, shareLink }
}
