import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { achievements, assetTiles, balance, missions, roles } from '../../src/data/config'
import { createGame, decisionActor, dispatch, netAssets } from '../../src/engine/game'
import { commitProgress, inGameAchievements, missionValue } from '../../src/engine/progress'
import type { Action, GameEvent, GameState } from '../../src/engine/types'
import { clearCareer, createReport, readCareer, saveReport, summarize } from '../../src/storage/career'
import type { Report } from '../../src/storage/career'

function apply(state:GameState,payload:Action){
  return dispatch(state,{actorId:decisionActor(state),version:state.version,phase:state.phase,commandId:String(state.version),payload})
}
function setup(count=3){
  return apply(apply(createGame(Array.from({length:count},(_,i)=>({name:'P'+i,difficulty:i?'hard':null})),19270,'career'),{type:'setOrder'}),{type:'start'})
}
function commit(state:GameState,events:GameEvent[]=[]){
  commitProgress(state,events,id=>netAssets(state,id),(id,amount,mission)=>{
    state.players[id].cash+=amount
    state.missionHistory.push({actor:id,id:mission,round:state.round,amount})
    return {type:'payment',from:null,to:id,amount,reason:mission,toCash:state.players[id].cash}
  },state.round)
}
const won=()=>{
  const state=setup(6)
  state.phase='GAME_OVER'
  state.winner=0
  state.players[0].progress.stat.lowCash=true
  return createReport(state,1200,123)!
}

it('T31 任意角色初始三任务、至少一简单、M21角色限定',()=>{
  for(let seed=0;seed<40;seed++){
    const initial=createGame([{name:'P0',difficulty:null},{name:'P1',difficulty:'easy'}],seed,'test')
    const state=apply(apply(initial,{type:'setOrder'}),{type:'start'})
    for(const player of state.players){
      const ids=player.progress.missions.map(m=>m.id)
      expect(new Set(ids).size).toBe(3)
      expect(ids.some(id=>missions.find(m=>m.id===id)?.difficulty==='easy')).toBe(true)
      if(player.roleId!=='R10') expect(ids).not.toContain('M21')
    }
  }
})

it.each(missions)('T31/T32 $id 分配基线、满足后只发一次',mission=>{
  const state=setup()
  const player=state.players[0]
  player.roleId=mission.id==='M21'?'R10':'R09'
  const progress=player.progress
  const slot={id:mission.id,baseline:mission.kind==='holding' || mission.kind==='sequence'?0:17,low:false}
  progress.missions=[slot]
  expect(missionValue(state,0,slot)).toBeLessThan(mission.threshold)
  if(mission.kind==='holding'){
    player.cash=1000000
    for(const tile of assetTiles) {
      const asset=state.assets[tile.assetId]
      asset.ownerId=0
      if(tile.type==='course') asset.grade=4
    }
  }else if(mission.kind==='sequence'){
    player.cash=100000
    expect(missionValue(state,0,slot)).toBe(0)
    commit(state,[{type:'payment',from:0,to:null,amount:1,reason:'tax',fromCash:4999}])
  }else{
    const counts=progress.stat.counts
    counts[mission.metric as keyof typeof counts]=slot.baseline+mission.threshold
  }
  commit(state)
  expect(progress.completed).toContain(mission.id)
  const rewards=()=>state.missionHistory.filter(m=>m.actor===0 && m.id===mission.id)
  expect(rewards()).toHaveLength(1)
  expect(rewards()[0].amount).toBe(balance.missionRewards[mission.id as keyof typeof balance.missionRewards])
  commit(state)
  expect(rewards()).toHaveLength(1)
  expect(progress.completed.length).toBeLessThanOrEqual(24)
})

it('T32 任务奖励可在紧急筹资状态到账，退学后不发奖',()=>{
  const state=setup()
  const player=state.players[0]
  player.cash=8000
  player.progress.missions=[{id:'M13',baseline:0,low:false}]
  state.phase='DEBT_RESOLUTION'
  state.pendingDebts=[{from:0,to:null,amount:10000,reason:'tax'}]
  commit(state,[{type:'payment',from:1,to:0,amount:10000,reason:'course'}])
  expect(player.cash).toBe(11000)
  const afterwards=setup()
  afterwards.players[0].cash=0
  afterwards.phase='DEBT_RESOLUTION'
  afterwards.pendingDebts=[{from:0,to:null,amount:10000,reason:'tax'}]
  const eliminated=apply(afterwards,{type:'bankrupt'})
  expect(eliminated.players[0].progress.missions).toEqual([])
  expect(createReport(eliminated,100,1)).toMatchObject({outcome:'loss',rank:null,winner:null})
})

it('T35 所有20项成就根据同局或跨局条件解锁',()=>{
  const initial=won()
  const stats=initial.statistics
  Object.assign(stats,{cashPeak:1000000,reportSuccess:1,revenge:true})
  stats.counts.courseAcquired=1
  stats.counts.attackImmunity=5
  const honors=inGameAchievements({ownedCourses:15,activeColorGroups:3,activeMTR:4,activeUtilities:2,
    coursesAtLeastB:5,aPlusCourses:5,coreCourses:5,course7005APlus:1,cash:1000000},stats)
  const games=Array.from({length:50},(_,i)=>({...initial,gameId:'game'+i,role:roles[i%11].id,honors:[...initial.honors,...honors]}))
  expect(summarize(games).honors.map(a=>a.id)).toEqual(achievements.map(a=>a.id))
  expect(summarize([initial]).honors.some(a=>a.id==='P18')).toBe(false)
})

it('T34/T35 正式结算交易去重、补录排名、退出不入档、数据库清除',async()=>{
  await clearCareer()
  const report=won()
  const early:Report={...report,rank:null,winner:null,outcome:'loss'}
  await Promise.all([saveReport(early),saveReport(early)])
  await saveReport({...early,rank:2,winner:'P1'})
  expect(await readCareer()).toHaveLength(1)
  expect((await readCareer())[0]).toMatchObject({rank:2,winner:'P1',outcome:'loss'})
  expect(createReport(apply(setup(),{type:'abandon',confirmed:true}),0,0)).toBeNull()
  expect(createReport(dispatch(setup(),{actorId:0,version:2,phase:'PRE_ROLL',commandId:'retire',payload:{type:'retire',confirmed:true}}),0,0)).toBeNull()
  await clearCareer()
  expect(await readCareer()).toEqual([])
})
