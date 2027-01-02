<template>
  <a-card hoverable :style="selected ? { borderColor: ownColor } : undefined" @click="emit('select')">
    <div class="flex flex-wrap items-center justify-end gap-x-6 gap-y-3">
      <player-header
        :player-name="playerName"
        :player-sub-type="playerSubType"
        :summary="playerSummaryData"
        :fight="fight"
        class="min-w-0 flex-1 basis-60"
      />
      <slot name="extra" />
    </div>
  </a-card>
</template>

<script setup lang="ts">
import type { PlayerFight, PlayerSummary } from '@/types/fflogs'
import { ownColor } from './colors'
import PlayerHeader from './PlayerHeader.vue'

defineProps<{
  playerName: string
  playerSubType: string
  playerSummaryData: PlayerSummary
  fight?: PlayerFight // once they're compared
  selected?: boolean
}>()

const emit = defineEmits<{ select: [] }>()
</script>
