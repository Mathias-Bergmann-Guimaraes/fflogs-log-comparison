<template>
  <button
    type="button"
    class="cursor-pointer rounded-sm text-xs text-gray-400 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-white"
    :aria-expanded="expanded"
    :aria-label="`${plural(boss.pulls.length, 'pull')} of ${boss.name}`"
  >
    {{ plural(boss.pulls.length, 'pull') }}
    <down-outlined class="text-[0.65rem] transition-transform motion-reduce:transition-none" :class="{ 'rotate-180': expanded }" />
  </button>
</template>

<script setup lang="ts">
// The number of pulls of a boss in one session, and the keyboard's way to expand the card it's on
import { DownOutlined } from '@ant-design/icons-vue'
import { plural, type BossSummary } from './logSummaries'

defineProps<{ boss: BossSummary; expanded: boolean }>()
</script>
