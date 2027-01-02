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
          <a-segmented v-model:value="sortBy" :options="sortOptions" size="small" aria-label="Sort by" />
        </div>
      </div>
    </template>

    <a-alert v-if="notice" :type="error ? 'error' : 'info'" show-icon :message="notice" class="mb-3!" />

    <a-spin :spinning="loading">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2 text-xs text-gray-400">
        <span class="inline-flex items-center gap-1"><span class="size-3 rounded-xs" :style="{ background: ownColor }" />You</span>
        <span class="inline-flex items-center gap-1"><span class="size-3 rounded-xs" :style="{ background: theirColor }" />Them</span>
        <span v-if="!byPotency" class="inline-flex items-center gap-1">
          <span class="h-3 w-2 rounded-l-xs" :style="{ background: ownColor, opacity: FROM_CRITS }" />
          <span class="-ml-1 h-3 w-2 rounded-r-xs" :style="{ background: theirColor, opacity: FROM_CRITS }" />
          Added by crits and direct hits
        </span>
        <span class="ml-auto hidden sm:flex gap-2 text-right">
          <span class="w-10">Hits</span>
          <span class="w-14">{{ byPotency ? 'Potency/s' : 'rDPS' }}</span>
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
          <div v-for="side in sides" :key="side.label" class="flex items-center gap-2" :class="{ 'text-gray-500': !side.value }">
            <a-tooltip :title="side.tooltip">
              <div class="flex h-3 flex-1 gap-px">
                <div class="rounded-l-xs" :style="{ width: share((side.value ?? 0) * (1 - side.fromCrits)), background: side.color }" />
                <div
                  class="rounded-r-xs"
                  :style="{ width: share((side.value ?? 0) * side.fromCrits), background: side.color, opacity: FROM_CRITS }"
                />
              </div>
            </a-tooltip>
            <span class="w-10 text-right tabular-nums">{{ side.hits || '–' }}</span>
            <span class="w-14 text-right tabular-nums">{{ side.value ? formatNumber(side.value, decimals) : '–' }}</span>
          </div>
        </div>
        <a-typography-text v-if="own" :type="gapType(gap, decimals)" strong class="w-14 text-right tabular-nums">{{
          formatGap(gap, decimals)
        }}</a-typography-text>
      </div>

      <a-button v-if="minor" type="link" size="small" @click="all = !all">
        {{ all ? 'Hide minor abilities' : `Show ${minor} minor ${minor === 1 ? 'ability' : 'abilities'}` }}
      </a-button>
    </a-spin>
  </a-card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ColumnHeightOutlined, DownOutlined, RightOutlined, SwapOutlined } from '@ant-design/icons-vue'
import { actionIcon } from '@/api/xivActions'
import { critShare, pairAbilities, type AbilityPair, type Side } from '@/stores/fflogsAnalysis'
import { countHits, formatGap, formatNumber, gapType, perSecond } from '@/stores/fflogsUtils'
import { potencyByAbility } from '@/stores/potency'
import type { PhaseRange, PlayerFight, TableEntry } from '@/types/fflogs'
import { toNum } from '@/types/typesUtils'
import { ownColor, theirColor } from '../colors'
import { useDpsMetric } from '../useDpsMetric'
import { usePotency } from './usePotency'

// own is missing when their log doesn't get to this phase
const props = defineProps<{
  own?: Side
  ownFight: PlayerFight
  ownRange?: PhaseRange
  their: Side
  theirFight: PlayerFight
  theirRange: PhaseRange
}>()

// Opacity of the part of a bar that crits and direct hits added
const FROM_CRITS = 0.5
// Less than this share of the biggest ability is a sliver of a bar
const MINOR = 0.03

// Compact: similar abilities as one row, which opens to show them. Expanded: a row for every ability, with no groups.
const view = ref<'Compact' | 'Expanded'>('Compact')
const sortBy = ref<'Amount' | 'Gap'>('Amount')
const all = ref(false)

// By rDPS, or by potency when that's picked. It has to load first, and until then this stays at the rDPS.
const metric = useDpsMetric()
const ownPotency = usePotency(
  () => props.ownFight,
  () => props.ownRange,
)
const theirPotency = usePotency(
  () => props.theirFight,
  () => props.theirRange,
)
const ownByAbility = computed(() => potencyByAbility(ownPotency.hits.value))
const theirByAbility = computed(() => potencyByAbility(theirPotency.hits.value))
const error = computed(() => (props.own && ownPotency.error.value) ?? theirPotency.error.value)
const byPotency = computed(() => metric.value === 'Potency' && (!props.own || !!ownPotency.log.value) && !!theirPotency.log.value)
const loading = computed(() => metric.value === 'Potency' && !byPotency.value && !error.value)
watch(
  [metric, () => props.ownFight, () => props.theirFight],
  () => {
    if (metric.value === 'Potency') void Promise.all([ownPotency.load(), theirPotency.load()])
  },
  { immediate: true },
)
const sortOptions = computed(() => [{ value: 'Amount', label: byPotency.value ? 'Potency' : 'Damage' }, 'Gap'])
const decimals = computed(() => (byPotency.value ? 1 : 0))

const notice = computed(() => {
  if (metric.value !== 'Potency') return undefined
  if (error.value) return `Couldn't load the hits for the potency, so this is still the rDPS. ${error.value}`
  const unknown = [
    props.own && ownPotency.log.value?.unknown && `your log is ${ownPotency.log.value.unknown}`,
    theirPotency.log.value?.unknown && `their log is ${theirPotency.log.value.unknown}`,
  ]
  const reasons = unknown.filter(Boolean)
  return reasons.length ? `Some potencies can't be shown: ${reasons.join(', and ')}.` : undefined
})

const hitsOf = (entries: TableEntry[]) => entries.reduce((sum, e) => sum + countHits(e.hitdetails) + countHits(e.multistrikedetails), 0)

// value: rDPS or potency per second, whichever is shown. Undefined when its potency isn't known.
type Described = { label: string; color: string; value?: number; fromCrits: number; hits: number; tooltip: string }

function describeDamage(label: string, color: string, side?: Side, entries: TableEntry[] = []): Described {
  const total = entries.reduce((sum, entry) => sum + toNum(entry.totalRDPS), 0)
  const value = side ? perSecond(total, side.phase.activeTime) : 0
  const fromCrits = critShare(entries, side?.rates)
  const hits = hitsOf(entries)
  const amount = `${label}: ${formatNumber(value)} rDPS`
  const tooltip = hits
    ? `${amount} in ${hits} ${hits === 1 ? 'hit' : 'hits'}, ${Math.round(fromCrits * 100)}% of it added by crits and direct hits`
    : value
      ? `${amount} from the buff it gives others`
      : `${label}: not used`
  return { label, color, value, fromCrits, hits, tooltip }
}

function describePotency(
  label: string,
  color: string,
  abilities: Map<string, number | undefined>,
  side?: Side,
  entries: TableEntry[] = [],
): Described {
  const hits = hitsOf(entries)
  const names = [...new Set(entries.map((entry) => entry.name))]
  // A buff's entry has no hits, and no potency either
  const total = names.reduce<number | undefined>((sum, name) => {
    const potency = abilities.get(name)
    return sum === undefined || potency === undefined ? undefined : sum + potency
  }, 0)
  const value = total === undefined ? undefined : side ? perSecond(total, side.phase.activeTime) : 0
  const tooltip =
    total === undefined
      ? `${label}: ${hits ? 'its potency isn’t known' : 'a buff, without a potency'}`
      : total
        ? `${label}: ${formatNumber(total)} potency in ${hits} ${hits === 1 ? 'hit' : 'hits'}`
        : `${label}: not used`
  return { label, color, value, fromCrits: 0, hits, tooltip }
}

type Row = {
  name: string
  icons: string[]
  sides: Described[]
  highest?: number // missing when neither side's is known
  gap?: number
  parts: Row[]
  isPart: boolean
}

function toRow({ name, own, their, parts }: AbilityPair, isPart = false): Row {
  const mine = byPotency.value
    ? describePotency('You', ownColor, ownByAbility.value, props.own, own)
    : describeDamage('You', ownColor, props.own, own)
  const theirs = byPotency.value
    ? describePotency('Them', theirColor, theirByAbility.value, props.their, their)
    : describeDamage('Them', theirColor, props.their, their)
  const values = [mine.value, theirs.value].filter((value) => value !== undefined)
  // Both spells of a pair, or the last step of a longer group
  const icons = parts.length
    ? parts.slice(parts.length === 2 ? 0 : -1).flatMap((part) => [...part.own, ...part.their].slice(0, 1))
    : [...own, ...their]
  return {
    name,
    icons: icons.slice(0, parts.length ? 2 : 1).map((entry) => entry.abilityIcon),
    sides: props.own ? [mine, theirs] : [theirs],
    highest: values.length ? Math.max(...values) : undefined,
    gap: mine.value === undefined || theirs.value === undefined ? undefined : mine.value - theirs.value,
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
const highest = computed(() => Math.max(1, ...rows.value.map((row) => row.highest ?? 0)))
const share = (value: number) => `${(value / highest.value) * 100}%`

const isMinor = (row: Row) => row.highest !== undefined && row.highest < highest.value * MINOR
const minor = computed(() => rows.value.filter(isMinor).length)

// By gap: from where you lose the most to where you gain the most. Those without a known potency go last.
function order(a: Row, b: Row) {
  const [first, second] = sortBy.value === 'Gap' ? [a.gap, b.gap] : [b.highest, a.highest]
  const last = (row: Row) => Number((sortBy.value === 'Gap' ? row.gap : row.highest) === undefined)
  return last(a) - last(b) || (first ?? 0) - (second ?? 0)
}
const shown = computed(() =>
  rows.value
    .filter((row) => all.value || !isMinor(row))
    .sort(order)
    .flatMap((row) => (open.value.has(row.name) ? [row, ...row.parts] : [row])),
)
</script>
