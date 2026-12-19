<template>
  <!-- Grows from 16rem, but may shrink below it on a phone -->
  <div class="flex-[1_1_16rem] min-w-0">
    <a-input-search
      v-model:value="link"
      placeholder="Compare with any other log of this fight: paste its link"
      enter-button="Find players"
      :loading="loading"
      @search="load"
    />
    <a-alert v-if="error" type="error" show-icon :message="error" class="mt-2!" />
    <div v-if="found" class="flex flex-wrap items-center gap-2 pt-2">
      <span class="text-gray-400">{{ found.label }}:</span>
      <a-button
        v-for="player in found.players"
        :key="player.id"
        :type="player.type === job ? 'primary' : 'default'"
        size="small"
        @click="add(player)"
      >
        <span class="inline-flex items-center gap-1"><img :src="`/job/${player.type}.png`" alt="" class="size-4" />{{ player.name }}</span>
      </a-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { bossName, formatClock, parseReportURL, pickFight, sameBoss } from '@/stores/fflogsUtils'
import type { Fight, PlayerDetails } from '@/types/fflogs'
import type { PickedOpponent } from './useCompareRoute'

const props = defineProps<{ fight: Fight; job: string }>()
const emit = defineEmits<{ add: [opponent: PickedOpponent] }>()

const store = useFFLogsStore()
const link = ref('')
const loading = ref(false)
const error = ref<string>()
const found = ref<{ code: string; fightID: number; label: string; players: PlayerDetails[] }>()
let request = 0

async function load() {
  const current = ++request
  error.value = undefined
  found.value = undefined
  loading.value = true
  try {
    const result = await findPlayers()
    if (current === request) found.value = result
  } catch (e) {
    if (current === request) error.value = errorMessage(e)
  } finally {
    if (current === request) loading.value = false
  }
}

async function findPlayers() {
  const parsed = parseReportURL(link.value)
  if (!parsed) throw new Error("That isn't an FF Logs report link or code")
  const { fights } = await store.fetchReport(parsed.code)
  // Phases and downtime only line up between logs of the same fight
  const same = fights.filter((f) => sameBoss(f, props.fight))
  if (!same.length) throw new Error(`That report has no ${bossName(props.fight)}`)
  const fight = pickFight(same, parsed.fight)
  if (!fight) throw new Error(`Fight ${parsed.fight} of that report isn't ${bossName(props.fight)}`)

  const { tanks, healers, dps } = await store.fetchFight(parsed.code, fight.id)
  const players = [...tanks, ...healers, ...dps].sort((a, b) => Number(b.type === props.job) - Number(a.type === props.job))
  const label = `${bossName(fight)}, ${fight.kill ? 'kill' : 'wipe'} at ${formatClock(fight.endTime - fight.startTime)}`
  return { code: parsed.code, fightID: fight.id, label, players }
}

function add(player: PlayerDetails) {
  emit('add', { code: found.value!.code, fightID: found.value!.fightID, playerID: player.id })
  found.value = undefined
  link.value = ''
}
</script>
