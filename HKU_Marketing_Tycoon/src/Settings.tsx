import { useLocale } from './locale'
import { defaults } from './storage/preferences'
import type { Preferences } from './storage/preferences'

export function Settings({prefs,set}:{prefs:Preferences;set:(prefs:Preferences)=>void}){
  const {t}=useLocale()
  return <div className="settings">
    <h2>{t('设置','Settings')}</h2>
    <label>{t('语言','Language')} <select value={prefs.language} onChange={e=>set({...prefs,language:e.target.value as Preferences['language']})}>
      <option value="zh">简体中文</option><option value="en">English</option>
    </select></label>
    <label>{t('主题','Theme')} <select value={prefs.theme} onChange={e=>set({...prefs,theme:e.target.value as Preferences['theme']})}>
      <option value="light">{t('浅色','Light')}</option><option value="dark">{t('深色','Dark')}</option>
    </select></label>
    <label>{t('动画速度','Animation speed')} <select value={prefs.speed} onChange={e=>set({...prefs,speed:e.target.value as Preferences['speed']})}>
      <option value="normal">{t('正常','Normal')}</option><option value="fast">{t('快速','Fast')}</option><option value="skip">{t('跳过','Skip')}</option>
    </select></label>
    <label>{t('默认视角','Default board view')} <select value={prefs.camera} onChange={e=>set({...prefs,camera:e.target.value as Preferences['camera']})}>
      <option value="full">{t('完整棋盘','Full board')}</option><option value="follow">{t('跟随','Follow')}</option>
    </select></label>
    <label>{t('音乐','Music')} <input type="range" min="0" max="1" step=".01" value={prefs.music} onChange={e=>set({...prefs,music:Number(e.target.value)})}/></label>
    <label>{t('音效','Sound effects')} <input type="range" min="0" max="1" step=".01" value={prefs.sound} onChange={e=>set({...prefs,sound:Number(e.target.value)})}/></label>
    <label>{t('静音','Mute')} <input type="checkbox" checked={prefs.muted} onChange={e=>set({...prefs,muted:e.target.checked})}/></label>
    <label>{t('减少动态效果','Reduce motion')} <input type="checkbox" checked={prefs.reduced} onChange={e=>set({...prefs,reduced:e.target.checked})}/></label>
    <button className="quiet" onClick={()=>set(defaults())}>{t('重置偏好','Reset preferences')}</button>
  </div>
}
