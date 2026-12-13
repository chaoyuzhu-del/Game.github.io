import { rules } from '../data/config'
import type { Language } from '../locale'

export interface Preferences {
  language:Language
  theme:'light'|'dark'
  speed:'normal'|'fast'|'skip'
  camera:'full'|'follow'
  music:number
  sound:number
  muted:boolean
  reduced:boolean
  name:string
}

const key='hku-marketing-tycoon-preferences'
export function defaults():Preferences {
  return {
    language:globalThis.navigator?.language.startsWith('zh')?'zh':'en',theme:'light',speed:'normal',camera:'full',
    music:rules.ui.defaultMusicVolume,sound:rules.ui.defaultSoundVolume,muted:false,
    reduced:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false,name:'',
  }
}
export function getPreferences():Preferences {
  const initial=defaults()
  try {
    const stored=JSON.parse(localStorage.getItem(key)??'null')
    if(!stored || typeof stored!=='object')return initial
    const within=(value:unknown)=>typeof value==='number' && Number.isFinite(value) && value>=0 && value<=1
    if(stored.language==='zh'||stored.language==='en')initial.language=stored.language
    if(stored.theme==='light'||stored.theme==='dark')initial.theme=stored.theme
    if(['normal','fast','skip'].includes(stored.speed))initial.speed=stored.speed
    if(stored.camera==='full'||stored.camera==='follow')initial.camera=stored.camera
    if(within(stored.music))initial.music=stored.music
    if(within(stored.sound))initial.sound=stored.sound
    if(typeof stored.muted==='boolean')initial.muted=stored.muted
    if(typeof stored.reduced==='boolean')initial.reduced=stored.reduced
    if(typeof stored.name==='string')initial.name=stored.name.slice(0,24)
  }catch{}
  return initial
}
export function storePreferences(prefs:Preferences){
  localStorage.setItem(key,JSON.stringify(prefs))
}
