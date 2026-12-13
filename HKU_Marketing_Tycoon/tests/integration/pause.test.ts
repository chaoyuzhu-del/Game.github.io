import { expect, it } from 'vitest'
import { aiView } from '../../src/ai/view'
import { createGame, decisionActor, dispatch } from '../../src/engine/game'
import type { Action, GameState, Phase } from '../../src/engine/types'

function apply(state:GameState,payload:Action,time:number,actorId=decisionActor(state)){
  return dispatch(state,{actorId,phase:state.phase,version:state.version,commandId:String(state.version),payload,time})
}
function play(seed=7331){
  const state=createGame([{name:'P0',difficulty:null},{name:'P1',difficulty:'normal'}],seed,'pause')
  return apply(apply(state,{type:'setOrder'},120,0),{type:'start'},400,0)
}

it.each(['PRE_ROLL','ROLLING_DICE','RESOLVING_EVENT','DEBT_RESOLUTION','TRADING'] as Phase[])('T36 暂停保持 %s 的快照并拒绝迟到指令',phase=>{
  const state=play()
  state.phase=phase
  if(phase==='DEBT_RESOLUTION')state.pendingDebts=[{from:0,to:null,amount:5000,reason:'tax'}]
  if(phase==='TRADING')state.trade={buyer:0,seller:1,assetIds:['MTR01'],amount:20000,responder:1,replies:0,resume:'PRE_ROLL'}
  const paused=apply(state,{type:'pause'},600,0)
  expect(paused.phase).toBe('PAUSED')
  expect(paused.activeTime).toBe(200)
  expect(paused.clock).toBeNull()
  expect(apply(paused,{type:'roll'},10000)).toBe(paused)
  expect(apply(paused,{type:'acceptTrade'},10000,1)).toBe(paused)
  expect(aiView(paused)).toBeNull()
  const restored=apply(paused,{type:'resume'},9600,0)
  expect(restored.phase).toBe(phase)
  expect(restored.activeTime).toBe(200)
  expect(restored.pendingDebts).toEqual(state.pendingDebts)
  expect(restored.trade).toEqual(state.trade)
  expect(restored.players).toEqual(state.players)
  expect(restored.random).toEqual(state.random)
  expect(restored.continuationStack).toEqual(state.continuationStack)
})

it('T36 暂停前后规则等价，活动计时排除暂停',()=>{
  const state=play()
  const target=decisionActor(state)
  const then=apply(state,{type:'roll'},700,target)
  const paused=apply(state,{type:'pause'},600,0)
  const resume=apply(paused,{type:'resume'},9600,0)
  const afterwards=apply(resume,{type:'roll'},9700,target)
  expect(afterwards.activeTime).toBe(then.activeTime)
  expect(afterwards.lastCommit).toEqual(then.lastCommit)
  expect(afterwards.players).toEqual(then.players)
  expect(afterwards.random).toEqual(then.random)
})
