<template>
  <a-card size="small" title="Red Mage">
    <template #extra>
      <a-tooltip placement="topRight">
        <template #title>
          Green or red shows whether you did better or worse than them, per minute where it's a count. The logs don't have the mana gauge, so
          overcapped mana is worked out from the casts.
        </template>
        <question-circle-outlined class="text-gray-400" />
      </a-tooltip>
    </template>
    <a-table :columns="columns" :data-source="rows" row-key="label" size="small" :pagination="false">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'label'">
          <div>{{ record.label }}</div>
          <div class="text-xs text-gray-400">{{ record.hint }}</div>
        </template>
        <a-typography-text v-else-if="column.key === 'own'" :type="gapType(record.better)" strong>{{ record.own }}</a-typography-text>
      </template>
    </a-table>
  </a-card>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { QuestionCircleOutlined } from '@ant-design/icons-vue'
import { sameLength } from '@/stores/fflogsAnalysis'
import { gapType } from '@/stores/fflogsUtils'
import type { RedMageStats } from '@/stores/redMage'
import type { PhaseRange } from '@/types/fflogs'

const props = defineProps<{ own: RedMageStats; ownRange: PhaseRange; their: RedMageStats; theirRange: PhaseRange }>()

const columns = [
  { title: '', key: 'label' },
  { title: 'You', key: 'own', align: 'right', className: 'whitespace-nowrap' },
  { title: 'Them', key: 'their', dataIndex: 'their', align: 'right', className: 'whitespace-nowrap' },
]

const minutes = (range: PhaseRange) => (range.endTime - range.startTime) / 60_000
const comparable = computed(() => sameLength(minutes(props.ownRange), minutes(props.theirRange)))

type Row = { label: string; hint: string; own: string; their: string; better: number }

// good: whether more of it is better (1) or worse (-1)
function row(label: string, hint: string, good: 1 | -1, own: number, their: number, show: (value: number, stats: RedMageStats) => string): Row {
  return { label, hint, own: show(own, props.own), their: show(their, props.their), better: good * Math.sign(own - their) }
}

function countRow(label: string, hint: string, good: 1 | -1, key: 'combos' | 'cutShort' | 'jolts' | 'overcapped' | 'hardcasts'): Row {
  const own = props.own[key]
  const their = props.their[key]
  if (comparable.value) return row(label, hint, good, own, their, String)
  const ownRate = own / minutes(props.ownRange)
  const theirRate = their / minutes(props.theirRange)
  return {
    ...row(label, hint, good, ownRate, theirRate, String),
    own: `${own} (${ownRate.toFixed(1)}/min)`,
    their: `${their} (${theirRate.toFixed(1)}/min)`,
  }
}

const wastedShare = ({ wastedProcs, procs }: RedMageStats) => (procs ? wastedProcs / procs : 0)

const rows = computed(() => {
  const { own, their } = props
  const result = [countRow('Melee combos', 'Riposte or Moulinet up to Resolution', 1, 'combos')]
  if (own.cutShort || their.cutShort) result.push(countRow('Combos cut short', 'Never got to Resolution', -1, 'cutShort'))
  if (own.perEmbolden !== undefined && their.perEmbolden !== undefined)
    result.push(row('Combo steps per Embolden', 'Out of about 10 that fit', 1, own.perEmbolden, their.perEmbolden, (n) => n.toFixed(1)))
  result.push(
    row(
      'Procs wasted',
      'Verfire and Verstone, replaced or run out',
      -1,
      wastedShare(own),
      wastedShare(their),
      (_, s) => `${s.wastedProcs} of ${s.procs}`,
    ),
    countRow('Jolt III', 'Filler for when there is no proc', -1, 'jolts'),
    countRow('Mana overcapped', 'Black and white, gained at 100', -1, 'overcapped'),
  )
  if (own.hardcasts || their.hardcasts) result.push(countRow('Slow casts', 'Verthunder, Veraero or Impact over 5 seconds', -1, 'hardcasts'))
  return result
})
</script>
