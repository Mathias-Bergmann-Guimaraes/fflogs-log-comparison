<template>
  <div>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <label class="flex items-center gap-2 text-gray-400">
        Zoom <span class="hidden sm:inline">(Ctrl + scroll)</span>
        <span class="w-32"><a-slider v-model:value="pxPerSecond" :min="MIN_ZOOM" :max="MAX_ZOOM" :tip-formatter="null" /></span>
      </label>
      <span v-if="actions" class="flex items-center gap-2 text-gray-400">
        <span class="inline-block size-3 rounded-xs" :style="{ background: idleColor }" />
        No GCD: you {{ formatSeconds(totalTime(lanes[0]!.idle)) }}, them {{ formatSeconds(totalTime(lanes[1]!.idle)) }}
      </span>
      <span v-if="lanes.some((lane) => lane.emboldens.length)" class="flex items-center gap-2 text-gray-400">
        <span class="inline-block size-3 rounded-xs" :style="{ background: emboldenColor }" />
        Embolden (click one to see what it added)
      </span>
    </div>
    <div class="flex pt-2" :style="{ paddingRight: `${MARGIN_RIGHT}px` }">
      <!-- Player names stay put while the timeline scrolls -->
      <div class="shrink-0 pr-2 text-xs" :style="{ width: `${MARGIN_LEFT}px`, paddingTop: `${AXIS}px` }">
        <div v-for="lane in lanes" :key="lane.name" class="flex items-center pb-2" :style="{ height: `${LANE}px` }">
          <span class="line-clamp-2 border-l-2 pl-1 wrap-anywhere" :style="{ borderColor: lane.color }">{{ lane.name }}</span>
        </div>
      </div>
      <div ref="scroller" class="flex-1 min-w-0 overflow-x-auto" @wheel="wheel" @scroll="measure" style="scrollbar-color: #595959 transparent">
        <div class="relative" :style="{ width: `${width}px`, height: `${AXIS + 2 * LANE}px` }">
          <div
            v-for="tick in ticks"
            :key="tick"
            class="absolute inset-y-0 border-l border-neutral-800 pl-1 text-xs text-gray-500"
            :style="{ left: `${x(tick)}px` }"
          >
            {{ formatClock(tick) }}
          </div>
          <template v-for="lane in lanes" :key="lane.name">
            <!-- Behind both rows, and a little taller -->
            <button
              v-for="embolden in lane.emboldens"
              :key="`embolden-${embolden.start}`"
              type="button"
              class="absolute cursor-pointer rounded-xs"
              :style="{
                left: `${x(embolden.start)}px`,
                width: `${x(embolden.end - embolden.start)}px`,
                top: `${lane.top - 3}px`,
                height: `${2 * ROW + 4}px`,
                background: picked?.cast === embolden.cast ? emboldenPickedColor : emboldenColor,
              }"
              :title="emboldenLabel(embolden)"
              :aria-label="`${emboldenLabel(embolden)}, by ${lane.name}`"
              :aria-pressed="picked?.cast === embolden.cast"
              @click="toggle(lane.fight, embolden.cast)"
            />
            <div
              v-for="idle in lane.idle"
              :key="idle.start"
              class="absolute rounded-xs"
              :style="{
                left: `${x(idle.start)}px`,
                width: `${x(idle.end - idle.start)}px`,
                top: `${lane.top}px`,
                height: `${ICON}px`,
                background: idleColor,
              }"
              :title="`${formatClock(idle.start)}: ${formatSeconds(idle.end - idle.start)} without a GCD`"
            />
            <div
              v-for="death in lane.deaths"
              :key="`death-${death.start}`"
              class="absolute flex items-end overflow-hidden rounded-xs px-1 text-xs"
              :style="{
                left: `${x(death.start)}px`,
                width: `${x(death.end - death.start)}px`,
                top: `${lane.top}px`,
                height: `${ROW + ICON}px`,
                background: lane.deadColor,
              }"
              :title="deathLabel(lane.name, death)"
            >
              Dead
            </div>
            <img
              v-for="(cast, i) in lane.casts"
              :key="i"
              :src="actionIcon(cast.icon)"
              :alt="cast.name"
              :title="`${formatClock(cast.start)} ${cast.name}`"
              loading="lazy"
              class="absolute rounded-xs"
              :class="castClass(cast, lane.fight)"
              :style="{
                left: `${cast.left}px`,
                top: `${lane.top + cast.row * ROW + (ICON - cast.size) / 2}px`,
                width: `${cast.size}px`,
                height: `${cast.size}px`,
                outlineColor: isBoosted(cast, lane.fight) ? emboldenOutline : undefined,
              }"
              @click="clickCast(cast, lane)"
            />
          </template>
          <div v-if="marked" class="pointer-events-none absolute inset-y-0 w-0.5 bg-white" :style="{ left: `${x(marked.at) - 1}px` }" />
        </div>
      </div>
    </div>
    <embolden-panel
      v-if="picked && pickedLane"
      class="mt-3!"
      :title="`${pickedLane.name}: ${emboldenLabel(pickedLane.emboldens.find((e) => e.cast === picked!.cast)!)}`"
      :whose="pickedLane.fight === own ? 'your' : 'their'"
      :boost="boost"
      :error="emboldenError"
      @close="close"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { actionIcon } from '@/api/xivActions'
import { gcdPace, idleTimes, totalTime, type Actions } from '@/stores/fflogsAnalysis'
import { castsIn, deathLabel, deathsIn, formatClock, formatSeconds } from '@/stores/fflogsUtils'
import { emboldenTimes } from '@/stores/redMage'
import type { Cast, PhaseRange, PlayerFight } from '@/types/fflogs'
import { emboldenColor, emboldenOutline, emboldenPickedColor, idleColor, ownColor, ownDeadColor, theirColor, theirDeadColor } from '../colors'
import EmboldenPanel from './EmboldenPanel.vue'
import { MARGIN_LEFT, MARGIN_RIGHT, TICK, type Marked, type View } from './timeAxis'
import { useEmbolden } from './useEmbolden'

// Wide enough for GCDs to touch at the furthest zoom
const ICON = 28
const ROW = ICON + 2
// Each player has two rows: GCDs, and what's woven between them
const LANE = 2 * ROW + 12
const AXIS = 20
// Pixels per second
const MIN_ZOOM = 10
const MAX_ZOOM = 48

const props = defineProps<{
  own: PlayerFight
  ownName: string
  ownRange: PhaseRange
  their: PlayerFight
  theirRange: PhaseRange
  // Missing while they load, or if they can't be
  actions?: Actions
  marked?: Marked
}>()
const emit = defineEmits<{ view: [visible: View] }>()

const pxPerSecond = ref(24)
const x = (ms: number) => (ms / 1000) * pxPerSecond.value
// Zoomed out, weaves shrink so two fit in a 2.5s GCD. Wider ones would push each other ever further from when they were
// cast, under another GCD.
const weaveSize = computed(() => Math.min(ICON, Math.floor(x(1300))))

const scroller = useTemplateRef('scroller')
const scrolled = ref(0)
const visibleWidth = ref(0)
function measure() {
  if (!scroller.value) return
  scrolled.value = scroller.value.scrollLeft
  visibleWidth.value = scroller.value.clientWidth
}

// Also fires at the start, and when the panel it's in opens
const resized = new ResizeObserver(measure)
onMounted(() => resized.observe(scroller.value!))
onBeforeUnmount(() => resized.disconnect())

watch([scrolled, visibleWidth, pxPerSecond], () => {
  if (visibleWidth.value) emit('view', { from: scrolled.value / pxPerSecond.value, to: (scrolled.value + visibleWidth.value) / pxPerSecond.value })
})

// Each new mark is scrolled to the middle, once the timeline has a width: the panel it's in may only be opening
watch(
  [() => props.marked, () => visibleWidth.value > 0],
  ([marked, visible]) => {
    if (marked && visible) scroller.value!.scrollLeft = x(marked.at) - visibleWidth.value / 2
  },
  { flush: 'post' },
)

function wheel(event: WheelEvent) {
  const el = scroller.value
  if (!el) return
  const pixels = (delta: number) => (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? delta * 33 : delta)
  if (event.ctrlKey) {
    event.preventDefault()
    zoom(el, event.clientX - el.getBoundingClientRect().left, pixels(event.deltaY))
  } else if (event.deltaX || event.shiftKey) {
    event.preventDefault()
    el.scrollLeft += pixels(event.deltaX || event.deltaY)
  }
}

// The moment under the cursor stays there. By how far the wheel turned, so a trackpad's many small steps don't overshoot.
async function zoom(el: HTMLElement, cursor: number, pixels: number) {
  const before = pxPerSecond.value
  const after = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, before * Math.exp(-pixels / 600)))
  const left = ((el.scrollLeft + cursor) * after) / before - cursor
  pxPerSecond.value = after
  await nextTick()
  el.scrollLeft = left
  measure()
}

// For the graph above, which moves along
defineExpose({ wheel })

// Both phases start at 0, so the same moment of the fight is at the same place. at: when it was in the report.
const fromStart = <T extends { start: number; end: number }>(times: T[], range: PhaseRange): (T & { at: number })[] =>
  times.map((t) => ({ ...t, at: t.start, start: t.start - range.startTime, end: t.end - range.startTime }))
const laneOf = ({ casts, deaths }: PlayerFight, range: PhaseRange) => ({
  deaths: deathsIn(deaths, range),
  all: fromStart(castsIn(casts, range), range),
  emboldens: fromStart(emboldenTimes(casts, range), range),
})
type LaneCast = Cast & { at: number }
const ownLane = computed(() => laneOf(props.own, props.ownRange))
const theirLane = computed(() => laneOf(props.their, props.theirRange))

const length = computed(() => Math.max(props.ownRange.endTime - props.ownRange.startTime, props.theirRange.endTime - props.theirRange.startTime))
const width = computed(() => x(length.value) + ICON)
const ticks = computed(() => Array.from({ length: Math.floor(length.value / 1000 / TICK) + 1 }, (_, i) => i * TICK * 1000))

// An icon that would cover the one before it moves right until it doesn't. With more than one row, each goes where it moves least.
function placed(casts: LaneCast[], size: number, rows: number[]) {
  const ends = rows.map(() => 0)
  return casts.map((cast) => {
    const i = ends.indexOf(Math.min(...ends))
    const left = Math.max(x(cast.start), ends[i]!)
    ends[i] = left + size
    return { ...cast, size, left, row: rows[i]! }
  })
}

// As wide as the player's usual GCD, so those touch. Each stays at its time: faster ones overlap the one before.
// The extra pixel covers GCDs that are a few ms late.
function placedGcds(gcds: LaneCast[]) {
  const size = Math.min(ICON, Math.round(x(gcdPace(gcds) || 2500)) + 1)
  return gcds.map((cast) => ({ ...cast, size, left: x(cast.start), row: 0 }))
}

const lanes = computed(() => {
  const known = props.actions
  return [
    { name: props.ownName, fight: props.own, color: ownColor, deadColor: ownDeadColor, ...ownLane.value },
    { name: props.their.name, fight: props.their, color: theirColor, deadColor: theirDeadColor, ...theirLane.value },
  ].map(({ all, ...lane }, i) => {
    const isGcd = (cast: Cast) => !!known?.[cast.guid]?.gcd
    const gcds = all.filter(isGcd)
    const weaves = all.filter((cast) => !isGcd(cast))
    // Without knowing which are GCDs, both rows are for everything
    const casts = known ? [...placedGcds(gcds), ...placed(weaves, weaveSize.value, [1])] : placed(all, weaveSize.value, [0, 1])
    return { ...lane, casts, idle: known ? idleTimes(all, known) : [], top: AXIS + i * LANE }
  })
})

const { picked, boost, error: emboldenError, boostedAt, pick, close } = useEmbolden()
// None when the picked one isn't in this phase any more
const pickedLane = computed(() => lanes.value.find((lane) => lane.emboldens.some((e) => e.cast === picked.value?.cast)))

const emboldenLabel = ({ start, end }: { start: number; end: number }) => `Embolden, ${formatClock(start)} to ${formatClock(end)}`
const toggle = (fight: PlayerFight, cast: Cast) => (picked.value?.cast === cast ? close() : pick(fight, cast))
const isBoosted = (cast: LaneCast, fight: PlayerFight) => picked.value?.fight === fight && boostedAt.value.has(cast.at)

// Its icon does the same as the background behind it
function clickCast(cast: LaneCast, lane: (typeof lanes.value)[number]) {
  const embolden = lane.emboldens.find((e) => cast.name === e.cast.name && e.cast.start === cast.at)
  if (embolden) toggle(lane.fight, embolden.cast)
}

// What the picked Embolden boosted stands out from everything else
function castClass(cast: LaneCast, fight: PlayerFight) {
  const boosted = isBoosted(cast, fight)
  const isPicked = picked.value?.cast.start === cast.at && picked.value.fight === fight
  return {
    'cursor-pointer': cast.name === 'Embolden',
    'z-10 outline-2': boosted || cast.start === props.marked?.at,
    'outline-white': !boosted && cast.start === props.marked?.at,
    'opacity-25': boost.value && pickedLane.value && !boosted && !isPicked,
  }
}
</script>
