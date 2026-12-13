import { assetById, balance, courses, missions, rules } from '../data/config'
import { completeGroup, ownedAssets } from './economy'
import { random } from './random'
import type { GameEvent, GameState } from './types'

type Metric = 'courseAcquired' | 'upgrade' | 'rentReceived' | 'tradesCompleted' | 'attackSuccess'
  | 'attackImmunity' | 'warningRelease' | 'goRewards' | 'ownTurnsAlive'
export type MissionSlot = {id:string; baseline:number; low:boolean}
export interface Statistics {
  counts: Record<Metric,number>
  cashReceived:number
  cashPaid:number
  cashPeak:number
  netPeak:number
  aPlusPeak:number
  warningEntries:number
  lowCash:boolean
  attacks:number
  baseSuccess:number
  courseInvestment:number
  courseRent:number
  reportSuccess:number
  revenge:boolean
  attackedBy:number[]
}
export interface Progress {
  missions:MissionSlot[]
  completed:string[]
  temporaryAchievements:string[]
  stat:Statistics
  curve:{round:number;net:number}[]
}

export const freshProgress = ():Progress => ({
  missions:[],completed:[],temporaryAchievements:[],curve:[],
  stat:{counts:{courseAcquired:0,upgrade:0,rentReceived:0,tradesCompleted:0,attackSuccess:0,
    attackImmunity:0,warningRelease:0,goRewards:0,ownTurnsAlive:0},
  cashReceived:0,cashPaid:0,cashPeak:rules.initialCash,netPeak:rules.initialCash,aPlusPeak:0,warningEntries:0,
  lowCash:false,attacks:0,baseSuccess:0,courseInvestment:0,courseRent:0,reportSuccess:0,revenge:false,attackedBy:[]},
})

const byMission = new Map(missions.map(mission=>[mission.id,mission]))
const core = new Set(courses.filter(course=>course.category==='core').map(course=>course.id))

export function holdings(state:GameState, actor:number) {
  const owned=ownedAssets(state,actor)
  const courses=owned.filter(a=>assetById.get(a.id)?.type==='course')
  const active=(kind:'mtr'|'utility')=>owned.filter(a=>!a.mortgagePrincipal && assetById.get(a.id)?.type===kind).length
  return {
    ownedCourses:courses.length,
    activeColorGroups:new Set(courses.filter(a=>completeGroup(state,a)).map(a=>assetById.get(a.id)?.group)).size,
    activeMTR:active('mtr'),activeUtilities:active('utility'),
    coursesAtLeastB:courses.filter(a=>a.grade>=2).length,
    aPlusCourses:courses.filter(a=>a.grade===4).length,
    coreCourses:courses.filter(a=>core.has(a.id)).length,
    course7005APlus:Number(courses.some(a=>a.id==='MSMK7005' && a.grade===4)),
    cash:state.players[actor].cash,
  }
}
type Holdings = ReturnType<typeof holdings>

export function missionValue(state:GameState, actor:number, slot:MissionSlot, current = holdings(state,actor)):number {
  const mission=byMission.get(slot.id)!
  if(mission.kind==='holding') return current[mission.metric as keyof Holdings]
  if(mission.kind==='sequence') return slot.low?current.cash:0
  return state.players[actor].progress.stat.counts[mission.metric as Metric]-slot.baseline
}
export const missionTarget = (id:string)=>byMission.get(id)!.threshold

function assign(state:GameState, actor:number, easy:boolean) {
  const player=state.players[actor]
  const {missions:active,completed,stat}=player.progress
  const candidates=missions.filter(mission=>!completed.includes(mission.id) && !active.some(slot=>slot.id===mission.id)
    && (!easy || mission.difficulty==='easy') && (mission.eligibleRoles==='all' || mission.eligibleRoles.includes(player.roleId)))
  if(!candidates.length) return
  const mission=candidates[Math.floor(random(state.random,'missions')*candidates.length)]
  active.push({id:mission.id,baseline:stat.counts[mission.metric as Metric]??0,low:false})
}

export function assignInitialMissions(state:GameState) {
  for(const player of state.players) {
    for(let slot=0;slot<rules.missions.initialSlots;slot++) assign(state,player.id,slot<rules.missions.minEasyAtInitialAssignment)
  }
}

function noteCash(state:GameState, actor:number, cash:number){
  const {missions:slots,stat}=state.players[actor].progress
  stat.cashPeak=Math.max(stat.cashPeak,cash)
  if(cash<5000) {
    stat.lowCash=true
    for(const slot of slots) if(slot.id==='M18') slot.low=true
  }
}

function consume(state:GameState,event:GameEvent){
  switch(event.type) {
    case 'payment':
      if(event.from!==null) {
        const stat=state.players[event.from].progress.stat
        stat.cashPaid+=event.amount
        if(event.reason==='purchase' || event.reason==='upgrade') stat.courseInvestment+=event.amount
        if(event.fromCash!==undefined) noteCash(state,event.from,event.fromCash)
      }
      if(event.to!==null) {
        const stat=state.players[event.to].progress.stat
        stat.cashReceived+=event.amount
        if(['course','mtr','utility'].includes(event.reason)) stat.counts.rentReceived+=event.amount
        if(event.reason==='course') stat.courseRent+=event.amount
        if(event.reason==='go') stat.counts.goRewards++
        if(event.toCash!==undefined) noteCash(state,event.to,event.toCash)
      }
      break
    case 'purchase':
      if(assetById.get(event.assetId)?.type==='course') state.players[event.actor].progress.stat.counts.courseAcquired++
      break
    case 'upgraded': state.players[event.actor].progress.stat.counts.upgrade++; break
    case 'tradeSettled':
      state.players[event.buyer].progress.stat.counts.tradesCompleted++
      state.players[event.seller].progress.stat.counts.tradesCompleted++
      state.players[event.buyer].progress.stat.counts.courseAcquired+=event.assetIds.filter(id=>assetById.get(id)?.type==='course').length
      break
    case 'confined': state.players[event.actor].progress.stat.warningEntries++; break
    case 'released': state.players[event.actor].progress.stat.counts.warningRelease++; break
    case 'turnCompleted': state.players[event.actor].progress.stat.counts.ownTurnsAlive++; break
    case 'attack': {
      const attacker=state.players[event.actor!].progress.stat
      if(event.outcome!=='discard') attacker.attacks++
      if(event.outcome==='success' || event.outcome==='immune') attacker.baseSuccess++
      if(event.outcome==='success' && event.target!==null) {
        attacker.counts.attackSuccess++
        attacker.revenge ||= attacker.attackedBy.includes(event.target)
        if(event.id==='A') attacker.reportSuccess++
        const victim=state.players[event.target].progress.stat
        if(!victim.attackedBy.includes(event.actor!)) victim.attackedBy.push(event.actor!)
      }
      if(event.outcome==='immune' && event.target!==null) state.players[event.target].progress.stat.counts.attackImmunity++
      break
    }
  }
}

export function inGameAchievements(current:Holdings, stats:Statistics):string[] {
  const conditions:Record<string,boolean> = {
    P02:stats.counts.courseAcquired>0,P04:current.aPlusCourses>0,P05:current.aPlusCourses>=5,
    P06:current.coreCourses===5,P07:current.course7005APlus===1,P08:current.ownedCourses>=15,
    P09:current.activeMTR===4,P10:stats.cashPeak>=1000000,P11:current.activeColorGroups>=3,
    P12:stats.reportSuccess>0,P13:stats.revenge,
  }
  return Object.keys(conditions).filter(id=>conditions[id])
}

export function commitProgress(state:GameState, events:GameEvent[], net:(actor:number)=>number,
  grant:(actor:number,amount:number,id:string)=>GameEvent, roundBefore:number) {
  for(const event of events) consume(state,event)
  if(state.abandoned) return
  for(const player of state.players) {
    const progress=player.progress
    const current=holdings(state,player.id)
    if(!player.elimination) {
      for(let remaining=missions.length;remaining>0;remaining--) {
        const index=progress.missions.findIndex(slot=>missionValue(state,player.id,slot,current)>=missionTarget(slot.id))
        if(index<0) break
        const [slot]=progress.missions.splice(index,1)
        progress.completed.push(slot.id)
        consume(state,grant(player.id,balance.missionRewards[slot.id as keyof typeof balance.missionRewards],slot.id))
        current.cash=player.cash
        assign(state,player.id,false)
      }
      progress.stat.cashPeak=Math.max(progress.stat.cashPeak,player.cash)
      progress.stat.netPeak=Math.max(progress.stat.netPeak,net(player.id))
      progress.stat.aPlusPeak=Math.max(progress.stat.aPlusPeak,current.aPlusCourses)
      progress.temporaryAchievements=Array.from(new Set([...progress.temporaryAchievements,...inGameAchievements(current,progress.stat)]))
    }
    const newlyEliminated=events.some(e=>e.type==='eliminated' && e.actor===player.id)
    if(newlyEliminated || !player.elimination && (state.round!==roundBefore || state.phase==='GAME_OVER')) {
      progress.curve.push({round:state.round!==roundBefore?roundBefore:state.round,net:newlyEliminated ? player.elimination?.netAssets ?? 0 : net(player.id)})
    }
  }
}
