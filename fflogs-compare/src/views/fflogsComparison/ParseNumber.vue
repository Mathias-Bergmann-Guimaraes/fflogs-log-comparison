<template>
  <span class="leading-5 font-bold tabular-nums text-[color-mix(in_srgb,var(--kill)_70%,white)] [text-shadow:0_0_10px_var(--kill-glow)]" :style="parseColors(parse)" :title="title"
    ><span class="sr-only">Parse </span>{{ Math.floor(parse.historicalPercent) }}</span
  >
</template>

<script setup lang="ts">
// A kill's parse in its colour, a little lighter: blue, purple and grey are hard to read on a dark background
import { computed } from 'vue'
import { jobDisplayName } from '@/constants/jobs'
import type { Parse } from '@/types/fflogs'
import { parseColors } from './logSummaries'

const props = defineProps<{ parse: Parse; label?: string }>()
const title = computed(
  () => `${props.label ?? 'Parse'}, ${jobDisplayName(props.parse.spec)}, ${Math.round(props.parse.amount).toLocaleString()} rDPS`,
)
</script>
