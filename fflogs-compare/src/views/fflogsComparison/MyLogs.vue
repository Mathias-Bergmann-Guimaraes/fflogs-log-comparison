<template>
  <a-alert v-if="error" type="error" show-icon :message="error" />
  <a-list
    v-else
    size="small"
    :loading="loading"
    :data-source="reports"
    :pagination="total > PAGE_SIZE ? { current: page, total, pageSize: PAGE_SIZE, showSizeChanger: false, size: 'small', onChange: load } : false"
    :locale="{ emptyText: 'No public logs yet' }"
  >
    <template #renderItem="{ item }">
      <a-list-item>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 w-full">
          <div class="min-w-48">
            <div>{{ item.title }}</div>
            <a-typography-text type="secondary" class="text-xs">{{ formatDate(item.startTime) }} · {{ item.zone?.name }}</a-typography-text>
          </div>
          <div class="flex flex-wrap gap-2">
            <a-button v-for="boss in bosses(item)" :key="boss.key" size="small" @click="emit('open', item.code, boss.fight)">
              {{ boss.name }}: {{ plural(boss.kills, 'kill') }} in {{ plural(boss.pulls, 'pull') }}
            </a-button>
            <a-typography-text v-if="!bosses(item).length" type="secondary">No boss fights</a-typography-text>
          </div>
        </div>
      </a-list-item>
    </template>
  </a-list>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { sameCharacter, type FFLogsCharacter } from '@/api/fflogsCharacter'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { bossName, formatDate, groupBy } from '@/stores/fflogsUtils'
import type { RecentReport } from '@/types/fflogs'

const PAGE_SIZE = 10

const props = defineProps<{ character: FFLogsCharacter }>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const store = useFFLogsStore()
const reports = ref<RecentReport[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const error = ref<string>()
let request = 0

const plural = (count: number, word: string) => `${count || 'no'} ${word}${count === 1 ? '' : 's'}`

// A report's bosses, each with the fight to open: its last kill, or else its last pull
function bosses(report: RecentReport) {
  return [...groupBy(report.fights ?? [], (f) => `${f.encounterID}.${f.difficulty}`)].map(([key, pulls]) => {
    const kills = pulls.filter((f) => f.kill)
    const fight = kills.at(-1) ?? pulls.at(-1)!
    return { key, name: bossName(fight), kills: kills.length, pulls: pulls.length, fight: fight.id }
  })
}

async function load(wanted: number) {
  const current = ++request
  page.value = wanted
  error.value = undefined
  loading.value = true
  try {
    const result = await store.fetchRecentReports(props.character, wanted)
    if (current !== request) return
    reports.value = result.reports
    total.value = result.total
  } catch (e) {
    if (current === request) error.value = errorMessage(e)
  } finally {
    if (current === request) loading.value = false
  }
}

watch(
  () => props.character,
  (now, before) => {
    if (!sameCharacter(now, before)) load(1)
  },
  { immediate: true },
)
</script>
