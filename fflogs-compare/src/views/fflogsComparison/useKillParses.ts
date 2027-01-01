// The character's parses of their kills, by bossKey. Only kills are ranked, so only the bosses killed in these logs are asked for.
// None without a character.
import { computed, ref, watch } from 'vue'
import { characterKey, type FFLogsCharacter } from '@/api/fflogsCharacter'
import { useFFLogsStore } from '@/stores/fflogsStore'
import { bossKey } from '@/stores/fflogsUtils'
import type { Parse, RecentReport } from '@/types/fflogs'

export function useKillParses(character: () => FFLogsCharacter | undefined, reports: () => RecentReport[]) {
  const store = useFFLogsStore()
  const parses = ref(new Map<string, Parse[]>())
  let request = 0

  const killed = computed(() =>
    reports().flatMap(({ code, fights }) =>
      fights.filter((fight) => fight.kill).map((fight) => ({ id: `${code}.${fight.id}`, boss: bossKey(fight.encounterID, fight.difficulty) })),
    ),
  )

  watch(
    () => [character() && characterKey(character()!), killed.value.map(({ id }) => id).join()] as const,
    async ([who], before) => {
      const current = ++request
      if (who !== before?.[0]) parses.value = new Map()
      const whose = character()
      if (!whose) return
      // One at a time: they're an extra, and each uses up some of the hourly limit
      for (const key of new Set(killed.value.map(({ boss }) => boss))) {
        const [encounterID, difficulty] = key.split('.').map(Number) as [number, number]
        try {
          const { value } = await store.fetchParses(whose, encounterID, difficulty)
          if (current !== request) return
          parses.value.set(key, value)
        } catch {
          // The kills are there without it
          if (current !== request) return
        }
      }
    },
    { immediate: true },
  )

  return parses
}
