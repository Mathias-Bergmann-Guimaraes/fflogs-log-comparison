// What the player cards and the abilities of a comparison show, the one picked last, kept in this browser
import { ref, watch } from 'vue'

export const dpsMetrics = ['rDPS', 'aDPS', 'Potency'] as const
export type DpsMetric = (typeof dpsMetrics)[number]

const METRIC_KEY = 'compare-dps-metric'

function savedMetric(): DpsMetric {
  try {
    const saved = localStorage.getItem(METRIC_KEY)
    return dpsMetrics.find((metric) => metric === saved) ?? 'rDPS'
  } catch {
    // Storage unavailable: use the default
    return 'rDPS'
  }
}

const metric = ref(savedMetric())
watch(metric, (picked) => {
  try {
    localStorage.setItem(METRIC_KEY, picked)
  } catch {
    // Storage unavailable: it just isn't remembered
  }
})

export const useDpsMetric = () => metric
