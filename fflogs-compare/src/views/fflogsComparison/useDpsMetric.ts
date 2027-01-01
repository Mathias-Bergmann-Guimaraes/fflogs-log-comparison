// The DPS shown on every player card, the one picked last, kept in this browser
import { ref, watch } from 'vue'

export const dpsMetrics = ['rDPS', 'aDPS'] as const
type DpsMetric = (typeof dpsMetrics)[number]

const METRIC_KEY = 'compare-dps-metric'

function savedMetric(): DpsMetric {
  try {
    if (localStorage.getItem(METRIC_KEY) === 'aDPS') return 'aDPS'
  } catch {
    // Storage unavailable: use the default
  }
  return 'rDPS'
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
