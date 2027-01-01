<template>
  <a-alert v-if="logs.error && !logs.found" type="error" show-icon :message="logs.error">
    <template #action><a-button size="small" @click="logs.refresh()">Try again</a-button></template>
  </a-alert>
  <a-skeleton v-else-if="!logs.found" active />
  <template v-else>
    <updated-at :at="logs.found.at" :loading="logs.loading" :error="logs.error" class="pb-4" @refresh="logs.refresh()" />
    <a-empty v-if="!logs.reports.length" description="No public logs yet" />
    <div v-else class="flex flex-wrap items-center gap-x-4 gap-y-2 pb-4">
      <div class="flex items-center gap-2">
        <span class="text-gray-400">Sort by</span>
        <a-segmented v-model:value="sort" :options="sortOptions" size="small" aria-label="Sort by" />
      </div>
      <a-typography-text v-if="sort === 'fight' && logs.hasOlder" type="secondary" class="text-xs">
        Totals are for your {{ logs.reports.length }} newest logs
      </a-typography-text>
    </div>
    <log-cards :sessions="sessions" :sort="sort" @open="(code, fight) => emit('open', code, fight)" />
    <div class="flex flex-col items-center gap-3 pt-6">
      <a-button v-if="logs.hasOlder" :loading="logs.loading" @click="logs.loadOlder()">Load older logs</a-button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { FFLogsCharacter } from '@/api/fflogsCharacter'
import LogCards from './LogCards.vue'
import UpdatedAt from './UpdatedAt.vue'
import { summarizeSessions } from './logSummaries'
import { useKillParses } from './useKillParses'
import { useRecentReports } from './useRecentReports'

const SORT_KEY = 'my-logs-sort'
const sortOptions = [
  { value: 'date', label: 'Date' },
  { value: 'fight', label: 'Fight' },
]

const props = defineProps<{
  character: FFLogsCharacter
  // The fight opened last, if there is one
  viewed?: { code: string; fight: number }
}>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const logs = useRecentReports(() => props.character)

const parses = useKillParses(
  () => props.character,
  () => logs.reports,
)

// All loaded logs together, so those of one session merge whichever page they came on
const sessions = computed(() => summarizeSessions(logs.reports, props.viewed, parses.value))

// The sort picked last, kept in this browser
function savedSort() {
  try {
    if (localStorage.getItem(SORT_KEY) === 'fight') return 'fight'
  } catch {
    // Storage unavailable: use the default
  }
  return 'date'
}
const sort = ref<'date' | 'fight'>(savedSort())
watch(sort, (picked) => {
  try {
    localStorage.setItem(SORT_KEY, picked)
  } catch {
    // Storage unavailable: it just isn't remembered
  }
})
</script>
