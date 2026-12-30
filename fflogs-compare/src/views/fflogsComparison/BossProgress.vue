<template>
  <div class="min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <slot />
      <phase-result :result="boss.best" :kills="boss.kills" />
    </div>
    <div class="mt-1.5 h-2 rounded-full bg-white/10">
      <div class="h-full rounded-full" :class="phaseColors[boss.best.color].bar" :style="{ width: `${Math.max(2, boss.done)}%` }" />
    </div>
  </div>
</template>

<script setup lang="ts">
// How far a log got on a boss, in words and as a bar. The slot goes before the words.
import PhaseResult from './PhaseResult.vue'
import { phaseColors, type BossSummary } from './logSummaries'

defineProps<{ boss: BossSummary }>()
</script>
