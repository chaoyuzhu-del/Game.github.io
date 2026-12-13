import { afterEach, expect, it, vi } from 'vitest'
import { assetTiles, balance, cards, worldEvents } from '../../src/data/config'
import { adjustFee, canAttack, eventLoss, goReward, purchasePrice, restricted, upgradeCost } from '../../src/engine/effects'
import type { AttackId, Deck, WorldId } from '../../src/engine/effects'
import { createGame, decisionActor, dispatch } from '../../src/engine/game'
import { courseFee } from '../../src/engine/economy'
import * as rng from '../../src/engine/random'
import type { Action, GameState } from '../../src/engine/types'

vi.mock('../../src/engine/progress', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/engine/progress')>(),
  assignInitialMissions:()=>{}, commitProgress:()=>{},
}))

afterEach(() => vi.restoreAllMocks())

function apply(state: GameState, payload: Action, actorId = decisionActor(state)) {
  return dispatch(state,{ actorId,phase:state.phase,version:state.version,commandId:String(state.version),payload })
}
function setup(count = 3) {
  const game = createGame(Array.from({length:count},(_,i)=>({name:'P'+i,difficulty:i ? 'normal' : null})),8134,'effects')
  game.players.forEach(p=>p.roleId='R09')
  game.turnOrder = game.players.map(p=>p.id)
  game.phase = 'ROUND_START'
  return apply(game,{type:'start'})
}
function cardLanding(card: typeof cards[number], game = setup()) {
  const group = card.deck === 'group_project'
  game.players[0].position = card.deck === 'email' ? 2 : card.deck === 'announcement' ? 12 : 16
  game.decks[card.deck as Deck] = [card.id]
  vi.spyOn(rng,'dice').mockReturnValue(group ? [2,2] : [2,3])
  return apply(game,{type:'roll'})
}
function forceWorld(id: WorldId, round = 4, game = setup()) {
  game.phase = 'ROUND_START'
  game.round = round
  game.decks.world = [id]
  vi.spyOn(rng,'random').mockReturnValue(0)
  return apply(game,{type:'start'})
}

it.each(cards)('T24–T28 逐卡 $id $effect', card => {
  const game = setup()
  const asset = game.assets.MSMK7001
  if (['A15','A17'].includes(card.id)) {
    asset.ownerId = 0
    asset.grade = 1
    asset.upgradeLedger = [{paid:12000,refundBase:12000}]
  }
  const next = cardLanding(card, game)
  expect(next.eventHistory[0]).toMatchObject({type:'card',id:card.id,actor:0})
  expect(next.decks[card.deck as Deck]).toHaveLength(0)
  const player = next.players[0]
  const params = balance.cards[card.id as keyof typeof balance.cards]
  if (card.effect === 'CASH' && 'amount' in params) expect(player.cash).toBe(150000 + params.amount)
  else if (card.effect === 'FREE_ATTACK' && 'attackId' in params) expect(player.freeAttacks).toEqual([params.attackId])
  else if (card.effect === 'FREE_UPGRADE') expect(player.tokens.freeUpgrade).toBe(true)
  else if (card.effect === 'SKIP_NEXT') expect(player.tokens.skip).toBe(2)
  else if (card.effect === 'RELATIVE_MOVE' && 'steps' in params) {
    const initial = card.deck === 'announcement' ? 17 : 20
    expect(next.last100Logs).toContainEqual({type:'move',actor:0,from:initial,to:initial+params.steps,steps:params.steps})
  } else {
    switch (card.id) {
      case 'E01':
        expect(player.position).toBe(8)
        expect(next.assets.MSMK7029.ownerId).toBe(0)
        expect(next.assets.MSMK7029.grade).toBe(0)
        break
      case 'E09': expect(next.pendingRolls).toBe(1); break
      case 'E18': expect(player.tokens.half).toBe(true); break
      case 'E19': expect(player.warning.confined).toBe(true); break
      case 'A01': expect(player.tokens.waiver).toBe(true); break
      case 'A03':
        expect(player.position).toBe(5)
        expect(player.cash).toBe(150000)
        expect(next.decision?.assetId).toBe('MTR01')
        break
      case 'A04': expect(player.warning.pass).toBe(true); break
      case 'A05':
        expect(player.position).toBe(17)
        expect(Object.values(next.assets).filter(a=>a.ownerId===0)).toHaveLength(1)
        break
      case 'A06':
        expect(next.eventChoice?.type).toBe('course')
        expect(apply(next,{type:'chooseCourse',assetId:'MSMK7005'}).decision?.assetId).toBe('MSMK7005')
        break
      case 'A15': expect(player.cash).toBe(147000); break
      case 'A17':
        expect(next.assets.MSMK7001.grade).toBe(0)
        expect(next.assets.MSMK7001.upgradeLedger).toHaveLength(0)
        expect(player.cash).toBe(150000)
        break
      case 'A18': expect(player.tokens.noUpgrade).toBe(2); break
      default: throw Error('Missing assertion for ' + card.id)
    }
  }
})

it('T03、T28 落点E09先结算，然后组卡；第20张计入、第21张跳过', () => {
  const game = setup()
  game.players[0].position = 3
  game.cardCountThisTurn = 19
  game.decks.email = ['E09']
  game.decks.group_project = ['G03']
  vi.spyOn(rng,'dice').mockReturnValue([2,2])
  const next = apply(game,{type:'roll'})
  expect(next.eventHistory.map(event=>event.id)).toEqual(['E09'])
  expect(next.pendingRolls).toBe(2)
  expect(next.cardCountThisTurn).toBe(20)
  expect(next.decks.group_project).toEqual(['G03'])
  game.cardCountThisTurn = 0
  expect(apply(game,{type:'roll'}).eventHistory.map(event=>event.id)).toEqual(['E09','G03'])
})

it('T24 袋内无放回、耗尽重洗，其他牌组不变', () => {
  let game = setup()
  game.decks.announcement = ['A04']
  const ids = []
  for(let i=0;i<23;i++) {
    game.phase = 'PRE_ROLL'
    game.cardCountThisTurn = 0
    game.pendingRolls = 1
    game.players[0].warning.confined = false
    game.players[0].tokens.half = false
    game.turnIndex = 0
    game.players[0].position = 2
    vi.spyOn(rng,'dice').mockReturnValue([2,3])
    game = apply(game,{type:'roll'})
    const emailHistory = game.eventHistory.filter(e => e.type === 'card' && e.id.startsWith('E'))
    ids.push(emailHistory.at(-1)?.id)
  }
  expect(new Set(ids.slice(0,22)).size).toBe(22)
  expect(ids.slice(0,22)).toContain(ids[22])
  expect(game.decks.announcement).toEqual(['A04'])
})

it('T25 E01等距顺时针，E01/A05/A06无课程退回现金', () => {
  const game = setup()
  for (const tile of assetTiles.filter(t=>t.type==='course' && !['MSMK7023','MSMK7029'].includes(t.assetId))) game.assets[tile.assetId].ownerId = 1
  const e01 = cards.find(card=>card.id==='E01')!
  expect(cardLanding(e01,game).players[0].position).toBe(8)
  game.assets.MSMK7023.ownerId = game.assets.MSMK7029.ownerId = 1
  for (const id of ['E01','A05','A06']) expect(cardLanding(cards.find(c=>c.id===id)!,game).players[0].cash).toBe(155000)
})

it('T04/T09/T23/T26 角色收费及全局乘数、免租、卷王、禁升、免费退款', () => {
  const game = setup()
  const payer = game.players[0]
  const owner = game.players[1]
  payer.roleId='R03'
  owner.roleId='R08'
  for (const id of ['MSMK7001','MSMK7002','MSMK7003','MSMK7004']) game.assets[id].ownerId=1
  const asset = game.assets.MSMK7001
  asset.grade=4
  game.world={id:'W09',lastRound:1}
  expect(adjustFee(game,asset,courseFee(game,asset),payer)).toBe(Math.round(30000*balance.courseRentMultipliers['A+']*1.25*1.2*1.15-5000))
  payer.tokens.waiver=true
  expect(adjustFee(game,asset,0,payer)).toBe(0)
  expect(payer.tokens.waiver).toBe(true)
  expect(adjustFee(game,asset,courseFee(game,asset),payer)).toBe(0)
  expect(payer.tokens.waiver).toBe(false)
  game.world=null
  owner.roleId='R02'
  expect(upgradeCost(game,asset)).toEqual({pay:9600,refundBase:9600})
  owner.tokens.freeUpgrade=true
  expect(upgradeCost(game,asset)).toEqual({pay:0,refundBase:12000})
  owner.tokens.noUpgrade=owner.ownTurns=owner.tokens.noUpgradeDuration=1
  expect(restricted(owner,'noUpgrade')).toBe(true)
  expect(owner.tokens.freeUpgrade).toBe(true)
  game.world={id:'W05',lastRound:1}
  payer.tokens.half=true
  vi.spyOn(rng,'dice').mockReturnValue([4,6])
  const half=apply(game,{type:'roll'})
  expect(half.players[0].position).toBe(5)
  expect(half.players[0].tokens.half).toBe(false)
  expect(half.lastRawDice).toEqual([4,6])
})

it('T23 其余数值角色与打工人第5个有效回合', () => {
  const game=setup()
  const p=game.players[0]
  p.roleId='R01'
  expect(goReward(p,'W08')).toBe(19000)
  expect(goReward(p,'W03')).toBe(29000)
  p.roleId='R04'
  expect(eventLoss(p,12000)).toBe(7000)
  p.roleId='R06'
  expect(purchasePrice(game,'MSMK7005',0)).toBe(38250)
  p.roleId='R07'
  expect(purchasePrice(game,'MTR01',0)).toBe(17000)
  const station=game.assets.MTR01
  station.ownerId=1
  game.players[1].roleId='R11'
  expect(adjustFee(game,station,2500,p)).toBe(2188)
  p.roleId='R09'
  game.players[0].position=33
  vi.spyOn(rng,'dice').mockReturnValue([2,3])
  expect(apply(game,{type:'roll'}).players[0].cash).toBe(144000)
  p.roleId='R05'
  p.effectiveTurns=4
  game.phase='POST_ACTION'
  expect(apply(game,{type:'endTurn'}).players[0].cash).toBe(154000)
})

it.each(Object.keys(balance.attacks) as AttackId[])('T18–T22 攻击 %s 成功、付费与目标保护', id => {
  const game = setup()
  const attacker = game.players[0]
  const victim = game.players[1]
  attacker.ownTurns=5
  expect(canAttack(game,0,id,false)).toBe(false)
  attacker.ownTurns=6
  vi.spyOn(rng,'random').mockReturnValue(0)
  const asset=game.assets.MSMK7001
  asset.ownerId=1
  asset.grade=1
  asset.upgradeLedger=[{paid:12000,refundBase:12000}]
  const action={type:'attack',target:1,id,free:false,assetId:asset.id} as const
  const next=apply(game,action)
  expect(next.eventHistory.at(-1)).toMatchObject({type:'attack',id,outcome:'success'})
  expect(next.players[1].protection).toBe(victim.ownTurns+1)
  expect(next.players[0].cash).toBe(150000-balance.attacks[id].cost)
  expect(apply(next,action)).toBe(next)
  if(id==='A') expect(next.players[1].warning.confined).toBe(true)
  if(id==='B') expect(next.assets.MSMK7001.grade).toBe(0)
  if(id==='C') expect(next.players[1].tokens.skip).toBe(1)
  if(id==='D') expect(next.players[1].tokens.freeze).toBe(1)
  if(id==='E') expect(next.players[1].tokens.half).toBe(true)
  if(id==='F') expect(next.players[1].cash).toBe(140000)
  if(id==='G') expect(next.players[1].tokens.noBuy).toBe(1)
  if(id==='H') expect(next.players[1].tokens.noUpgrade).toBe(1)
  next.players[0].ownTurns=8
  expect(canAttack(next,0,id,false)).toBe(false)
  next.players[0].ownTurns=9
  expect(canAttack(next,0,id,false)).toBe(true)
})

it('T19–T21 免疫、落空、禁攻、库存替换及目标缺失的确认', () => {
  const game=setup()
  game.players[0].freeAttacks=['C','D','E']
  expect(cardLanding(cards.find(card=>card.id==='E18')!,game).players[0].freeAttacks).toHaveLength(3)
  const full=cardLanding(cards.find(card=>card.id==='E21')!,game)
  expect(full.eventChoice).toEqual({type:'inventory',attack:'F'})
  expect(apply(full,{type:'chooseInventory',replace:'E'}).players[0].freeAttacks).toEqual(['C','D','F'])
  game.players[1].roleId='R10'
  const cmd={type:'attack',id:'D',free:true,target:1} as const
  vi.spyOn(rng,'random').mockReturnValue(0)
  expect(apply(game,cmd).eventHistory.at(-1)).toMatchObject({outcome:'immune'})
  vi.spyOn(rng,'random').mockReturnValue(0.99)
  expect(apply(game,cmd).eventHistory.at(-1)).toMatchObject({outcome:'miss'})
  game.world={id:'W11',lastRound:1}
  expect(apply(game,cmd)).toBe(game)
  game.world=null
  game.players.slice(1).forEach(p=>p.warning.confined=true)
  expect(apply(game,cmd)).toBe(game)
  expect(apply(game,{...cmd,target:null})).toBe(game)
  expect(apply(game,{...cmd,target:null,confirmedDiscard:true}).players[0].freeAttacks).toEqual(['C','E'])
})

it.each(worldEvents)('T29 全局逐ID $id', event => {
  const next=forceWorld(event.id as WorldId)
  expect(next.eventHistory[0]).toMatchObject({type:'world',id:event.id})
  expect(next.quietThrough).toBe(4+Math.max(1,event.durationRounds))
  if (event.durationRounds) expect(next.world).toEqual({id:event.id,lastRound:3+event.durationRounds})
  if (event.id==='W01') expect(next.players.every(p=>p.cash===158000)).toBe(true)
  if (event.id==='W07') expect(next.players.every(p=>p.cash===150000+balance.globalEvents.W07.amount)).toBe(true)
})

it('T29/T30 W07门槛与批次锁债，全部同时退学判平局', () => {
  expect(forceWorld('W07',3).eventHistory).toEqual([])
  const game=setup(2)
  game.players[0].roleId='R04'
  game.players[0].cash=1000
  game.players[1].cash=1000
  let next=forceWorld('W07',4,game)
  expect(next.pendingDebts.map(d=>[d.amount,d.before])).toEqual([[-balance.globalEvents.W07.amount-Math.min(5000,-balance.globalEvents.W07.amount*0.5),1000],[-balance.globalEvents.W07.amount,1000]])
  next=apply(next,{type:'bankrupt'})
  expect(next.phase).toBe('DEBT_RESOLUTION')
  next=apply(next,{type:'bankrupt'})
  expect(next.phase).toBe('GAME_OVER')
  expect(next.winner).toBeNull()
})

it.each([
  ['W02','upgrade',9000],['W03','go',25000],['W04','mtr',1250],
  ['W06','mtr',0],['W08','go',15000],['W09','upgrade',14400],
  ['W10','mtr',Math.round(2500*balance.globalEvents.W10.factor)],['W12','utility',3750],
] as const)('T29 %s 的实际 %s 经济金额 %i', (id, kind, expected) => {
  const game=forceWorld(id)
  if (kind === 'go') return expect(goReward(game.players[0],game.world?.id)).toBe(expected)
  const asset=game.assets[kind === 'upgrade' ? 'MSMK7001' : kind === 'mtr' ? 'MTR01' : 'U01']
  asset.ownerId=1
  if (kind === 'upgrade') expect(upgradeCost(game,asset).pay).toBe(expected)
  else expect(adjustFee(game,asset,2500,game.players[0])).toBe(expected)
})

it('T27/T30 A15同分锁定两人，跨过无有效课程者', () => {
  const game=setup()
  game.assets.MSMK7001.ownerId=0
  game.assets.MSMK7002.ownerId=1
  game.players[0].cash=700
  game.players[1].cash=700
  const state=cardLanding(cards.find(card=>card.id==='A15')!,game)
  expect(state.pendingDebts.map(debt=>[debt.from,debt.amount,debt.before])).toEqual([
    [0,3000,30700],[1,3000,34700],
  ])
  for (const actor of [0,1]) {
    const debt=state.pendingDebts.find(item=>item.from===actor)!
    expect(debt.reason).toBe('A15')
  }
  expect(state.players[2].cash).toBe(150000)
})
