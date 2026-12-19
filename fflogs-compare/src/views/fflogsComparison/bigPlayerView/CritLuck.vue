<template>
  <a-card size="small" title="Crit and direct hit luck">
    <template #extra>
      <a-tooltip placement="topRight">
        <template #title>
          The expected rates come from the gear. Hits that were sure to crit or direct hit don't count, nor do DoT ticks, whose crits FF Logs can't
          see. Crit buffs do, so both sides look a little lucky when the party brings them.
        </template>
        <question-circle-outlined class="text-gray-400" />
      </a-tooltip>
    </template>

    <div v-if="ownLuck && theirLuck" class="flex flex-col gap-4">
      <div class="text-center">
        <div class="text-base font-semibold">{{ gap ? `${leader(gap)} ahead by ${amount(gap)} rDPS` : "You're even" }}</div>
        <div class="text-gray-400">
          With average luck, {{ fair ? `${fair > 0 ? 'you' : 'they'}'d be ahead by ${amount(fair)}` : "you'd be even" }}
        </div>
      </div>

      <div class="flex justify-between font-semibold">
        <span class="inline-flex items-center gap-2"><span class="size-3 rounded-xs" :style="{ background: ownColor }" />You</span>
        <span class="inline-flex items-center gap-2">Them<span class="size-3 rounded-xs" :style="{ background: theirColor }" /></span>
      </div>

      <!-- Who leads: the bar leans to their side of the middle -->
      <div v-for="{ label, value } in leads" :key="label">
        <div class="flex justify-between">
          <span class="text-gray-400">{{ label }}</span>
          <span>{{ value ? `${value > 0 ? 'You' : 'Them'} +${amount(value)}` : 'Even' }}</span>
        </div>
        <div class="relative mt-1 h-4 rounded-sm bg-white/5">
          <div class="absolute inset-y-0" :style="leadBar(value)" />
          <div class="absolute inset-y-0 left-1/2 w-px bg-white/50" />
        </div>
      </div>

      <a-divider class="my-0!" />

      <!-- Each side's rate grows out of the middle -->
      <div v-for="{ label, own: mine, their: theirs } in rates" :key="label">
        <div class="grid grid-cols-3">
          <span>{{ percent(mine.actual) }}</span>
          <span class="text-center text-gray-400">{{ label }}</span>
          <span class="text-right">{{ percent(theirs.actual) }}</span>
        </div>
        <div class="mt-1 flex gap-0.5">
          <div
            v-for="side in [
              { ...mine, edge: 'right', color: ownColor },
              { ...theirs, edge: 'left', color: theirColor },
            ]"
            :key="side.edge"
            class="relative h-4 flex-1 bg-white/5"
            :title="`${percent(side.actual)}, ${percent(side.expected)} expected`"
          >
            <div class="absolute inset-y-0" :style="{ [side.edge]: 0, width: share(side.actual), background: side.color }" />
            <div class="absolute -inset-y-0.5 w-0.5 bg-white" :style="{ [side.edge]: share(side.expected) }" />
          </div>
        </div>
      </div>
      <div class="flex items-center justify-center gap-2 text-xs text-gray-400"><span class="h-4 w-0.5 bg-white" />Expected from the gear</div>
    </div>
    <a-typography-text v-else type="secondary">FF Logs doesn't have the gear's crit rates for both players.</a-typography-text>
  </a-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { QuestionCircleOutlined } from '@ant-design/icons-vue'
import { luck, phaseRdps, type Guaranteed, type Side } from '@/stores/fflogsAnalysis'
import { ownColor, theirColor } from '../colors'

const props = defineProps<{ own: Side; their: Side; guaranteed: Guaranteed }>()

const ownLuck = computed(() => luck(props.own, props.guaranteed))
const theirLuck = computed(() => luck(props.their, props.guaranteed))

// Positive is in your favour. Rounded first, so that the luck and the rest add up to the gap as shown.
const gap = computed(() => Math.round(phaseRdps(props.own.phase) - phaseRdps(props.their.phase)))
const luckGap = computed(() => Math.round((ownLuck.value?.rdps ?? 0) - (theirLuck.value?.rdps ?? 0)))
const fair = computed(() => gap.value - luckGap.value)

const leader = (value: number) => (value > 0 ? "You're" : "They're")
const amount = (value: number) => Math.abs(value).toLocaleString()
const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`

const leads = computed(() => [
  { label: 'Actual result', value: gap.value },
  { label: 'Luck', value: luckGap.value },
  { label: 'With average luck', value: fair.value },
])

// The biggest lead fills most of its side
function leadBar(value: number) {
  const biggest = Math.max(1, ...leads.value.map((lead) => Math.abs(lead.value)))
  const width = `${(Math.abs(value) / biggest) * 45}%`
  return value > 0
    ? { right: '50%', width, background: ownColor, borderRadius: '4px 0 0 4px' }
    : { left: '50%', width, background: theirColor, borderRadius: '0 4px 4px 0' }
}

const rates = computed(() => {
  const [own, their] = [ownLuck.value, theirLuck.value]
  if (!own || !their) return []
  return (
    [
      ['Crit', 'crit'],
      ['Direct hit', 'directHit'],
    ] as const
  ).map(([label, key]) => ({
    label,
    own: { actual: own.actual[key], expected: own.expected[key] },
    their: { actual: their.actual[key], expected: their.expected[key] },
  }))
})

// All rates on one scale
const highest = computed(() => Math.max(...rates.value.flatMap(({ own, their }) => [own.actual, own.expected, their.actual, their.expected])))
const share = (rate: number) => `${(rate / highest.value) * 90}%`
</script>
