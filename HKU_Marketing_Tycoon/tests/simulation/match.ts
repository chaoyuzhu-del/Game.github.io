import { parentPort, workerData } from 'node:worker_threads'
import { aiRandom, decide } from '../../src/ai/strategy'
import { aiView } from '../../src/ai/view'
import { rules } from '../../src/data/config'
import { createGame, decisionActor, dispatch } from '../../src/engine/game'
import type { Action, Difficulty, GameState } from '../../src/engine/types'

export interface Scenario {
  label:string
  seed:number
  difficulties:Difficulty[]
  extreme?:boolean
  roles?:string[]
}

function execute(state:GameState,payload:Action) {
  return dispatch(state,{actorId:decisionActor(state),phase:state.phase,version:state.version,
    commandId:String(state.version),payload})
}
function simulate(run:Scenario){
  let state=createGame(run.difficulties.map((difficulty,i)=>({name:'P'+i,difficulty:i===0?null:difficulty})),run.seed,'sim-'+run.seed)
  if(run.roles)state.players.forEach((p,i)=>{p.roleId=run.roles![i]})
  state=execute(execute(state,{type:'setOrder'}),{type:'start'})
  state.players[0].difficulty=run.difficulties[0]
  if(run.extreme)state.players.forEach((p,i)=>{p.cash=i===0?0:1})
  const sample=aiRandom(run.seed)
  let count=0
  let tradeAttempts=0
  let maxCash=state.players.reduce((sum,p)=>sum+p.cash,0)
  while(state.round<=rules.test.simulationRoundCap&&state.phase!=='GAME_OVER'){
    const view=aiView(state)
    const choice=view&&decide(view,sample)
    if(!choice)throw Error('AI stopped '+run.seed+' '+state.phase)
    const next=execute(state,choice.action)
    if(next===state)throw Error('Illegal AI action '+run.seed+' '+JSON.stringify(choice))
    if(next.players.some(p=>p.cash<0 || !Number.isSafeInteger(p.cash)))throw Error('Invalid cash '+run.seed)
    if(choice.action.type==='offerTrade')tradeAttempts++
    count++
    if(count>100000)throw Error('Action limit '+run.seed)
    if(next.round>state.round || next.phase==='GAME_OVER'){
      maxCash=Math.max(maxCash,...[next.players.reduce((sum,p)=>sum+p.cash,0)])
    }
    state=next
  }
  const result=state.phase==='GAME_OVER'?(state.winner===null?'draw':'win'):'timeout'
  const grades=Array.from({length:5},()=>0)
  for(const asset of Object.values(state.assets))if(asset.ownerId!==null&&asset.id.startsWith('MSMK'))grades[asset.grade]++
  const live=state.players.filter(p=>!p.elimination)
  const byPlayers=state.players.map(p=>{
    const s=p.progress.stat
    return {role:p.roleId,difficulty:p.difficulty,won:result==='win'&&p.id===state.winner,attacks:s.attacks,
      baseSuccess:s.baseSuccess,landed:s.counts.attackSuccess,immunities:s.counts.attackImmunity,
      rent:s.counts.rentReceived,courseRent:s.courseRent,investment:s.courseInvestment,
      trades:s.counts.tradesCompleted,peakCash:s.cashPeak}
  })
  const eliminates=state.players.flatMap(p=>p.elimination?[p.elimination.round]:[])
  return {label:run.label,seed:run.seed,result,rounds:Math.min(state.round,rules.test.simulationRoundCap),
    firstElimination:eliminates.length?Math.min(...eliminates):null,actions:count,grades,tradeAttempts,
    cash:live.reduce((sum,p)=>sum+p.cash,0),maxCash,players:byPlayers}
}

export type Match = ReturnType<typeof simulate>
const runs=workerData as Scenario[]
try {
  for(const scenario of runs)parentPort!.postMessage({match:simulate(scenario)})
} catch(error) {
  parentPort!.postMessage({error:error instanceof Error?error.stack:String(error)})
  process.exitCode=1
}
