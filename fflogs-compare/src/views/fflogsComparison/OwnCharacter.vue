<template>
  <slot v-if="profile.fflogsCharacter" :character="profile.fflogsCharacter" />
  <div v-else class="flex flex-wrap items-center gap-3">
    <template v-if="auth.user">
      <a-typography-text type="secondary">Claim your character in your profile to see its logs here.</a-typography-text>
      <a-button type="primary" size="small" @click="profile.modalOpen = true">Claim a character</a-button>
    </template>
    <template v-else>
      <a-typography-text type="secondary">Log in to see your own character's logs here.</a-typography-text>
      <a-button type="primary" size="small" @click="router.push({ name: 'login', query: { redirect: route.fullPath } })">Log in</a-button>
    </template>
  </div>
</template>

<script setup lang="ts">
// Shows its slot with the account's FF Logs character, or what to do to have one
import { useRoute, useRouter } from 'vue-router'
import type { FFLogsCharacter } from '@/api/fflogsCharacter'
import { useAuthStore } from '@/stores/authStore'
import { useProfileStore } from '@/stores/profileStore'

defineSlots<{ default(props: { character: FFLogsCharacter }): unknown }>()

const auth = useAuthStore()
const profile = useProfileStore()
const route = useRoute()
const router = useRouter()
</script>
