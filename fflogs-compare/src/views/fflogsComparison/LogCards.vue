<template>
  <div class="@container flex flex-col gap-6">
    <template v-if="sort === 'date'">
      <section v-for="[day, daySessions] in days" :key="day">
        <div class="flex flex-wrap items-baseline gap-x-3 pb-2">
          <h3 class="m-0! text-base font-semibold">{{ day }}</h3>
          <span class="text-xs text-gray-400">{{ plural(daySessions.length, 'session') }}</span>
        </div>
        <div class="overflow-hidden card-surface">
          <template v-for="session in daySessions" :key="session.key">
            <boss-pulls
              v-for="boss in session.bosses"
              :key="`${session.key}.${boss.key}`"
              :title="boss.name"
              :time="timeRange(session)"
              :uploads="session.uploads"
              :boss="boss"
              icon
              class="border-t border-card-border first:border-t-0"
              @open="(code, fight) => emit('open', code, fight)"
            />
            <div v-if="!session.bosses.length" class="border-t border-card-border px-4 py-3 first:border-t-0 @2xl:pl-32">
              <div class="truncate" :title="session.title">{{ session.title }}</div>
              <div class="text-xs text-gray-400">
                {{ timeRange(session) }} · <upload-links :uploads="session.uploads" /> · No boss fights with you
              </div>
            </div>
          </template>
        </div>
      </section>
    </template>
    <template v-else>
      <section v-for="group in fights" :key="group.key">
        <div class="flex flex-wrap items-baseline gap-x-3 pb-2">
          <h3 class="m-0! text-base font-semibold">{{ group.name }}</h3>
          <span class="text-xs text-gray-400">
            <span :class="{ 'font-semibold text-green-400': group.kills }">{{ group.kills ? plural(group.kills, 'kill') : 'No kills' }}</span>
            in {{ plural(group.pulls, 'pull') }}
          </span>
        </div>
        <div class="overflow-hidden card-surface">
          <boss-pulls
            v-for="{ session, boss } in group.sessions"
            :key="`${session.key}.${boss.key}`"
            :title="session.title"
            :time="formatDateTime(session.startTime)"
            :uploads="session.uploads"
            :boss="boss"
            icon="phase"
            class="border-t border-card-border first:border-t-0"
            @open="(code, fight) => emit('open', code, fight)"
          />
        </div>
      </section>
      <span v-if="withoutBosses" class="text-xs text-gray-400">{{ plural(withoutBosses, 'log') }} without a boss fight of yours not shown</span>
    </template>
  </div>
</template>

<script setup lang="ts">
// A row per boss of each session: under the day, newest first, or under the fight, the most recently fought first
import { computed } from 'vue'
import { formatDate, formatTime, groupBy } from '@/stores/fflogsUtils'
import BossPulls from './BossPulls.vue'
import UploadLinks from './UploadLinks.vue'
import { plural, type SessionSummary } from './logSummaries'

const props = defineProps<{ sessions: SessionSummary[]; sort: 'date' | 'fight' }>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const formatDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const formatDateTime = (ms: number) => `${formatDate(ms)}, ${formatTime(ms)}`
const timeRange = ({ startTime, endTime }: SessionSummary) => `${formatTime(startTime)} – ${formatTime(endTime)}`

const days = computed(() => [...groupBy(props.sessions, (session) => formatDay(session.startTime))])

const fights = computed(() => {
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
