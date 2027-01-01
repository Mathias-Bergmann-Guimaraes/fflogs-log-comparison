<template>
  <!-- Fills the height of the positioned element around it and fades out to the right, behind the text. Narrow cards have no room for it. -->
  <div class="pointer-events-none absolute inset-y-0 left-0 hidden w-40 @2xl:block" aria-hidden="true">
    <img
      v-if="image"
      :src="image"
      alt=""
      class="size-full object-cover [mask-image:linear-gradient(to_right,black_30%,transparent)]"
      @error="failed++"
    />
    <div v-else class="flex h-full w-28 items-center justify-center">
      <img :src="dutyIcon" alt="" class="size-10" />
    </div>
  </div>
</template>

<script setup lang="ts">
// A boss' picture on FF Logs. Its API doesn't give them, but they're named by encounter. Some old fights have none: those get
// the game's icon for that kind of duty. There's wider artwork too (-tile.jpg), but it can be a placeholder or another boss.
import { computed, ref, watch } from 'vue'
import dungeonIcon from '@/assets/dungeon.png'
import raidIcon from '@/assets/raid.png'
import trialIcon from '@/assets/trial.png'

// boss: its bossKey. phase: the phase to show, counted from 0 with intermissions. FF Logs only has pictures of those for
// newer ultimates, and the API doesn't mention them: without one it's the boss' usual picture.
const props = defineProps<{ boss: string; phase?: number }>()

const ids = computed(() => props.boss.split('.').map(Number) as [encounterID: number, difficulty: number])
const images = computed(() => {
  const files = props.phase === undefined ? ['icon'] : [`phase-${props.phase}-tile`, 'icon']
  return files.map((file) => `https://assets.rpglogs.com/img/ff/bosses/${ids.value[0]}-${file}.jpg`)
})
// How many of them didn't load, so which one to try
const failed = ref(0)
const image = computed(() => images.value[failed.value])
watch(
  () => images.value.join(),
  () => (failed.value = 0),
)

const dutyIcon = computed(() => {
  const [encounterID, difficulty] = ids.value
  // FF Logs has dungeons at difficulties of their own, and numbers trials from 1000
  if (difficulty === 10 || difficulty === 11) return dungeonIcon
  return encounterID >= 1000 && encounterID < 2000 ? trialIcon : raidIcon
})
</script>
