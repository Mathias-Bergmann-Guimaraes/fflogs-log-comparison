import { computed, ref, shallowRef } from 'vue'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import type { EmboldenBoost } from '@/stores/redMage'
import type { Cast, PlayerFight } from '@/types/fflogs'

// The Embolden picked on the timeline, and what it added. That loads when it's picked, once for each.
export function useEmbolden() {
  const store = useFFLogsStore()
  const loaded = new Map<Cast, EmboldenBoost>()

  const picked = shallowRef<{ fight: PlayerFight; cast: Cast }>()
  const boost = shallowRef<EmboldenBoost>()
  const error = ref<string>()

  async function pick(fight: PlayerFight, cast: Cast) {
    picked.value = { fight, cast }
    boost.value = loaded.get(cast)
    error.value = undefined
    if (boost.value) return
    try {
      const result = await store.fetchEmbolden(fight, cast)
      loaded.set(cast, result)
      // Another one was picked while this one loaded
      if (picked.value?.cast === cast) boost.value = result
    } catch (e) {
      if (picked.value?.cast === cast) error.value = errorMessage(e)
    }
  }

  function close() {
    picked.value = undefined
    boost.value = undefined
    error.value = undefined
  }

  const boostedAt = computed(() => new Set(boost.value?.casts.map((c) => c.start)))

  return { picked, boost, error, boostedAt, pick, close }
}
