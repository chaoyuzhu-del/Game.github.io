import { assetById, assetTiles, balance, rules } from '../data/config'
import type { Asset, GameState } from './types'

export const ownedAssets = (state: GameState, actor: number) =>
  Object.values(state.assets).filter(asset => asset.ownerId === actor)

const groups = new Map(Object.keys(rules.groupColors).map(group=>[group,assetTiles.filter(tile=>tile.group===group)]))

export function completeGroup(state: GameState, asset: Asset): boolean {
  const group = assetById.get(asset.id)?.group
  if (!group || asset.ownerId === null || rules.groupBonusExcluded.includes(asset.id)) return false
  return groups.get(group)!.every(tile => {
    const member = state.assets[tile.assetId]
    return member.ownerId === asset.ownerId && !member.mortgagePrincipal
  })
}

export function courseFee(state: GameState, asset: Asset): number {
  const grade = rules.grades[asset.grade] as keyof typeof balance.courseRentMultipliers
  return assetById.get(asset.id)!.purchasePrice * balance.courseRentMultipliers[grade]
    * (completeGroup(state, asset) ? rules.groupBonusMultiplier : 1)
}

export const upgradePrice = (asset: Asset) => Math.round(assetById.get(asset.id)!.purchasePrice * balance.upgradeCostMultiplier)
export const mortgagePrincipal = (asset: Asset) => Math.round(assetById.get(asset.id)!.purchasePrice * rules.mortgageRatio)
export const refund = (entry: Asset['upgradeLedger'][number]) => Math.round(entry.refundBase * rules.gradeRefundRatio)

export function guaranteedCash(state: GameState, actor: number): number {
  return ownedAssets(state, actor).reduce((cash, asset) => asset.mortgagePrincipal ? cash :
    cash + mortgagePrincipal(asset) + asset.upgradeLedger.reduce((sum, entry) => sum + refund(entry), 0),
  state.players[actor].cash)
}
