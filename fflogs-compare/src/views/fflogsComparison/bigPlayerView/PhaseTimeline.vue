<template>
  <!-- The margin is for the line that stays at the top of the page (PlayerPicker.vue) -->
  <a-card ref="card" size="small" class="scroll-mt-12">
    <slot />
    <!-- With the casts open, the wheel does the same over the graph as over them -->
    <div @wheel="(event) => open && timeline?.wheel(event)">
      <phase-graph
        :data="their.phases[theirRange.id]!.graph"
        :name="their.name"
        :selected-player-data="own.phases[theirRange.id]?.graph ?? []"
        :selected-player-name="ownName"
        :deaths="deathsIn(their.deaths, theirRange)"
        :selected-player-deaths="ownRange && deathsIn(own.deaths, ownRange)"
        :view="open ? view : undefined"
      />
    </div>
    <a-typography-text v-if="!own.deaths || !their.deaths" type="secondary" class="text-xs!">Couldn't load deaths</a-typography-text>
    <!-- Without padding, for the casts to line up with the graph above them -->
    <a-collapse v-if="ownRange" v-model:active-key="openPanels" ghost class="[&_.ant-collapse-content-box]:p-0! [&_.ant-collapse-header]:px-0!">
      <a-collapse-panel key="casts" header="Cast timeline">
        <cast-timeline
          ref="timeline"
          :own="own"
          :own-name="ownName"
          :own-range="ownRange"
          :their="their"
          :their-range="theirRange"
          :actions="actions"
          :marked="marked"
          @view="(visible) => (view = visible)"
        />
      </a-collapse-panel>
    </a-collapse>
  </a-card>
</template>

<script setup lang="ts">
// Damage over time, and both rotations under it. Opening the casts zooms the graph to the part of the fight they show.
import { computed, nextTick, ref, useTemplateRef, type ComponentPublicInstance } from 'vue'
import type { Actions } from '@/stores/fflogsAnalysis'
import { deathsIn } from '@/stores/fflogsUtils'
import type { PhaseRange, PlayerFight } from '@/types/fflogs'
import CastTimeline from './CastTimeline.vue'
import PhaseGraph from './PhaseGraph.vue'
import type { Marked, View } from './timeAxis'

defineProps<{ own: PlayerFight; ownName: string; ownRange?: PhaseRange; their: PlayerFight; theirRange: PhaseRange; actions?: Actions }>()

const timeline = useTemplateRef('timeline')
const openPanels = ref<string[]>([])
const open = computed(() => openPanels.value.includes('casts'))
const view = ref<View>()

const card = useTemplateRef<ComponentPublicInstance>('card')
const marked = ref<Marked>()

// Opens the casts at a moment, in ms from the start of the phase
async function show(at: number) {
  // Opening makes the card taller, so one that fit on the screen may not any more
  const block = open.value ? 'nearest' : 'start'
  marked.value = { at }
  openPanels.value = ['casts']
  await nextTick()
  card.value?.$el.scrollIntoView({ block, behavior: 'smooth' })
}
defineExpose({ show })
</script>
