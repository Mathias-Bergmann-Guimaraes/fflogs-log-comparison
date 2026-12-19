<template>
  <div class="flex flex-wrap items-center gap-2 px-1 pt-4 pb-2">
    <a-typography-text strong>Top ranked</a-typography-text>
    <a-select :value="filters.region ?? ''" :options="regions" class="min-w-32" @change="(v: string) => change({ region: v || undefined })" />
    <a-select
      :value="filters.patch ?? 0"
      :options="[{ value: 0, label: 'Latest patch' }, ...patches.map((p) => ({ value: p.id, label: p.name }))]"
      :dropdown-match-select-width="false"
      class="min-w-40"
      @change="(v: number) => change({ patch: v || undefined })"
    />
    <!-- A wipe's length says nothing about a kill's -->
    <a-select
      v-if="kill"
      :value="filters.time ?? 0"
      :options="times"
      :dropdown-match-select-width="false"
      class="min-w-40"
      @change="(v: number) => change({ time: v || undefined })"
    />
  </div>
</template>

<script setup lang="ts">
import type { OpponentFilters } from '@/types/fflogs'

const props = defineProps<{ filters: OpponentFilters; patches: { id: number; name: string }[]; kill: boolean }>()
const emit = defineEmits<{ change: [filters: OpponentFilters] }>()

const regions = [
  { value: '', label: 'All regions' },
  { value: 'EU', label: 'Europe' },
  { value: 'NA', label: 'North America' },
  { value: 'JP', label: 'Japan' },
  { value: 'OC', label: 'Oceania' },
]

const times = [
  { value: 0, label: 'Any kill time' },
  { value: 10, label: 'Kill time within 10s' },
  { value: 30, label: 'Kill time within 30s' },
]

const change = (changes: OpponentFilters) => emit('change', { ...props.filters, ...changes })
</script>
