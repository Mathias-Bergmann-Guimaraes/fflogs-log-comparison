<template>
  <div v-for="card in cards" :key="card.key" class="p-1">
    <a-alert v-if="card.error" type="error" show-icon :message="`Couldn't load ${card.opponent.ranked?.name ?? 'that'}'s log. ${card.error}`">
      <template v-if="removable" #action><a-button size="small" @click="emit('remove', card.opponent)">Remove</a-button></template>
    </a-alert>
    <a-skeleton v-else-if="!card.log" active :paragraph="{ rows: 2 }" />
    <big-player-card
      v-else-if="opened === card.key"
      :player-name="card.log.name"
      :player-sub-type="card.log.spec"
      :player-summary-data="card.log.summary"
      :code="card.opponent.code"
      :fight="card.log.fight"
      :phase-names="card.log.phaseNames"
      :player-i-d="card.log.playerID"
      @close="opened = undefined"
    />
    <player-card
      v-else
      :player-name="card.log.name"
      :player-sub-type="card.log.spec"
      :player-summary-data="card.log.summary"
      @select="opened = card.key"
    >
      <template v-if="removable" #extra><a-button size="small" @click.stop="emit('remove', card.opponent)">Remove</a-button></template>
    </player-card>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { summarize } from '@/stores/fflogsUtils'
import type { EncounterPhases, Fight, Opponent, PlayerDetails, PlayerSummary, TopPlayerDto } from '@/types/fflogs'
import PlayerCard from './PlayerCard.vue'
import BigPlayerCard from './BigPlayerCard.vue'

type PlayerLog = { name: string; spec: string; fight: Fight; phaseNames: EncounterPhases[]; playerID: number; summary: PlayerSummary }
type Card = { key: string; opponent: Opponent; log?: PlayerLog; error?: string }

const props = defineProps<{ opponents: Opponent[]; removable?: boolean }>()
const emit = defineEmits<{ remove: [opponent: Opponent] }>()

const store = useFFLogsStore()
const cards = ref<Card[]>([])
const opened = ref<string>()

async function fetchLog({ code, fightID, playerID, ranked }: Opponent): Promise<PlayerLog> {
  const { fight, phaseNames, tanks, healers, dps } = await store.fetchFight(code, fightID)
  const players = [...tanks, ...healers, ...dps]

  const candidates = ranked ? findRanked(players, ranked) : players.filter((p) => p.id === playerID)
  const logs = await Promise.all(
    candidates.map(async ({ id, name, type }) => ({
      // Reports call an anonymous player "Player (7)"
      name: ranked?.name ?? name,
      spec: type,
      fight,
      phaseNames,
      playerID: id,
      summary: summarize(await store.fetchPlayerTable(code, fight, id)),
    })),
  )
  // More than one only when the name didn't settle it: theirs is the one with the ranked DPS
  const distance = (log: PlayerLog) => Math.abs(log.summary.rDPS - (ranked?.amount ?? 0))
  const [log] = logs.sort((a, b) => distance(a) - distance(b))
  if (!log) throw new Error("They aren't in the report")
  return log
}

// A party can have several players of one job, and two of the same name from different servers. Anonymous players have
// neither name nor server in the rankings, so all players of the job are returned.
function findRanked(players: PlayerDetails[], { name, server, spec }: TopPlayerDto): PlayerDetails[] {
  const sameJob = players.filter((p) => p.type === spec)
  const sameName = sameJob.filter((p) => p.name === name)
  const exact = sameName.filter((p) => p.server === server)
  return [exact, sameName, sameJob].find((found) => found.length) ?? []
}

// Names don't identify a ranked player (several can be "Anonymous"), so their place in the list is in the key
const keyOf = ({ code, fightID, playerID, ranked }: Opponent, i: number) => [code, fightID, playerID ?? `${i}-${ranked?.name}`].join('.')

watch(
  () => props.opponents,
  (opponents) => {
    // Cards still in the list keep what they loaded
    const before = new Map(cards.value.map((card) => [card.key, card]))
    cards.value = opponents.map((opponent, i) => before.get(keyOf(opponent, i)) ?? { key: keyOf(opponent, i), opponent })
    if (!cards.value.some((card) => card.key === opened.value)) opened.value = undefined
    // Loads fill in the cards they started for, so a late one can't end up in a newer list
    for (const card of cards.value) {
      if (before.has(card.key)) continue
      fetchLog(card.opponent)
        .then((log) => (card.log = log))
        .catch((e) => (card.error = errorMessage(e)))
    }
  },
  { immediate: true },
)
</script>
