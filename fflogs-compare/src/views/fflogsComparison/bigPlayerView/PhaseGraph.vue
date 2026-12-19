<template>
  <VChart :option="option" style="height: 15rem" autoresize />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import type { PhaseData } from '@/types/fflogs'
import { tooltipStyle } from '@/views/bis-tracker/dashboard/chartTheme'
import { ownColor, theirColor } from '../colors'
import { MARGIN_LEFT, MARGIN_RIGHT, TICK, type View } from './timeAxis'

type Graph = PhaseData['graph']

const props = defineProps<{
  data: Graph
  name: string
  selectedPlayerData: Graph
  selectedPlayerName: string
  // The part of the phase to show; all of it when missing
  view?: View
}>()

function kama(data: number[], period = 10, fastPeriod = 2, slowPeriod = 30): number[] {
  if (data.length === 0) return []
  const fastAlpha = 2 / (fastPeriod + 1)
  const slowAlpha = 2 / (slowPeriod + 1)
  const result: number[] = data.slice(0, period).map(Number)
  for (let i = period; i < data.length; i++) {
    const direction = Math.abs(data[i]! - data[i - period]!)
    let volatility = 0
    for (let j = i - period + 1; j <= i; j++) volatility += Math.abs(data[j]! - data[j - 1]!)
    const er = volatility === 0 ? 1 : direction / volatility
    const sc = Math.pow(er * (fastAlpha - slowAlpha) + slowAlpha, 2)
    result.push(result[i - 1]! + sc * (data[i]! - result[i - 1]!))
  }
  return result
}

function smoothed(graph: Graph): Graph {
  const values = kama(
    graph.map(([, dps]) => dps),
    1,
  )
  return graph.map(([seconds], i) => [seconds, values[i]!])
}

// FF Logs spaces the points by the length of the fight, so the two graphs have theirs at different times and a tooltip would
// only find one of them. This gives the graph a point at each of the times, on the line between its own.
function pointsAt(times: number[], graph: Graph): [number, number | null][] {
  let i = 0
  return times.map((time) => {
    while (i < graph.length - 1 && graph[i + 1]![0] <= time) i++
    const [point, next] = [graph[i], graph[i + 1]]
    if (!point || time < point[0] || (!next && time > point[0])) return [time, null]
    return [time, next ? point[1] + ((next[1] - point[1]) * (time - point[0])) / (next[0] - point[0]) : point[1]]
  })
}

const lines = computed(() => {
  const own = smoothed(props.selectedPlayerData)
  const their = smoothed(props.data)
  const times = [...new Set([...own, ...their].map(([time]) => time))].sort((a, b) => a - b)
  return { own: pointsAt(times, own), their: pointsAt(times, their), end: times.at(-1) ?? 0 }
})

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

// The same marks as the timeline's: left to itself, the axis counts from wherever the view starts
const marks = computed(() => {
  if (!props.view) return undefined
  const first = Math.ceil(props.view.from / TICK)
  const last = Math.floor(props.view.to / TICK)
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * TICK)
})

const option = computed<EChartsOption>(() => {
  const line = { type: 'line', smooth: 0.1, showSymbol: false } as const
  return {
    // It has to keep up with scrolling
    animation: !props.view,
    tooltip: {
      ...tooltipStyle,
      trigger: 'axis',
      valueFormatter: (dps) => (typeof dps === 'number' ? Math.round(dps).toLocaleString() : '–'),
    },
    legend: { type: 'scroll', top: 0, textStyle: { color: 'rgba(255,255,255,0.65)' } },
    grid: { top: 32, right: MARGIN_RIGHT, bottom: 24, left: MARGIN_LEFT },
    xAxis: {
      type: 'value',
      min: props.view?.from ?? 0,
      max: props.view?.to ?? lines.value.end,
      splitNumber: 8,
      splitLine: { show: false },
      axisTick: { customValues: marks.value },
      axisLabel: { formatter: clock, hideOverlap: true, customValues: marks.value },
      axisPointer: { label: { formatter: ({ value }) => clock(Number(value)) } },
    },
    yAxis: { type: 'value', splitLine: { show: false } },
    series: [
      { ...line, name: props.selectedPlayerName, color: ownColor, data: lines.value.own },
      { ...line, name: props.name, color: theirColor, data: lines.value.their },
    ],
  }
})
</script>
