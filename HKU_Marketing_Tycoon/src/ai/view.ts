import { assetTiles, balance, rules } from '../data/config'
import { attackTargets, canAttack, purchasePrice, upgradeCost } from '../engine/effects'
import type { AttackId } from '../engine/effects'
import { completeGroup, courseFee, mortgagePrincipal, refund } from '../engine/economy'
import { decisionActor, legalActions, netAssets } from '../engine/game'
import { canOffer } from '../engine/trade'
import type { Action, GameState, TradeTerms } from '../engine/types'

export type AssetView = ReturnType<typeof publicAsset>
function publicAsset(state: GameState, tile: typeof assetTiles[number]) {
  const asset = state.assets[tile.assetId]
  const owner = asset.ownerId === null ? null : state.players[asset.ownerId]
  const kind = tile.type
  const estimate = kind === 'course' ? courseFee(state,asset) : kind === 'mtr'
    ? balance.mtrFees[1] : 7 * balance.utilityDiceMultipliers[1]
  return {
    id: asset.id, index: tile.index, kind, group: tile.group, owner: asset.ownerId, listed: tile.purchasePrice,
    fee: asset.mortgagePrincipal || owner?.warning.confined ? 0 : estimate,
    mortgage: asset.mortgagePrincipal, redemption: asset.redemptionDue, principal: mortgagePrincipal(asset),
    grade: asset.grade, refund: asset.upgradeLedger.at(-1) ? refund(asset.upgradeLedger.at(-1)!) : 0,
    complete: completeGroup(state,asset),
  }
}

export function aiView(state: GameState) {
  if(state.phase==="PAUSED"||state.phase==="GAME_OVER") return null
  const actor = decisionActor(state)
  const player = state.players[actor]
  if (!player || !player.difficulty || player.elimination) return null
  const assets = assetTiles.map(tile=>publicAsset(state,tile))
  const actions = legalActions(state,actor)
  const proposals: TradeTerms[] = []
  if (actions.includes('offerTrade')) {
    for (const asset of assets) {
      if (asset.owner === null || asset.grade || asset.mortgage) continue
      const buyers = asset.owner === actor
        ? state.players.filter(p=>p.id!==actor && !p.elimination).map(p=>p.id)
        : state.phase === 'DEBT_RESOLUTION' ? [] : [actor]
      for (const buyer of buyers) {
        const amount = state.phase === 'DEBT_RESOLUTION'
          ? Math.max(asset.principal, Math.round(asset.listed * 0.9))
          : Math.round(asset.listed * (asset.owner === actor ? 1.22 : 1.08))
        const proposal={buyer,seller:asset.owner,assetIds:[asset.id],amount}
        if (canOffer(state,actor,proposal) && state.players[buyer].cash >= amount) proposals.push(proposal)
      }
    }
  }
  const attacks: Extract<Action,{type:'attack'}>[] = []
  if (actions.includes('attack')) {
    for (const id of Object.keys(balance.attacks) as AttackId[]) {
      for (const free of [true,false]) {
        if (!canAttack(state,actor,id,free)) continue
        for (const target of attackTargets(state,actor,id)) {
          if (id === 'B') {
            for (const asset of assets.filter(a=>a.owner===target.id && a.grade>0 && !a.mortgage)) {
              attacks.push({type:'attack',id,free,target:target.id,assetId:asset.id})
            }
          } else attacks.push({type:'attack',id,free,target:target.id})
        }
      }
    }
  }
  const decision = state.decision ? {
    ...state.decision,
    price: state.decision.type==='purchase' ? purchasePrice(state,state.decision.assetId,actor)
      : upgradeCost(state,state.assets[state.decision.assetId]).pay,
  } : null
  return {
    actor, difficulty:player.difficulty, role:player.roleId, cash:player.cash, position:player.position,
    pass:player.warning.pass, failures:player.warning.failures,
    players: state.players.filter(p=>!p.elimination).map(p=>({
      id:p.id, cash:p.cash, position:p.position, role:p.roleId, net:netAssets(state,p.id),
    })),
    assets, actions, decision, proposals, attacks,
    trade: state.trade ? structuredClone(state.trade) : null,
    debt: state.pendingDebts[0] ? {amount:state.pendingDebts[0].amount} : null,
    eventChoice: structuredClone(state.eventChoice),
    freeAttacks: [...player.freeAttacks], missions: player.progress.missions.map(slot=>slot.id),
    world: state.world ? {id:state.world.id, rounds:state.world.lastRound-state.round+1} : null,
    revenge: Array.from(new Set(state.eventHistory.flatMap(e=>e.type==='attack' && e.outcome==='success' && e.target===actor && e.actor!==null?[e.actor]:[]))),
    boardSize: 40, go:rules.goReward,
  }
}

export type AiView = NonNullable<ReturnType<typeof aiView>>
