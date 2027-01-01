<template>
  <div style="padding: 2rem" class="min-h-screen">
    <router-link :to="{ name: 'home' }" class="inline-block mb-4 text-sm text-gray-400 hover:text-gray-100">&larr; Home</router-link>
    <!-- Without FF Logs credentials every query would fail, so explain instead of showing a dead form -->
    <a-alert v-if="!hasFFLogsCredentials" type="warning" show-icon message="Log comparison unavailable" :description="MISSING_CREDENTIALS_MESSAGE" />
    <template v-else>
      <a-tabs v-model:active-key="source">
        <a-tab-pane key="link" tab="Paste a report">
          <a-input-search
            v-model:value="link"
            placeholder="Paste a report link or code, e.g. https://www.fflogs.com/reports/…?fight=5"
            enter-button="Fetch"
            :loading="loading"
            @search="openLink"
          />
          <report-bosses v-if="wholeReport" :report="wholeReport" :zones="zones" :opening="opening" class="mt-4" @open="openPull" />
        </a-tab-pane>
        <a-tab-pane key="mine" tab="My logs">
          <own-character v-slot="{ character }">
            <my-logs :character="character" :opening="opening" @open="(code, fight) => open(code, fight, character.name)" />
          </own-character>
        </a-tab-pane>
        <a-tab-pane key="progress" tab="My progress">
          <own-character v-slot="{ character }">
            <progress-view
              :character="character"
              :compare-with="selected && report?.fight"
              @open="(code, fight) => open(code, fight, character.name)"
              @compare="(code, fight) => addOwnKill(code, fight, character.name)"
            />
          </own-character>
        </a-tab-pane>
      </a-tabs>

      <div ref="results">
        <a-alert v-if="error" type="error" show-icon :message="error" class="mt-4!" />
        <a-skeleton v-else-if="loading" active class="mt-4" />
        <player-picker v-else-if="report" :report="report" :selected-i-d="selected?.id" @select="(player) => update({ player: player.id })" />
      </div>

      <template v-if="report && selected">
        <a-divider orientation="left">Compare {{ selected.name }}</a-divider>
        <div class="flex flex-wrap items-start justify-between gap-2 px-1 pb-2">
          <add-opponent :key="`${report.code}.${report.fight.id}`" :fight="report.fight" :job="selected.type" @add="pickOpponent" />
          <a-button @click="copyLink">
            <template #icon><link-outlined /></template>
            Copy link
          </a-button>
        </div>
        <a-alert v-if="compareError" type="error" show-icon :message="compareError" class="mb-2!" />
        <div ref="pickedList">
          <opponent-list v-if="picked.length" :opponents="picked" removable @remove="removeOpponent" />
        </div>

        <opponent-filter-bar :filters="comparison.filters" :patches="patches" :kill="report.fight.kill" @change="(filters) => update({ filters })" />
        <updated-at
          v-if="rankedAt && !loadingRanked"
          :at="rankedAt"
          :loading="false"
          :error="rankedUpdateError"
          class="px-1 pb-2"
          @refresh="loadRanked(true)"
        />
        <div v-if="loadingRanked" class="flex justify-center p-8"><a-spin size="large" /></div>
        <a-alert v-else-if="rankedError" :type="rankedError.type" show-icon :message="rankedError.message" class="mt-2!" />
        <opponent-list v-else :opponents="ranked" />
      </template>
    </template>

    <div v-if="store.quota" style="margin-top: 1rem" class="w-full flex flex-col">
      <a-progress
        :percent="quotaPercent"
        :status="quotaStatus"
        :format="() => `${Math.round(store.quota!.pointsSpentThisHour)} / ${store.quota!.limitPerHour} pts`"
        class="max-w-[95%]"
      />
      <span style="font-size: 0.8rem; color: #888"> Resets in {{ resetMinutes }} min </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { message } from 'ant-design-vue'
import { LinkOutlined } from '@ant-design/icons-vue'
import { hasFFLogsCredentials, MISSING_CREDENTIALS_MESSAGE } from '@/api/auth'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { parseReportURL, pickFight, summarize } from '@/stores/fflogsUtils'
import type { EncounterZone, LoadedReport, Opponent, PlayerDetails, WholeReport } from '@/types/fflogs'
import AddOpponent from './AddOpponent.vue'
import MyLogs from './MyLogs.vue'
import OpponentFilterBar from './OpponentFilterBar.vue'
import OpponentList from './OpponentList.vue'
import OwnCharacter from './OwnCharacter.vue'
import PlayerPicker from './PlayerPicker.vue'
import ProgressView from './ProgressView.vue'
import ReportBosses from './ReportBosses.vue'
import UpdatedAt from './UpdatedAt.vue'
import { samePick, useCompareRoute, type PickedOpponent } from './useCompareRoute'

const store = useFFLogsStore()
const { comparison, update } = useCompareRoute()

const source = ref('link')
const link = ref('')
const results = useTemplateRef('results')
const pickedList = useTemplateRef('pickedList')

const quotaPercent = computed(() => {
  if (!store.quota) return 0
  return Math.round((store.quota.pointsSpentThisHour / store.quota.limitPerHour) * 100)
})

const quotaStatus = computed(() => {
  if (quotaPercent.value >= 90) return 'exception'
  if (quotaPercent.value >= 70) return 'normal'
  return 'success'
})

const resetMinutes = computed(() => {
  if (!store.quota) return 0
  return Math.ceil(store.quota.pointsResetIn / 60)
})

// MARK: The report

const report = ref<LoadedReport>()
// A report opened without a fight: its bosses are shown, to pick a pull from
const wholeReport = ref<WholeReport>()
const zones = ref<EncounterZone[]>([])
const loading = ref(false)
const error = ref<string>()
let reportRequest = 0
// Opened from the user's own logs: the player to pick and show once the report is there
let wantedPlayer: string | undefined
// The fight was picked from a list of pulls, which fills the screen above it
let scrollToResults = false

const opening = computed(() => {
  const { report: code, fight } = comparison.value
  return loading.value && code && typeof fight === 'number' ? { code, fight } : undefined
})
const players = computed(() => report.value?.columns.flat().map((p) => p.player) ?? [])
const selected = computed(() => players.value.find((p) => p.id === comparison.value.player))

async function openLink() {
  const parsed = parseReportURL(link.value)
  if (!parsed) {
    reportRequest++
    loading.value = false
    report.value = undefined
    wholeReport.value = undefined
    error.value = "That isn't an FF Logs report link or code"
    return
  }
  wantedPlayer = undefined
  scrollToResults = false
  wholeReport.value = undefined
  await openReport(parsed.code, parsed.fight)
}

// From the pasted report's own list, which stays
async function openPull(code: string, fight: number) {
  wantedPlayer = undefined
  scrollToResults = true
  await openReport(code, fight)
}

async function open(code: string, fight: number, playerName?: string) {
  wantedPlayer = playerName
  scrollToResults = true
  wholeReport.value = undefined
  link.value = ''
  await openReport(code, fight)
}

// Opening the report that's already open loads it again: a live log has grown since
async function openReport(code: string, fight?: number | 'last') {
  report.value = undefined
  const before = comparison.value
  await update({ report: code, fight, player: undefined, vs: [] })
  if (before.report === code && before.fight === fight) await loadReport()
}

async function loadReport() {
  const { report: code, fight } = comparison.value
  if (code && report.value?.code === code && report.value.fight.id === fight) return
  const current = ++reportRequest
  const playerName = wantedPlayer
  const scroll = scrollToResults
  wantedPlayer = undefined
  scrollToResults = false
  error.value = undefined
  report.value = undefined
  if (wholeReport.value?.code !== code) wholeReport.value = undefined
  // Back from one of its pulls, the list is still there
  loading.value = !!code && !(fight === undefined && wholeReport.value)
  if (!code || !loading.value) return
  try {
    if (fight === undefined) {
      // Together, so the bosses don't change places once they're shown. Without the zones they're only sorted less well.
      const [{ value, error: outdated }, expansions] = await Promise.all([store.fetchWholeReport(code), store.fetchExpansionZones().catch(() => [])])
      if (current !== reportRequest) return
      if (outdated) message.warning(`Showing this log as it was last opened. ${outdated}`)
      if (!value.fights.length) throw new Error('That report has no boss fights')
      zones.value = expansions.flat()
      wholeReport.value = value
      link.value ||= `https://www.fflogs.com/reports/${code}`
      return
    }
    const loaded = await fetchReport(code, fight)
    if (current !== reportRequest) return
    report.value = loaded
    link.value ||= `https://www.fflogs.com/reports/${code}?fight=${loaded.fight.id}`
    const player = comparison.value.player ?? players.value.find((p) => p.name === playerName)?.id
    if (fight !== loaded.fight.id || player !== comparison.value.player) await update({ fight: loaded.fight.id, player }, { replace: true })
  } catch (e) {
    if (current === reportRequest) error.value = errorMessage(e)
  } finally {
    if (current === reportRequest) loading.value = false
  }
  if (current === reportRequest && scroll) {
    await nextTick()
    results.value?.scrollIntoView({ behavior: 'smooth' })
  }
}

async function fetchReport(code: string, wantedFight: number | 'last'): Promise<LoadedReport> {
  const { title, fights, error: outdated } = await store.fetchReport(code)
  if (outdated) message.warning(`Showing this log as it was last opened. ${outdated}`)
  const fight = pickFight(fights, wantedFight)
  if (!fight) throw new Error(typeof wantedFight === 'number' ? `That report has no fight ${wantedFight}` : 'That report has no boss fights')

  const { tanks, healers, dps } = await store.fetchFight(code, fight.id)
  const withSummaries = (list: PlayerDetails[]) =>
    Promise.all(list.map(async (player) => ({ player, summary: summarize(await store.fetchPlayerTable(code, fight, player.id)) })))
  return { code, title, fight, columns: await Promise.all([withSummaries([...tanks, ...healers]), withSummaries(dps)]) }
}

watch(() => [comparison.value.report, comparison.value.fight], loadReport, { immediate: true })

// MARK: Who to compare with

const ranked = ref<Opponent[]>([])
const patches = ref<{ id: number; name: string }[]>([])
const loadingRanked = ref(false)
const rankedError = ref<{ type: 'error' | 'info'; message: string }>()
const compareError = ref<string>()
const rankedAt = ref<number>() // when FF Logs gave them
const rankedUpdateError = ref<string>()
let rankedRequest = 0

const picked = computed<Opponent[]>(() => comparison.value.vs)

function pickOpponent(pick: PickedOpponent) {
  compareError.value = undefined
  if (!comparison.value.vs.some((v) => samePick(v, pick))) return update({ vs: [...comparison.value.vs, pick] })
}

const removeOpponent = (opponent: Opponent) =>
  update({ vs: comparison.value.vs.filter((v) => !samePick(v, { ...opponent, playerID: opponent.playerID ?? 0 })) })

async function addOwnKill(code: string, fightID: number, playerName?: string) {
  compareError.value = undefined
  try {
    const { tanks, healers, dps } = await store.fetchFight(code, fightID)
    const player = [...tanks, ...healers, ...dps].find((p) => p.name === playerName)
    if (!player) throw new Error(`${playerName} isn't in that log`)
    await pickOpponent({ code, fightID, playerID: player.id })
  } catch (e) {
    compareError.value = errorMessage(e)
  }
  await nextTick()
  pickedList.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// anew: ask FF Logs however recent they are
async function loadRanked(anew = false) {
  const current = ++rankedRequest
  rankedAt.value = undefined
  rankedError.value = undefined
  ranked.value = []
  loadingRanked.value = !!selected.value
  if (!report.value || !selected.value) return
  try {
    const { filters } = comparison.value
    const top = await store.fetchTopPlayers(selected.value.type, report.value.fight, filters, anew ? 0 : undefined)
    if (current !== rankedRequest) return
    rankedAt.value = top.at
    rankedUpdateError.value = top.error
    patches.value = top.value.patches
    ranked.value = top.value.players.map((player) => ({ code: player.report.code, fightID: player.report.fightID, ranked: player }))
    if (!ranked.value.length) {
      const filtered = filters.region || filters.patch || filters.time
      rankedError.value = {
        type: 'info',
        message: filtered ? 'No ranked kills match these filters' : 'FF Logs has no rankings for this job on this fight yet',
      }
    }
  } catch (e) {
    if (current === rankedRequest) rankedError.value = { type: 'error', message: errorMessage(e) }
  } finally {
    if (current === rankedRequest) loadingRanked.value = false
  }
}

watch(
  selected,
  (player) => {
    compareError.value = undefined
    if (report.value) store.selectPlayer(report.value.code, report.value.fight, player)
  },
  { immediate: true },
)
watch([selected, () => JSON.stringify(comparison.value.filters)], () => loadRanked(), { immediate: true })

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    message.success('Link to this comparison copied')
  } catch {
    message.error("Couldn't copy it. The page's address is the link")
  }
}
</script>
