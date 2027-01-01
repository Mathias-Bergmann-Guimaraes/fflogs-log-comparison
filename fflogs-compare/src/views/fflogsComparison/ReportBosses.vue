<template>
  <div class="@container flex flex-col gap-3">
    <template v-for="session in sessions" :key="session.key">
      <boss-pulls
        v-for="boss in byContent(session.bosses, zones)"
        :key="boss.key"
        :title="boss.name"
        :time="`${formatDate(boss.pulls[0]!.startTime)}, ${formatTime(boss.pulls[0]!.startTime)}`"
        :uploads="session.uploads"
        :boss="boss"
        icon
        :absent="isAbsent(boss) ? profile.fflogsCharacter?.name : undefined"
        class="overflow-hidden card-surface"
        @open="(code, fight) => emit('open', code, fight)"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
// A card per boss fought in one report, to open any of its pulls. Kills of the account's own character show their parse,
// and the bosses they weren't there for are grayed out.
import { computed } from 'vue'
import { useProfileStore } from '@/stores/profileStore'
import { formatDate, formatTime, playerIDs } from '@/stores/fflogsUtils'
import type { EncounterZone, WholeReport } from '@/types/fflogs'
import BossPulls from './BossPulls.vue'
import { byContent, summarizeSessions, type BossSummary } from './logSummaries'
import { useKillParses } from './useKillParses'

const props = defineProps<{
  report: WholeReport
  zones: EncounterZone[] // of every expansion, to sort the bosses by what they are
  // The fight opened last, if there is one
  viewed?: { code: string; fight: number }
}>()
const emit = defineEmits<{ open: [code: string, fight: number] }>()

const profile = useProfileStore()
const parses = useKillParses(
  () => profile.fflogsCharacter,
  () => [props.report],
)
const sessions = computed(() => summarizeSessions([props.report], props.viewed, parses.value))

// The ids of the fights the character was in. Nobody is absent without a character.
const attended = computed(() => {
  const character = profile.fflogsCharacter
  if (!character) return undefined
  const ids = playerIDs(props.report, character)
  return new Set(props.report.fights.filter((f) => f.friendlyPlayers?.some((id) => id !== null && ids.has(id))).map((f) => f.id))
})
// A ranked kill is theirs even if the report has them under an older name
const isAbsent = (boss: BossSummary) => !!attended.value && !boss.bestParse && !boss.pulls.some((pull) => attended.value!.has(pull.id))
</script>
