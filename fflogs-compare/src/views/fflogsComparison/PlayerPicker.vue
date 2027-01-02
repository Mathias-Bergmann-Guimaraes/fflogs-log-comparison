<template>
  <!-- Stays on screen, as the choice is for the opponents' cards further down too. On a phone only the choice does. -->
  <div class="contents sm:sticky sm:top-0 sm:z-10 sm:flex sm:items-center sm:justify-between sm:bg-black">
    <div class="px-1 py-2 text-gray-400">
      {{ report.title }} · {{ bossName(report.fight) }}, {{ report.fight.kill ? 'kill' : 'wipe' }} at
      {{ formatClock(report.fight.endTime - report.fight.startTime) }}. Pick a player to compare.
      <template v-if="metric === 'Potency'">Only the two players of an open comparison show potency, the others rDPS.</template>
    </div>
    <div class="sticky top-0 z-10 bg-black px-1 py-2 text-right sm:static">
      <a-segmented v-model:value="metric" :options="[...dpsMetrics]" size="small" aria-label="Show" />
    </div>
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
          :fight="player.id === selectedID ? selectedFight : undefined"
          @select="emit('select', player)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useFFLogsStore } from '@/stores/fflogsStore'
import { bossName, formatClock } from '@/stores/fflogsUtils'
import type { LoadedReport, PlayerDetails } from '@/types/fflogs'
import PlayerCard from './PlayerCard.vue'
import { dpsMetrics, useDpsMetric } from './useDpsMetric'

const props = defineProps<{ report: LoadedReport; selectedID?: number }>()
const emit = defineEmits<{ select: [player: PlayerDetails] }>()

const metric = useDpsMetric()

// Until the picked player has loaded, the store can still have the one before
const store = useFFLogsStore()
const selectedFight = computed(() => {
  const fight = store.selectedPlayer
  const { code, fightID, playerID } = fight?.source ?? {}
  return code === props.report.code && fightID === props.report.fight.id && playerID === props.selectedID ? fight : undefined
})
</script>
