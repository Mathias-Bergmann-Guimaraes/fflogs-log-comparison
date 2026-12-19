// What the damage graph and the cast timeline share to line up: the same part of the fight between the same margins

// Seconds from the start of the phase
export type View = { from: number; to: number }

// A moment to point out, in ms from the start of the phase
export type Marked = { at: number }

// Seconds between marks
export const TICK = 10

// Pixels: left for the graph's numbers and the timeline's names, right for half of the last mark's label
export const MARGIN_LEFT = 96
export const MARGIN_RIGHT = 20
