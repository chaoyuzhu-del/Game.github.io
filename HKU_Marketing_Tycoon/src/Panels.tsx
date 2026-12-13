import { useState } from 'react'
import { assetById, attacks, balance, board, cards, courses, missions, roles, rules, worldEvents } from './data/config'
import { courseFee, ownedAssets, refund } from './engine/economy'
import { missionTarget, missionValue } from './engine/progress'
import type { GameEvent, GameState } from './engine/types'
import { localAsset } from './audio/assets'
import { currency, effectDescription, useLocale } from './locale'
import manual from '../HKU_Marketing_Tycoon_Specification.md?raw'

type Panel='assets'|'missions'|'trade'|'events'|'log'|'attack'
export function Rulebook(){
  const {t,name}=useLocale()
  return <div className="rulebook">
    <h2>{t('《港大营销大富翁》完整规则','HKU Marketing Tycoon rules')}</h2>
    <p>{t('这是非官方校园主题学生创作。所有金额均为虚构游戏港币。','An unofficial student game. All HKD amounts are fictional.')}</p>
    <p>{t('开局 2–6 人，每人 HK$150,000。唯一存活者获胜。','Start with 2–6 players at HK$150,000 each. The last player remaining wins.')}</p>
    <h3>{t('固定棋盘及课程','Fixed board and courses')}</h3>
    <details><summary>{t('40 格棋盘','40 board spaces')}</summary>
      <ol start={0}>{board.map(tile=><li key={tile.index}>{tile.nameZh} / {tile.nameEn} {tile.assetId} {tile.purchasePrice?currency(tile.purchasePrice):''}</li>)}</ol>
    </details>
    <details><summary>{t('30 门课程','30-course catalog')}</summary>
      <ul>{courses.map(c=><li key={c.id}>{c.id} · {c.nameZh} / {c.nameEn} · {currency(c.purchasePrice)}</li>)}</ul>
    </details>
    <details><summary>{t('普通与全局事件','Cards and world events')}</summary>
      {[...cards,...worldEvents].map(x=><p key={x.id}><strong>{name(x)}</strong> · {effectDescription(x.id,'zh')} / {effectDescription(x.id,'en')}</p>)}
    </details>
    <details><summary>{t('角色、攻击和任务','Characters, attacks and missions')}</summary>
      {[...roles,...attacks,...missions].map(x=><p key={x.id}><strong>{name(x)}</strong> · {x.descriptionZh} / {x.descriptionEn}</p>)}
    </details>
    <details open><summary>{t('完整规则正文','Complete rulebook (Chinese)')}</summary><pre>{manual}</pre></details>
  </div>
}

export function EventPicture({id}:{id:string}){
  const {language,name}=useLocale()
  const item=[...cards,...worldEvents].find(i=>i.id===id)
  if(!item)return null
  return <figure className="event-picture">
    <img src={localAsset(item.illustrationKey)} alt=""/>
    <figcaption><strong>{name(item)}</strong><span>{effectDescription(id,language)}</span></figcaption>
  </figure>
}

export function LogLine({event,state}:{event:GameEvent;state:GameState}){
  const {t,name}=useLocale()
  const who=(id:number|null)=>id===null?t('银行','Bank'):state.players[id]?.name
  const asset=(id:string)=>name(assetById.get(id)!)
  switch(event.type){
    case 'order':
    case 'roll':return <>{who(event.actor)} · 🎲 {event.dice.join(' + ')}</>
    case 'turn':return <>{who(event.actor)} · {t('开始回合','Turn began')}</>
    case 'turnCompleted':return <>{who(event.actor)} · {t('完成回合','Turn completed')}</>
    case 'move':return <>{who(event.actor)} · {event.from} → {event.to}</>
    case 'payment':return <>{who(event.from)} → {who(event.to)} · {currency(event.amount)}</>
    case 'purchase':return <>{who(event.actor)} · {t('获得','Acquired')} {asset(event.assetId)}</>
    case 'upgraded':return <>{who(event.actor)} · {t('升级','Upgraded')} {asset(event.assetId)}</>
    case 'confined':return <>{who(event.actor)} · {t('进入警告室','Entered the warning room')}</>
    case 'released':return <>{who(event.actor)} · {t('离开警告室','Left the warning room')}</>
    case 'eliminated':return <>{who(event.actor)} · {t('退学','Eliminated')}</>
    case 'tradeSettled':return <>{who(event.seller)} → {who(event.buyer)} · {event.assetIds.map(asset).join(', ')}</>
    case 'card':
    case 'world':{
      const item=[...cards,...worldEvents].find(x=>x.id===event.id)!
      return <>{event.actor!==null?who(event.actor)+' · ':''}{name(item)}</>
    }
    case 'attack':return <>{who(event.actor)} → {event.target===null?'∅':who(event.target)} · {name(attacks.find(a=>a.id===event.id)!)} · {
      ({miss:t('失败','Miss'),immune:t('免疫','Immune'),success:t('成功','Success'),discard:t('丢弃','Discarded')})[event.outcome]}</>
    case 'result':return <>{event.winner===null?t('平局','Draw'):who(event.winner)+' · '+t('获胜','Won')}</>
  }
}

export function GamePanels({state,actor,panel}:{state:GameState;actor:number;panel:Panel}){
  const {t,name}=useLocale()
  const [sort,setSort]=useState('type')
  const [filter,setFilter]=useState('all')
  const [event,setEvent]=useState<string|null>(null)
  const player=state.players[actor]
  if(panel==='assets'){
    const assets=ownedAssets(state,actor).filter(a=>filter==='all' || assetById.get(a.id)?.type===filter)
    if(sort==='price')assets.sort((a,b)=>assetById.get(b.id)!.purchasePrice-assetById.get(a.id)!.purchasePrice)
    if(sort==='grade')assets.sort((a,b)=>b.grade-a.grade)
    return <>
      <select aria-label={t('资产类型','Asset type')} value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">{t('所有资产','All assets')}</option><option value="course">{t('课程','Courses')}</option>
        <option value="mtr">{t('站点','MTR')}</option><option value="utility">{t('设施','Utilities')}</option>
      </select>
      <select aria-label={t('资产排序','Sort assets')} value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="type">{t('棋盘顺序','Board order')}</option><option value="price">{t('原价','Price')}</option><option value="grade">{t('绩点','Grade')}</option>
      </select>
      {assets.map(asset=>{
        const tile=assetById.get(asset.id)!
        return <details key={asset.id}><summary>{name(tile)} · {tile.type==='course'?rules.grades[asset.grade]:currency(tile.purchasePrice)}</summary>
          <p>{tile.assetId} · {tile.group??tile.type} · {currency(tile.purchasePrice)}</p>
          {tile.type==='course' && <p>{t('档位收费基数','Grade fee basis')} {currency(Math.round(courseFee(state,asset)))}</p>}
          {asset.mortgagePrincipal>0 && <p>{t('本金 / 赎回','Principal / redemption')} {currency(asset.mortgagePrincipal)} / {currency(asset.redemptionDue)}</p>}
          {asset.upgradeLedger.map((level,index)=><p key={index}>{rules.grades[index+1]} · {t('成本','Cost')} {currency(level.paid)} · {t('退款','Refund')} {currency(refund(level))}</p>)}
        </details>
      })}
      {assets.length===0 && <p>{t('此筛选下无资产','No matching assets')}</p>}
    </>
  }
  if(panel==='missions') return <>
    {player.progress.missions.map(slot=>{
      const task=missions.find(m=>m.id===slot.id)!
      const target=missionTarget(slot.id)
      const value=Math.min(target,Math.max(0,missionValue(state,actor,slot)))
      return <div className="panel-row" key={slot.id}><strong>{name(task)}</strong><p>{t(task.descriptionZh,task.descriptionEn)}</p>
        <progress max={target} value={value} aria-label={name(task)}/><span>{value}/{target} · {currency(balance.missionRewards[slot.id as keyof typeof balance.missionRewards])}</span>
      </div>
    })}
    <h3>{t('已完成','Completed')}</h3>
    <ul>{player.progress.completed.map(id=><li key={id}>{name(missions.find(m=>m.id===id)!)}</li>)}</ul>
  </>
  if(panel==='trade')return <>
    <h3>{t('交易历史','Negotiation history')}</h3>
    {state.tradeHistory.slice().reverse().map((item,i)=><p className="panel-row" key={i}>
      {state.players[item.terms.seller].name} → {state.players[item.terms.buyer].name} · {currency(item.terms.amount)} · {
        ({propose:t('报价','Offer'),counter:t('还价','Counter'),acceptTrade:t('成交','Accepted'),rejectTrade:t('拒绝','Rejected')})[item.stage]}
    </p>)}
  </>
  if(panel==='events')return <>
    {state.world&&<p>{name(worldEvents.find(e=>e.id===state.world!.id)!)} · {state.world.lastRound-state.round+1} {t('轮','rounds')}</p>}
    {event&&<EventPicture id={event}/>}
    {state.eventHistory.filter(e=>e.type==='card'||e.type==='world').slice().reverse().map((item,i)=><button className="quiet" key={i}
      onClick={()=>setEvent(item.id)}>{name([...cards,...worldEvents].find(x=>x.id===item.id)!)}</button>)}
  </>
  if(panel==='attack')return <>
    <p>{t('库存','Inventory')} · {player.freeAttacks.map(id=>name(attacks.find(a=>a.id===id)!)).join(' / ')||'—'}</p>
    <p>{t('首次付费攻击','Paid attack unlock')} {rules.attack.paidUnlockOwnTurn} · {t('冷却','Cooldown')} {rules.attack.paidCooldownOwnTurns}</p>
    {attacks.map(item=><details key={item.id}><summary>{name(item)} · {currency(balance.attacks[item.id as keyof typeof balance.attacks].cost)}</summary>
      <p>{t(item.descriptionZh,item.descriptionEn)}</p></details>)}
  </>
  return <ol className="log-list">{state.last100Logs.slice().reverse().map((item,i)=><li key={i}><LogLine event={item} state={state}/></li>)}</ol>
}
