<template>
  <div ref="root" style="padding: 2rem" class="min-h-screen">
    <a-breadcrumb v-if="onFight" class="mb-4!">
      <a-breadcrumb-item>Logs Comparison</a-breadcrumb-item>
      <a-breadcrumb-item
        ><router-link :to="list">{{ route.meta.menuLabel }}</router-link></a-breadcrumb-item
      >
      <template v-if="report">
        <a-breadcrumb-item
          ><router-link :to="list">{{ bossName(report.fight) }}</router-link></a-breadcrumb-item
        >
        <a-breadcrumb-item>{{ fightLabel }}</a-breadcrumb-item>
      </template>
    </a-breadcrumb>
    <router-link v-else :to="{ name: 'home' }" class="inline-block mb-4 text-sm text-gray-400 hover:text-gray-100">&larr; Home</router-link>
    <!-- Without FF Logs credentials every query would fail, so explain instead of showing a dead form -->
    <a-alert v-if="!hasFFLogsCredentials" type="warning" show-icon message="Log comparison unavailable" :description="MISSING_CREDENTIALS_MESSAGE" />
    <template v-else>
      <a-typography-title v-if="!onFight" :level="4" class="mb-4!">{{ route.meta.menuLabel }}</a-typography-title>
      <!-- Hidden under an open fight or another page, not removed, so going back finds them as they were -->
      <div v-if="opened.has('compareReport')" v-show="shown === 'compareReport'">
        <a-input-search
          v-model:value="link"
          placeholder="Paste a report link or code, e.g. https://www.fflogs.com/reports/…?fight=5"
          enter-button="Fetch"
          :loading="loading && !onFight"
          @search="openLink"
        />
        <!-- Before the others: it stays while a fight loads or fails to, with its cards as they are -->
        <report-bosses v-if="wholeReport" :report="wholeReport" :zones="zones" :viewed="viewed" class="mt-4" @open="openReport" />
        <a-alert v-else-if="error" type="error" show-icon :message="error" class="mt-4!" />
        <a-skeleton v-else-if="loading" active class="mt-4" />
      </div>
      <div v-if="opened.has('compareLogs')" v-show="shown === 'compareLogs'">
        <own-character v-slot="{ character }">
          <my-logs :character="character" :viewed="viewed" @open="(code, fight) => openReport(code, fight, character.name)" />
        </own-character>
      </div>
      <div v-if="opened.has('compareProgress')" v-show="shown === 'compareProgress'">
        <own-character v-slot="{ character }">
          <div v-if="subject" class="pb-3 text-xs text-gray-400">
            Selected to compare with:
            <router-link :to="to(subject.comparison)">{{ subject.player }}, {{ bossName(subject.fight) }}</router-link>
          </div>
          <progress-view
            :character="character"
            :compare-with="subject?.fight"
            @open="(code, fight) => openReport(code, fight, character.name)"
            @compare="(code, fight) => addOwnKill(code, fight, character.name)"
          />
        </own-character>
      </div>

      <template v-if="onFight">
        <a-alert v-if="error" type="error" show-icon :message="error" />
        <a-skeleton v-else-if="loading" active />
        <player-picker v-else-if="report" :report="report" :selected-i-d="selected?.id" @select="(player) => update({ player: player.id })" />
      </template>

      <template v-if="onFight && report && selected">
        <a-divider orientation="left">Compare {{ selected.name }}</a-divider>
        <div class="flex flex-wrap items-start justify-between gap-2 px-1 pb-2">
          <add-opponent :key="`${report.code}.${report.fight.id}`" :fight="report.fight" :job="selected.type" @add="pickOpponent" />
          <a-button @click="copyLink">
            <template #icon><link-outlined /></template>
            Copy link
          </a-button>
        </div>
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
      <!-- Ant keeps room for a short percentage after the bar; the points are longer -->
      <a-progress
        :percent="quotaPercent"
        :status="quotaStatus"
        :format="() => `${Math.round(store.quota!.pointsSpentThisHour)} / ${store.quota!.limitPerHour} pts`"
        class="max-w-[calc(100%-4rem)]"
      />
      <span style="font-size: 0.8rem; color: #888"> Resets in {{ resetMinutes }} min </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { LinkOutlined } from '@ant-design/icons-vue'
import { hasFFLogsCredentials, MISSING_CREDENTIALS_MESSAGE } from '@/api/auth'
import { errorMessage, useFFLogsStore } from '@/stores/fflogsStore'
import { bossName, formatClock, parseReportURL, pickFight, summarize } from '@/stores/fflogsUtils'
import type { EncounterZone, Fight, LoadedReport, Opponent, PlayerDetails, WholeReport } from '@/types/fflogs'
import AddOpponent from './AddOpponent.vue'
import MyLogs from './MyLogs.vue'
import OpponentFilterBar from './OpponentFilterBar.vue'
import OpponentList from './OpponentList.vue'
import OwnCharacter from './OwnCharacter.vue'
import PlayerPicker from './PlayerPicker.vue'
import ProgressView from './ProgressView.vue'
import ReportBosses from './ReportBosses.vue'
import UpdatedAt from './UpdatedAt.vue'
import { pullLabel } from './logSummaries'
import { samePick, useCompareRoute, type ComparePage, type Comparison, type PickedOpponent } from './useCompareRoute'
import { useLogs } from './useRecentReports'

const route = useRoute()
const router = useRouter()
const store = useFFLogsStore()
const logs = useLogs()
const { comparison, to, update, shareLink } = useCompareRoute()

const link = ref('')
const root = useTemplateRef('root')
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
// One of the user's own kills was added to the comparison: show it once the report is there
let scrollToPicked = false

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
  wholeReport.value = undefined
  await openReport(parsed.code, parsed.fight)
}

// Opening the report that's already open loads it again: a live log has grown since
async function openReport(code: string, fight?: number | 'last', playerName?: string) {
  wantedPlayer = playerName
  report.value = undefined
  const before = comparison.value
  await update({ report: code, fight, player: undefined, vs: [] })
  if (before.report === code && before.fight === fight) await loadReport()
}

async function loadReport() {
  const { page, fight } = comparison.value
  // Only a pasted report's page lists the fights of a report
  const pasted = page === 'compareReport'
  const code = pasted || fight !== undefined ? comparison.value.report : undefined
  if (code && report.value?.code === code && report.value.fight.id === fight) return
  const current = ++reportRequest
  const playerName = wantedPlayer
  const scroll = scrollToPicked
  wantedPlayer = undefined
  scrollToPicked = false
  error.value = undefined
  report.value = undefined
  if (pasted && fight === undefined && wholeReport.value?.code !== code) wholeReport.value = undefined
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
    if (pasted) link.value ||= `https://www.fflogs.com/reports/${code}?fight=${loaded.fight.id}`
    const player = comparison.value.player ?? players.value.find((p) => p.name === playerName)?.id
    if (fight !== loaded.fight.id || player !== comparison.value.player) await update({ fight: loaded.fight.id, player }, { replace: true })
  } catch (e) {
    if (current === reportRequest) error.value = errorMessage(e)
  } finally {
    if (current === reportRequest) loading.value = false
  }
  if (current === reportRequest && scroll) {
    await nextTick()
    pickedList.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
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

watch([() => comparison.value.page, () => comparison.value.report, () => comparison.value.fight], loadReport, { immediate: true })

// MARK: The fight's page and the list it was opened from

const onFight = computed(() => comparison.value.fight !== undefined)
// The page whose list is shown
const shown = computed(() => (onFight.value ? undefined : comparison.value.page))
// Not before they're needed: a link to a fight shouldn't load the lists too
const opened = ref(new Set<ComparePage>())
// As they were last seen, to go back to
const scrolled = new Map<ComparePage, number>()
let pastedReport: string | undefined
// The fight opened last, whose card starts expanded in a list that wasn't there yet
const viewed = ref<{ code: string; fight: number }>()

// A pasted report's fights are listed under that report, also for someone who got a link to one of them
const list = computed(() => {
  const { page, report: code } = comparison.value
  return to({ report: page === 'compareReport' ? code : undefined, fight: undefined, player: undefined, vs: [] })
})

const fightLabel = computed(() => {
  if (!report.value) return undefined
  const { code, fight } = report.value
  const pasted = wholeReport.value?.code === code ? [wholeReport.value] : []
  const listed = comparison.value.page === 'compareReport' ? pasted : logs.reports
  return pullLabel(listed, code, fight.id) ?? `${fight.kill ? 'Kill' : 'Wipe'} (${formatClock(fight.endTime - fight.startTime)})`
})

watch(
  comparison,
  ({ page, report: code, fight }) => {
    if (page === 'compareReport') pastedReport = code
    if (fight === undefined) opened.value.add(page)
    else if (code && fight !== 'last') viewed.value = { code, fight }
  },
  { immediate: true },
)

// Runs before the page changes, so the scroll position is still the list's. The layout's content scrolls, not the window.
watch(shown, async (now, before) => {
  const scroller = () => root.value?.closest('.ant-layout-content')
  if (before) scrolled.set(before, scroller()?.scrollTop ?? 0)
  await nextTick()
  scroller()?.scrollTo({ top: (now && scrolled.get(now)) ?? 0 })
})

// The side menu leads to the page without its report: open the one it had. Not on Back or Forward, where the browser's
// entry isn't the page being left anymore: those go to what was there.
const stopKeeping = router.beforeEach((next, from) => {
  const moved = window.history.state?.current !== from.fullPath
  if (next.name === 'compareReport' && !next.query.report && pastedReport && !moved) return { name: next.name, query: { report: pastedReport } }
})
onBeforeUnmount(stopKeeping)

// MARK: Who to compare with

const ranked = ref<Opponent[]>([])
const patches = ref<{ id: number; name: string }[]>([])
const loadingRanked = ref(false)
const rankedError = ref<{ type: 'error' | 'info'; message: string }>()
const rankedAt = ref<number>() // when FF Logs gave them
const rankedUpdateError = ref<string>()
let rankedRequest = 0

// The player selected last, which My progress can add kills to after going back to it
const subject = ref<{ comparison: Comparison; player: string; fight: Fight }>()
watchEffect(() => {
  const { report: code, fight } = comparison.value
  if (!report.value || !selected.value || report.value.code !== code || report.value.fight.id !== fight) return
  subject.value = { comparison: comparison.value, player: selected.value.name, fight: report.value.fight }
})

const picked = computed<Opponent[]>(() => comparison.value.vs)

function pickOpponent(pick: PickedOpponent) {
  if (!comparison.value.vs.some((v) => samePick(v, pick))) return update({ vs: [...comparison.value.vs, pick] })
}

const removeOpponent = (opponent: Opponent) =>
  update({ vs: comparison.value.vs.filter((v) => !samePick(v, { ...opponent, playerID: opponent.playerID ?? 0 })) })

// Opens the selected player's fight again, with the kill added to it
async function addOwnKill(code: string, fightID: number, playerName?: string) {
  if (!subject.value) return
  const { comparison: selectedFight } = subject.value
  try {
    const { tanks, healers, dps } = await store.fetchFight(code, fightID)
    const player = [...tanks, ...healers, ...dps].find((p) => p.name === playerName)
    if (!player) throw new Error(`${playerName} isn't in that log`)
    const pick = { code, fightID, playerID: player.id }
    const vs = selectedFight.vs.some((v) => samePick(v, pick)) ? selectedFight.vs : [...selectedFight.vs, pick]
    scrollToPicked = true
    await update({ ...selectedFight, page: 'compareProgress', vs })
  } catch (e) {
    message.error(errorMessage(e))
  }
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
    if (report.value) store.selectPlayer(report.value.code, report.value.fight, player)
  },
  { immediate: true },
)
watch([selected, () => JSON.stringify(comparison.value.filters)], () => loadRanked(), { immediate: true })

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareLink())
    message.success('Link to this comparison copied')
  } catch {
    message.error("Couldn't copy it. The page's address works as a link too")
  }
}
</script>
