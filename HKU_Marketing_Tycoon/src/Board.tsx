import { useEffect, useRef, useState } from 'react'
import { board, rules } from './data/config'
import type { Tile } from './data/config'
import { completeGroup } from './engine/economy'
import { turnActor } from './engine/game'
import type { GameEvent, GameState } from './engine/types'
import { localAsset } from './audio/assets'
import { currency, useLocale } from './locale'

export const colors=['#0055b8','#ac4934','#007354','#7852a1','#93621d','#177a8d']
const deckLabels=['邮件通知 / Email','教务处公告 / Academic Announcement','小组作业 / Group Project']

function coordinates(index:number):[number,number] {
  if(index<=10)return [10-index,10]
  if(index<=20)return [0,20-index]
  if(index<=30)return [index-20,0]
  return [10,index-30]
}

function bound(value:number,zoom:number){return Math.max(0,Math.min(1100-1100/zoom,value))}

export function Board({state,onTile,camera,setCamera,speed}:{
  state:GameState;onTile:(tile:Tile)=>void;camera:'full'|'follow';setCamera:(value:'full'|'follow')=>void;speed:'normal'|'fast'|'skip'
}){
  const {t}=useLocale()
  const wrapper=useRef<HTMLDivElement>(null)
  const canvas=useRef<SVGSVGElement>(null)
  const drag=useRef<{x:number;y:number;originX:number;originY:number;changed:boolean}|null>(null)
  const [zoom,setZoom]=useState(1)
  const [position,setPosition]=useState({x:0,y:0})
  const current=state.players[turnActor(state)]
  const animations=useRef<Animation[]>([])
  useEffect(()=>{
    for(const item of animations.current)item.cancel()
    animations.current=[]
    if(speed==='skip')return
    for(const player of state.players){
      const moves=state.lastCommit.filter((event):event is Extract<GameEvent,{type:'move'}>=>event.type==='move'&&event.actor===player.id)
      const element=canvas.current?.querySelector<SVGElement>('[data-token="'+player.id+'"] image')
      if(!moves.length||!element)continue
      const [dx,dy]=coordinates(moves.at(-1)!.to)
      const frames:Keyframe[]=moves.flatMap(move=>{
        const direction=Math.sign(move.steps)
        const length=Math.max(1,Math.abs(move.steps))
        return Array.from({length:length+1},(_,i)=>{
          const [x,y]=coordinates((move.from+direction*i+40)%40)
          return {transform:'translate('+((x-dx)*100)+'px,'+((y-dy)*100)+'px)'}
        })
      })
      animations.current.push(element.animate(frames,{duration:Math.min(1700,frames.length*(speed==='fast'?28:74)),easing:'linear'}))
    }
  },[state.lastCommit,speed])
  useEffect(()=>{
    for(const item of animations.current)if(state.phase==='PAUSED')item.pause();else if(item.playState==='paused')item.play()
  },[state.phase])
  function scale(value:number){
    const next=Math.max(1,Math.min(2.8,value))
    const offset=550/zoom-550/next
    setPosition(p=>({x:bound(p.x+offset,next),y:bound(p.y+offset,next)}))
    setZoom(next)
  }
  useEffect(()=>{
    if(camera==='full'){setZoom(1);setPosition({x:0,y:0});return}
    const [x,y]=coordinates(current?.position??0)
    setZoom(1.75)
    setPosition({x:bound(100*x-265,1.75),y:bound(100*y-265,1.75)})
  },[camera,current?.position])
  useEffect(()=>{
    const element=canvas.current
    if(!element)return
    const listener=(event:WheelEvent)=>{if(event.deltaY){event.preventDefault();scale(zoom*(event.deltaY>0?0.9:1.1))}}
    element.addEventListener('wheel',listener,{passive:false})
    return ()=>element.removeEventListener('wheel',listener)
  },[zoom])
  return <div className="board-area" ref={wrapper}>
    <div className="board-toolbar">
      <button className="quiet" aria-pressed={camera==='full'} onClick={()=>{setCamera('full');scale(1)}}>{t('完整','Full board')}</button>
      <button className="quiet" aria-pressed={camera==='follow'} onClick={()=>setCamera('follow')}>{t('跟随','Follow')}</button>
      <div className="zoom-controls">
        <button className="quiet" aria-label={t('缩小','Zoom out')} onClick={()=>scale(zoom-0.25)}>−</button>
        <button className="quiet" aria-label={t('放大','Zoom in')} onClick={()=>scale(zoom+0.25)}>+</button>
        <button className="quiet" onClick={()=>{if(document.fullscreenElement) void document.exitFullscreen(); else void wrapper.current?.requestFullscreen()}}>{t('全屏','Fullscreen')}</button>
      </div>
    </div>
    <svg className="board" ref={canvas} viewBox={`${position.x} ${position.y} ${1100/zoom} ${1100/zoom}`}
      aria-label="双语棋盘 / Bilingual board"
      onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,originX:position.x,originY:position.y,changed:false}}}
      onPointerMove={e=>{
        if(!drag.current || !e.buttons || zoom===1) return
        const d=drag.current
        if(Math.abs(e.clientX-d.x)+Math.abs(e.clientY-d.y)<5 && !d.changed)return
        d.changed=true
        const factor=1100/zoom/e.currentTarget.clientWidth
        setPosition({x:bound(d.originX-(e.clientX-d.x)*factor,zoom),y:bound(d.originY-(e.clientY-d.y)*factor,zoom)})
      }}
      onKeyDown={e=>{
        const offsets:Record<string,[number,number]>={ArrowLeft:[-45,0],ArrowRight:[45,0],ArrowUp:[0,-45],ArrowDown:[0,45]}
        const offset=offsets[e.key]
        if(!offset)return
        e.preventDefault()
        setPosition(p=>({x:bound(p.x+offset[0],zoom),y:bound(p.y+offset[1],zoom)}))
      }}>
      <rect width="1100" height="1100" rx="10" fill="#dfebf3"/>
      <image href={localAsset('scenes/hong-kong.svg')} x="100" y="100" width="900" height="900" preserveAspectRatio="xMidYMid slice" opacity=".69"/>
      <rect x="215" y="268" width="670" height="240" rx="20" fill="#fff9eb" opacity=".92"/>
      <text x="550" y="363" className="board-title" textAnchor="middle">{rules.titleZh}</text>
      <text x="550" y="418" className="board-subtitle" textAnchor="middle">{rules.titleEn}</text>
      {deckLabels.map((name,index)=><g key={name}>
        <rect x={288+index*183} y="777" width="165" height="103" rx="11" fill={['#eef5fd','#f9ead0','#e7f0e8'][index]} stroke="#17365f" strokeWidth="2"/>
        <text x={370+index*183} y="818" textAnchor="middle" fontSize="16">{name.split(' / ')[0]}</text>
        <text x={370+index*183} y="847" textAnchor="middle" fontSize={index===1?10:14}>{name.split(' / ')[1]}</text>
      </g>)}
      {board.map(tile=>{
        const [col,row]=coordinates(tile.index)
        const asset=tile.assetId?state.assets[tile.assetId]:undefined
        const isCurrent=current?.position===tile.index
        const english=tile.shortEn??tile.nameEn
        return <g className={isCurrent?'board-tile board-current':'board-tile'} transform={`translate(${col*100} ${row*100})`} key={tile.index}
          role="button" tabIndex={0} aria-label={tile.nameZh+' / '+tile.nameEn}
          onClick={()=>{if(!drag.current?.changed)onTile(tile);drag.current=null}}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();onTile(tile)}}}>
          <title>{[tile.nameZh,tile.nameEn,tile.assetId,tile.purchasePrice&&currency(tile.purchasePrice)].filter(Boolean).join(' · ')}</title>
          <rect className={'tile-box '+(asset&&completeGroup(state,asset)?'tile-complete':'')} x="1" y="1" width="98" height="98" rx="5" fill="#fffdf6"/>
          <rect x="1" y="1" width="98" height="10" rx="3" fill={tile.group?rules.groupColors[tile.group]:'#abc1d4'}/>
          {asset?.ownerId!=null&&<rect x="73" y="13" width="22" height="12" rx="3" fill={colors[asset.ownerId]}/>}
          <text x="5" y="25" fontSize="12">{tile.index}</text>
          {asset?.ownerId!=null&&<text x="84" y="22" textAnchor="middle" fontSize="8" fill="white">P{asset.ownerId+1}</text>}
          <text x="50" y="42" textAnchor="middle" fontSize="10.5">{tile.nameZh}</text>
          <text x="50" y="55" textAnchor="middle" fontSize="10" textLength={english.length>14?90:undefined} lengthAdjust="spacingAndGlyphs">{english}</text>
          <text x="50" y="69" textAnchor="middle" fontSize="10">{tile.purchasePrice?currency(tile.purchasePrice):tile.amount?currency(tile.amount):''}</text>
        </g>
      })}
      {state.players.filter(p=>!p.elimination).map(player=>{
        const [col,row]=coordinates(player.position)
        const same=state.players.filter(p=>!p.elimination&&p.position===player.position).findIndex(p=>p.id===player.id)
        const x=col*100+7+same*14
        const y=row*100+72
        return <g className="board-token" data-token={player.id} key={player.id} transform={`translate(${x} ${y})`} pointerEvents="none">
          <circle cx="7" cy="13" r="8" fill={colors[player.id]}/>
          <image href={localAsset('victor/'+player.roleId+'-token.svg')} x="-3" y="-4" width="20" height="24"/>
          <text x="7" y="20" textAnchor="middle" fontSize="8" fill="white" fontWeight="bold">{player.id+1}</text>
        </g>
      })}
    </svg>
  </div>
}
