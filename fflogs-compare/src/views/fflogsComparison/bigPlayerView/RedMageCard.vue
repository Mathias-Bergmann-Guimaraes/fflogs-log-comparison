<template>
  <a-card size="small" title="Red Mage">
    <template #extra>
      <a-tooltip placement="topRight">
        <template #title>
          Green or red shows whether you did better or worse than them, per minute where it's a count. The logs don't have the mana gauge, so
          overcapped mana is worked out from the casts. Open a red row to see when it happened: a time shows that moment on the cast timeline.
        </template>
        <question-circle-outlined class="text-gray-400" />
      </a-tooltip>
    </template>
    <a-table
      :columns="columns"
      :data-source="rows"
      row-key="label"
      size="small"
      :pagination="false"
      :scroll="{ x: 270 }"
      :expand-column-width="32"
      :row-expandable="isRed"
      :row-class-name="(row: Row) => (isRed(row) ? 'cursor-pointer' : '')"
      expand-row-by-click
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'label'">
          <div>{{ record.label }}</div>
          <div class="text-xs text-gray-400">{{ record.hint }}</div>
        </template>
        <a-typography-text v-else-if="column.key === 'own'" :type="gapType(record.better)" strong>{{ record.own }}</a-typography-text>
      </template>
      <template #expandedRowRender="{ record }">
        <ul class="m-0 max-h-80 list-none overflow-y-auto p-0" style="scrollbar-color: #595959 transparent">
          <li v-for="(moment, i) in record.moments" :key="i" class="flex items-start gap-2 py-0.5">
            <a-button type="link" size="small" class="shrink-0 px-1! tabular-nums" @click="emit('jump', moment.at)">
              {{ formatClock(moment.at) }}
            </a-button>
            <img v-if="moment.icon" :src="actionIcon(moment.icon)" alt="" loading="lazy" class="size-6 shrink-0 rounded-xs" />
            <span class="min-w-0 pt-0.5 text-xs leading-5 wrap-anywhere">{{ moment.text }}</span>
          </li>
        </ul>
      </template>
    </a-table>
  </a-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { QuestionCircleOutlined } from '@ant-design/icons-vue'
import { actionIcon } from '@/api/xivActions'
import { sameLength } from '@/stores/fflogsAnalysis'
import { formatClock, gapType } from '@/stores/fflogsUtils'
import type { Moment, RedMageStats } from '@/stores/redMage'
import type { PhaseRange } from '@/types/fflogs'

const props = defineProps<{ own: RedMageStats; ownRange: PhaseRange; their: RedMageStats; theirRange: PhaseRange }>()
// A moment to show on the timeline, in ms from the start of the phase
const emit = defineEmits<{ jump: [at: number] }>()

const columns = [
  { title: '', key: 'label' },
  { title: 'You', key: 'own', align: 'right', className: 'whitespace-nowrap' },
  { title: 'Them', key: 'their', dataIndex: 'their', align: 'right', className: 'whitespace-nowrap' },
]

const minutes = (range: PhaseRange) => (range.endTime - range.startTime) / 60_000
const comparable = computed(() => sameLength(minutes(props.ownRange), minutes(props.theirRange)))

// at: ms from the start of the phase
type Listed = { at: number; text: string; icon?: string }
type Row = { label: string; hint: string; own: string; their: string; better: number; moments: Listed[] }

const isRed = (row: Row) => gapType(row.better) === 'danger'

const listed = (moments: Moment[], range = props.ownRange): Listed[] =>
  moments.map(({ time, text, icon }) => ({ at: time - range.startTime, text, icon }))

// good: whether more of it is better (1) or worse (-1). moments: when the selected player did it.
function row(
  label: string,
  hint: string,
  good: 1 | -1,
  own: number,
  their: number,
  show: (value: number, stats: RedMageStats) => string,
  moments: Listed[],
): Row {
  return { label, hint, own: show(own, props.own), their: show(their, props.their), better: good * Math.sign(own - their), moments }
}

type Count = (stats: RedMageStats) => number

function countRow(label: string, hint: string, good: 1 | -1, count: Count, moments: Listed[]): Row {
  const own = count(props.own)
  const their = count(props.their)
  if (comparable.value) return row(label, hint, good, own, their, String, moments)
  const ownRate = own / minutes(props.ownRange)
  const theirRate = their / minutes(props.theirRange)
  return {
    ...row(label, hint, good, ownRate, theirRate, String, moments),
    own: `${own} (${ownRate.toFixed(1)}/min)`,
    their: `${their} (${theirRate.toFixed(1)}/min)`,
  }
}

const wastedShare = ({ wastedProcs, procs }: RedMageStats) => (procs ? wastedProcs.length / procs : 0)
const perEmbolden = ({ emboldens }: RedMageStats) => emboldens.reduce((sum, e) => sum + e.steps, 0) / emboldens.length

// Combos this much after theirs (ms) are worth pointing out
const LATE = 2500

// A missing combo has no moment of its own, so: where theirs got ahead, by being earlier or one more
const combosBehind = computed(() => {
  const own = listed(props.own.combos)
  const behind = listed(props.their.combos, props.theirRange).flatMap((theirs, i): Listed[] => {
    const mine = own[i]
    if (!mine) return [{ ...theirs, text: `Combo ${i + 1}: they did one here, you never got to it` }]
    const late = mine.at - theirs.at
    return late > LATE ? [{ ...mine, text: `Combo ${i + 1}: ${Math.round(late / 1000)}s later than theirs` }] : []
  })
  // In a longer fight it's the pace that's behind, and no single combo
  return behind.length ? behind : own.map((combo, i) => ({ ...combo, text: `Combo ${i + 1}` }))
})

const rows = computed(() => {
  const { own, their } = props
  const result = [countRow('Melee combos', 'Riposte or Moulinet up to Resolution', 1, (s) => s.combos.length, combosBehind.value)]
  if (own.cutShort.length || their.cutShort.length)
    result.push(countRow('Combos cut short', 'Never got to Resolution', -1, (s) => s.cutShort.length, listed(own.cutShort)))
  if (own.emboldens.length && their.emboldens.length)
    result.push(
      row(
        'Combo steps per Embolden',
        'Out of about 10 that fit',
        1,
        perEmbolden(own),
        perEmbolden(their),
        (n) => n.toFixed(1),
        listed(own.emboldens),
      ),
    )
  result.push(
    row(
      'Procs wasted',
      'Verfire and Verstone, replaced or run out',
      -1,
      wastedShare(own),
      wastedShare(their),
      (_, s) => `${s.wastedProcs.length} of ${s.procs}`,
      listed(own.wastedProcs),
    ),
    countRow('Jolt III', 'Filler for when there is no proc', -1, (s) => s.jolts.length, listed(own.jolts)),
    countRow('Mana overcapped', 'Black and white, gained at 100', -1, (s) => s.overcaps.reduce((sum, o) => sum + o.mana, 0), listed(own.overcaps)),
  )
  if (own.hardcasts.length || their.hardcasts.length)
    result.push(countRow('Slow casts', 'Verthunder, Veraero or Impact over 5 seconds', -1, (s) => s.hardcasts.length, listed(own.hardcasts)))
  return result
})
</script>
