<template>
  <a-card size="small" title="Red Mage">
    <template #extra>
      <a-tooltip placement="topRight">
        <template #title>
          Green or red shows whether you did better or worse than them, per minute where it's a count. The logs don't have the mana gauge, so
          overcapped mana is worked out from the casts. A red one can show when it happened: a time shows that moment on the cast timeline.
        </template>
        <question-circle-outlined class="text-gray-400" />
      </a-tooltip>
    </template>
    <!-- Every cell has a line above and left of it, and the first ones' are cut off at the card's edge -->
    <div class="@container -m-3 overflow-hidden">
      <!-- All next to each other, in rows of two or three when there's less room, or a list on a phone. The cells share their rows, so the figures line up. -->
      <div
        class="-mt-px -ml-px grid @lg:grid-cols-[repeat(var(--some),minmax(0,1fr))]"
        :class="rows.length > 5 ? '@7xl:grid-cols-[repeat(var(--all),minmax(0,1fr))]' : '@4xl:grid-cols-[repeat(var(--all),minmax(0,1fr))]'"
        :style="{ '--all': rows.length, '--some': perRow }"
      >
        <div
          v-for="(stat, i) in rows"
          :key="stat.label"
          class="flex flex-wrap items-center gap-x-2 border-t border-l border-card-border p-3 @lg:row-span-5 @lg:grid @lg:grid-rows-subgrid @lg:items-start"
          :class="{ 'shadow-[inset_0_-2px_0_var(--color-gray-400)]': stat === opened }"
          :style="{ order: 2 * i }"
        >
          <div class="flex min-w-min flex-1 items-center gap-2 @lg:self-center">
            <!-- Two spells are half an icon each, as in the ability list -->
            <div class="flex w-8 shrink-0 overflow-hidden rounded-xs">
              <img
                v-for="(icon, n) in stat.icons"
                :key="icon"
                :src="actionIcon(icon)"
                alt=""
                class="h-8 object-cover"
                :class="stat.icons.length === 1 ? 'w-8' : n ? 'w-4 object-right' : 'w-4 object-left'"
              />
            </div>
            <span class="min-w-0 leading-5">{{ stat.label }}</span>
          </div>
          <a-typography-text :type="gapType(stat.better)" class="ml-auto text-2xl! font-semibold tabular-nums @lg:mt-1 @lg:ml-0">
            {{ stat.sides[0].value }}
          </a-typography-text>
          <div class="mt-1 grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 text-xs">
            <template v-for="side in stat.sides" :key="side.name">
              <a-typography-text type="secondary" class="text-xs!">{{ side.name }}</a-typography-text>
              <div class="h-1.5 overflow-hidden rounded-full bg-card-border">
                <div class="h-full rounded-full" :style="{ width: `${side.share * 100}%`, background: side.color }" />
              </div>
              <span class="text-right tabular-nums">
                {{ side.value }}<a-typography-text v-if="side.rate" type="secondary" class="text-xs!"> ({{ side.rate }})</a-typography-text>
              </span>
            </template>
          </div>
          <a-typography-text type="secondary" class="mt-1 w-full text-xs! @lg:mt-2">
            {{ stat.hint }}
          </a-typography-text>
          <button
            v-if="isRed(stat)"
            type="button"
            class="mt-2! cursor-pointer justify-self-start text-xs! outline-none hover:text-gray-100! focus-visible:text-gray-100! focus-visible:underline"
            :class="stat === opened ? 'text-gray-100!' : 'text-gray-400!'"
            :aria-expanded="stat === opened"
            :aria-label="`Show when: ${stat.label}`"
            @click="openLabel = stat === opened ? undefined : stat.label"
          >
            Show when
            <down-outlined class="text-[0.65rem] transition-transform motion-reduce:transition-none" :class="{ 'rotate-180': stat === opened }" />
          </button>
        </div>
        <!-- The gaps in the last of those rows, for their lines -->
        <div
          v-for="n in (perRow - (rows.length % perRow)) % perRow"
          :key="n"
          class="order-last row-span-5 hidden border-t border-l border-card-border @lg:block"
          :class="rows.length > 5 ? '@7xl:hidden' : '@4xl:hidden'"
        />
        <!-- Below all of them, or in the list on a phone below its own -->
        <div
          v-if="opened"
          class="order-(--below) col-span-full border-t border-card-border p-3 @lg:order-last"
          :style="{ '--below': 2 * rows.indexOf(opened) + 1 }"
        >
          <div class="pb-1">{{ opened.label }}</div>
          <ul
            class="m-0! grid max-h-80 list-none grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-x-4 overflow-y-auto p-0"
            style="scrollbar-color: #595959 transparent"
          >
            <li v-for="(moment, i) in opened.moments" :key="i" class="flex items-start gap-2 py-0.5">
              <a-button type="link" size="small" class="shrink-0 px-1! tabular-nums" @click="emit('jump', moment.at)">
                {{ formatClock(moment.at) }}
              </a-button>
              <img v-if="moment.icon" :src="actionIcon(moment.icon)" alt="" loading="lazy" class="size-6 shrink-0 rounded-xs" />
              <span class="min-w-0 pt-0.5 text-xs leading-5 wrap-anywhere">{{ moment.text }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </a-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { DownOutlined, QuestionCircleOutlined } from '@ant-design/icons-vue'
import { actionIcon } from '@/api/xivActions'
import { sameLength } from '@/stores/fflogsAnalysis'
import { formatClock, gapType } from '@/stores/fflogsUtils'
import type { Moment, RedMageStats } from '@/stores/redMage'
import type { PhaseRange } from '@/types/fflogs'
import { ownColor, theirColor } from '../colors'

const props = defineProps<{ own: RedMageStats; ownRange: PhaseRange; their: RedMageStats; theirRange: PhaseRange }>()
// A moment to show on the timeline, in ms from the start of the phase
const emit = defineEmits<{ jump: [at: number] }>()

const minutes = (range: PhaseRange) => (range.endTime - range.startTime) / 60_000
const comparable = computed(() => sameLength(minutes(props.ownRange), minutes(props.theirRange)))

// at: ms from the start of the phase
type Listed = { at: number; text: string; icon?: string }
// One player's value, and how much of the bar it fills. rate: per minute, when the phases aren't the same length.
type Side = { name: string; color: string; value: string; rate?: string; share: number }
type Row = { label: string; hint: string; icons: string[]; sides: [Side, Side]; better: number; moments: Listed[] }

// By FF Logs' paths, as the players may not have cast them
const ICONS = {
  riposte: '003000-003225.png',
  redoublement: '003000-003227.png',
  embolden: '003000-003218.png',
  verfire: '003000-003208.png',
  verstone: '003000-003209.png',
  jolt: '003000-003241.png',
  manafication: '003000-003219.png',
  verthunder: '003000-003235.png',
  veraero: '003000-003236.png',
}
// The combo steps that fit in an Embolden
const FULL_EMBOLDEN = 10

const isRed = (row: Row) => gapType(row.better) === 'danger'

const listed = (moments: Moment[], range = props.ownRange): Listed[] =>
  moments.map(({ time, text, icon }) => ({ at: time - range.startTime, text, icon }))

// good: whether more of it is better (1) or worse (-1). moments: when the selected player did it. full: what fills a bar.
function row(
  label: string,
  hint: string,
  icons: string[],
  good: 1 | -1,
  own: number,
  their: number,
  show: (value: number, stats: RedMageStats) => string,
  moments: Listed[],
  full = Math.max(own, their) || 1,
): Row {
  const share = (value: number) => Math.min(1, value / full)
  return {
    label,
    hint,
    icons,
    sides: [
      { name: 'You', color: ownColor, value: show(own, props.own), share: share(own) },
      { name: 'Them', color: theirColor, value: show(their, props.their), share: share(their) },
    ],
    better: good * Math.sign(own - their),
    moments,
  }
}

type Count = (stats: RedMageStats) => number

function countRow(label: string, hint: string, icons: string[], good: 1 | -1, count: Count, moments: Listed[]): Row {
  const own = count(props.own)
  const their = count(props.their)
  if (comparable.value) return row(label, hint, icons, good, own, their, String, moments)
  // In a longer phase there's more of everything, so it's the rates that are compared
  const ownRate = own / minutes(props.ownRange)
  const theirRate = their / minutes(props.theirRange)
  const rated = row(label, hint, icons, good, ownRate, theirRate, (_, stats) => String(count(stats)), moments)
  rated.sides[0].rate = `${ownRate.toFixed(1)}/min`
  rated.sides[1].rate = `${theirRate.toFixed(1)}/min`
  return rated
}

const wastedShare = ({ wastedProcs, procs }: RedMageStats) => (procs ? wastedProcs.length / procs : 0)
const perEmbolden = ({ emboldens }: RedMageStats) => emboldens.reduce((sum, e) => sum + e.steps, 0) / emboldens.length

// Combos this much after theirs (ms) are worth pointing out
const LATE = 2500

// A missing combo has no moment of its own, so: where theirs got ahead, by being earlier or one more
const combosBehind = computed(() => {
  const own = listed(props.own.combos)
  const behind = listed(props.their.combos, props.theirRange).flatMap((theirs, i): Listed[] => {
    const mine = own[i]
    if (!mine) return [{ ...theirs, text: `Combo ${i + 1}: they did one here, you never got to it` }]
    const late = mine.at - theirs.at
    return late > LATE ? [{ ...mine, text: `Combo ${i + 1}: ${Math.round(late / 1000)}s later than theirs` }] : []
  })
  // In a longer fight it's the pace that's behind, and no single combo
  return behind.length ? behind : own.map((combo, i) => ({ ...combo, text: `Combo ${i + 1}` }))
})

const rows = computed(() => {
  const { own, their } = props
  const result = [countRow('Melee combos', 'Riposte or Moulinet up to Resolution', [ICONS.riposte], 1, (s) => s.combos.length, combosBehind.value)]
  if (own.cutShort.length || their.cutShort.length)
    result.push(countRow('Combos cut short', 'Never got to Resolution', [ICONS.redoublement], -1, (s) => s.cutShort.length, listed(own.cutShort)))
  if (own.emboldens.length && their.emboldens.length)
    result.push(
      row(
        'Combo steps per Embolden',
        `Out of about ${FULL_EMBOLDEN} that fit`,
        [ICONS.embolden],
        1,
        perEmbolden(own),
        perEmbolden(their),
        (n) => n.toFixed(1),
        listed(own.emboldens),
        FULL_EMBOLDEN,
      ),
    )
  result.push(
    row(
      'Procs wasted',
      'Verfire and Verstone, replaced or run out',
      [ICONS.verfire, ICONS.verstone],
      -1,
      wastedShare(own),
      wastedShare(their),
      (_, s) => `${s.wastedProcs.length} of ${s.procs}`,
      listed(own.wastedProcs),
      1,
    ),
    countRow('Jolt III', 'Filler for when there is no proc', [ICONS.jolt], -1, (s) => s.jolts.length, listed(own.jolts)),
    countRow(
      'Mana overcapped',
      'Black and white, gained at 100',
      [ICONS.manafication],
      -1,
      (s) => s.overcaps.reduce((sum, o) => sum + o.mana, 0),
      listed(own.overcaps),
    ),
  )
  if (own.hardcasts.length || their.hardcasts.length)
    result.push(
      countRow(
        'Slow casts',
        'Verthunder, Veraero or Impact over 5 seconds',
        [ICONS.verthunder, ICONS.veraero],
        -1,
        (s) => s.hardcasts.length,
        listed(own.hardcasts),
      ),
    )
  return result
})

// How many go next to each other when they don't all fit
const perRow = computed(() => (rows.value.length === 4 ? 2 : 3))

// The red stat whose moments are listed
const openLabel = ref<string>()
const opened = computed(() => rows.value.find((stat) => stat.label === openLabel.value && isRed(stat)))
</script>
