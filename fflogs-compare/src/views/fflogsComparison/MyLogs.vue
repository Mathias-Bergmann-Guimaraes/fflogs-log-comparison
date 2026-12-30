<template>
  <a-alert v-if="error && !reports.length" type="error" show-icon :message="error">
    <template #action><a-button size="small" @click="load(1)">Try again</a-button></template>
  </a-alert>
  <a-skeleton v-else-if="loading && !reports.length" active />
  <a-empty v-else-if="!reports.length" description="No public logs yet" />
  <template v-else>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 pb-4">
      <a-radio-group v-model:value="view" aria-label="Show logs as">
        <a-radio-button value="cards"><appstore-outlined /> Cards</a-radio-button>
        <a-radio-button value="bosses"><unordered-list-outlined /> By boss</a-radio-button>
      </a-radio-group>
      <a-typography-text v-if="view === 'bosses' && hasOlder" type="secondary" class="text-xs">
        Totals are for your {{ reports.length }} newest logs
      </a-typography-text>
    </div>
    <component
      :is="view === 'cards' ? LogCards : LogsByBoss"
      :sessions="sessions"
      @open="(code: string, fight: number) => emit('open', code, fight)"
    />
    <div class="flex flex-col items-center gap-3 pt-6">
      <a-alert v-if="error" type="error" show-icon :message="error" />
      <a-button v-if="hasOlder" :loading="loading" @click="load(page + 1)">Load older logs</a-button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AppstoreOutlined, UnorderedListOutlined } from '@ant-design/icons-vue'
import { sameCharacter, type FFLogsCharacter } from '@/api/fflogsCharacter'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import type { RecentReport } from '@/types/fflogs'
import LogCards from './LogCards.vue'
import LogsByBoss from './LogsByBoss.vue'
import { summarizeSessions } from './logSummaries'

// FF Logs refuses pages past this one
const LAST_PAGE = 5
const VIEW_KEY = 'my-logs-view'

const props = defineProps<{
  character: FFLogsCharacter
  // The fight the page is loading, if it is
  opening?: { code: string; fight: number }
}>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const store = useFFLogsStore()
const reports = ref<RecentReport[]>([])
const total = ref(0)
const page = ref(0) // the last one loaded
const loading = ref(false)
const error = ref<string>()
let request = 0

// All loaded logs together, so those of one session merge whichever page they came on
const sessions = computed(() => summarizeSessions(reports.value, props.opening))
const hasOlder = computed(() => page.value < LAST_PAGE && reports.value.length < total.value)

// The view picked last, kept in this browser
function savedView() {
  try {
    if (localStorage.getItem(VIEW_KEY) === 'bosses') return 'bosses'
  } catch {
    // Storage unavailable: use the default
  }
  return 'cards'
}
const view = ref<'cards' | 'bosses'>(savedView())
watch(view, (picked) => {
  try {
    localStorage.setItem(VIEW_KEY, picked)
  } catch {
    // Storage unavailable: it just isn't remembered
  }
})

async function load(wanted: number) {
  const current = ++request
  error.value = undefined
  loading.value = true
  try {
    const result = await store.fetchRecentReports(props.character, wanted)
    if (current !== request) return
    // A log uploaded meanwhile moves the others down, so a page can repeat some
    const known = new Set(reports.value.map((r) => r.code))
    reports.value = [...reports.value, ...result.reports.filter((r) => !known.has(r.code))]
    total.value = result.total
    page.value = wanted
  } catch (e) {
    if (current === request) error.value = errorMessage(e)
  } finally {
    if (current === request) loading.value = false
  }
}

watch(
  () => props.character,
  (now, before) => {
    if (sameCharacter(now, before)) return
    reports.value = []
    total.value = 0
    page.value = 0
    load(1)
  },
  { immediate: true },
)
</script>
