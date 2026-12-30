<template>
  <a-select
    label-in-value
    :value="selected"
    :options="options"
    show-search
    :filter-option="false"
    :search-value="search"
    placeholder="Pick a boss"
    :dropdown-match-select-width="false"
    :list-height="320"
    class="min-w-48"
    @change="({ value }: { value: string }) => (boss = value)"
    @search="(text: string) => (search = text)"
    @dropdown-visible-change="onOpenChange"
    @input-key-down="onKeyDown"
  >
    <template #dropdownRender="{ menuNode }">
      <div class="w-96 max-w-[85vw]">
        <!-- Not focusable: focus stays in the search field, where the left and right arrows switch category -->
        <div class="flex flex-wrap gap-1 px-2 pt-1 pb-2" @mousedown.prevent>
          <a-checkable-tag
            v-for="c in categories"
            :key="c"
            :checked="!words.length && c === category"
            role="button"
            :aria-pressed="!words.length && c === category"
            class="m-0!"
            @change="showCategory(c)"
          >
            {{ c }}
          </a-checkable-tag>
        </div>
        <!-- A new list per category, so it starts at its first boss, or the picked one -->
        <component :is="menuNode" :key="category" />
      </div>
    </template>
    <template #notFoundContent>
      <a-empty :image="Empty.PRESENTED_IMAGE_SIMPLE" :description="words.length ? `No boss matches “${search.trim()}”` : 'No bosses loaded'" />
    </template>
  </a-select>
</template>

<script setup lang="ts">
// Picks a boss at one difficulty (a bossKey). It opens on one category of them; typing searches them all.
import { computed, ref } from 'vue'
import { Empty } from 'ant-design-vue'
import { ultimates } from '@/constants/ultimates'
import { bossKey, bossName, isSavage } from '@/stores/fflogsUtils'
import type { EncounterZone } from '@/types/fflogs'

const props = defineProps<{ zones: EncounterZone[] }>()
const boss = defineModel<string>()

const CATEGORIES = ['Savage', 'Ultimates', 'Trials', 'Dungeons', 'Other raids'] as const
type Category = (typeof CATEGORIES)[number]

const search = ref('')
const open = ref(false)
const browsed = ref<Category>('Savage')

const ultimateOf = (name: string) => ultimates.find((u) => u.name === name)

// FF Logs doesn't say what kind of content a zone is, so this goes by its name
function categoryOf({ name, encounters }: EncounterZone, difficulty: number): Category {
  if (isSavage(difficulty)) return 'Savage'
  if (name.startsWith('Ultimates') || encounters.some((e) => ultimateOf(e.name))) return 'Ultimates'
  if (name.includes('Trials')) return 'Trials'
  if (name.includes('Dungeons')) return 'Dungeons'
  return 'Other raids'
}

// Lower case, without accents and punctuation: "Queen's" is found by "queens"
const plain = (text: string, punctuation = '') =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\p{P}\p{S}]/gu, punctuation)
    .toLowerCase()

const groups = computed(() =>
  props.zones.flatMap((zone) =>
    zone.difficulties.map((difficulty) => {
      const label = zone.difficulties.length > 1 ? `${zone.name} (${difficulty.name})` : zone.name
      const category = categoryOf(zone, difficulty.id)
      const bosses = zone.encounters.map((e) => {
        const name = bossName({ name: e.name, difficulty: difficulty.id })
        const text = [name, label, category, ultimateOf(e.name)?.key].join(' ')
        // Both ways, so "Two-headed" is found by "two headed" and by "twoheaded"
        return { value: bossKey(e.id, difficulty.id), label: name, text: `${plain(text)} ${plain(text, ' ')}` }
      })
      return { label, category, bosses }
    }),
  ),
)

const categories = computed(() => CATEGORIES.filter((c) => groups.value.some((g) => g.category === c)))
const category = computed(() => (categories.value.includes(browsed.value) ? browsed.value : categories.value[0]))

// Every word has to be somewhere in the boss' name, its group or its category, in any order
const words = computed(() => plain(search.value).split(/\s+/).filter(Boolean))

const options = computed(() =>
  groups.value
    .filter((g) => words.value.length || g.category === category.value)
    .map((g) => ({
      label: g.label,
      options: g.bosses.filter((b) => words.value.every((word) => b.text.includes(word))).map(({ value, label }) => ({ value, label })),
    }))
    .filter((g) => g.options.length),
)

// With its label, as the options shown may not include it
const selected = computed(() => {
  if (!boss.value) return undefined
  const label = groups.value.flatMap((g) => g.bosses).find((b) => b.value === boss.value)?.label
  return { value: boss.value, label }
})

function onOpenChange(now: boolean) {
  open.value = now
  if (!now) return
  const picked = groups.value.find((g) => g.bosses.some((b) => b.value === boss.value))
  if (picked) browsed.value = picked.category
}

function showCategory(c: Category) {
  search.value = ''
  browsed.value = c
}

function onKeyDown(event: KeyboardEvent) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (!step || !open.value || search.value || !category.value) return
  event.preventDefault()
  const all = categories.value
  browsed.value = all[(all.indexOf(category.value) + step + all.length) % all.length]!
}
</script>
