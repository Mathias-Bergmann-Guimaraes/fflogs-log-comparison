// What the timeline needs to know of an action, from XIVAPI: FF Logs has only its name and icon
export type ActionInfo = {
  gcd?: number // ms it locks the other GCDs for; missing for what can be woven between them
  recast: number // ms until it can be used again. Both are before any trait or speed.
  charges: number // 0 without charges. 1 is one that gets its second from a trait.
}

type ActionRow = { row_id: number; fields: { CooldownGroup: number; AdditionalCooldownGroup: number; Recast100ms: number; MaxCharges: number } }

// The cooldown group all GCDs share, and how long it usually is
const GCD_GROUP = 58
const GCD = 2500
// FF Logs numbers statuses and items from here on
const FIRST_OTHER_ID = 1_000_000

const known: Record<number, ActionInfo> = {}

// By action id. Items and anything else that isn't an action are left out.
export async function fetchActions(ids: number[]): Promise<Record<number, ActionInfo>> {
  const missing = [...new Set(ids)].filter((id) => id < FIRST_OTHER_ID && !known[id])
  if (missing.length) {
    const params = new URLSearchParams({ rows: missing.join(','), fields: 'CooldownGroup,AdditionalCooldownGroup,Recast100ms,MaxCharges' })
    const res = await fetch(`https://v2.xivapi.com/api/sheet/Action?${params}`)
    if (!res.ok) throw new Error(`XIVAPI returned ${res.status}`)
    const { rows } = (await res.json()) as { rows: ActionRow[] }
    for (const { row_id, fields } of rows) {
      // A GCD with a cooldown of its own is in two groups, and the recast is then that cooldown's
      const groups = [fields.CooldownGroup, fields.AdditionalCooldownGroup].filter(Boolean)
      const recast = fields.Recast100ms * 100
      known[row_id] = {
        gcd: groups.includes(GCD_GROUP) ? (groups.length > 1 ? GCD : recast) : undefined,
        recast,
        charges: fields.MaxCharges,
      }
    }
  }
  return known
}

// The path is FF Logs' own, which for a few actions points at a Warcraft icon: the URL resolves those too
export const actionIcon = (icon: string) => new URL(icon, 'https://assets.rpglogs.com/img/ff/abilities/').href
