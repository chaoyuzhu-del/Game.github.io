import { balance, roles } from '../data/config'
import type { Action, TradeTerms } from '../engine/types'
import type { AiView, AssetView } from './view'
import { random, streams } from '../engine/random'

const chance = [1,2,3,4,5,6,5,4,3,2,1].map(n=>n/36)
const attackValue = {A:0.72,B:0.75,C:0.5,D:0.4,E:0.35,F:0.68,G:0.36,H:0.32}

export function aiRandom(seed: number) {
  const state=streams(seed ^ 0x284af52c)
  return ()=>random(state,'attack')
}

function expectedRisk(view: AiView, steps: number) {
  const fees = new Map(view.assets.filter(a=>a.owner!==null && a.owner!==view.actor).map(a=>[a.index,a.fee]))
  let distribution = new Map([[view.position,1]])
  let risk = 0
  for (let turn=0;turn<steps;turn++) {
    const next=new Map<number,number>()
    for (const [start,probability] of distribution) {
      for (const [index,weight] of chance.entries()) {
        const raw=index+2
        const distance=view.world?.id==='W05' && view.world.rounds>turn ? Math.ceil(raw/2) : raw
        const tile=(start+distance)%view.boardSize
        const cashCost=fees.get(tile) ?? (tile===4 ? 20000 : tile===38 ? 10000 : 0)
        risk+=probability * weight * cashCost / (turn+1)
        const end=tile===30 ? 10 : tile
        next.set(end,(next.get(end)??0)+probability*weight)
      }
    }
    distribution=next
  }
  return risk
}

function reserve(view: AiView) {
  const occupancy=view.assets.filter(a=>a.owner!==null).length/view.assets.length
  const stage=occupancy<0.4?'early':occupancy<0.8?'middle':'late'
  const factors=balance.ai.riskRoleReserveFactors
  const factor=view.role==='R09'?factors.R09:view.role==='R04'?factors.R04:1
  const steps=view.difficulty==='hard'?balance.ai.lookaheadHardMax:view.difficulty==='normal'?balance.ai.lookaheadNormal:0
  return balance.ai.baseReserveByStage[stage][view.difficulty]*factor+expectedRisk(view,steps)
}

function completes(view: AiView, asset: AssetView, buyer: number, packet: string[] = []) {
  return asset.group && asset.id!=='MSMK7005' && view.assets.filter(a=>a.group===asset.group)
    .every(a=>a.id===asset.id || (a.owner===buyer && !a.mortgage) || packet.includes(a.id))
}

function valuation(view: AiView, asset: AssetView, buyer: number, packet: string[] = []) {
  if(view.difficulty==='easy') return asset.listed*1.05
  const factors=balance.ai.tradeIllustrativeFactors
  const special=asset.kind==='mtr'?0.08*view.assets.filter(a=>a.kind==='mtr' && a.owner===buyer && !a.mortgage).length:0
  const premium=(asset.complete?factors.ownGroupLoss:0)+(completes(view,asset,buyer,packet)?factors.buyerGroupGain:0)+special
  const visitor=view.players.reduce((sum,p)=>sum+Number(((asset.index-p.position+40)%40)>=2 && ((asset.index-p.position+40)%40)<=12),0)
  const position=view.difficulty==='hard'?1+0.05*visitor:1
  return (asset.listed+asset.fee*0.33)*(1+premium)*position
}

function valueOf(view: AiView, terms: TradeTerms) {
  return terms.assetIds.reduce((value,id)=>value+valuation(view,view.assets.find(a=>a.id===id)!,terms.buyer,terms.assetIds),0)
}

function reply(view: AiView, cushion: number): Action {
  const terms=view.trade!
  const buying=terms.buyer===view.actor
  const liquid=terms.resume==='DEBT_RESOLUTION' && !buying ? 1+balance.ai.tradeIllustrativeFactors.urgentLiquidity : 1
  const price=valueOf(view,terms)*liquid
  const favorable=buying ? terms.amount<=price && (view.cash-terms.amount>=cushion*0.48 || terms.amount<price*0.8) : terms.amount>=price
  if(favorable && view.actions.includes('acceptTrade')) return {type:'acceptTrade'}
  const ratio=buying ? price/terms.amount : terms.amount/price
  if(ratio>=balance.ai.counterOfferFloorRatio && view.actions.includes('counterTrade')) {
    const counter=Math.round(buying?Math.min(view.cash,price):price)
    if(counter>0 && counter!==terms.amount) return {type:'counterTrade',terms:{...terms,amount:counter}}
  }
  return {type:'rejectTrade'}
}

function attackScore(view: AiView, attack: Extract<Action,{type:'attack'}>, cushion: number) {
  const victim=view.players.find(p=>p.id===attack.target)!
  const config=balance.attacks[attack.id]
  const weights=balance.ai.attackWeights
  const chance=config.successRate*(victim.role==='R10'?1-balance.roles.R10.chance:1)
  const threat=victim.net/Math.max(...view.players.map(p=>p.net),1)
  const damage=attack.id==='B' ? Math.min(1,(view.assets.find(a=>a.id===attack.assetId)?.fee??0)/40000+0.15) : attackValue[attack.id]
  const pressure=attack.id==='F'?Math.max(0,1-victim.cash/balance.attacks.F.amount):0
  return threat*weights.threat+damage*weights.impact+chance*weights.chance+pressure*weights.debtPressure+
    Number(view.revenge.includes(victim.id))*weights.revenge-
    (attack.free?0:config.cost/Math.max(view.cash-cushion,5000))*weights.cost
}

export function decide(view: AiView, sample: ()=>number): {action:Action; reason:string} | null {
  const allowed=(type:Action['type'])=>view.actions.includes(type)
  const choose=(action:Action,reason:string)=>({action,reason})
  const cushion=reserve(view)
  const personality=roles.find(role=>role.id===view.role)!.aiWeights
  const chooseNearBest=<T,>(options:T[],score:(value:T)=>number)=>{
    const rated=options.map(value=>({value,score:score(value)})).sort((a,b)=>b.score-a.score)
    if(!rated.length) return null
    const near=rated.filter(candidate=>rated[0].score-candidate.score<=Math.max(0.025,Math.abs(rated[0].score)*0.04))
    return near[Math.floor(sample()*near.length)] ?? rated[0]
  }
  if(view.trade) return choose(reply(view,cushion),'valuation')
  if(view.eventChoice?.type==='course') {
    const choice=chooseNearBest(view.assets.filter(a=>view.eventChoice?.type==='course' && view.eventChoice.ids.includes(a.id)),
      a=>Number(completes(view,a,view.actor))*2+a.listed/40000+(a.index<view.position?0.5:0))
    return choice ? choose({type:'chooseCourse',assetId:choice.value.id},'position') : null
  }
  if(view.eventChoice?.type==='inventory') {
    const weakest=[...view.freeAttacks].sort((a,b)=>attackValue[a]-attackValue[b])[0]
    return choose({type:'chooseInventory',replace:attackValue[view.eventChoice.attack]>attackValue[weakest]?weakest:null},'impact')
  }
  const own=view.assets.filter(asset=>asset.owner===view.actor)
  if(view.debt) {
    if(allowed('settleDebt')) return choose({type:'settleDebt'},'funded')
    const sale=chooseNearBest(view.proposals,terms=>terms.amount-(view.assets.find(a=>a.id===terms.assetIds[0])?.fee??0)*2)
    if(sale && sale.value.amount+view.cash>=view.debt.amount) return choose({type:'offerTrade',terms:sale.value},'emergency')
    const mortgage=chooseNearBest(own.filter(a=>!a.mortgage && !a.grade),a=>a.principal-a.fee*1.8)
    if(mortgage && allowed('mortgage')) return choose({type:'mortgage',assetId:mortgage.value.id},'liquidity')
    if(sale) return choose({type:'offerTrade',terms:sale.value},'emergency')
    const grade=chooseNearBest(own.filter(a=>a.grade>0),a=>a.refund-a.fee*0.3)
    if(grade && allowed('sellGrade')) return choose({type:'sellGrade',assetId:grade.value.id},'liquidity')
    if(allowed('bankrupt')) return choose({type:'bankrupt'},'insolvent')
  }
  if(view.decision) {
    const a=view.assets.find(asset=>asset.id===view.decision!.assetId)!
    const price=view.decision.price
    const purchase=view.decision.type==='purchase'
    const strategy=purchase?personality.investment:personality.upgrade
    const gain=purchase ? (a.kind==='course'?a.listed*0.17:a.fee) :
      a.listed * (Object.values(balance.courseRentMultipliers)[a.grade+1]-Object.values(balance.courseRentMultipliers)[a.grade]) * (a.complete?1.25:1)
    const synergy=completes(view,a,view.actor)?0.24:0
    const task=view.difficulty==='easy' ? 0 : purchase && a.kind==='course' && view.missions.includes('M01')
      ? balance.missionRewards.M01 : !purchase && view.missions.includes('M07') ? balance.missionRewards.M07 : 0
    const preferred=(view.role==='R07' && a.kind==='mtr') || (view.role==='R11' && a.kind!=='course') ||
      (view.role==='R06' && a.kind==='course') ? 0.22 : 0
    const defaultValue=purchase ? 0.52 : 0.36
    const stress=Math.max(0,(cushion-(view.cash-price))/Math.max(cushion,1))
    const score=defaultValue+(gain+task)/Math.max(price,1)*0.36+synergy+preferred+(strategy-65)/220-stress*0.72
    if(allowed(purchase?'buy':'upgrade') && (price===0 || score>0.42+(sample()-0.5)*0.07)) {
      return choose({type:purchase?'buy':'upgrade'},synergy?'group':'returns')
    }
    return choose({type:'decline'},'risk')
  }
  if(allowed('usePass')) return choose({type:'usePass'},'pass')
  if(allowed('tryDoubles')) {
    if(allowed('payWarning') && (view.failures===2 || view.cash>cushion*1.25)) return choose({type:'payWarning'},'income')
    return choose({type:'tryDoubles'},'liquidity')
  }
  if(allowed('attack')) {
    const opportunity=chooseNearBest(view.attacks,a=>attackScore(view,a,cushion))
    if(opportunity && opportunity.score>0.57+(60-personality.attack)/400+(opportunity.value.free?0:0.06)) {
      return choose(opportunity.value,'threat')
    }
  }
  if(allowed('offerTrade')) {
    const attractive=chooseNearBest(view.proposals.filter(terms=>{
      if(terms.buyer!==view.actor || view.cash-terms.amount<=cushion*0.8)return false
      const asset=view.assets.find(a=>a.id===terms.assetIds[0])!
      return completes(view,asset,view.actor) || asset.kind==='mtr' && own.filter(a=>a.kind==='mtr' && !a.mortgage).length>=2
    }),
      terms=>(valueOf(view,terms)-terms.amount)/terms.amount)
    if(attractive && attractive.score>0.16+(75-personality.trade)/300) {
      return choose({type:'offerTrade',terms:attractive.value},'group')
    }
  }
  if(allowed('redeem')) {
    const redemption=chooseNearBest(own.filter(a=>a.mortgage && view.cash-a.redemption>cushion*1.1),
      a=>a.listed-a.redemption)
    if(redemption) return choose({type:'redeem',assetId:redemption.value.id},'income')
  }
  if(allowed('roll')) return choose({type:'roll'},'move')
  if(allowed('endTurn')) return choose({type:'endTurn'},'done')
  return null
}
