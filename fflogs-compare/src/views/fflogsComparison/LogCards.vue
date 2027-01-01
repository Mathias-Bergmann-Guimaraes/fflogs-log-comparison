<template>
  <div class="flex flex-col gap-6">
    <section v-for="[day, daySessions] in days" :key="day">
      <div class="flex flex-wrap items-baseline gap-x-3 pb-2">
        <h3 class="m-0! text-base font-semibold">{{ day }}</h3>
        <span class="text-xs text-gray-400">{{ plural(daySessions.length, 'session') }}</span>
      </div>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] items-start gap-4">
        <article
          v-for="session in daySessions"
          :key="session.key"
          class="flex min-w-0 flex-col gap-4 card-surface p-4"
          :class="{ 'cursor-pointer hover:border-white/30': session.bosses.length === 1 }"
          @click="session.bosses.length === 1 && toggleByClick($event, rowKey(session, session.bosses[0]!))"
        >
          <header class="min-w-0">
            <div class="truncate text-base font-semibold" :title="session.title">{{ session.title }}</div>
            <div class="text-xs text-gray-400">
              {{ formatTime(session.startTime) }} – {{ formatTime(session.endTime) }} ·
              <upload-links :uploads="session.uploads" />
            </div>
            <div v-if="session.zone && session.zone !== session.title" class="truncate text-xs text-gray-400">{{ session.zone }}</div>
          </header>
          <div
            v-for="boss in session.bosses"
            :key="boss.key"
            :class="{ '-m-2 cursor-pointer rounded-md p-2 hover:bg-white/5': session.bosses.length > 1 }"
            @click="session.bosses.length > 1 && toggleByClick($event, rowKey(session, boss))"
          >
            <boss-progress :boss="boss">
              <span class="min-w-0 truncate" :title="boss.name">{{ boss.name }}</span>
            </boss-progress>
            <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
              <pulls-toggle :boss="boss" :expanded="isExpanded(rowKey(session, boss))" @click="toggle(rowKey(session, boss))" />
              <div class="flex items-center gap-3">
                <parse-number v-if="boss.bestParse" :parse="boss.bestParse" :label="boss.kills > 1 ? 'Best parse' : undefined" class="text-lg" />
                <a-button size="small" @click="emit('open', boss.open.code, boss.open.id)">
                  {{ boss.kills ? 'Open kill' : 'Open best pull' }}
                </a-button>
              </div>
            </div>
            <pull-grid
              v-if="isExpanded(rowKey(session, boss))"
              :boss="boss"
              class="pt-4"
              @click.stop
              @open="(pull) => emit('open', pull.code, pull.id)"
            />
          </div>
          <span v-if="!session.bosses.length" class="text-gray-400">No boss fights with you</span>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
// A card per session, by day
import { computed } from 'vue'
import { formatTime, groupBy } from '@/stores/fflogsUtils'
import BossProgress from './BossProgress.vue'
import ParseNumber from './ParseNumber.vue'
import PullGrid from './PullGrid.vue'
import PullsToggle from './PullsToggle.vue'
import UploadLinks from './UploadLinks.vue'
import { plural, type BossSummary, type SessionSummary } from './logSummaries'
import { useExpanded } from './useExpanded'

const props = defineProps<{ sessions: SessionSummary[] }>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

// With one boss the whole card expands, with several each has its own part of it
const rowKey = (session: SessionSummary, boss: BossSummary) => `${session.key}.${boss.key}`
const { isExpanded, toggle, toggleByClick } = useExpanded(
  props.sessions.flatMap((session) => session.bosses.filter((boss) => boss.viewed).map((boss) => rowKey(session, boss))),
)

const formatDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const days = computed(() => [...groupBy(props.sessions, (session) => formatDay(session.startTime))])
</script>
