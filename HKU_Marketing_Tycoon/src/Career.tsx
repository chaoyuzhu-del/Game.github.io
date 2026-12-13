import { useEffect, useState } from 'react'
import { achievements, assetById, missions, roles } from './data/config'
import { clearCareer, readCareer, summarize } from './storage/career'
import type { Report } from './storage/career'
import { useLocale } from './locale'

const cash=(value:number)=>'HK$'+value.toLocaleString('en-HK')
const duration=(ms:number,unit:string)=>Math.round(ms/1000)+' '+unit
const results={win:['获胜','Win'],loss:['退学','Loss'],draw:['平局','Draw']} as const

export function ReportView({report}:{report:Report}) {
  const {t,name}=useLocale()
  const seconds=t('秒','seconds')
  const values=report.curve.map(point=>point.net)
  const min=Math.min(0,...values)
  const max=Math.max(1,...values)
  const stat=report.statistics
  return <article className="report">
    <h2>{report.name} · {t(results[report.outcome][0],results[report.outcome][1])}</h2>
    <p>{report.rank===null?t('名次待确定','Rank pending'):t('名次 ','Rank ')+report.rank} · {t('轮次','Round')} {report.round} · {duration(report.duration,seconds)}</p>
    {report.winner && <p>{t('对局获胜者','Match winner')} {report.winner}</p>}
    {report.before && <p>{t('退学前现金','Cash before elimination')} {cash(report.before.cash)} · {t('净资产','Net worth')} {cash(report.before.net)}</p>}
    <p>{t('结算后现金','Final cash')} {cash(report.cash)} · {t('净资产','Net worth')} {cash(report.net)}</p>
    <p>{t('累计资产收入','Asset income')} {cash(stat.counts.rentReceived)} · {t('收入','Received')} {cash(stat.cashReceived)} · {t('支出','Spent')} {cash(stat.cashPaid)}</p>
    <p>{t('交易','Trades')} {stat.counts.tradesCompleted} · {t('攻击成功','Successful attacks')} {stat.counts.attackSuccess} · {t('警告次数','Warning room entries')} {stat.warningEntries}</p>
    {report.curve.length > 0 && <figure>
      <figcaption>{t('各轮净资产','Net worth by round')} · {cash(min)} – {cash(max)}</figcaption>
      <svg viewBox="0 0 300 100" role="img" aria-label={t('每轮净资产变化曲线','Net worth over time')}>
        <path d="M5 4V95H296" stroke="currentColor" fill="none"/>
        <polyline fill="none" stroke="#0055b8" strokeWidth="2" points={values.map((v,i)=>
          (5+i/Math.max(1,values.length-1)*290)+','+(95-(v-min)/(max-min)*90)).join(' ')}/>
      </svg>
    </figure>}
    <p>{t('资产','Assets')} · {report.assets.map(asset=>[name(assetById.get(asset.id)!),asset.grade,asset.mortgaged?t('抵押','Mortgaged'):''].filter(Boolean).join(' ')).join(', ') || '—'}</p>
    <p>{t('完成任务','Completed missions')} · {report.missions.map(id=>name(missions.find(m=>m.id===id)!)).join(', ') || '—'}</p>
    <p>{t('成就','Achievements')} · {report.honors.map(id=>name(achievements.find(a=>a.id===id)!)).join(', ') || '—'}</p>
  </article>
}

export function Career({onClose}:{onClose:()=>void}) {
  const {t,name}=useLocale()
  const seconds=t('秒','seconds')
  const [reports,setReports]=useState<Report[]>([])
  const [selected,setSelected]=useState<string|null>(null)
  const [error,setError]=useState(false)
  useEffect(()=>{
    readCareer().then(setReports).catch(()=>setError(true))
  },[])
  const stats=summarize(reports)
  const report=reports.find(item=>item.gameId===selected)
  return <main className="career">
    <button onClick={onClose}>{t('返回主菜单','Back to menu')}</button>
    <h1>{t('我的港硕生涯','My career')}</h1>
    {error && <p role="alert">{t('无法访问本地生涯记录。','Career history is unavailable.')}</p>}
    <p>{stats.played} {t('局','games')} · {stats.wins} {t('胜','wins')} / {stats.losses} {t('负','losses')} / {stats.draws} {t('平','draws')} · {t('胜率','Win rate')} {(100*stats.winRate).toFixed(1)}%</p>
    <p>{t('最高现金','Peak cash')} {cash(stats.peakCash)} · {t('最高净资产','Peak net worth')} {cash(stats.peakNet)} · {t('最多 A+','Most A+ courses')} {stats.peakAPlus}</p>
    <p>{t('总时间','Total time')} {duration(stats.totalTime,seconds)} · {t('最长','Longest')} {duration(stats.longest,seconds)} · {t('最短','Shortest')} {duration(stats.shortest,seconds)}</p>
    <p>{t('资产收入','Asset income')} {cash(stats.income)} · {t('攻击成功','Successful attacks')} {stats.successfulAttacks} · {t('免疫','Immunities')} {stats.immune} · {t('交易','Trades')} {stats.trades} · {t('警告','Warnings')} {stats.warnings} · {t('任务','Missions')} {stats.missions}</p>
    <h2>{t('角色及难度战绩','Results by character and difficulty')}</h2>
    <ul>{[...Object.entries(stats.byRole),...Object.entries(stats.byDifficulty)].map(([key,items])=>{
      const count=items?.length??0
      const wins=items?.filter(r=>r.outcome==='win').length??0
      return <li key={key}>{roles.some(role=>role.id===key)?name(roles.find(role=>role.id===key)!):key} · {count} {t('局','games')} · {(100*wins/Math.max(count,1)).toFixed(1)}%</li>
    })}</ul>
    <h2>{t('永久成就','Permanent achievements')}</h2>
    <ul>{stats.honors.map(item=><li key={item.id}>{name(item)} · {t(item.descriptionZh,item.descriptionEn)}</li>)}</ul>
    <h2>{t('正式对局记录','Recorded games')}</h2>
    {reports.map(item=><button key={item.gameId} onClick={()=>setSelected(item.gameId)}>{new Date(item.date).toLocaleString()} · {t(results[item.outcome][0],results[item.outcome][1])}</button>)}
    {report && <ReportView report={report}/>}
    <p><button onClick={()=>{
      if(window.confirm(t('清空全部战绩与成就？','Clear all results and achievements?')) && window.confirm(t('再次确认清空？','Confirm permanent clearing?'))) {
        clearCareer().then(()=>{setSelected(null);setReports([])}).catch(()=>setError(true))
      }
    }}>{t('清空历史战绩及成就','Clear history and achievements')}</button></p>
  </main>
}
