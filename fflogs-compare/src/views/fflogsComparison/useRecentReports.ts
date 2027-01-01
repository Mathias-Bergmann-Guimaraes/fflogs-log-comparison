// A character's newest logs. My logs and My progress share them: what's kept in the browser right away, then what's new.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { NotVisibleError } from '@/api/fflogs'
import { sameCharacter, type FFLogsCharacter } from '@/api/fflogsCharacter'
import { useAuthStore } from '@/stores/authStore'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import type { RecentReports } from '@/types/fflogs'

const PAGE = 25
// How old the list may be before looking for new logs without being asked to
const CHECK_AFTER_MS = 2 * 60 * 1000

export const useLogs = defineStore('recentReports', () => {
  const store = useFFLogsStore()
  const auth = useAuthStore()
  const character = ref<FFLogsCharacter>()
  const found = ref<RecentReports>()
  const loading = ref(false)
  const error = ref<string>()
  let request = 0

  const reports = computed(() => found.value?.reports ?? [])
  const hasOlder = computed(() => !!found.value && reports.value.length < found.value.listed)
  // All that FF Logs lists, but there are more
  const capped = computed(() => !!found.value?.capped && !hasOlder.value)

  async function load(count: number) {
    if (!character.value) return
    const current = ++request
    error.value = undefined
    loading.value = true
    try {
      const result = await store.fetchRecentReports(character.value, count)
      if (current === request) found.value = result
    } catch (e) {
      if (current !== request) return
      // Hidden or gone: what was kept isn't to be seen either
      if (e instanceof NotVisibleError) found.value = undefined
      error.value = errorMessage(e)
    } finally {
      if (current === request) loading.value = false
    }
  }

  // As many as there are, in whole pages
  const count = () => Math.max(1, Math.ceil(reports.value.length / PAGE)) * PAGE
  const refresh = () => load(count())
  const loadOlder = () => load(count() + PAGE)

  function reset() {
    request++
    character.value = undefined
    found.value = undefined
    loading.value = false
    error.value = undefined
  }

  async function show(now: FFLogsCharacter) {
    if (!sameCharacter(now, character.value)) {
      reset()
      character.value = now
      const current = request
      loading.value = true
      const kept = await store.keptRecentReports(now)
      if (current !== request) return
      loading.value = false
      found.value = kept
    }
    if (!loading.value && Date.now() - (found.value?.at ?? 0) > CHECK_AFTER_MS) await refresh()
  }

  // Another account
  watch(() => auth.user?.id, reset)

  return { found, reports, loading, error, hasOlder, capped, refresh, loadOlder, show }
})

export function useRecentReports(character: () => FFLogsCharacter) {
  const logs = useLogs()
  const show = () => void logs.show(character())
  watch(character, show, { immediate: true })
  // Back from the game: there may be new pulls
  const onVisible = () => {
    if (!document.hidden) show()
  }
  document.addEventListener('visibilitychange', onVisible)
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))
  return logs
}
