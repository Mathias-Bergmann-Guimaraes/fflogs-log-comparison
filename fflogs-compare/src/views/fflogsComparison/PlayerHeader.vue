<template>
  <!-- The stats go below the name when they don't fit next to it, and on a phone the DPS below the bars -->
  <div class="flex flex-wrap items-center gap-x-2 gap-y-3">
    <a-card-meta class="m-0! min-w-0 flex-1 basis-47 items-center">
      <template #avatar>
        <a-avatar :src="`/job/${playerSubType}.png`" />
      </template>
      <template #title
        ><span :title="playerName">{{ playerName }}</span></template
      >
    </a-card-meta>
    <div class="ml-auto flex min-w-0 basis-66 flex-wrap items-center justify-end gap-x-3 gap-y-2">
      <div class="max-w-39 flex-1 basis-34">
        <div v-for="{ label, rate } in rates" :key="label" class="grid grid-cols-[1.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-1.5">
          <a-typography-text type="secondary" class="text-xs!">{{ label }}</a-typography-text>
          <div class="h-1 overflow-hidden rounded-full bg-card-border">
            <div class="h-full rounded-full bg-white/45" :style="{ width: `${Math.min(1, rate / FULL_BAR_RATE) * 100}%` }" />
          </div>
          <a-typography-text type="secondary" class="text-right text-xs! tabular-nums">{{ (rate * 100).toFixed(1) }}%</a-typography-text>
        </div>
      </div>
      <!-- Wide enough for six digits, so the bars line up from card to card -->
      <div class="min-w-24 text-right">
        <div class="text-2xl leading-7 font-semibold tabular-nums">{{ shown.text }}</div>
        <a-tooltip :title="shown.about">
          <a-typography-text type="secondary" class="block text-xs!">{{ shown.label }}</a-typography-text>
        </a-tooltip>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { PlayerFight, PlayerSummary } from '@/types/fflogs'
import { loadedPotency } from './bigPlayerView/usePotency'
import { figureOf } from './metricFigure'
import { useDpsMetric } from './useDpsMetric'

// The rate that fills a bar: few players get past it, and up to 100% the differences would hardly show
const FULL_BAR_RATE = 0.5

// fight: of a player who is being compared, for their potency
const props = defineProps<{ playerName: string; playerSubType: string; summary: PlayerSummary; fight?: PlayerFight }>()

const metric = useDpsMetric()
// Every hit of a fight has to load for the potency, so only the players being compared have one
const shown = computed(() => figureOf(metric.value, props.summary, props.fight && loadedPotency(props.fight)))
const rates = computed(() => [
  { label: 'Crit', rate: props.summary.crit },
  { label: 'DH', rate: props.summary.directHit },
])
</script>
