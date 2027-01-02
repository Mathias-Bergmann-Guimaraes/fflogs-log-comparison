<template>
  <VChart ref="chart" :option="option" style="height: 15rem" autoresize />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, type ComponentPublicInstance } from 'vue'
import { format } from 'echarts/core'
import type { EChartsOption } from 'echarts'
import { deathLabel } from '@/stores/fflogsUtils'
import type { Death, PhaseData } from '@/types/fflogs'
import { tooltipStyle } from '@/views/bis-tracker/dashboard/chartTheme'
import { ownColor, ownDeadColor, theirColor, theirDeadColor } from '../colors'
import { MARGIN_LEFT, MARGIN_RIGHT, TICK, type View } from './timeAxis'

type Graph = PhaseData['graph']

const props = defineProps<{
  data: Graph
  name: string
  selectedPlayerData: Graph
  selectedPlayerName: string
  // In ms from the start of the phase
  deaths?: Death[]
  selectedPlayerDeaths?: Death[]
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

const chart = useTemplateRef<ComponentPublicInstance>('chart')
const width = ref(0)
const resized = new ResizeObserver(([entry]) => (width.value = entry!.contentRect.width))
onMounted(() => resized.observe(chart.value!.$el))
onBeforeUnmount(() => resized.disconnect())

// A band over the time a player was dead. Their label is a line lower, so that it isn't over yours.
function deadAreas(name: string, deaths: Death[] = [], color: string, background: string, line = 0) {
  const { from, to } = props.view ?? { from: 0, to: lines.value.end }
  const plot = Math.max(0, width.value - MARGIN_LEFT - MARGIN_RIGHT)
  const pxPerSecond = plot / (to - from || 1)
  // About, in the font below
  const widthOf = (text: string) => text.length * 6
  const text = widthOf(`${name} dead`) < plot ? `${name} dead` : 'Dead'
  const size = widthOf(text)
  let labelled = -Infinity
  const data = deaths
    .map(({ start, end }) => [Math.max(start / 1000, from), Math.min(end / 1000, to)] as const)
    .filter(([start, end]) => start < end)
    .map(([start, end]) => {
      // In the middle of the band, or from its edge when that would go past the graph's
      const [left, right] = [(start - from) * pxPerSecond, (end - from) * pxPerSecond]
      const middle = (left + right) / 2
      const side = middle + size / 2 > plot ? 'Right' : middle < size / 2 ? 'Left' : ''
      const labelStart = { Right: right - size, Left: left, '': middle - size / 2 }[side]
      // One that would be over the one before is left out: the tooltip has it too
      const show = labelStart > labelled
      if (show) labelled = labelStart + size
      const position = `insideTop${side}` as const
      return [{ xAxis: start, label: { show, position } }, { xAxis: end }] as [object, object]
    })
  return { silent: true, itemStyle: { color: background }, label: { formatter: text, color, fontSize: 11, offset: [0, line * 14] }, data }
}

type Point = { axisValue: number; marker: string; seriesName: string; value: [number, number | null] }
function tooltip(points: Point[]) {
  const at = points[0]!.axisValue
  const row = (...cells: string[]) => `<div style="display:flex;gap:16px;justify-content:space-between">${cells.join('')}</div>`
  const values = points.map(({ marker, seriesName, value: [, dps] }) =>
    row(`<span>${marker}${format.encodeHTML(seriesName)}</span>`, `<b>${typeof dps === 'number' ? Math.round(dps).toLocaleString() : '–'}</b>`),
  )
  const dead = [
    { name: props.selectedPlayerName, deaths: props.selectedPlayerDeaths },
    { name: props.name, deaths: props.deaths },
  ].flatMap(({ name, deaths = [] }) =>
    deaths.filter(({ start, end }) => start <= at * 1000 && at * 1000 <= end).map((death) => row(format.encodeHTML(deathLabel(name, death)))),
  )
  return [clock(at), ...values, ...dead].join('')
}

const option = computed<EChartsOption>(() => {
  const line = { type: 'line', smooth: 0.1, showSymbol: false } as const
  return {
    // It has to keep up with scrolling
    animation: !props.view,
    tooltip: {
      ...tooltipStyle,
      trigger: 'axis',
      confine: true,
      formatter: (points) => tooltip(points as unknown as Point[]),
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
      {
        ...line,
        name: props.selectedPlayerName,
        color: ownColor,
        data: lines.value.own,
        markArea: deadAreas(props.selectedPlayerName, props.selectedPlayerDeaths, ownColor, ownDeadColor),
      },
      {
        ...line,
        name: props.name,
        color: theirColor,
        data: lines.value.their,
        markArea: deadAreas(props.name, props.deaths, theirColor, theirDeadColor, 1),
      },
    ],
  }
})
</script>
