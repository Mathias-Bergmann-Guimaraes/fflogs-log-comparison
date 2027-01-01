<template>
  <div class="@container flex flex-col gap-6">
    <section v-for="group in bosses" :key="group.key">
      <div class="flex flex-wrap items-baseline gap-x-3 pb-2">
        <h3 class="m-0! text-base font-semibold">{{ group.name }}</h3>
        <span class="text-xs text-gray-400">
          <span :class="{ 'font-semibold text-green-400': group.kills }">{{ group.kills ? plural(group.kills, 'kill') : 'No kills' }}</span>
          in {{ plural(group.pulls, 'pull') }}
        </span>
      </div>
      <div class="overflow-hidden rounded-lg border border-white/10 bg-white/5">
        <boss-pulls
          v-for="{ session, boss } in group.sessions"
          :key="session.key"
          :title="session.title"
          :start-time="session.startTime"
          :uploads="session.uploads"
          :boss="boss"
          class="border-t border-white/10 first:border-t-0"
          @open="(code, fight) => emit('open', code, fight)"
        />
      </div>
    </section>
    <span v-if="withoutBosses" class="text-xs text-gray-400">{{ plural(withoutBosses, 'log') }} without a boss fight of yours not shown</span>
  </div>
</template>

<script setup lang="ts">
// The sessions under each boss fought in them, the most recently fought boss first
import { computed } from 'vue'
import { groupBy } from '@/stores/fflogsUtils'
import BossPulls from './BossPulls.vue'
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
