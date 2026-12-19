<template>
  <a-card size="small" :title="title">
    <template #extra>
      <a-button type="text" size="small" aria-label="Close" @click="emit('close')">
        <template #icon><close-outlined /></template>
      </a-button>
    </template>
    <a-alert v-if="error" type="error" show-icon :message="error" />
    <a-skeleton v-else-if="!boost" active :title="false" :paragraph="{ rows: 3 }" />
    <template v-else>
      <div class="flex flex-wrap gap-x-10 gap-y-2">
        <a-statistic :title="`Added to ${whose} damage`" :value="Math.round(boost.added)" />
        <a-statistic title="Added to the party's" :value="Math.round(boost.party)" />
        <a-statistic :title="`All of ${whose} boosted damage`" :value="boost.damage" />
      </div>
      <a-divider class="my-3!" />
      <div v-if="boost.abilities.length" class="flex flex-wrap gap-x-6 gap-y-2">
        <a-tooltip v-for="ability in boost.abilities" :key="ability.name" :title="`${ability.damage.toLocaleString()} damage with the bonus`">
          <div class="flex items-center gap-2">
            <img :src="actionIcon(ability.icon)" alt="" class="size-7 shrink-0 rounded-xs" />
            <div class="text-xs">
              <div>
                {{ ability.name }}<template v-if="ability.uses > 1"> ×{{ ability.uses }}</template>
              </div>
              <div class="text-gray-400 tabular-nums">+{{ Math.round(ability.added).toLocaleString() }}</div>
            </div>
          </div>
        </a-tooltip>
      </div>
      <a-typography-text v-else type="secondary">It boosted none of {{ whose }} spells.</a-typography-text>
      <div class="pt-3 text-xs text-gray-400">
        Red Mages get 10% more magic damage from their own Embolden. Physical abilities like Fleche and Contre Sixte aren't boosted, and neither is a
        spell that was already on its way to the boss.
      </div>
    </template>
  </a-card>
</template>

<script setup lang="ts">
// What one Embolden added, and to which abilities
import { CloseOutlined } from '@ant-design/icons-vue'
import { actionIcon } from '@/api/xivActions'
import type { EmboldenBoost } from '@/stores/redMage'

// whose: "your" or "their". boost is missing while it loads.
defineProps<{ title: string; whose: string; boost?: EmboldenBoost; error?: string }>()
const emit = defineEmits<{ close: [] }>()
</script>
