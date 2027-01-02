<template>
  <a-spin :spinning="loading" size="small">
    <div class="flex flex-wrap items-center gap-x-8 gap-y-2 pb-3">
      <div v-for="{ name, color, figure } in players" :key="color" class="min-w-0">
        <div class="flex items-center gap-1 text-xs text-gray-400">
          <span class="size-3 shrink-0 rounded-xs" :style="{ background: color }" />
          <span class="truncate" :title="name">{{ name }}</span>
        </div>
        <div class="flex items-baseline gap-1.5">
          <span class="text-lg font-semibold tabular-nums">{{ figure.text }}</span>
          <a-tooltip :title="figure.about">
            <a-typography-text type="secondary" class="text-xs! whitespace-nowrap">{{ figure.label }}</a-typography-text>
          </a-tooltip>
        </div>
      </div>
      <div v-if="gap">
        <div class="text-xs text-gray-400">Gap</div>
        <a-typography-text :type="gapType(gap.value, gap.decimals)" strong class="text-lg! tabular-nums">{{
          formatGap(gap.value, gap.decimals)
        }}</a-typography-text>
      </div>
    </div>
  </a-spin>
</template>

<script setup lang="ts">
// What both players did in one phase, in the metric that's picked
import { computed } from 'vue'
import { phaseAdps, phaseRdps, type Side } from '@/stores/fflogsAnalysis'
import { formatGap, gapType } from '@/stores/fflogsUtils'
import type { PhaseRange, PlayerFight } from '@/types/fflogs'
import { ownColor, theirColor } from '../colors'
import { figureOf } from '../metricFigure'
import { useDpsMetric } from '../useDpsMetric'
import { usePotency } from './usePotency'

// own is missing when their log doesn't get to this phase
const props = defineProps<{
  own?: Side
  ownFight: PlayerFight
  ownName: string
  ownRange?: PhaseRange
  their: Side
  theirFight: PlayerFight
  theirRange: PhaseRange
}>()

const metric = useDpsMetric()
// The abilities further down load it
const ownPotency = usePotency(
  () => props.ownFight,
  () => props.ownRange,
)
const theirPotency = usePotency(
  () => props.theirFight,
  () => props.theirRange,
)
const waits = ({ log, error }: ReturnType<typeof usePotency>) => !log.value && !error.value
const loading = computed(() => metric.value === 'Potency' && (waits(theirPotency) || (!!props.own && waits(ownPotency))))

const figure = ({ phase }: Side, { log, hits }: ReturnType<typeof usePotency>) =>
  figureOf(metric.value, { rDPS: phaseRdps(phase), aDPS: phaseAdps(phase), activeTime: phase.activeTime }, log.value, hits.value)
const mine = computed(() => props.own && figure(props.own, ownPotency))
const theirs = computed(() => figure(props.their, theirPotency))

const players = computed(() => [
  ...(mine.value ? [{ name: props.ownName, color: ownColor, figure: mine.value }] : []),
  { name: props.theirFight.name, color: theirColor, figure: theirs.value },
])
// Undefined inside when one of them has no known potencies, and shows rDPS instead
const gap = computed(
  () =>
    mine.value && {
      value: mine.value.unit === theirs.value.unit ? mine.value.value - theirs.value.value : undefined,
      decimals: theirs.value.unit === 'Potency' ? 1 : 0,
    },
)
</script>
