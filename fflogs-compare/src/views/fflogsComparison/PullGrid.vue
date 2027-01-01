<template>
  <div class="flex cursor-default flex-col gap-4">
    <section v-for="group in groups" :key="group.label">
      <div class="flex flex-wrap items-baseline gap-x-2 pb-1.5">
        <h4 class="m-0! text-sm font-semibold">{{ group.name ? `${group.label}: ${group.name}` : group.label }}</h4>
        <span class="text-xs text-gray-400">
          {{ plural(group.pulls.length, group.kills ? 'kill' : 'wipe') }}, {{ formatLongClock(group.duration) }}
        </span>
      </div>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,7.5rem),1fr))] gap-1.5">
        <button
          v-for="{ pull, number } in group.pulls"
          :key="number"
          type="button"
          class="flex min-w-0 cursor-pointer flex-col overflow-hidden rounded border text-left tabular-nums focus-visible:outline-2 focus-visible:outline-white"
          :class="phaseColors[pull.result.color].tile"
          :style="parseColors(pull.parse)"
          @click="emit('open', pull)"
        >
          <span class="flex w-full flex-1 flex-col gap-1 px-2 py-1.5">
            <span class="flex flex-wrap items-center justify-between gap-x-2">
              <phase-result :result="pull.result" />
              <span v-if="isBest(pull)" class="text-xs text-gray-100">Best</span>
              <parse-number v-else-if="pull.parse" :parse="pull.parse" class="text-lg" />
            </span>
            <span class="flex flex-wrap justify-between gap-x-2 text-xs text-gray-300">
              <span
                ><span class="sr-only">Pull </span>{{ number }} <span class="text-gray-100">({{ formatClock(pull.duration) }})</span></span
              >
              <span>{{ formatTime(pull.startTime) }}</span>
            </span>
          </span>
          <span class="block h-1 w-full bg-white/15">
            <span class="block h-full" :class="phaseColors[pull.result.color].bar" :style="{ width: `${Math.max(2, pull.done)}%` }" />
          </span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
// Every pull of a boss in one session, by the phase it ended in, to open any of them. The bar is how much of the fight was done.
import { computed } from 'vue'
import { formatClock, formatLongClock, formatTime } from '@/stores/fflogsUtils'
import ParseNumber from './ParseNumber.vue'
import PhaseResult from './PhaseResult.vue'
import { groupPulls, parseColors, phaseColors, plural, type BossSummary, type PullSummary } from './logSummaries'

const props = defineProps<{ boss: BossSummary }>()
const emit = defineEmits<{ open: [pull: PullSummary] }>()

const groups = computed(() => groupPulls(props.boss.pulls))
const isBest = ({ code, id }: PullSummary) => !props.boss.kills && code === props.boss.open.code && id === props.boss.open.id
</script>
