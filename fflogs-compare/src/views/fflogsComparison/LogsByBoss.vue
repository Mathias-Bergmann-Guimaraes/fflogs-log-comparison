<template>
  <div class="@container flex flex-col gap-6">
    <section v-for="group in bosses" :key="group.key">
      <div class="flex flex-wrap items-baseline gap-x-3 pb-2">
        <h3 class="m-0! text-base font-semibold">{{ group.name }}</h3>
        <span class="text-xs text-gray-400">
          <span :class="{ 'font-semibold text-amber-300': group.kills }">{{ group.kills ? plural(group.kills, 'kill') : 'No kills' }}</span>
          in {{ plural(group.pulls, 'pull') }}
        </span>
      </div>
      <div class="overflow-hidden rounded-lg border border-white/10 bg-white/5">
        <div
          v-for="{ session, boss } in group.sessions"
          :key="session.key"
          class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-t border-white/10 px-4 py-3 first:border-t-0 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8rem]"
        >
          <div class="min-w-0">
            <div class="truncate" :title="session.title">{{ session.title }}</div>
            <div class="text-xs text-gray-400">
              {{ formatDate(session.startTime) }}, {{ formatTime(session.startTime) }} ·
              <upload-links :uploads="session.uploads" />
            </div>
          </div>
          <boss-progress :boss="boss" class="order-last col-span-2 @2xl:order-none @2xl:col-span-1">
            <pulls-menu :boss="boss" @open="(pull) => emit('open', pull.code, pull.id)" />
          </boss-progress>
          <a-button size="small" class="justify-self-end" :loading="boss.opening" @click="emit('open', boss.open.code, boss.open.id)">
            {{ boss.kills ? 'Open kill' : 'Open best pull' }}
          </a-button>
        </div>
      </div>
    </section>
    <span v-if="withoutBosses" class="text-xs text-gray-400">{{ plural(withoutBosses, 'log') }} without a boss fight of yours not shown</span>
  </div>
</template>

<script setup lang="ts">
// The sessions under each boss fought in them, the most recently fought boss first
import { computed } from 'vue'
import { formatDate, formatTime, groupBy } from '@/stores/fflogsUtils'
import BossProgress from './BossProgress.vue'
import PullsMenu from './PullsMenu.vue'
import UploadLinks from './UploadLinks.vue'
import { plural, type SessionSummary } from './logSummaries'

const props = defineProps<{ sessions: SessionSummary[] }>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const bosses = computed(() => {
  const entries = props.sessions.flatMap((session) => session.bosses.map((boss) => ({ session, boss })))
  return [...groupBy(entries, ({ boss }) => boss.key)].map(([key, fought]) => ({
    key,
    name: fought[0]!.boss.name,
    sessions: fought,
    kills: fought.reduce((sum, { boss }) => sum + boss.kills, 0),
    pulls: fought.reduce((sum, { boss }) => sum + boss.pulls.length, 0),
  }))
})
const withoutBosses = computed(() => props.sessions.filter((session) => !session.bosses.length).length)
</script>
