import { afterEach, expect, it, vi } from 'vitest'
import { createGame, decisionActor, dispatch, legalActions, netAssets } from '../../src/engine/game'
import { balance, rules } from '../../src/data/config'
import { courseFee } from '../../src/engine/economy'
import * as rng from '../../src/engine/random'
import type { Action, GameState } from '../../src/engine/types'

vi.mock('../../src/engine/progress', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/engine/progress')>(),
  assignInitialMissions:()=>{}, commitProgress:()=>{},
}))

afterEach(() => vi.restoreAllMocks())

function apply(state: GameState, payload: Action, actorId = decisionActor(state)) {
  return dispatch(state, { actorId, phase: state.phase, version: state.version, commandId: String(state.version), payload })
}

function setup() {
  const state = createGame([{name:'P0',difficulty:null},{name:'P1',difficulty:'normal'},{name:'P2',difficulty:'hard'}], 14713, 'test')
  state.turnOrder = [0,1,2]
  state.phase = 'ROUND_START'
  return apply(state, {type:'start'})
}

function land(state: GameState, tile: number) {
  state.players[0].position = (tile + 35) % 40
  vi.spyOn(rng, 'dice').mockReturnValue([2,3])
  return apply(state, {type:'roll'})
}

it('T08/T09 仅有效落点可升级一次，D/C/B/A/A+收费正确', () => {
  const game = setup()
  const asset = game.assets.MSMK7001
  asset.ownerId = 0
  expect(apply(game,{type:'upgrade'})).toBe(game)
  for (const [grade, amount] of rules.grades.map(grade=>30000*balance.courseRentMultipliers[grade as keyof typeof balance.courseRentMultipliers]).entries()) {
    asset.grade = grade
    expect(courseFee(game, asset)).toBe(amount)
  }
  expect(land(game,31).phase).toBe('POST_ACTION')
  asset.grade = 0
  const upgraded = apply(land(game,31), {type:'upgrade'})
  expect(upgraded.assets.MSMK7001.grade).toBe(1)
  expect(upgraded.players[0].cash).toBe(138000)
  expect(apply(upgraded,{type:'upgrade'})).toBe(upgraded)
})

it('T10/T11/T12 色组、售分账本、抵押赎回、7005例外', () => {
  const game = setup()
  for (const id of ['MSMK7001','MSMK7002','MSMK7003','MSMK7004','MSMK7005']) game.assets[id].ownerId = 0
  game.assets.MSMK7005.grade = 4
  expect(courseFee(game, game.assets.MSMK7005)).toBe(45000*balance.courseRentMultipliers['A+'])
  game.assets.MSMK7001.grade = 4
  game.assets.MSMK7001.upgradeLedger = Array.from({ length: 4 }, () => ({ paid:12000, refundBase:12000 }))
  expect(courseFee(game, game.assets.MSMK7001)).toBe(30000*balance.courseRentMultipliers['A+']*rules.groupBonusMultiplier)
  expect(apply(game,{type:'mortgage', assetId:'MSMK7001'})).toBe(game)
  const sold = apply(game,{type:'sellGrade', assetId:'MSMK7001'})
  expect(sold.players[0].cash).toBe(156000)
  expect(netAssets(sold,0)).toBe(netAssets(game,0))
  const pledged = apply(sold,{type:'mortgage', assetId:'MSMK7004'})
  expect(pledged.assets.MSMK7004).toMatchObject({ mortgagePrincipal:16000,redemptionDue:17600 })
  expect(courseFee(pledged, pledged.assets.MSMK7001)).toBe(30000*balance.courseRentMultipliers.A)
  const redeemed = apply(pledged,{type:'redeem',assetId:'MSMK7004'})
  expect(redeemed.assets.MSMK7004.redemptionDue).toBe(0)
  expect(redeemed.players[0].cash).toBe(154400)
})

it('T15 多资产现金交易，验证资金、归属、重复资产、抵押及过期成交', () => {
  const game = setup()
  game.assets.MSMK7001.ownerId = 0
  game.assets.MTR01.ownerId = 0
  const terms = {buyer:1,seller:0,assetIds:['MSMK7001','MTR01'],amount:47000}
  expect(apply(game,{type:'offerTrade',terms:{...terms,amount:0}})).toBe(game)
  expect(apply(game,{type:'offerTrade',terms:{...terms,assetIds:['MTR01','MTR01']}})).toBe(game)
  const offered = apply(game,{type:'offerTrade',terms})
  expect(offered.phase).toBe('TRADING')
  const poor = structuredClone(offered)
  poor.players[1].cash = 46999
  expect(apply(poor,{type:'acceptTrade'})).toBe(poor)
  const unauthorized = structuredClone(offered)
  unauthorized.assets.MTR01.ownerId = 2
  expect(apply(unauthorized,{type:'acceptTrade'})).toBe(unauthorized)
  const mortgage = structuredClone(offered)
  mortgage.assets.MTR01.mortgagePrincipal = 10000
  expect(apply(mortgage,{type:'acceptTrade'})).toBe(mortgage)
  const traded = apply(offered,{type:'acceptTrade'})
  expect(traded.players.map(p=>p.cash)).toEqual([197000,103000,150000])
  expect(terms.assetIds.map(id=>traded.assets[id].ownerId)).toEqual([1,1])
  expect(traded.players[1].initiatedTrade).toBe(false)
  expect(apply(traded,{type:'acceptTrade'},1)).toBe(traded)
})

it('T16 最多三轮还价，拒绝仍消耗发起者额度', () => {
  const game = setup()
  game.assets.MTR01.ownerId = 0
  const terms = {buyer:1,seller:0,assetIds:['MTR01'],amount:20000}
  let offered = apply(game,{type:'offerTrade',terms})
  for (const amount of [19000,19500,19250]) offered = apply(offered,{type:'counterTrade',terms:{...terms,amount}})
  expect(offered.trade?.replies).toBe(3)
  expect(apply(offered,{type:'counterTrade',terms})).toBe(offered)
  const rejected = apply(offered,{type:'rejectTrade'})
  expect(rejected.tradeHistory.map(e=>e.stage)).toEqual(['propose','counter','counter','counter','rejectTrade'])
  expect(apply(rejected,{type:'offerTrade',terms})).toBe(rejected)
})

it('T17 紧急筹资按对手限次，抵押后足额偿还并恢复落点', () => {
  const game = setup()
  game.players[0].cash = 500
  const offeredAsset = game.assets.MTR01
  offeredAsset.ownerId = 0
  game.assets.MSMK7005.ownerId = 0
  const debt = land(game,38)
  const first = {buyer:1,seller:0,assetIds:[offeredAsset.id],amount:15000}
  expect(legalActions(debt,0)).not.toContain('bankrupt')
  expect(apply(debt,{type:'settleDebt'})).toBe(debt)
  const rejected = apply(apply(debt,{type:'offerTrade',terms:first}),{type:'rejectTrade'})
  expect(apply(rejected,{type:'offerTrade',terms:first})).toBe(rejected)
  const second = apply(rejected,{type:'offerTrade',terms:{...first,buyer:2}})
  expect(second.phase).toBe('TRADING')
  const restored = apply(second,{type:'rejectTrade'})
  const funded = apply(restored,{type:'mortgage',assetId:offeredAsset.id})
  const settled = apply(funded,{type:'settleDebt'})
  expect(settled.players[0].cash).toBe(500)
  expect(settled.phase).toBe('POST_ACTION')
  expect(settled.pendingDebts).toHaveLength(0)
  expect(apply(settled,{type:'settleDebt'})).toBe(settled)
})
