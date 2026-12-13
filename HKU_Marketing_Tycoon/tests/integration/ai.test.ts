import { expect, it } from 'vitest'
import { aiRandom, decide } from '../../src/ai/strategy'
import { aiView } from '../../src/ai/view'
import { createGame, decisionActor, dispatch, legalActions } from '../../src/engine/game'
import type { Action, Difficulty, GameState } from '../../src/engine/types'

function apply(game:GameState,payload:Action) {
  return dispatch(game,{actorId:decisionActor(game),version:game.version,phase:game.phase,commandId:String(game.version),payload})
}
function start(seed=5613) {
  return apply(apply(createGame([{name:'P0',difficulty:null},{name:'P1',difficulty:'easy'},
    {name:'P2',difficulty:'normal'},{name:'P3',difficulty:'hard'}],seed,'ai'),{type:'setOrder'}),{type:'start'})
}

it('T38 公开视图和独立随机不泄漏种子、牌堆及未来骰子',()=>{
  const game=start()
  game.players[0].difficulty='hard'
  const view=aiView(game)!
  const altered=structuredClone(game)
  altered.seed++
  altered.random.dice++
  altered.random.cards++
  altered.decks.email=['E11']
  expect(aiView(altered)).toEqual(view)
  const before=structuredClone(game.random)
  const sample=aiRandom(123)
  expect(decide(view,sample)).toBeTruthy()
  expect(game.random).toEqual(before)
})

it.each([79,154,5613,88253])('T38 混合难度种子 %i 的合法行动和回合推进',seed=>{
  let game=start(seed)
  // The harness drives the human seat through its own public view during automated play.
  game.players[0].difficulty='hard'
  const sample=aiRandom(seed)
  const observed=new Set<Difficulty>()
  for(let i=0;i<2500 && game.round<45 && game.phase!=='GAME_OVER';i++) {
    const view=aiView(game)!
    expect(view).toBeTruthy()
    observed.add(view.difficulty)
    const choice=decide(view,sample)!
    expect(choice).toBeTruthy()
    expect(legalActions(game,view.actor)).toContain(choice.action.type)
    const next=apply(game,choice.action)
    expect(next).not.toBe(game)
    expect(next.players.every(player=>player.cash>=0)).toBe(true)
    game=next
  }
  expect([...observed].sort()).toEqual(['easy','hard','normal'])
  expect(game.round>=45 || game.phase==='GAME_OVER').toBe(true)
})

it('T38 投资评分按难度改变，储备是软评分',()=>{
  const game=start()
  const actor=decisionActor(game)
  game.players[actor].difficulty='hard'
  game.players[actor].cash=37500
  game.phase='WAITING_FOR_DECISION'
  game.decision={type:'purchase',assetId:'MSMK7005'}
  game.players[actor].cash=45000
  const hard=decide(aiView(game)!,()=>0.5)?.action
  game.players[actor].difficulty='easy'
  game.players[actor].roleId='R06'
  const easy=decide(aiView(game)!,()=>0.5)?.action
  expect(hard?.type).toBe('decline')
  expect(easy?.type).toBe('buy')
})
