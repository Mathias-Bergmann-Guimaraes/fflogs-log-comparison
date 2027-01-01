<template>
  <!-- Ant shrinks the title away when the switches need the room, so they go below it instead -->
  <a-card size="small" title="Abilities" class="[&_.ant-card-head-title]:flex-none! [&_.ant-card-head-wrapper]:flex-wrap">
    <template #extra>
      <!-- No icons on a phone: a switch just fits there without one -->
      <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <div v-if="hasGroups" class="flex items-center gap-1.5">
          <a-tooltip title="Similar abilities in one row, or each in its own">
            <column-height-outlined aria-hidden="true" class="hidden! text-white/45! sm:inline-flex!" />
          </a-tooltip>
          <a-segmented v-model:value="view" :options="['Compact', 'Expanded']" size="small" aria-label="Rows" />
        </div>
        <div v-if="own" class="flex items-center gap-1.5">
          <a-tooltip title="Sort by">
            <swap-outlined :rotate="90" aria-hidden="true" class="hidden! text-white/45! sm:inline-flex!" />
          </a-tooltip>
          <a-segmented v-model:value="sortBy" :options="['Damage', 'Gap']" size="small" aria-label="Sort by" />
        </div>
      </div>
    </template>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2 text-xs text-gray-400">
      <span class="inline-flex items-center gap-1"><span class="size-3 rounded-xs" :style="{ background: ownColor }" />You</span>
      <span class="inline-flex items-center gap-1"><span class="size-3 rounded-xs" :style="{ background: theirColor }" />Them</span>
      <span class="inline-flex items-center gap-1">
        <span class="h-3 w-2 rounded-l-xs" :style="{ background: ownColor, opacity: FROM_CRITS }" />
        <span class="-ml-1 h-3 w-2 rounded-r-xs" :style="{ background: theirColor, opacity: FROM_CRITS }" />
        Added by crits and direct hits
      </span>
      <span class="ml-auto hidden sm:flex gap-2 text-right">
        <span class="w-10">Hits</span>
        <span class="w-14">rDPS</span>
        <span v-if="own" class="w-14">Gap</span>
      </span>
    </div>

    <!-- The name gets its own line on narrow screens, where the bars need the room -->
    <div
      v-for="{ name, icons, sides, gap, parts, isPart } in shown"
      :key="isPart ? `part-${name}` : name"
      class="flex flex-wrap sm:flex-nowrap items-center gap-x-2 border-t border-neutral-800 py-1.5"
      :class="{ 'bg-white/5': isPart }"
    >
      <div
        class="flex w-full sm:w-56 items-center gap-2"
        :class="{ 'pl-5': isPart, 'cursor-pointer': parts.length }"
        @click="parts.length && toggle(name)"
      >
        <!-- Two spells compared as one are half an icon each -->
        <div class="flex shrink-0 overflow-hidden rounded-xs">
          <img
            v-for="(icon, i) in icons"
            :key="icon"
            :src="actionIcon(icon)"
            alt=""
            loading="lazy"
            class="h-7 object-cover"
            :class="icons.length === 1 ? 'w-7' : i ? 'w-3.5 object-right' : 'w-3.5 object-left'"
          />
        </div>
        <span class="min-w-0 wrap-anywhere">{{ name }}</span>
        <!-- Its click is the whole name's -->
        <a-button v-if="parts.length" type="text" size="small" :aria-label="`Abilities in ${name}`" :aria-expanded="open.has(name)">
          <template #icon><down-outlined v-if="open.has(name)" /><right-outlined v-else /></template>
        </a-button>
      </div>
      <div class="flex-1 min-w-0 flex flex-col gap-0.5 text-xs leading-4">
        <div v-for="side in sides" :key="side.label" class="flex items-center gap-2" :class="{ 'text-gray-500': !side.rdps }">
          <a-tooltip :title="side.tooltip">
            <div class="flex h-3 flex-1 gap-px">
              <div class="rounded-l-xs" :style="{ width: share(side.rdps * (1 - side.fromCrits)), background: side.color }" />
              <div class="rounded-r-xs" :style="{ width: share(side.rdps * side.fromCrits), background: side.color, opacity: FROM_CRITS }" />
            </div>
          </a-tooltip>
          <span class="w-10 text-right tabular-nums">{{ side.hits || '–' }}</span>
          <span class="w-14 text-right tabular-nums">{{ side.rdps ? Math.round(side.rdps).toLocaleString() : '–' }}</span>
        </div>
      </div>
      <a-typography-text v-if="own" :type="gapType(gap)" strong class="w-14 text-right tabular-nums">{{ formatGap(gap) }}</a-typography-text>
    </div>

    <a-button v-if="minor" type="link" size="small" @click="all = !all">
      {{ all ? 'Hide minor abilities' : `Show ${minor} minor ${minor === 1 ? 'ability' : 'abilities'}` }}
    </a-button>
  </a-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ColumnHeightOutlined, DownOutlined, RightOutlined, SwapOutlined } from '@ant-design/icons-vue'
import { actionIcon } from '@/api/xivActions'
import { critShare, pairAbilities, type AbilityPair, type Side } from '@/stores/fflogsAnalysis'
import { countHits, formatGap, gapType, perSecond } from '@/stores/fflogsUtils'
import type { TableEntry } from '@/types/fflogs'
import { toNum } from '@/types/typesUtils'
import { ownColor, theirColor } from '../colors'

// own is missing when their log doesn't get to this phase
const props = defineProps<{ own?: Side; their: Side }>()

// Opacity of the part of a bar that crits and direct hits added
const FROM_CRITS = 0.5
// Less than this share of the biggest ability is a sliver of a bar
const MINOR = 0.03

// Compact: similar abilities as one row, which opens to show them. Expanded: a row for every ability, with no groups.
const view = ref<'Compact' | 'Expanded'>('Compact')
const sortBy = ref<'Damage' | 'Gap'>('Damage')
const all = ref(false)

const hitsOf = (entries: TableEntry[]) => entries.reduce((sum, e) => sum + countHits(e.hitdetails) + countHits(e.multistrikedetails), 0)

function describe(label: string, color: string, side?: Side, entries: TableEntry[] = []) {
  const total = entries.reduce((sum, entry) => sum + toNum(entry.totalRDPS), 0)
  const rdps = side ? perSecond(total, side.phase.activeTime) : 0
  const fromCrits = critShare(entries, side?.rates)
  const hits = hitsOf(entries)
  const amount = `${label}: ${Math.round(rdps).toLocaleString()} rDPS`
  const tooltip = hits
    ? `${amount} in ${hits} ${hits === 1 ? 'hit' : 'hits'}, ${Math.round(fromCrits * 100)}% of it added by crits and direct hits`
    : rdps
      ? `${amount} from the buff it gives others`
      : `${label}: not used`
  return { label, color, rdps, fromCrits, hits, tooltip }
}

type Row = {
  name: string
  icons: string[]
  sides: ReturnType<typeof describe>[]
  highest: number
  gap: number
  parts: Row[]
  isPart: boolean
}

function toRow({ name, own, their, parts }: AbilityPair, isPart = false): Row {
  const mine = describe('You', ownColor, props.own, own)
  const theirs = describe('Them', theirColor, props.their, their)
  // Both spells of a pair, or the last step of a longer group
  const icons = parts.length
    ? parts.slice(parts.length === 2 ? 0 : -1).flatMap((part) => [...part.own, ...part.their].slice(0, 1))
    : [...own, ...their]
  return {
    name,
    icons: icons.slice(0, parts.length ? 2 : 1).map((entry) => entry.abilityIcon),
    sides: props.own ? [mine, theirs] : [theirs],
    highest: Math.max(mine.rdps, theirs.rdps),
    gap: mine.rdps - theirs.rdps,
    parts: parts.map((part) => toRow(part, true)),
    isPart,
  }
}

// Everything either player used: one that the other never did is a difference worth seeing
const abilities = computed(() => pairAbilities(props.own?.phase.entries ?? [], props.their.phase.entries))
const hasGroups = computed(() => abilities.value.some((ability) => ability.parts.length))
const rows = computed(() =>
  abilities.value
    .flatMap((ability) => (view.value === 'Expanded' && ability.parts.length ? ability.parts : [ability]))
    .map((ability) => toRow(ability)),
)

// The groups whose abilities show below them
const open = ref(new Set<string>())
function toggle(name: string) {
  if (!open.value.delete(name)) open.value.add(name)
}

// Every bar's scale
const highest = computed(() => Math.max(1, ...rows.value.map((row) => row.highest)))
const share = (rdps: number) => `${(rdps / highest.value) * 100}%`

const isMinor = (row: { highest: number }) => row.highest < highest.value * MINOR
const minor = computed(() => rows.value.filter(isMinor).length)

// By gap: from where you lose the most to where you gain the most
const order = (a: Row, b: Row) => (sortBy.value === 'Gap' ? a.gap - b.gap : b.highest - a.highest)
const shown = computed(() =>
  rows.value
    .filter((row) => all.value || !isMinor(row))
    .sort(order)
    .flatMap((row) => (open.value.has(row.name) ? [row, ...row.parts] : [row])),
)
</script>
