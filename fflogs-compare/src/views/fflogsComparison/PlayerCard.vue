<template>
  <a-card hoverable :style="selected ? { borderColor: ownColor } : undefined" @click="emit('select')">
    <div class="flex items-start justify-between gap-2">
      <a-card-meta :title="playerName" class="min-w-0">
        <template #avatar>
          <a-avatar :src="`/job/${playerSubType}.png`" />
        </template>
      </a-card-meta>
      <slot name="extra" />
    </div>
    <player-stats :summary="playerSummaryData" />
  </a-card>
</template>

<script setup lang="ts">
import type { PlayerSummary } from '@/types/fflogs'
import { ownColor } from './colors'
import PlayerStats from './PlayerStats.vue'

defineProps<{
  playerName: string
  playerSubType: string
  playerSummaryData: PlayerSummary
  selected?: boolean
}>()

const emit = defineEmits<{ select: [] }>()
</script>
