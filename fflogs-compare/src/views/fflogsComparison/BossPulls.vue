<template>
  <div>
    <div
      class="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 px-4 py-3 hover:bg-white/5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem]"
      @click="toggleByClick($event, boss.key)"
    >
      <div class="flex min-w-0 items-center gap-3">
        <boss-icon v-if="icon" :boss="boss.key" :class="dimmed" />
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="max-w-full truncate" :class="dimmed" :title="title">{{ title }}</span>
            <a-tag v-if="absent" class="m-0!">{{ absent }} wasn't in this fight</a-tag>
          </div>
          <div class="text-xs text-gray-400" :class="dimmed">
            {{ formatDate(startTime) }}, {{ formatTime(startTime) }} ·
            <upload-links :uploads="uploads" />
          </div>
        </div>
      </div>
      <boss-progress :boss="boss" class="order-last col-span-2 @2xl:order-none @2xl:col-span-1" :class="dimmed">
        <pulls-toggle :boss="boss" :expanded="isExpanded(boss.key)" @click="toggle(boss.key)" />
      </boss-progress>
      <div class="flex items-center gap-3 justify-self-end">
        <parse-number v-if="boss.bestParse" :parse="boss.bestParse" :label="boss.kills > 1 ? 'Best parse' : undefined" class="text-lg" />
        <a-button size="small" :loading="boss.opening" @click="emit('open', boss.open.code, boss.open.id)">
          {{ boss.kills ? 'Open kill' : 'Open best pull' }}
        </a-button>
      </div>
    </div>
    <pull-grid v-if="isExpanded(boss.key)" :boss="boss" class="px-4 pt-1 pb-4" :class="dimmed" @open="(pull) => emit('open', pull.code, pull.id)" />
  </div>
</template>

<script setup lang="ts">
// One boss of one session as a row that expands into its pulls. Its columns follow the width of the @container around it.
import { computed } from 'vue'
import { formatDate, formatTime } from '@/stores/fflogsUtils'
import BossIcon from './BossIcon.vue'
import BossProgress from './BossProgress.vue'
import ParseNumber from './ParseNumber.vue'
import PullGrid from './PullGrid.vue'
import PullsToggle from './PullsToggle.vue'
import UploadLinks from './UploadLinks.vue'
import type { BossSummary, Upload } from './logSummaries'
import { useExpanded } from './useExpanded'

const props = defineProps<{
  title: string
  startTime: number
  uploads: Upload[]
  boss: BossSummary
  icon?: boolean // show the boss' picture
  absent?: string // the user's character, when it was in none of the pulls: grays the row out
}>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()
const { isExpanded, toggle, toggleByClick } = useExpanded()
const dimmed = computed(() => props.absent && 'opacity-50 grayscale')
</script>
