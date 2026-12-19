<template>
  <div class="px-1 py-2 text-gray-400">
    {{ report.title }} · {{ bossName(report.fight) }}, {{ report.fight.kill ? 'kill' : 'wipe' }} at
    {{ formatClock(report.fight.endTime - report.fight.startTime) }}. Pick a player to compare.
  </div>
  <div class="flex flex-col md:flex-row">
    <!-- Tanks and healers left, DPS right -->
    <div v-for="(column, i) in report.columns" :key="i" class="w-full md:w-1/2">
      <div v-for="{ player, summary } in column" :key="player.id" class="p-1">
        <player-card
          :player-name="player.name"
          :player-sub-type="player.type"
          :player-summary-data="summary"
          :selected="player.id === selectedID"
          @select="emit('select', player)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { bossName, formatClock } from '@/stores/fflogsUtils'
import type { LoadedReport, PlayerDetails } from '@/types/fflogs'
import PlayerCard from './PlayerCard.vue'

defineProps<{ report: LoadedReport; selectedID?: number }>()
const emit = defineEmits<{ select: [player: PlayerDetails] }>()
</script>
