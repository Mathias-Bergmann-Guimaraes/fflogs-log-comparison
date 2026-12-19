<template>
  <div class="flex flex-wrap items-center justify-around gap-x-4 w-full">
    <span>rDPS {{ summary.rDPS.toFixed(2) }}</span>
    <span>aDPS {{ summary.aDPS.toFixed(2) }}</span>
    <span>Crit {{ percentage(summary.crit) }}</span>
    <span>DH {{ percentage(summary.directHit) }}</span>
  </div>
</template>

<script setup lang="ts">
import type { PlayerSummary } from '@/types/fflogs'

defineProps<{ summary: PlayerSummary }>()

const percentage = (num: number) => (num * 100).toFixed(2) + '%'
</script>
