<template>
  <a v-if="uploads.length === 1" :href="link(uploads[0]!)" target="_blank" rel="noopener">FF Logs</a>
  <a-dropdown v-else :trigger="['click']">
    <button type="button" class="cursor-pointer rounded-sm hover:text-gray-100 focus-visible:outline-2 focus-visible:outline-white">
      {{ plural(uploads.length, 'upload') }} <down-outlined class="text-[0.65rem]" />
    </button>
    <template #overlay>
      <a-menu
        :selectable="false"
        style="max-height: 20rem; max-width: 20rem; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #434343 transparent"
      >
        <a-menu-item v-for="upload in uploads" :key="upload.code">
          <a :href="link(upload)" target="_blank" rel="noopener" class="flex justify-between gap-4">
            <span class="flex min-w-0 gap-1">
              <span class="truncate" :title="upload.title">{{ upload.title }}</span>
              <span class="text-gray-400" :title="plural(upload.pulls, 'pull')">({{ upload.pulls }})</span>
            </span>
            <span class="max-w-36 shrink-0 truncate text-gray-400" :title="upload.uploader">{{ upload.uploader ?? 'Unknown' }}</span>
          </a>
        </a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>

<script setup lang="ts">
// Links to a session on FF Logs: several people may have uploaded it, so each has its uploader
import { DownOutlined } from '@ant-design/icons-vue'
import { plural, type Upload } from './logSummaries'

defineProps<{ uploads: Upload[] }>()
const link = (upload: Upload) => `https://www.fflogs.com/reports/${upload.code}`
</script>
