export interface RandomStreams {
  order: number
  roles: number
  dice: number
  cards: number
  world: number
  attack: number
  missions: number
}

export function streams(seed: number): RandomStreams {
  const initial = {order: 0, roles: 0, dice: 0, cards: 0, world: 0, attack: 0, missions: 0}
  let index = 0
  for (const key of Object.keys(initial) as (keyof RandomStreams)[]) {
    initial[key] = (seed + Math.imul(++index, 0x9e3779b9)) >>> 0
  }
  return initial
}

export function random(state: RandomStreams, key: keyof RandomStreams): number {
  let x = state[key] = (state[key] + 0x6d2b79f5) >>> 0
  x = Math.imul(x ^ (x >>> 15), x | 1)
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}

export function shuffle<T>(values: readonly T[], state: RandomStreams, key: keyof RandomStreams): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random(state, key) * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export type Dice = [number, number]
export function dice(state: RandomStreams, key: 'order' | 'dice'): Dice {
  return [1 + Math.floor(random(state, key) * 6), 1 + Math.floor(random(state, key) * 6)]
}
export const total = ([first, second]: Dice) => first + second
