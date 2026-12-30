<template>
  <a-dropdown :trigger="['click']">
    <button
      type="button"
      class="cursor-pointer rounded-sm text-xs text-gray-400 hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-white"
      :aria-label="`${plural(boss.pulls.length, 'pull')} of ${boss.name}, pick one to open`"
    >
      {{ plural(boss.pulls.length, 'pull') }} <down-outlined class="text-[0.65rem]" />
    </button>
    <template #overlay>
      <a-menu
        :selectable="false"
        style="max-height: 20rem; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #434343 transparent"
        @click="({ key }: { key: string | number }) => emit('open', boss.pulls[Number(key)]!)"
      >
        <a-menu-item v-for="(pull, i) in boss.pulls" :key="i">
          <span class="flex items-center gap-4 tabular-nums">
            <span class="min-w-6 text-right text-gray-400">{{ i + 1 }}</span>
            <span>{{ formatTime(pull.startTime) }}</span>
            <span class="min-w-10 text-right text-gray-400">{{ formatClock(pull.duration) }}</span>
            <phase-result :result="pull.result" />
            <span v-if="!boss.kills && pull.code === boss.open.code && pull.id === boss.open.id" class="ml-auto text-xs text-gray-100">Best</span>
          </span>
        </a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>

<script setup lang="ts">
// The number of pulls of a boss in one session. Clicking it lists them, each with when it started, how long it took and how
// far it got, to open any of them.
import { DownOutlined } from '@ant-design/icons-vue'
import { formatClock, formatTime } from '@/stores/fflogsUtils'
import PhaseResult from './PhaseResult.vue'
import { plural, type BossSummary, type PullSummary } from './logSummaries'

defineProps<{ boss: BossSummary }>()
const emit = defineEmits<{ open: [pull: PullSummary] }>()
</script>
