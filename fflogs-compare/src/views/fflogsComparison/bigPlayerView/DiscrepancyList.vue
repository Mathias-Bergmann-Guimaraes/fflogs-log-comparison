<template>
  <a-card size="small" title="Biggest differences">
    <template #extra>
      <a-tooltip placement="topRight">
        <template #title>
          Your rDPS minus theirs, and how much of it comes from casting the ability more or less often and from crit and direct hit luck. Casts are
          compared per minute, so the same number of them in a shorter fight counts in your favour.
        </template>
        <question-circle-outlined class="text-gray-400" />
      </a-tooltip>
    </template>
    <a-table
      :columns="columns"
      :data-source="shown"
      row-key="name"
      size="small"
      :pagination="false"
      :scroll="{ x: 330 }"
      :locale="{ emptyText: 'No damage in this phase' }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'casts'">
          <template v-if="record.casts || record.theirCasts">{{ record.casts }} / {{ record.theirCasts }}</template>
          <template v-else>–</template>
        </template>
        <a-typography-text v-else-if="column.key === 'rdps'" :type="gapType(record.rdps)" strong>{{ formatGap(record.rdps) }}</a-typography-text>
      </template>
    </a-table>
    <a-button v-if="rows.length > TOP" type="link" size="small" @click="all = !all">{{ all ? 'Show fewer' : `Show all ${rows.length}` }}</a-button>
  </a-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { QuestionCircleOutlined } from '@ant-design/icons-vue'
import type { Discrepancy } from '@/stores/fflogsAnalysis'
import { formatGap, gapType } from '@/stores/fflogsUtils'

const TOP = 6

const props = defineProps<{ rows: Discrepancy[] }>()

const all = ref(false)
const shown = computed(() => (all.value ? props.rows : props.rows.slice(0, TOP)))

type Cell = { record: Discrepancy }
const gapColumn = (title: string, key: 'rdps' | 'fromCasts' | 'fromLuck') => ({
  title,
  key,
  align: 'right',
  className: 'whitespace-nowrap',
  customRender: ({ record }: Cell) => formatGap(record[key]),
})
const columns = [
  { title: 'Ability', dataIndex: 'name', key: 'name' },
  { title: 'Casts', align: 'right', children: [{ title: 'You / them', key: 'casts', align: 'right', className: 'whitespace-nowrap' }] },
  { title: 'rDPS gap', children: [gapColumn('Total', 'rdps'), gapColumn('Casts', 'fromCasts'), gapColumn('Luck', 'fromLuck')] },
]
</script>
