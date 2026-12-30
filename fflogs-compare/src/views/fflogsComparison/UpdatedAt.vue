<template>
  <div class="flex flex-wrap items-center gap-2">
    <a-typography-text type="secondary" class="text-xs">Updated {{ when }}</a-typography-text>
    <a-button size="small" :loading="loading" @click="emit('refresh')">Refresh</a-button>
    <a-alert v-if="error" type="warning" show-icon :message="`Couldn't update, so this is from ${when}. ${error}`" />
  </div>
</template>

<script setup lang="ts">
// How old something from FF Logs is, and a button to get it anew. error: why the last try failed.
import { computed } from 'vue'
import { formatDate, formatTime } from '@/stores/fflogsUtils'

const props = defineProps<{ at: number; loading: boolean; error?: string }>()
const emit = defineEmits<{ refresh: [] }>()

const when = computed(() => {
  const today = formatDate(props.at) === formatDate(Date.now())
  return today ? formatTime(props.at) : `${formatDate(props.at)}, ${formatTime(props.at)}`
})
</script>
