import { achievements, rules } from '../data/config'
import { knownRanks, netAssets } from '../engine/game'
import type { Statistics } from '../engine/progress'
import type { Difficulty, GameState } from '../engine/types'

export interface Report {
  gameId:string
  name:string
  role:string
  opponents:Difficulty[]
  outcome:'win'|'loss'|'draw'
  winner:string|null
  rank:number|null
  round:number
  duration:number
  date:number
  cash:number
  net:number
  before:{cash:number;net:number}|null
  assets:{id:string;grade:string;mortgaged:boolean}[]
  statistics:Statistics
  missions:string[]
  honors:string[]
  curve:{round:number;net:number}[]
}

export function createReport(state:GameState, duration:number, date:number):Report|null {
  const human=state.players[0]
  const final=state.phase==='GAME_OVER'
  if(state.abandoned || human.elimination?.voluntary || !final && !human.elimination) return null
  const opponents=state.players.slice(1).map(player=>player.difficulty!)
  const win=final && state.winner===0
  const draw=final && state.winner===null &&
    state.players.every(p=>p.elimination?.sequence===human.elimination?.sequence)
  const stat=human.progress.stat
  const honors=new Set(human.progress.temporaryAchievements)
  honors.add('P01')
  if(win) {
    honors.add('P03')
    if(stat.lowCash) honors.add('P15')
    if(state.players.length===6) honors.add('P16')
    if(opponents.every(difficulty=>difficulty==='hard')) honors.add('P17')
    if(stat.warningEntries===0) honors.add('P20')
  }
  return {
    gameId:state.gameId,name:human.name,role:human.roleId,opponents,
    outcome:win?'win':draw?'draw':'loss',winner:final && state.winner!==null?state.players[state.winner].name:null,
    rank:knownRanks(state)[0]??null,round:human.elimination?.round??state.round,duration,date,
    cash:human.cash,net:netAssets(state,0),before:human.elimination?{cash:human.elimination.cash,net:human.elimination.netAssets}:null,
    assets:human.elimination?.assets ?? Object.values(state.assets).filter(a=>a.ownerId===0).map(a=>({id:a.id,grade:rules.grades[a.grade],mortgaged:!!a.mortgagePrincipal})),
    statistics:structuredClone(stat),missions:[...human.progress.completed],honors:[...honors],curve:[...human.progress.curve],
  }
}

export function summarize(reports:Report[]) {
  const wins=reports.filter(report=>report.outcome==='win')
  const honors=new Set(reports.flatMap(report=>report.honors))
  const immune=reports.reduce((sum,report)=>sum+report.statistics.counts.attackImmunity,0)
  if(immune>=5) honors.add('P14')
  if(new Set(wins.map(report=>report.role)).size===11) honors.add('P18')
  if(wins.length>=50) honors.add('P19')
  const byRole=Object.groupBy(reports,report=>report.role)
  const byDifficulty=Object.groupBy(reports,report=>new Set(report.opponents).size===1?report.opponents[0]:
    'mixed · '+[...report.opponents].sort().join(' / '))
  const winRate=(group:Report[])=>group.length?group.filter(item=>item.outcome==='win').length/group.length:0
  return {
    played:reports.length,wins:wins.length,draws:reports.filter(report=>report.outcome==='draw').length,
    losses:reports.filter(report=>report.outcome==='loss').length,winRate:winRate(reports),
    honors:achievements.filter(item=>honors.has(item.id)),byRole,byDifficulty,
    peakCash:Math.max(0,...reports.map(r=>r.statistics.cashPeak)),peakNet:Math.max(0,...reports.map(r=>r.statistics.netPeak)),
    peakAPlus:Math.max(0,...reports.map(r=>r.statistics.aPlusPeak)),
    longest:Math.max(0,...reports.map(r=>r.duration)),shortest:reports.length?Math.min(...reports.map(r=>r.duration)):0,
    totalTime:reports.reduce((sum,r)=>sum+r.duration,0),income:reports.reduce((sum,r)=>sum+r.statistics.counts.rentReceived,0),
    successfulAttacks:reports.reduce((sum,r)=>sum+r.statistics.counts.attackSuccess,0),immune,
    trades:reports.reduce((sum,r)=>sum+r.statistics.counts.tradesCompleted,0),
    warnings:reports.reduce((sum,r)=>sum+r.statistics.warningEntries,0),missions:reports.reduce((sum,r)=>sum+r.missions.length,0),
  }
}

function connect():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB) return reject(new Error('IndexedDB unavailable'))
    const request=indexedDB.open('hku-marketing-tycoon-career',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('reports',{keyPath:'gameId'})
    request.onsuccess=()=>resolve(request.result)
    request.onblocked=()=>reject(new Error('IndexedDB upgrade is blocked'))
    request.onerror=()=>reject(request.error)
  })
}

async function transaction<T>(mode:IDBTransactionMode, work:(store:IDBObjectStore, set:(result:T)=>void)=>void) {
  const db=await connect()
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction('reports',mode)
      let value:T
      tx.oncomplete=()=>resolve(value)
      tx.onabort=()=>reject(tx.error ?? new Error('IndexedDB transaction aborted'))
      tx.onerror=()=>reject(tx.error ?? new Error('IndexedDB transaction failed'))
      work(tx.objectStore('reports'),result=>{value=result})
    })
  } finally {
    db.close()
  }
}

export function saveReport(report:Report):Promise<void> {
  return transaction('readwrite',(store,set)=>{
    const request=store.get(report.gameId)
    request.onsuccess=()=>{
      const previous=request.result as Report|undefined
      if(!previous) store.add(report)
      else if(previous.rank===null && report.rank!==null) store.put({...previous,rank:report.rank,winner:report.winner})
      set(undefined)
    }
  })
}

export function readCareer():Promise<Report[]> {
  return transaction('readonly',(store,set)=>{
    const request=store.getAll()
    request.onsuccess=()=>set((request.result as Report[]).sort((a,b)=>b.date-a.date))
  })
}

export function clearCareer():Promise<void> {
  return transaction('readwrite',(store,set)=>{store.clear();set(undefined)})
}
