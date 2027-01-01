<template>
  <a-alert v-if="logs.error && !logs.found" type="error" show-icon :message="logs.error">
    <template #action><a-button size="small" @click="logs.refresh()">Try again</a-button></template>
  </a-alert>
  <a-skeleton v-else-if="!logs.found" active />
  <template v-else>
    <updated-at :at="logs.found.at" :loading="logs.loading" :error="logs.error" class="pb-4" @refresh="logs.refresh()" />
    <a-empty v-if="!logs.reports.length" description="No public logs yet" />
    <div v-else class="flex flex-wrap items-center gap-x-4 gap-y-2 pb-4">
      <a-radio-group v-model:value="view" aria-label="Show logs as">
        <a-radio-button value="cards"><appstore-outlined /> Cards</a-radio-button>
        <a-radio-button value="bosses"><unordered-list-outlined /> By boss</a-radio-button>
      </a-radio-group>
      <a-typography-text v-if="view === 'bosses' && logs.hasOlder" type="secondary" class="text-xs">
        Totals are for your {{ logs.reports.length }} newest logs
      </a-typography-text>
    </div>
    <component
      :is="view === 'cards' ? LogCards : LogsByBoss"
      :sessions="sessions"
      @open="(code: string, fight: number) => emit('open', code, fight)"
    />
    <div class="flex flex-col items-center gap-3 pt-6">
      <a-button v-if="logs.hasOlder" :loading="logs.loading" @click="logs.loadOlder()">Load older logs</a-button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AppstoreOutlined, UnorderedListOutlined } from '@ant-design/icons-vue'
import type { FFLogsCharacter } from '@/api/fflogsCharacter'
import LogCards from './LogCards.vue'
import LogsByBoss from './LogsByBoss.vue'
import UpdatedAt from './UpdatedAt.vue'
import { summarizeSessions } from './logSummaries'
import { useKillParses } from './useKillParses'
import { useRecentReports } from './useRecentReports'

const VIEW_KEY = 'my-logs-view'

const props = defineProps<{
  character: FFLogsCharacter
  // The fight the page is loading, if it is
  opening?: { code: string; fight: number }
}>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const logs = useRecentReports(() => props.character)

const parses = useKillParses(
  () => props.character,
  () => logs.reports,
)

// All loaded logs together, so those of one session merge whichever page they came on
const sessions = computed(() => summarizeSessions(logs.reports, props.opening, parses.value))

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
</script>
