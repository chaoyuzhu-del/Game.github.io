import type { GameEvent } from '../engine/types'
import type { Preferences } from '../storage/preferences'
import { localAsset } from './assets'
import type { Cue } from './assets'

let music:HTMLAudioElement|null=null
const effects=new Set<HTMLAudioElement>()
function cue(event:GameEvent):Cue|null {
  switch(event.type){
    case 'roll': return 'roll'
    case 'payment': return event.reason==='go'?'coin':null
    case 'purchase':return 'buy'
    case 'upgraded':return 'upgrade'
    case 'card':
    case 'world':return 'card'
    case 'attack':return event.outcome==='immune'?'shield':'attack'
    case 'confined':return 'warning'
    case 'eliminated':return 'eliminate'
    case 'result':return event.winner===0?'victory':null
    default:return null
  }
}
export function musicState(prefs:Preferences,playing:boolean){
  if(!playing || prefs.muted || prefs.music===0){music?.pause();return}
  if(!music){
    music=new Audio(localAsset('audio/campus-evening.wav'))
    music.loop=true
  }
  music.volume=prefs.music
  void music.play().catch(()=>{})
}
export function pauseSounds(){
  for(const effect of effects)effect.pause()
}
export function playSounds(events:GameEvent[],prefs:Preferences){
  if(prefs.muted || !prefs.sound)return
  const cues=new Set(events.map(cue).filter((name):name is Cue=>name!==null))
  for(const name of cues){
    const sound=new Audio(localAsset('audio/'+name+'.wav'))
    effects.add(sound)
    sound.volume=prefs.sound/Math.max(1,Math.sqrt(cues.size))
    const cleanup=()=>effects.delete(sound)
    sound.addEventListener('ended',cleanup,{once:true})
    void sound.play().catch(cleanup)
  }
}
export function resumeSounds(prefs:Preferences){
  for(const effect of effects){
    if(prefs.muted || prefs.sound===0)continue
    effect.volume=prefs.sound
    void effect.play().catch(()=>effects.delete(effect))
  }
}
export function stopAudio(){
  music?.pause()
  music=null
  for(const effect of effects)effect.pause()
  effects.clear()
}
