import { assetById, balance, cards, rules } from '../data/config'
import type { Asset, GameState, Player } from './types'

export type Deck = 'email' | 'announcement' | 'group_project'
export type EffectStatus = 'skip' | 'freeze' | 'noBuy' | 'noUpgrade'
export type AttackId = keyof typeof balance.attacks
export type WorldId = keyof typeof balance.globalEvents

export const deckIds = {
  email: cards.filter(card => card.deck === 'email').map(card => card.id),
  announcement: cards.filter(card => card.deck === 'announcement').map(card => card.id),
  group_project: cards.filter(card => card.deck === 'group_project').map(card => card.id),
}

export function statusActive(player: Player, status: EffectStatus): boolean {
  return player.tokens[status] > 0 && player.tokens[status] >= player.ownTurns
}

export function scheduleStatus(player: Player, status: EffectStatus, turns = 1) {
  if (status === 'freeze' || status === 'skip') {
    player.tokens[status] = Math.max(player.tokens[status], player.ownTurns + turns)
  } else {
    player.tokens[status] = player.ownTurns + 1
    player.tokens[status === 'noBuy' ? 'noBuyDuration' : 'noUpgradeDuration'] = turns
  }
}

export function restricted(player: Player, status: 'noBuy' | 'noUpgrade'): boolean {
  const end = player.tokens[status]
  const duration = player.tokens[status === 'noBuy' ? 'noBuyDuration' : 'noUpgradeDuration']
  return (end > 0 && player.ownTurns >= end && player.ownTurns < end + duration)
    || player.tokens[status === 'noBuy' ? 'currentNoBuy' : 'currentNoUpgrade']
}

export function purchasePrice(state: GameState, id: string, payer: number) {
  const tile = assetById.get(id)!
  const role = state.players[payer].roleId
  const discount = tile.type === 'course' && role === 'R06' ? balance.roles.R06.rate :
    tile.type === 'mtr' && role === 'R07' ? balance.roles.R07.purchaseRate : 0
  return Math.round(tile.purchasePrice * (1 - discount))
}

export function upgradeCost(state: GameState, asset: Asset): {pay: number; refundBase: number} {
  const owner = state.players[asset.ownerId!]
  const base = assetById.get(asset.id)!.purchasePrice * balance.upgradeCostMultiplier
  const world = state.world?.id === 'W02' ? balance.globalEvents.W02.factor :
    state.world?.id === 'W09' ? balance.globalEvents.W09.upgradeFactor : 1
  const role = owner.roleId === 'R02' ? 1 - balance.roles.R02.rate : 1
  const pay = owner.tokens.freeUpgrade ? 0 : Math.round(base * world * role)
  return {pay, refundBase: owner.tokens.freeUpgrade ? base : pay}
}

export function adjustFee(state: GameState, asset: Asset, amount: number, payer: Player) {
  const tile = assetById.get(asset.id)!
  const owner = state.players[asset.ownerId!]
  const world = state.world?.id
  if (tile.type === 'course' && statusActive(owner, 'freeze') || tile.type === 'mtr' && world === 'W06') return 0
  if (world === 'W10') amount *= balance.globalEvents.W10.factor
  if (tile.type === 'course') {
    if (world === 'W09') amount *= balance.globalEvents.W09.rentFactor
    if (owner.roleId === 'R08') amount *= 1 + balance.roles.R08.rate
    if (payer.roleId === 'R03') amount -= Math.min(balance.roles.R03.cap, amount * balance.roles.R03.rate)
    if (Math.round(amount) > 0 && payer.tokens.waiver) {
      payer.tokens.waiver = false
      return 0
    }
  } else {
    if (tile.type === 'mtr' && world === 'W04') amount *= balance.globalEvents.W04.factor
    if (tile.type === 'utility' && world === 'W12') amount *= balance.globalEvents.W12.factor
    if (owner.roleId === 'R11') amount *= 1 + balance.roles.R11.rate
    if (tile.type === 'mtr' && payer.roleId === 'R07') amount *= 1 - balance.roles.R07.feeRate
  }
  return Math.max(0, Math.round(amount))
}

export function eventLoss(player: Player, amount: number) {
  const {rate, cap} = balance.roles.R04
  return Math.max(0, Math.round(player.roleId === 'R04' ? amount - Math.min(cap, amount * rate) : amount))
}

export function goReward(player: Player, world?: WorldId) {
  return Math.round(rules.goReward * (world === 'W08' ? balance.globalEvents.W08.factor : 1)
    + (world === 'W03' ? balance.globalEvents.W03.amount : 0)
    + (player.roleId === 'R01' ? balance.roles.R01.amount : 0))
}

export function emptyTokens(): Player['tokens'] {
  return {skip:0, freeze:0, noBuy:0, noUpgrade:0, noBuyDuration:0, noUpgradeDuration:0,
    currentNoBuy:false, currentNoUpgrade:false, half:false, waiver:false, freeUpgrade:false}
}

export function attackTargets(state: GameState, actor: number, attack: AttackId) {
  return state.players.filter(player => player.id !== actor && !player.elimination && !player.warning.confined &&
    (player.protection === 0 || player.ownTurns > player.protection) &&
    (attack !== 'B' || Object.values(state.assets).some(asset => asset.ownerId === player.id && asset.grade > 0 && !asset.mortgagePrincipal)))
}

export function canAttack(state: GameState, actor: number, attack: AttackId, free: boolean) {
  const player = state.players[actor]
  if (!Object.hasOwn(balance.attacks, attack) || state.phase !== 'PRE_ROLL' || state.lastRawDice ||
    state.world?.id === 'W11' || player.warning.confined) return false
  if (free) return !player.usedFreeAttack && player.freeAttacks.includes(attack)
  return player.ownTurns >= rules.attack.paidUnlockOwnTurn &&
    player.ownTurns - player.paidAttackLastTurn >= rules.attack.paidCooldownOwnTurns &&
    player.cash >= balance.attacks[attack].cost
}
