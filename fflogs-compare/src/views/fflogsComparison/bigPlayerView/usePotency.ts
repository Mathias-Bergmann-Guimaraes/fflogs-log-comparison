import { computed, shallowReactive } from 'vue'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { hitPotencies, hitsIn, type PotencyLog } from '@/stores/potency'
import type { PhaseRange, PlayerFight } from '@/types/fflogs'

// Shared by everything that shows a fight: its phases and its player's card
const loaded = shallowReactive(new WeakMap<PlayerFight, PotencyLog>())
const failed = shallowReactive(new WeakMap<PlayerFight, string>())

// Only what a comparison has loaded already
export const loadedPotency = (fight: PlayerFight) => loaded.get(fight)

// The potency of a player's hits in a phase. Every hit of the fight has to load for it: load() does that, for all who use it.
export function usePotency(fight: () => PlayerFight, range: () => PhaseRange | undefined) {
  const store = useFFLogsStore()
  const log = computed(() => loaded.get(fight()))
  const error = computed(() => failed.get(fight()))

  async function load() {
    const current = fight()
    failed.delete(current)
    if (log.value) return
    try {
      loaded.set(current, hitPotencies(current, await store.fetchHits(current)))
    } catch (e) {
      failed.set(current, errorMessage(e))
    }
  }

  const hits = computed(() => {
    const phase = range()
    return log.value && phase ? hitsIn(log.value.hits, phase, fight().ranges) : []
  })

  return { log, error, hits, load }
}
