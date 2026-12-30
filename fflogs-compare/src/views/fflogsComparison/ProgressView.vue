<template>
  <div class="flex flex-wrap items-center gap-2 pb-3">
    <boss-select v-model="boss" :zones="zones" />
    <a-select v-if="jobs.length" v-model:value="job" :options="jobs" :dropdown-match-select-width="false" class="min-w-40" />
    <a-radio-group v-if="shown.length" v-model:value="metric">
      <a-radio-button value="rdps">rDPS</a-radio-button>
      <a-radio-button value="percent">Percentile</a-radio-button>
    </a-radio-group>
  </div>

  <a-alert v-if="error" type="error" show-icon :message="error" />
  <a-skeleton v-else-if="loading" active />
  <a-empty v-else-if="!boss" description="Pick a boss to see your kills of it" />
  <best-pulls
    v-else-if="!parses.length"
    :character="character"
    :boss="boss"
    :comparable="comparable"
    @open="(code, fight) => emit('open', code, fight)"
    @compare="(code, fight) => emit('compare', code, fight)"
    @refresh="load(true)"
  />
  <template v-else>
    <updated-at v-if="killsAt" :at="killsAt" :loading="refreshing" :error="updateError" @refresh="load(true)" />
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
          <a-button v-if="comparable" size="small" @click="emit('compare', record.report.code, record.report.fightID)">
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
import { bossKey, formatClock, formatDate, groupBy } from '@/stores/fflogsUtils'
import type { EncounterZone, Fight, Parse } from '@/types/fflogs'
import { axisStyle, tooltipStyle } from '@/views/bis-tracker/dashboard/chartTheme'
import BestPulls from './BestPulls.vue'
import BossSelect from './BossSelect.vue'
import UpdatedAt from './UpdatedAt.vue'
import { ownColor } from './colors'

const props = defineProps<{
  character: FFLogsCharacter
  // The fight the selected player is in, if one is: a kill or pull of the same boss can be compared with it
  compareWith?: Fight
}>()
const emit = defineEmits<{ open: [code: string, fight: number]; compare: [code: string, fight: number] }>()

const store = useFFLogsStore()
const zones = ref<EncounterZone[]>([])
const boss = ref(props.compareWith && bossKey(props.compareWith.encounterID, props.compareWith.difficulty))
const comparable = computed(() => !!props.compareWith && bossKey(props.compareWith.encounterID, props.compareWith.difficulty) === boss.value)
const parses = ref<Parse[]>([])
const killsAt = ref<number>() // when FF Logs gave the kills
const updateError = ref<string>()
const refreshing = ref(false)
const job = ref<string>()
const metric = ref<'rdps' | 'percent'>('rdps')
const loading = ref(false)
const error = ref<string>()
let request = 0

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

// anew: ask FF Logs however recent the kills are, and keep showing them meanwhile
async function load(anew = false) {
  const current = ++request
  if (!anew) parses.value = []
  error.value = undefined
  loading.value = !!boss.value && !anew
  refreshing.value = anew
  if (!boss.value) return
  const [encounterID, difficulty] = boss.value.split('.').map(Number) as [number, number]
  try {
    const kills = await store.fetchParses(props.character, encounterID, difficulty, anew ? 0 : undefined)
    if (current !== request) return
    parses.value = kills.value
    killsAt.value = kills.at
    updateError.value = kills.error
    if (!jobs.value.some((j) => j.value === job.value)) job.value = jobs.value[0]?.value
  } catch (e) {
    if (current === request) error.value = errorMessage(e)
  } finally {
    if (current === request) loading.value = refreshing.value = false
  }
}

watch(
  () => props.compareWith,
  (fight) => {
    if (fight) boss.value = bossKey(fight.encounterID, fight.difficulty)
  },
)
watch(boss, () => load(), { immediate: true })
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
