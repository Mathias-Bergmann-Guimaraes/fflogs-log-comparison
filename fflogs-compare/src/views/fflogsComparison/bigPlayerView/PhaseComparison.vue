<template>
  <div class="flex flex-col gap-4 pt-2">
    <a-alert v-if="!ownPhase" type="info" show-icon :message="`${ownName}'s log doesn't get to this phase`" />
    <phase-timeline ref="timeline" :own="own" :own-name="ownName" :own-range="ownRange" :their="their" :their-range="theirRange" :actions="actions">
      <!-- Without phases it would be the same as on the cards -->
      <phase-totals
        v-if="their.ranges.length > 1"
        :own="ownSide"
        :own-fight="own"
        :own-name="ownName"
        :own-range="ownRange"
        :their="theirSide"
        :their-fight="their"
        :their-range="theirRange"
      />
    </phase-timeline>
    <a-alert v-if="speedNote" type="info" show-icon :message="speedNote.title" :description="speedNote.text" />
    <red-mage-card
      v-if="ownSide && ownRedMage && theirRedMage"
      :own="ownRedMage"
      :own-range="ownRange!"
      :their="theirRedMage"
      :their-range="theirRange"
      @jump="(at) => timeline?.show(at)"
    />
    <div class="flex flex-col lg:flex-row gap-4">
      <div v-if="ownSide" class="w-full lg:w-1/3 flex flex-col gap-4">
        <crit-luck :own="ownSide" :their="theirSide" :guaranteed="guaranteed" />
        <discrepancy-list :rows="discrepancies(ownSide, theirSide, guaranteed)" />
      </div>
      <div class="lg:flex-1 min-w-0">
        <ability-list :own="ownSide" :own-fight="own" :own-range="ownRange" :their="theirSide" :their-fight="their" :their-range="theirRange" />
      </div>
    </div>
    <a-alert
      v-if="actionsError"
      type="warning"
      show-icon
      :message="`Couldn't load cooldowns, so the timeline can't tell GCDs apart. ${actionsError}`"
    />
    <cooldown-list v-else-if="ownSide && actions" :rows="cooldowns(ownSide.casts, theirSide.casts, [own.casts, their.casts], actions)" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { fetchActions } from '@/api/xivActions'
import { cooldowns, discrepancies, isSpeedGap, type Actions, type Guaranteed, type Side } from '@/stores/fflogsAnalysis'
import { errorMessage } from '@/stores/fflogsStore'
import { castsIn } from '@/stores/fflogsUtils'
import { redMageStats } from '@/stores/redMage'
import type { PlayerFight } from '@/types/fflogs'
import { toNum } from '@/types/typesUtils'
import AbilityList from './abilityList.vue'
import CooldownList from './CooldownList.vue'
import CritLuck from './CritLuck.vue'
import DiscrepancyList from './DiscrepancyList.vue'
import PhaseTimeline from './PhaseTimeline.vue'
import PhaseTotals from './PhaseTotals.vue'
import RedMageCard from './RedMageCard.vue'

const props = defineProps<{ phaseID: number; own: PlayerFight; ownName: string; their: PlayerFight; guaranteed: Guaranteed }>()

const timeline = useTemplateRef('timeline')

// The selected player's log can end before this phase (a wipe)
const ownRange = computed(() => props.own.ranges.find((r) => r.id === props.phaseID))
const ownPhase = computed(() => props.own.phases[props.phaseID])
const theirRange = computed(() => props.their.ranges.find((r) => r.id === props.phaseID)!)
const theirPhase = computed(() => props.their.phases[props.phaseID]!)

const ownSide = computed<Side | undefined>(() =>
  ownRange.value && ownPhase.value ? { phase: ownPhase.value, casts: castsIn(props.own.casts, ownRange.value), rates: props.own.rates } : undefined,
)
const theirSide = computed<Side>(() => ({
  phase: theirPhase.value,
  casts: castsIn(props.their.casts, theirRange.value),
  rates: props.their.rates,
}))

const ownRedMage = computed(() => ownRange.value && redMageStats(props.own, ownRange.value))
const theirRedMage = computed(() => redMageStats(props.their, theirRange.value))

const speedNote = computed(() => {
  if (!ownRange.value || !ownPhase.value) return undefined
  const own = { phase: ownPhase.value, length: ownRange.value.endTime - ownRange.value.startTime }
  const their = { phase: theirPhase.value, length: theirRange.value.endTime - theirRange.value.startTime }
  if (!isSpeedGap(own, their)) return undefined
  const damage = ({ phase }: typeof own) => `${(phase.entries.reduce((sum, e) => sum + toNum(e.totalRDPS), 0) / 1_000_000).toFixed(2)}M`
  const saved = Math.round((own.phase.activeTime - their.phase.activeTime) / 1000)
  return {
    title: `${saved > 0 ? 'They' : 'You'} did about the same damage in ${Math.abs(saved)}s less`,
    text:
      `You did ${damage(own)} and they did ${damage(their)}, so most of the rDPS gap here is speed. ` +
      `How fast the boss goes down is up to the whole group, not only to you.`,
  }
})

const actions = ref<Actions>()
const actionsError = ref<string>()
onMounted(async () => {
  try {
    actions.value = await fetchActions([...props.own.casts, ...props.their.casts].map((c) => c.guid))
  } catch (e) {
    actionsError.value = errorMessage(e)
  }
})
</script>
