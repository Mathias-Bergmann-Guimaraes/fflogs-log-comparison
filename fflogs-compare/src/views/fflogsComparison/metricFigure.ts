// A player's figure in the metric that's picked, over a fight or a phase
import { formatNumber, perSecond } from '@/stores/fflogsUtils'
import { totalPotency, type PotencyHit, type PotencyLog } from '@/stores/potency'
import type { PlayerSummary } from '@/types/fflogs'
import type { DpsMetric } from './useDpsMetric'

// unit: figures can be compared when it's the same. about: what the label leaves out.
export type Figure = { value: number; text: string; label: string; unit: DpsMetric; about?: string }

// log: missing until it has loaded. hits: those of it that count here.
export function figureOf(
  metric: DpsMetric,
  summary: Pick<PlayerSummary, 'rDPS' | 'aDPS' | 'activeTime'>,
  log?: PotencyLog,
  hits: PotencyHit[] = log?.hits ?? [],
): Figure {
  if (metric === 'Potency' && log && !log.unknown) {
    const { potency, without } = totalPotency(hits)
    const value = perSecond(potency, summary.activeTime)
    return {
      value,
      text: formatNumber(value, 1),
      label: without.length ? 'Known potency/s' : 'Potency/s',
      unit: metric,
      about: without.length ? `Without ${without.join(', ')}: the potency isn't known` : undefined,
    }
  }
  const unit = metric === 'Potency' ? 'rDPS' : metric
  return { value: summary[unit], text: formatNumber(summary[unit]), label: unit, unit }
}
