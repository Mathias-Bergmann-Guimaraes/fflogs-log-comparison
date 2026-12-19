<template>
  <a-card>
    <a-card-meta :title="playerName">
      <template #avatar>
        <a-avatar :src="`/job/${playerSubType}.png`" />
      </template>
    </a-card-meta>
    <template #extra>
      <a-space>
        <a :href="reportLink" target="_blank" rel="noopener">Open log</a>
        <a-button size="small" @click="emit('close')">Close</a-button>
      </a-space>
    </template>
    <player-stats :summary="playerSummaryData" />

    <a-alert v-if="error ?? store.selectedPlayerError" type="error" show-icon :message="error ?? store.selectedPlayerError" class="mt-2!" />
    <a-skeleton v-else-if="!their || !own" active class="pt-2" />
    <a-tabs v-else type="card">
      <a-tab-pane v-for="{ id, name } in their.ranges" :key="id" :tab="name">
        <phase-comparison :phase-i-d="id" :own="own" :own-name="ownName" :their="their" :guaranteed="guaranteed" />
      </a-tab-pane>
    </a-tabs>
  </a-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { guaranteedHits } from '@/stores/fflogsAnalysis'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import type { EncounterPhases, Fight, PlayerFight, PlayerSummary } from '@/types/fflogs'
import PhaseComparison from './bigPlayerView/PhaseComparison.vue'
import PlayerStats from './PlayerStats.vue'

const store = useFFLogsStore()

const props = defineProps<{
  playerName: string
  playerSubType: string
  playerSummaryData: PlayerSummary
  code: string
  fight: Fight
  phaseNames: EncounterPhases[]
  playerID: number
}>()

const emit = defineEmits<{ close: [] }>()

const their = ref<PlayerFight>()
const own = computed(() => store.selectedPlayer)
const error = ref<string>()

// Over the whole fight, as a phase can be too short to tell
const guaranteed = computed(() => guaranteedHits([own.value, their.value].filter((f) => !!f)))

// They can be the same player (in the rankings, or in another of their logs), and the charts tell them apart by name
const ownName = computed(() => {
  const name = own.value?.name ?? ''
  return name === props.playerName ? `${name} (selected)` : name
})

const reportLink = computed(() => `https://www.fflogs.com/reports/${props.code}?fight=${props.fight.id}&source=${props.playerID}`)

onMounted(async () => {
  try {
    their.value = await store.fetchPlayerFight(props.code, props.fight, props.phaseNames, {
      id: props.playerID,
      name: props.playerName,
      type: props.playerSubType,
    })
  } catch (e) {
    error.value = errorMessage(e)
  }
})
</script>
