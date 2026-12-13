import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { assetById, attacks, balance, roles, rules, worldEvents } from './data/config'
import { createGame, decisionActor, dispatch, legalActions, netAssets, turnActor } from './engine/game'
import { completeGroup, courseFee, mortgagePrincipal, ownedAssets, refund } from './engine/economy'
import { attackTargets, canAttack, purchasePrice, upgradeCost } from './engine/effects'
import type { AttackId } from './engine/effects'
import type { Action, Difficulty, GameState } from './engine/types'
import { aiRandom, decide } from './ai/strategy'
import { aiView } from './ai/view'
import { Career, ReportView } from './Career'
import { createReport, saveReport } from './storage/career'
import { Board, colors } from './Board'
import { EventPicture, GamePanels, Rulebook } from './Panels'
import { Locale, effectDescription, useLocale } from './locale'
import type { Tile } from './data/config'
import { TurnEffects } from './TurnEffects'
import { Settings } from './Settings'
import { getPreferences, storePreferences } from './storage/preferences'
import type { Preferences } from './storage/preferences'
import { localAsset, preloadAssets } from './audio/assets'
import { musicState, pauseSounds, playSounds, resumeSounds, stopAudio } from './audio/playback'
import './style.css'

const labels: Record<Action['type'], string> = {
  pause:'暂停', resume:'继续游戏', attack:'攻击', chooseCourse:'选择课程', chooseInventory:'处理机会库存',
  setOrder: '掷骰决定顺序', start: '开始第一轮', roll: '掷骰', buy: '购买', decline: '放弃购买',
  endTurn: '结束回合', payWarning: '缴费 HK$5,000', usePass: '使用通行证',
  upgrade:'刷绩点', settleDebt:'全额偿还', acceptTrade:'接受报价', rejectTrade:'拒绝报价',
  sellGrade:'出售绩点', mortgage:'抵押', redeem:'赎回', offerTrade:'提出交易', counterTrade:'还价',
  tryDoubles: '尝试掷对子', bankrupt: '无法偿还，退学', retire: '主动退学', abandon: '放弃本局',
}
const english: Record<Action['type'],string> = {
  pause:'Pause', resume:'Resume game', attack:'Attack',chooseCourse:'Choose course',chooseInventory:'Manage inventory',
  setOrder:'Roll for order',start:'Begin round one',roll:'Roll dice',buy:'Buy',decline:'Decline',
  endTurn:'End turn',payWarning:'Pay HK$5,000',usePass:'Use pass',upgrade:'Upgrade',
  settleDebt:'Pay in full',acceptTrade:'Accept offer',rejectTrade:'Reject offer',sellGrade:'Sell grade',
  mortgage:'Mortgage',redeem:'Redeem',offerTrade:'Make offer',counterTrade:'Counter',tryDoubles:'Try doubles',
  bankrupt:'Declare insolvency',retire:'Retire',abandon:'Abandon game',
}
const cash = (amount: number) => 'HK$' + amount.toLocaleString('en-HK')
function TradeForm({game, actor, submit}: {game: GameState; actor: number; submit: (action: Action, actor: number) => void}) {
  const {t,name}=useLocale()
  const partners = game.players.filter(p => p.id !== actor && !p.elimination &&
    (game.phase === 'DEBT_RESOLUTION' ? !game.emergencyPartners.includes(p.id) : !p.warning.confined))
  const [partner, setPartner] = useState(partners[0]?.id ?? -1)
  const [buy, setBuy] = useState(false)
  const buyer = game.trade?.buyer ?? (buy ? actor : partner)
  const seller = game.trade?.seller ?? (buy ? partner : actor)
  const options = ownedAssets(game, seller).filter(item => !item.grade && !item.mortgagePrincipal)
  return <form key={game.trade?.replies ?? 0} onSubmit={event => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const amount = Number(fields.get('price'))
    const assetIds = fields.getAll('assets').map(String)
    if (window.confirm(t('确认报价','Confirm offer') + ' ' + cash(amount) + '?')) {
      submit({type: game.trade ? 'counterTrade' : 'offerTrade', terms: {buyer, seller, amount, assetIds}}, actor)
    }
  }}>
    <h3>{game.trade ? t('还价','Counteroffer') : t('发起交易','Make an offer')}</h3>
    {!game.trade && <>
      <label>{t('对手','Opponent')} <select value={partner} onChange={e => setPartner(Number(e.target.value))}>
        {partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      {game.phase !== 'DEBT_RESOLUTION' && <label><input type="checkbox" checked={buy} onChange={e => setBuy(e.target.checked)}/>{t('收购','Buy assets')}</label>}
    </>}
    <p><label>{t('资产','Assets')} <select key={seller} name="assets" multiple required defaultValue={game.trade?.assetIds}>
      {options.map(item => <option key={item.id} value={item.id}>{name(assetById.get(item.id)!)}</option>)}
    </select></label></p>
    <p><label>{t('价格','Amount')} <input type="number" name="price" min="1" step="1" required defaultValue={game.trade?.amount}/></label></p>
    <button disabled={!options.length || buyer < 0 || seller < 0}>{game.trade ? t('提交还价','Send counteroffer') : t('提交报价','Send offer')}</button>
  </form>
}

function AttackForm({game, actor, submit}: {game: GameState; actor: number; submit: (action: Action, actor: number) => void}) {
  const {t,language,name}=useLocale()
  const [id, setId] = useState<AttackId>('A')
  const [free, setFree] = useState(false)
  const options = attackTargets(game,actor,id)
  const [targetId,setTargetId]=useState<number|null>(null)
  const activeTarget=options.some(p=>p.id===targetId)?targetId:options[0]?.id ?? null
  const eligible = canAttack(game,actor,id,free)
  const info = attacks.find(attack => attack.id === id)!
  return <form key={id + String(free)} onSubmit={event => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const selected = fields.get('target')
    const target = selected === null ? null : Number(selected)
    if (window.confirm(name(info) + '?') && (target !== null || window.confirm(t('没有合法目标，仍消耗机会？','No eligible target. Discard this opportunity?')))) {
      submit({type:'attack',id,free,target,confirmedDiscard:target === null,assetId:String(fields.get('course') ?? '')},actor)
    }
  }}>
    <h3>{t('攻击','Attack')}</h3>
    <select value={id} aria-label={t('攻击类型','Attack type')} onChange={e=>setId(e.target.value as AttackId)}>
      {attacks.map(a=><option value={a.id} key={a.id}>{name(a)}</option>)}
    </select>
    <label><input type="checkbox" checked={free} onChange={e=>setFree(e.target.checked)}/>{t('免费机会','Use free opportunity')}</label>
    <p>{effectDescription(id,language)} · {cash(free ? 0 : balance.attacks[id].cost)} · {balance.attacks[id].successRate * 100}%</p>
    {options.length > 0 && <select name="target" aria-label={t('目标玩家','Target player')} value={activeTarget ?? ''} onChange={e=>setTargetId(Number(e.target.value))}>{options.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select>}
    {id === 'B' && options.length > 0 && <select key={activeTarget} name="course" aria-label={t('目标课程','Target course')}>
      {options.filter(p=>p.id===activeTarget).flatMap(p=>ownedAssets(game,p.id).filter(a=>a.grade && !a.mortgagePrincipal).map(a=>
        <option value={a.id} key={a.id}>{p.name} · {name(assetById.get(a.id)!)}</option>))}
    </select>}
    <button disabled={!eligible || !free && !options.length}>{t('确认攻击','Confirm attack')}</button>
    {!eligible && <small>{t('当前费用、机会或冷却条件不足','Cost, availability or cooldown condition unmet')}</small>}
  </form>
}

function App({prefs,setPrefs}:{prefs:Preferences;setPrefs:(prefs:Preferences)=>void}) {
  const {t,language,name: localName}=useLocale()
  const [showSetup,setShowSetup]=useState(false)
  const [showSettings,setShowSettings]=useState(false)
  const [loading,setLoading]=useState(false)
  const [assetError,setAssetError]=useState(false)
  const [showRules,setShowRules]=useState(false)
  const [selectedTile,setSelectedTile]=useState<Tile|null>(null)
  const [panel,setPanel]=useState<'assets'|'missions'|'trade'|'events'|'log'|'attack'|null>(null)
  const [inspecting,setInspecting]=useState(0)
  const [collapseLeft,setCollapseLeft]=useState(false)
  const [collapseRight,setCollapseRight]=useState(false)
  const [camera,setCamera]=useState<'full'|'follow'>(prefs.camera)
  const actionLabel=(type:Action['type'])=>t(labels[type],english[type])
  const [game, setGame] = useState<GameState | null>(null)
  const [name, setName] = useState(prefs.name || 'Victor')
  const [count, setCount] = useState(2)
  const [career,setCareer] = useState(false)
  const [watch,setWatch] = useState<boolean|null>(null)
  const [reportOpen,setReportOpen] = useState(false)
  const [storageError,setStorageError] = useState(false)
  const lastAudible=useRef<GameState['lastCommit']|null>(null)
  const reportDate = useRef<number>(Date.now())
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const [perPlayer, setPerPlayer] = useState<Record<number,Difficulty>>({})
  const [aiReason,setAiReason] = useState<string | null>(null)
  const chooseRandom = useRef<()=>number>(()=>0)
  useEffect(()=>{
    if(!game || document.hidden || game.phase==='PAUSED') return
    if(game.players[0].elimination && watch!==true) return
    const view=aiView(game)
    if(!view) return
    const timer=window.setTimeout(()=>{
      const decision=decide(view,chooseRandom.current)
      if(!decision) return
      const command={actorId:view.actor, phase:game.phase, version:game.version,
        commandId:crypto.randomUUID(),time:performance.now(),payload:decision.action}
      setGame(current=>current?.gameId===game.gameId && !document.hidden ? dispatch(current,command) : current)
      const important=['buy','decline','upgrade','attack','rejectTrade']
      if(important.includes(decision.action.type)) setAiReason(decision.reason)
    },prefs.speed==='skip'?35:prefs.speed==='fast'?220:570)
    return ()=> window.clearTimeout(timer)
  },[game,watch,prefs.speed])

  function submit(payload: Action, actor: number) {
    if (!game) return
    const command = { actorId: actor, phase: game.phase, version: game.version, commandId: crypto.randomUUID(), time:performance.now(), payload }
    setGame(current => current?.gameId===game.gameId ? dispatch(current, command) : current)
  }
  function quit(type: 'retire' | 'abandon') {
    const confirmed = window.confirm(actionLabel(type) + '?') && window.confirm(t('再次确认','Confirm again') + ': ' + actionLabel(type) + '?')
    submit({type, confirmed}, 0)
  }
  const started=!!game?.scheduledOwnTurns.length
  const paused=game?.phase==='PAUSED'
  const over=game?.phase==='GAME_OVER'
  useEffect(()=>{
    if(!game || !over && !reportOpen)return
    const record=createReport(game,game.activeTime,reportDate.current)
    if(record)saveReport(record).catch(()=>setStorageError(true))
  },[game,over,reportOpen])
  useEffect(()=>{
    const visibility=()=>{
      if(document.hidden)setGame(current=>current?dispatch(current,{
        actorId:0,phase:current.phase,version:current.version,commandId:crypto.randomUUID(),
        time:performance.now(),payload:{type:'pause'},
      }):current)
    }
    const leave=(event:BeforeUnloadEvent)=>{
      if(started&&!over){event.preventDefault();event.returnValue=''}
    }
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('beforeunload',leave)
    return ()=>{
      document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('beforeunload',leave)
    }
  },[started,over])
  useEffect(()=>{
    if(!game){stopAudio();lastAudible.current=null;return}
    musicState(prefs,started&&!paused&&!over)
    if(paused || prefs.muted || prefs.sound===0){pauseSounds();return}
    resumeSounds(prefs)
    if(lastAudible.current!==game.lastCommit){
      lastAudible.current=game.lastCommit
      playSounds(game.lastCommit,prefs)
    }
  },[game,prefs,started,paused,over])
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        if(showSettings){setShowSettings(false);return}
        if(showRules){setShowRules(false);return}
        if(selectedTile){setSelectedTile(null);return}
        if(panel){setPanel(null);return}
        if(game&&!paused){event.preventDefault();submit({type:'pause'},0)}
      }
      if(event.code!=='Space'||event.repeat||!game||paused||panel||showSettings||showRules||selectedTile||
        event.target instanceof HTMLElement && !!event.target.closest('input,select,textarea,button,[contenteditable]'))return
      if(legalActions(game,0).includes('roll')){event.preventDefault();submit({type:'roll'},0)}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[game,paused,panel,selectedTile,showSettings,showRules])
  if (showSettings && !game) return <main className="career"><button onClick={()=>setShowSettings(false)}>{t('返回主菜单','Back to menu')}</button><Settings prefs={prefs} set={setPrefs}/></main>
  if (showRules && !game) return <main className="career"><button onClick={()=>setShowRules(false)}>{t('返回主菜单','Back to menu')}</button><Rulebook/></main>
  if (career) return <Career onClose={()=>setCareer(false)}/>
  if (!game && !showSetup) return <main className="landing-page">
    <section className="landing-hero">
      <div className="landing-copy">
        <strong className="landing-edition">Victor Edition</strong>
        <h1>{t(rules.titleZh,rules.titleEn)}</h1>
        <p className="other-title">{t(rules.titleEn,rules.titleZh)}</p>
        <p className="landing-caption">{t('选择课程，经营资产，与本地 AI 竞逐港岛。','Build a portfolio of courses, stations and shops in a single-player game against local AI.')}</p>
        <div className="landing-actions"><button className="primary" onClick={()=>setShowSetup(true)}>{t('开始新游戏','New game')}</button>
          <button className="quiet" onClick={()=>setCareer(true)}>{t('我的港硕生涯','My career')}</button>
          <button className="quiet" onClick={()=>setShowRules(true)}>{t('游戏规则','Rules')}</button>
          <button className="quiet" onClick={()=>setShowSettings(true)}>{t('设置','Settings')}</button></div>
      </div>
      <img className="landing-art" src={localAsset('scenes/hong-kong.svg')} alt={t('Victor 小狮子和香港校园','Victor lions and a Hong Kong campus')}/>
    </section>
    <footer>{t('非官方学生创作 · 游戏金额均为虚构','Unofficial student game · Fictional currency')}</footer>
  </main>
  if (!game) return <main className="setup">
    <button className="quiet" onClick={()=>setShowSetup(false)}>{t('返回主菜单','Back to menu')}</button>
    <h1>{t('开局配置','Set up your game')}</h1>
    <p>{t('选择 1 至 5 位本地 AI 对手。','Choose one to five local AI opponents.')}</p>
    <form onSubmit={async event => {
      event.preventDefault()
      if(loading)return
      setLoading(true)
      setAssetError(false)
      try{await preloadAssets()}catch{setAssetError(true);setLoading(false);return}
      setLoading(false)
      setPrefs({...prefs,name:name.trim()})
      setCamera(prefs.camera)
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]
      chooseRandom.current = aiRandom(seed)
      reportDate.current=Date.now()
      setWatch(null)
      setPanel(null)
      setInspecting(0)
      setReportOpen(false)
      setStorageError(false)
      setAiReason(null)
      setGame(createGame([{ name: name.trim() || 'Victor', difficulty: null },
        ...Array.from({ length: count - 1 }, (_, i) => ({ name: 'Victor ' + (i + 2), difficulty:perPlayer[i] ?? difficulty }))],
        seed, crypto.randomUUID()))
    }}>
      <label>{t('姓名','Name')} <input value={name} onChange={event => setName(event.target.value)} maxLength={24}/></label>
      <label>{t('玩家数','Players')} <select value={count} onChange={event => setCount(Number(event.target.value))}>
        {[2, 3, 4, 5, 6].map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>{t('AI 难度','AI difficulty')} <select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)}>
        <option value="easy">{t('简单','Easy')}</option><option value="normal">{t('普通','Normal')}</option><option value="hard">{t('困难','Hard')}</option>
      </select></label>
      {Array.from({length:count-1},(_,i)=><label key={i}>AI {i+1}
        <select value={perPlayer[i] ?? ''} onChange={e=>{
          const value=e.target.value as Difficulty | ''
          setPerPlayer(previous=>{
            const next={...previous}
            if(value) next[i]=value
            else delete next[i]
            return next
          })
        }}>
          <option value="">{t('统一难度','Default difficulty')}</option><option value="easy">{t('简单','Easy')}</option>
          <option value="normal">{t('普通','Normal')}</option><option value="hard">{t('困难','Hard')}</option>
        </select>
      </label>)}
      <button disabled={loading}>{loading?t('正在预载资源…','Loading local assets…'):t('随机分配角色','Draw characters')}</button>
      {assetError&&<p role="alert">{t('本地资源加载失败，请重试。','Local assets could not be loaded. Retry to continue.')}</p>}
    </form>
  </main>
  const actor = decisionActor(game) ?? 0
  const player = game.players[actor]
  const asset = game.decision && assetById.get(game.decision.assetId)
  const actions = (actor === 0 ? legalActions(game, actor) : []).filter(type => !['retire','abandon','pause','resume'].includes(type))
  const boardActor=turnActor(game)
  const returnToMenu=()=>{setGame(null);setShowSetup(false);setShowRules(false);setShowSettings(false)}
  const report=reportOpen || game.phase==='GAME_OVER' ? createReport(game,game.activeTime,reportDate.current) : null
  return <main className={`${paused?'paused':''} ${prefs.reduced?'reduced':''}`} data-speed={prefs.speed}>
    <header className="topbar"><strong>{t(rules.titleZh,rules.titleEn)}</strong><span>{t('第 '+game.round+' 轮','Round '+game.round)} · {game.players[boardActor]?.name ?? player.name}</span>
      {legalActions(game,0).includes('pause')&&<button onClick={()=>submit({type:'pause'},0)}>{t('暂停','Pause')}</button>}
      <button onClick={()=>setShowRules(true)}>{t('规则','Rules')}</button>
      <button onClick={()=>setShowSettings(true)}>{t('设置','Settings')}</button>
      {legalActions(game, 0).includes('retire') && <button onClick={() => quit('retire')}>{t('主动退学','Retire')}</button>}
      {legalActions(game, 0).includes('abandon') && <button onClick={() => quit('abandon')}>{t('放弃本局','Abandon game')}</button>}
    </header>
    <div className={`layout ${collapseLeft?'collapse-left':''} ${collapseRight?'collapse-right':''}`}>
      <aside className="players-panel" aria-label={t('玩家','Players')}>
        <button className="sidebar-toggle quiet" aria-label={t('折叠玩家','Toggle players')} onClick={()=>setCollapseLeft(!collapseLeft)}>{collapseLeft?'›':'‹'}</button>
        {!collapseLeft&&<><h2>{t('玩家','Players')}</h2>
        {game.players.slice().sort((a,b)=>netAssets(game,b.id)-netAssets(game,a.id)).map(p => {
          const role = roles.find(entry => entry.id === p.roleId)!
          return <section key={p.id} className={p.id === boardActor ? 'active' : ''}>
            <button className="player-heading quiet" onClick={()=>{setInspecting(p.id);setPanel('assets')}}>
              <img src={localAsset('victor/'+p.roleId+'-avatar.svg')} alt=""/>
              <strong style={{ color: colors[p.id] }}>P{p.id + 1} · {p.name}</strong>
            </button>
            <div>{role.nameZh} / {role.nameEn}</div>
            {game.phase === 'INITIALIZING' && <><img className="reveal-role" src={localAsset('victor/'+p.roleId+'.svg')} alt=""/><small>{role.descriptionZh}<br/>{role.descriptionEn}</small></>}
            <div>{cash(p.cash)} <span>· {t('净资产','Net')} {cash(netAssets(game, p.id))}</span></div>
            {p.warning.confined && <div>{t('学术警告室','Warning room')} · {p.warning.failures}/3</div>}
            {p.elimination && <div>{t('已退学','Eliminated')}</div>}
          </section>
        })}</>}
      </aside>
      <Board state={game} onTile={setSelectedTile} camera={camera} setCamera={setCamera} speed={prefs.reduced?'skip':prefs.speed}/>
      <aside className="action-panel" aria-label={t('回合操作','Turn actions')}>
        <button className="sidebar-toggle quiet" aria-label={t('折叠操作','Toggle actions')} onClick={()=>setCollapseRight(!collapseRight)}>{collapseRight?'‹':'›'}</button>
        {!collapseRight&&<><h2>{t('回合操作','Turn actions')}</h2>
        <TurnEffects state={game}/>
        <nav className="panel-nav">{(['assets','missions','trade','attack','events','log'] as const).map(id=><button className="quiet" key={id} onClick={()=>{setInspecting(0);setPanel(id)}}>{({assets:t('资产','Assets'),missions:t('任务','Missions'),trade:t('交易','Trading'),attack:t('攻击','Attacks'),events:t('事件','Events'),log:t('日志','Log')})[id]}</button>)}</nav>
        {!paused && actor !== 0 && game.phase !== 'GAME_OVER' && <p>{t('AI 正在行动','AI is taking its turn')}</p>}
        {aiReason && <p>最近 AI 决策依据 · {({valuation:'估值',position:'落点',impact:'效果',funded:'还款',emergency:'筹资',liquidity:'现金流',insolvent:'偿债能力',group:'组套',returns:'收益',risk:'风险',pass:'通行证',income:'收入',threat:'对手威胁',move:'移动',done:'回合完成'} as Record<string,string>)[aiReason]}</p>}
        {game.turnOrder.length > 0 && <p>{t('顺序','Order')} · {game.turnOrder.map(id => game.players[id].name).join(' → ')}</p>}
        {game.lastRawDice && <p className="dice-readout" key={'dice'+game.version}>🎲 {game.lastRawDice.join(' + ')}</p>}
        {asset && <p>{localName(asset)} · {cash(game.decision?.type === 'purchase' ? purchasePrice(game,asset.assetId,actor) : upgradeCost(game,game.assets[asset.assetId]).pay)}</p>}
        {game.decision?.type === 'upgrade' && asset && <p>{t('当前补课费','Current course fee')} {cash(Math.round(courseFee(game, game.assets[asset.assetId])))}</p>}
        {asset && game.decision && actor===0 && <p>{t('操作后现金','Cash after action')} · {cash(player.cash-(game.decision.type==='purchase'?purchasePrice(game,asset.assetId,0):upgradeCost(game,game.assets[asset.assetId]).pay))}</p>}
        {asset && game.decision && actor===0 && !actions.includes('buy') && !actions.includes('upgrade') && <button disabled
          title={t('当前无法支付或资产状态已变更','Unavailable with current funds or asset status')}>
          {actionLabel(game.decision.type==='purchase'?'buy':'upgrade')}
        </button>}
        {asset?.type==='course' && game.decision?.type==='upgrade' && <p>{t('下档补课费基数','Next grade fee basis')} · {cash(Math.round(
          asset.purchasePrice*balance.courseRentMultipliers[rules.grades[game.assets[asset.assetId].grade+1] as keyof typeof balance.courseRentMultipliers]
            *(completeGroup(game,game.assets[asset.assetId])?rules.groupBonusMultiplier:1)))}</p>}
        {game.pendingDebts[0] && <p>{t('应付','Amount due')} {cash(game.pendingDebts[0].amount)} · {t('仍缺','Shortfall')} {cash(Math.max(0, game.pendingDebts[0].amount - game.players[game.pendingDebts[0].from].cash))}</p>}
        {game.trade && <p>{game.players[game.trade.buyer].name} → {game.players[game.trade.seller].name} · {cash(game.trade.amount)} · {game.trade.assetIds.map(id=>localName(assetById.get(id)!)).join(', ')}</p>}
        {game.world && <p>{localName(worldEvents.find(event => event.id === game.world?.id)!)} · {game.world.lastRound - game.round + 1} {t('轮','rounds left')}</p>}
        {game.eventHistory.slice(-1).map(event => (event.type === 'card' || event.type==='world') && <EventPicture key={event.id} id={event.id}/>)}
        {!paused && actor === 0 && game.eventChoice?.type === 'course' && game.eventChoice.ids.map(assetId=><button key={assetId}
          onClick={()=>submit({type:'chooseCourse',assetId},actor)}>{localName(assetById.get(assetId)!)}</button>)}
        {!paused && actor === 0 && game.eventChoice?.type === 'inventory' && [null,...player.freeAttacks].map(replace=><button key={replace ?? 'skip'}
          onClick={()=>submit({type:'chooseInventory',replace},actor)}>{replace ? t('替换 ','Replace ') + replace : t('保留现有机会','Keep inventory')}</button>)}
        {actions.includes('attack') && <AttackForm game={game} actor={actor} submit={submit}/>}
        {actions.flatMap(type => {
          if (type === 'retire' || type === 'abandon' || type === 'offerTrade' || type === 'counterTrade' || type === 'attack' || type === 'chooseCourse' || type === 'chooseInventory') return []
          if (type === 'sellGrade' || type === 'mortgage' || type === 'redeem') {
            return ownedAssets(game, actor).filter(item => type === 'sellGrade' ? item.grade > 0 :
              type === 'mortgage' ? !item.grade && !item.mortgagePrincipal : item.mortgagePrincipal && item.redemptionDue <= player.cash
            ).map(item => {
              const amount = type === 'sellGrade' ? refund(item.upgradeLedger.at(-1)!) :
                type === 'mortgage' ? mortgagePrincipal(item) : item.redemptionDue
              const label = actionLabel(type) + ' ' + localName(assetById.get(item.id)!) + ' ' + cash(amount)
              return <button key={type + item.id} onClick={() => {
                if (window.confirm(label + '？')) submit({type, assetId: item.id}, actor)
              }}>{label}</button>
            })
          }
          return <button key={type} onClick={() => {
            if (!['acceptTrade','upgrade','buy'].includes(type) || window.confirm(actionLabel(type) + '?')) submit({type}, actor)
          }}>{actionLabel(type)}</button>
        })}
        {(actions.includes('offerTrade') || actions.includes('counterTrade')) && <TradeForm game={game} actor={actor} submit={submit}/>}
        {game.players[0].elimination && game.phase!=='GAME_OVER' && watch===null && <>
          <button onClick={()=>setWatch(true)}>{t('继续观战','Spectate')}</button>
          {!game.players[0].elimination.voluntary && <button onClick={()=>{setWatch(false);setReportOpen(true)}}>{t('查看个人结算','View personal result')}</button>}
          {game.players[0].elimination.voluntary && <button onClick={returnToMenu}>{t('返回主菜单','Back to menu')}</button>}
        </>}
        {watch===true && game.phase!=='GAME_OVER' && !game.players[0].elimination?.voluntary &&
          <button onClick={()=>{setWatch(false);setReportOpen(true)}}>{t('停止观战并结算','Stop spectating and record result')}</button>}
        {report && <><img className="result-victor" src={localAsset('victor/'+game.players[0].roleId+'-'+(report.outcome==='win'?'joy':'worried')+'.svg')} alt=""/><ReportView report={report}/></>}
        {reportOpen && game.phase!=='GAME_OVER' && <button onClick={returnToMenu}>{t('返回主菜单','Back to menu')}</button>}
        {storageError && <p role="alert">{t('本局结果未能保存到个人生涯。','This result could not be saved.')}</p>}
        {game.phase === 'GAME_OVER' && <>
          <p>{game.abandoned ? t('本局已放弃','Game abandoned') : game.winner === null ? t('平局','Draw') : game.players[game.winner].name + t(' 获胜',' won')}</p>
          <button onClick={returnToMenu}>{t('返回主菜单','Back to menu')}</button>
        </>}
        </>}
      </aside>
    </div>
    {paused&&<section className="pause-bar" role="status"><strong>{t('游戏已暂停','Game paused')}</strong><button onClick={()=>submit({type:'resume'},0)}>{t('继续游戏','Resume game')}</button></section>}
    {(selectedTile || panel || showRules || showSettings) && <div className="overlay" role="presentation" onClick={()=>{setSelectedTile(null);setPanel(null);setShowRules(false);setShowSettings(false)}}>
      <section className="modal" role="dialog" aria-modal="true" aria-label={t('游戏详情','Game details')} onClick={e=>e.stopPropagation()}>
        <button autoFocus className="quiet modal-close" onClick={()=>{setSelectedTile(null);setPanel(null);setShowRules(false);setShowSettings(false)}}>{t('关闭','Close')}</button>
        {selectedTile && <><h2>{selectedTile.nameZh}</h2><p>{selectedTile.nameEn}</p>
          <p>{selectedTile.assetId} {selectedTile.purchasePrice?cash(selectedTile.purchasePrice):selectedTile.amount?cash(selectedTile.amount):''}</p>
          {selectedTile.assetId && <p>{game.assets[selectedTile.assetId].ownerId===null?t('无主','Unowned'):
            game.players[game.assets[selectedTile.assetId].ownerId!].name}</p>}</>}
        {panel && <><h2>{({assets:t('资产','Assets'),missions:t('任务','Missions'),trade:t('交易','Trading'),attack:t('攻击','Attacks'),events:t('事件','Events'),log:t('日志','Log')})[panel]}</h2>
          <select aria-label={t('查看玩家','Inspect player')} value={inspecting} onChange={e=>setInspecting(Number(e.target.value))}>
            {game.players.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
          </select><GamePanels key={panel} state={game} actor={inspecting} panel={panel}/></>}
        {showRules&&<Rulebook/>}
        {showSettings&&<Settings prefs={prefs} set={setPrefs}/>}
      </section>
    </div>}
  </main>
}

function Root(){
  const [prefs,setPrefs]=useState(getPreferences)
  const [prefsError,setPrefsError]=useState(false)
  const {language}=prefs
  useEffect(()=>{
    document.documentElement.lang=language==='zh'?'zh-CN':'en'
    document.documentElement.dataset.theme=prefs.theme
    try{storePreferences(prefs);setPrefsError(false)}catch{setPrefsError(true)}
  },[prefs,language])
  return <Locale.Provider value={language}>
    <div className="shell-toolbar"><button className="quiet" onClick={()=>setPrefs({...prefs,language:language==='zh'?'en':'zh'})}>{language==='zh'?'English':'中文'}</button></div>
    {prefsError&&<p role="alert" className="preference-error">{language==='zh'?'无法保存本地设置':'Unable to save preferences'}</p>}
    <App prefs={prefs} setPrefs={setPrefs}/>
  </Locale.Provider>
}
createRoot(document.getElementById('root')!).render(<Root/>)
