<template>
  <img :src="failed ? fallback : bossImage" alt="" class="size-10 shrink-0 rounded-md object-cover" @error="failed = true" />
</template>

<script setup lang="ts">
// A boss' picture on FF Logs. Its API doesn't give them, but they're named by encounter. Some old fights have none: those get
// the game's icon for that kind of duty.
import { computed, ref, watch } from 'vue'
import dungeonIcon from '@/assets/dungeon.png'
import raidIcon from '@/assets/raid.png'
import trialIcon from '@/assets/trial.png'

// boss: its bossKey
const props = defineProps<{ boss: string }>()

const ids = computed(() => props.boss.split('.').map(Number) as [encounterID: number, difficulty: number])
const bossImage = computed(() => `https://assets.rpglogs.com/img/ff/bosses/${ids.value[0]}-icon.jpg`)
const failed = ref(false)
watch(bossImage, () => (failed.value = false))

const fallback = computed(() => {
  const [encounterID, difficulty] = ids.value
  // FF Logs has dungeons at difficulties of their own, and numbers trials from 1000
  if (difficulty === 10 || difficulty === 11) return dungeonIcon
  return encounterID >= 1000 && encounterID < 2000 ? trialIcon : raidIcon
})
</script>
