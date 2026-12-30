<template>
  <a-alert v-if="logs.error && !logs.found" type="error" show-icon :message="logs.error">
    <template #action><a-button size="small" @click="logs.refresh()">Try again</a-button></template>
  </a-alert>
  <a-skeleton v-else-if="!logs.found" active />
  <template v-else>
    <updated-at :at="logs.found.at" :loading="logs.loading" :error="logs.error" class="pb-2" @refresh="refresh" />
    <a-empty v-if="!days.length" :description="`No ranked kills of this boss, and no pulls of it in ${searched}`" />
    <template v-else>
      <a-typography-text type="secondary" class="text-xs">No ranked kills yet. Your best pull of each day, from {{ searched }}</a-typography-text>
      <VChart :option="option" style="height: 16rem" autoresize />
      <a-table
        :columns="columns"
        :data-source="days"
        row-key="day"
        size="small"
        :pagination="{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <phase-result v-if="column.key === 'best'" :result="record.boss.best" />
          <a-space v-else-if="column.key === 'actions'">
            <a-button size="small" @click="emit('open', record.boss.open.code, record.boss.open.id)">Open</a-button>
            <a-button v-if="comparable" size="small" @click="emit('compare', record.boss.open.code, record.boss.open.id)">
              Compare with selected
            </a-button>
          </a-space>
        </template>
      </a-table>
    </template>
    <div class="flex flex-col items-center gap-3 pt-4">
      <a-button v-if="logs.hasOlder" :loading="logs.loading" @click="logs.loadOlder()">Load older logs</a-button>
    </div>
  </template>
</template>

<script setup lang="ts">
// For a boss without ranked kills: how far the character got on each day they pulled it. FF Logs ranks only kills, so
// this comes from their logs.
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import type { FFLogsCharacter } from '@/api/fflogsCharacter'
import { formatClock, formatDate } from '@/stores/fflogsUtils'
import { axisStyle, tooltipStyle } from '@/views/bis-tracker/dashboard/chartTheme'
import PhaseResult from './PhaseResult.vue'
import UpdatedAt from './UpdatedAt.vue'
import { ownColor } from './colors'
import { bestByDay, plural, type DaySummary } from './logSummaries'
import { useRecentReports } from './useRecentReports'

const props = defineProps<{
  character: FFLogsCharacter
  boss: string // a bossKey
  comparable: boolean // the selected player is in a fight with the same boss
}>()
const emit = defineEmits<{ open: [code: string, fight: number]; compare: [code: string, fight: number]; refresh: [] }>()

const logs = useRecentReports(() => props.character)

function refresh() {
  void logs.refresh()
  // It can be a kill by now
  emit('refresh')
}

// Newest first
const days = computed(() => bestByDay(logs.reports, props.boss))

const searched = computed(() => {
  const { reports, hasOlder, capped } = logs
  if (capped) return `your ${reports.length} newest logs (FF Logs doesn't list older ones)`
  return hasOlder ? `your ${reports.length} newest logs` : 'your public logs'
})

type Cell = { record: DaySummary }
const columns = [
  { title: 'Day', key: 'day', customRender: ({ record }: Cell) => formatDate(record.day) },
  { title: 'Pulls', key: 'pulls', align: 'right', customRender: ({ record }: Cell) => record.boss.pulls.length },
  { title: 'Best pull', key: 'best' },
  { title: 'Fight time', key: 'duration', customRender: ({ record }: Cell) => formatClock(record.boss.open.duration) },
  { title: '', key: 'actions' },
]

const DAY_MS = 24 * 60 * 60 * 1000
const option = computed<EChartsOption>(() => {
  const shown = [...days.value].reverse()
  return {
    tooltip: {
      ...tooltipStyle,
      trigger: 'axis',
      formatter: (params) => {
        const { day, boss } = shown[(Array.isArray(params) ? params[0]! : params).dataIndex]!
        const { kill, phase, health } = boss.best
        return [
          formatDate(day),
          kill ? 'Kill' : [phase, health !== undefined && `${health}% left`].filter(Boolean).join(', ') || 'Wipe',
          `${Math.floor(boss.done)}% of the fight done`,
          plural(boss.pulls.length, 'pull'),
        ].join('<br/>')
      },
    },
    grid: { top: 16, right: 24, bottom: 28, left: 64 },
    xAxis: {
      type: 'time',
      minInterval: DAY_MS,
      ...axisStyle,
      splitLine: { show: false },
      axisLabel: { ...axisStyle.axisLabel, hideOverlap: true },
    },
    yAxis: { type: 'value', ...axisStyle, min: 0, max: 100, axisLabel: { ...axisStyle.axisLabel, formatter: '{value}%' } },
    series: [
      {
        type: 'line',
        color: ownColor,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2 },
        data: shown.map(({ day, boss }) => [day, boss.done]),
      },
    ],
  }
})
</script>
