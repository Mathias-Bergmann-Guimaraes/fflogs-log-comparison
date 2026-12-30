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
          class="flex min-w-0 flex-col gap-4 rounded-lg border border-white/10 bg-white/5 p-4"
        >
          <header class="min-w-0">
            <div class="truncate text-base font-semibold" :title="session.title">{{ session.title }}</div>
            <div class="text-xs text-gray-400">
              {{ formatTime(session.startTime) }} – {{ formatTime(session.endTime) }} ·
              <upload-links :uploads="session.uploads" />
            </div>
            <div v-if="session.zone && session.zone !== session.title" class="truncate text-xs text-gray-400">{{ session.zone }}</div>
          </header>
          <div v-for="boss in session.bosses" :key="boss.key">
            <boss-progress :boss="boss">
              <span class="min-w-0 truncate" :title="boss.name">{{ boss.name }}</span>
            </boss-progress>
            <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
              <pulls-menu :boss="boss" @open="(pull) => emit('open', pull.code, pull.id)" />
              <a-button size="small" :loading="boss.opening" @click="emit('open', boss.open.code, boss.open.id)">
                {{ boss.kills ? 'Open kill' : 'Open best pull' }}
              </a-button>
            </div>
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
import PullsMenu from './PullsMenu.vue'
import UploadLinks from './UploadLinks.vue'
import { plural, type SessionSummary } from './logSummaries'

const props = defineProps<{ sessions: SessionSummary[] }>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const formatDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const days = computed(() => [...groupBy(props.sessions, (session) => formatDay(session.startTime))])
</script>
