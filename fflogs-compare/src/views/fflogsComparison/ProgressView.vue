<template>
  <div class="flex flex-wrap items-center gap-2 pb-3">
    <a-select
      v-model:value="boss"
      :options="bossOptions"
      show-search
      option-filter-prop="label"
      placeholder="Pick a boss"
      :dropdown-match-select-width="false"
      class="min-w-48"
    />
    <a-select v-if="jobs.length" v-model:value="job" :options="jobs" :dropdown-match-select-width="false" class="min-w-40" />
    <a-radio-group v-if="shown.length" v-model:value="metric">
      <a-radio-button value="rdps">rDPS</a-radio-button>
      <a-radio-button value="percent">Percentile</a-radio-button>
    </a-radio-group>
  </div>

  <a-alert v-if="error" type="error" show-icon :message="error" />
  <a-skeleton v-else-if="loading" active />
  <a-empty v-else-if="!shown.length" :description="boss ? 'No ranked kills of this boss' : 'Pick a boss to see your kills of it'" />
  <template v-else>
    <VChart :option="option" style="height: 16rem" autoresize />
    <a-table
      :columns="columns"
      :data-source="rows"
      :row-key="(kill: Parse) => `${kill.report.code}.${kill.report.fightID}`"
      size="small"
      :pagination="{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }"
      :scroll="{ x: 'max-content' }"
    >
      <template #bodyCell="{ column, record }">
        <span v-if="column.key === 'percent'" :style="{ color: parseColor(record.historicalPercent) }">{{
          Math.floor(record.historicalPercent)
        }}</span>
        <a-space v-else-if="column.key === 'actions'">
          <a-button size="small" @click="emit('open', record.report.code, record.report.fightID)">Open</a-button>
          <a-button
            v-if="compareWith && bossKey(compareWith.encounterID, compareWith.difficulty) === boss"
            size="small"
            @click="emit('compare', record.report.code, record.report.fightID)"
          >
            Compare with selected
          </a-button>
        </a-space>
      </template>
    </a-table>
  </template>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { EChartsOption } from 'echarts'
import { sameCharacter, type FFLogsCharacter } from '@/api/fflogsCharacter'
import { jobDisplayName } from '@/constants/jobs'
import { parseColor } from '@/constants/parseColors'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { bossName, formatClock, formatDate, groupBy } from '@/stores/fflogsUtils'
import type { EncounterZone, Fight, Parse } from '@/types/fflogs'
import { axisStyle, tooltipStyle } from '@/views/bis-tracker/dashboard/chartTheme'
import { ownColor } from './colors'

const props = defineProps<{
  character: FFLogsCharacter
  // The fight the selected player is in, if one is: a kill of the same boss can be compared with it
  compareWith?: Fight
}>()
const emit = defineEmits<{ open: [code: string, fight: number]; compare: [code: string, fight: number] }>()

const store = useFFLogsStore()
const zones = ref<EncounterZone[]>([])
// A select's value has to be one value: the encounter and the difficulty
const bossKey = (encounterID: number, difficulty: number) => `${encounterID}.${difficulty}`
const boss = ref(props.compareWith && bossKey(props.compareWith.encounterID, props.compareWith.difficulty))
const parses = ref<Parse[]>([])
const job = ref<string>()
const metric = ref<'rdps' | 'percent'>('rdps')
const loading = ref(false)
const error = ref<string>()
let request = 0

const bossOptions = computed(() =>
  zones.value.flatMap(({ name, difficulties, encounters }) =>
    difficulties.map((difficulty) => ({
      label: difficulties.length > 1 ? `${name} (${difficulty.name})` : name,
      options: encounters.map((e) => ({ value: bossKey(e.id, difficulty.id), label: bossName({ name: e.name, difficulty: difficulty.id }) })),
    })),
  ),
)

// Most played first
const jobs = computed(() =>
  [...groupBy(parses.value, (p) => p.spec)]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([spec, kills]) => ({ value: spec, label: `${jobDisplayName(spec)} (${kills.length})` })),
)
const shown = computed(() => parses.value.filter((p) => p.spec === job.value))
const rows = computed(() => [...shown.value].reverse())

const rdps = (value: number) => Math.round(value).toLocaleString()

type Cell = { record: Parse }
const columns = [
  { title: 'Date', key: 'date', customRender: ({ record }: Cell) => formatDate(record.startTime) },
  { title: 'Patch', key: 'patch', dataIndex: 'bracketData' },
  { title: 'Kill time', key: 'duration', customRender: ({ record }: Cell) => formatClock(record.duration) },
  { title: 'rDPS', key: 'rdps', align: 'right', customRender: ({ record }: Cell) => rdps(record.amount) },
  { title: 'Percentile', key: 'percent', align: 'right' },
  { title: '', key: 'actions' },
]

const option = computed<EChartsOption>(() => {
  const percent = metric.value === 'percent'
  return {
    tooltip: {
      ...tooltipStyle,
      trigger: 'axis',
      formatter: (params) => {
        const kill = shown.value[(Array.isArray(params) ? params[0]! : params).dataIndex]!
        return [
          formatDate(kill.startTime),
          `${rdps(kill.amount)} rDPS`,
          `Percentile ${Math.floor(kill.historicalPercent)}`,
          `Kill time ${formatClock(kill.duration)}`,
        ].join('<br/>')
      },
    },
    grid: { top: 16, right: 24, bottom: 28, left: 64 },
    xAxis: { type: 'time', ...axisStyle, splitLine: { show: false }, axisLabel: { ...axisStyle.axisLabel, hideOverlap: true } },
    yAxis: { type: 'value', ...axisStyle, ...(percent ? { min: 0, max: 100 } : { scale: true }) },
    series: [
      {
        type: 'line',
        color: ownColor,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2 },
        data: shown.value.map((kill) => [kill.startTime, percent ? kill.historicalPercent : kill.amount]),
      },
    ],
  }
})

async function load() {
  const current = ++request
  parses.value = []
  error.value = undefined
  loading.value = !!boss.value
  if (!boss.value) return
  const [encounterID, difficulty] = boss.value.split('.').map(Number) as [number, number]
  try {
    const kills = await store.fetchParses(props.character, encounterID, difficulty)
    if (current !== request) return
    parses.value = kills
    if (!jobs.value.some((j) => j.value === job.value)) job.value = jobs.value[0]?.value
  } catch (e) {
    if (current === request) error.value = errorMessage(e)
  } finally {
    if (current === request) loading.value = false
  }
}

watch(
  () => props.compareWith,
  (fight) => {
    if (fight) boss.value = bossKey(fight.encounterID, fight.difficulty)
  },
)
watch(boss, load, { immediate: true })
watch(
  () => props.character,
  (now, before) => {
    if (!sameCharacter(now, before)) load()
  },
)

store
  .fetchEncounterZones()
  .then((found) => (zones.value = found))
  .catch((e) => (error.value = errorMessage(e)))
</script>
