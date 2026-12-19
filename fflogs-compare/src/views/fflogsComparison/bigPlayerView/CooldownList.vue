<template>
  <a-card size="small" title="Cooldowns">
    <template #extra>
      <a-tooltip placement="topRight">
        <template #title>
          Held: how long it was ready but unused between its first and last use in this phase. Not shown for actions with charges.
        </template>
        <question-circle-outlined class="text-gray-400" />
      </a-tooltip>
    </template>
    <a-table
      :columns="columns"
      :data-source="rows"
      row-key="guid"
      size="small"
      :pagination="{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }"
      :scroll="{ x: 'max-content' }"
    >
      <template #bodyCell="{ column, record }">
        <span v-if="column.key === 'name'" class="inline-flex items-center gap-2">
          <img :src="actionIcon(record.icon)" alt="" class="size-6 rounded-xs" />{{ record.name }}
        </span>
      </template>
    </a-table>
  </a-card>
</template>

<script setup lang="ts">
import { QuestionCircleOutlined } from '@ant-design/icons-vue'
import { actionIcon } from '@/api/xivActions'
import type { Cooldown } from '@/stores/fflogsAnalysis'
import { formatSeconds } from '@/stores/fflogsUtils'

defineProps<{ rows: Cooldown[] }>()

type Cell = { record: Cooldown }
const columns = [
  { title: 'Ability', key: 'name' },
  { title: 'Uses (you / them)', key: 'uses', align: 'right', customRender: ({ record }: Cell) => `${record.uses} / ${record.theirUses}` },
  { title: 'You held it', key: 'held', align: 'right', customRender: ({ record }: Cell) => formatSeconds(record.held) },
  { title: 'They held it', key: 'theirHeld', align: 'right', customRender: ({ record }: Cell) => formatSeconds(record.theirHeld) },
]
</script>
