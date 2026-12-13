import type { GameState, GameEvent } from './engine/types'
import { LogLine } from './Panels'

function effects(event:GameEvent){
  if(event.type==='payment'&&event.reason==='go')return 'coin'
  if(event.type==='attack')return event.outcome==='immune'?'shield':'attack'
  if(event.type==='purchase')return 'acquire'
  if(event.type==='upgraded')return 'upgrade'
  if(event.type==='confined')return 'warning'
  if(event.type==='eliminated')return 'eliminate'
  return ''
}
const glyph:Record<string,string>={coin:'◉',shield:'⬙',attack:'◆',acquire:'✓',upgrade:'★',warning:'!',eliminate:'↓'}
export function TurnEffects({state}:{state:GameState}){
  const events=state.lastCommit.map(event=>({event,effect:effects(event)})).filter(item=>item.effect)
  return <div className="turn-effects" aria-live="polite">
    {events.map(({event,effect},i)=><div className={'turn-effect fx-'+effect} key={i+'-'+effect}>
      <span aria-hidden="true">{glyph[effect]}</span> <LogLine event={event} state={state}/>
    </div>)}
  </div>
}
