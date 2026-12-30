<template>
  <span class="inline-flex items-center gap-2 whitespace-nowrap">
    <span
      v-if="label"
      class="rounded px-1.5 py-0.5 text-xs leading-none font-bold"
      :class="phaseColors[result.color].badge"
      :title="result.phaseName"
    >
      {{ label }}
    </span>
    <span v-if="!result.kill && result.health !== undefined" class="text-xs text-gray-300">{{ result.health }}% left</span>
    <span v-else-if="!label" class="text-xs text-gray-300">Wipe</span>
  </span>
</template>

<script setup lang="ts">
// How far a pull got: the phase it ended in, in that phase's colour, and the boss's health left in it. Or that it's a kill.
import { computed } from 'vue'
import { phaseColors, plural, type PullResult } from './logSummaries'

// kills: how many there were, when this stands for all of a log's pulls
const props = defineProps<{ result: PullResult; kills?: number }>()
const label = computed(() => (props.result.kill ? (props.kills ? plural(props.kills, 'kill') : 'Kill') : props.result.phase))
</script>
