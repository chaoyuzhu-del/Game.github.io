import { afterEach, describe, expect, it, vi } from 'vitest'
import { balance, validateConfig } from '../../src/data/config'
import { createGame, decisionActor, dispatch, legalActions } from '../../src/engine/game'
import * as rng from '../../src/engine/random'
import type { Action, GameState, SetupPlayer } from '../../src/engine/types'

vi.mock('../../src/engine/progress', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/engine/progress')>(),
  assignInitialMissions:()=>{}, commitProgress:()=>{},
}))

afterEach(() => vi.restoreAllMocks())

function apply(state: GameState, payload: Action, actorId = decisionActor(state)) {
  return dispatch(state, { actorId, phase: state.phase, version: state.version, commandId: String(state.version), payload })
}
function setup(count = 2) {
  const players: SetupPlayer[] = Array.from({length: count}, (_, id) => ({name: 'P' + id, difficulty: id ? 'normal' : null}))
  return createGame(players, 14713, 'test')
}
function active(count = 2) {
  const state = setup(count)
  state.turnOrder = state.players.map(player => player.id)
  state.phase = 'ROUND_START'
  return apply(state, {type: 'start'})
}
function roll(state: GameState, raw: rng.Dice, type: 'roll' | 'tryDoubles' = 'roll') {
  vi.spyOn(rng, 'dice').mockReturnValue(raw)
  return apply(state, {type})
}

describe('阶段1 · 固定配置与基础规则', () => {
  it('D01–D04 固定棋盘、课程数据库、分组、双语及配置引用', () => {
    expect(validateConfig).not.toThrow()
  })
  it.each([2,3,4,5,6])('T01 %i人开局资金、角色及GO', count => {
    const initial = setup(count)
    expect(new Set(initial.players.map(p => p.roleId)).size).toBe(count)
    expect(initial.players.map(p => [p.position, p.cash])).toEqual(Array(count).fill([0,150000]))
    const ordered = apply(initial, {type: 'setOrder'})
    expect(new Set(ordered.turnOrder).size).toBe(count)
    expect(ordered.players).toEqual(initial.players)
    expect(ordered.random.dice).toBe(initial.random.dice)
  })
  it('T01 平手组单独重掷且与其他分数组相对顺序不变', () => {
    const mock = vi.spyOn(rng, 'dice').mockReturnValueOnce([3,3]).mockReturnValueOnce([4,2])
      .mockReturnValueOnce([5,5]).mockReturnValueOnce([6,5]).mockReturnValueOnce([1,1])
    expect(apply(setup(3), {type: 'setOrder'}).turnOrder).toEqual([2,0,1])
    expect(mock).toHaveBeenCalledTimes(5)
  })
  it.each([[35,0], [36,1]])('T02 从 %i 起步落在 %i 时仅奖励一次', (from, to) => {
    const state = active()
    state.players[0].position = from
    const next = roll(state, [2,3])
    expect(next.players[0].position).toBe(to)
    expect(next.players[0].cash).toBe(170000)
  })
  it('T03 前两次对子正常移动，第三次移动前拘禁并清空骰队列', () => {
    const initial = active()
    const first = roll(initial, [1,1])
    const second = apply(roll(first, [2,2]), {type: 'decline'})
    const third = roll(second, [3,3])
    expect(first.players[0].position).toBe(2)
    expect(second.players[0].position).toBe(6)
    expect(third.players[0].position).toBe(10)
    expect(third.players[0].warning.confined).toBe(true)
    expect(third.last100Logs.filter(e => e.type === 'move')).toHaveLength(2)
    expect(third.continuationStack).toEqual([])
    expect(decisionActor(third)).toBe(1)
  })
  it('T03 非对子重置连续计数', () => {
    const game = roll(active(), [1,1])
    expect(roll(game, [1,2]).diceStreak).toBe(0)
  })
  it('T05 普通探访和强制拘禁不同，拘禁时停止费用收入', () => {
    const game = active()
    expect(roll(game, [4,6]).players[0].warning.confined).toBe(false)
    game.players[0].position = 25
    const confined = roll(game, [2,3])
    expect(confined.players[0].warning.confined).toBe(true)
    expect(confined.players[0].cash).toBe(150000)
    confined.assets.MTR01.ownerId = 0
    expect(roll(confined, [2,3]).players[1].cash).toBe(150000)
  })
  it('T06 缴费、通行证及试掷对子释放', () => {
    const game = active()
    game.players[0].position = 10
    game.players[0].warning = {confined: true, failures: 0, pass: true}
    const paid = apply(game, {type: 'payWarning'})
    expect(paid.players[0].cash).toBe(145000)
    expect(legalActions(paid, 0)).toContain('roll')
    const used = apply(game, {type: 'usePass'})
    expect(used.players[0].warning.pass).toBe(false)
    expect(used.players[0].cash).toBe(150000)
    const trial = roll(game, [5,5], 'tryDoubles')
    expect(trial.players[0].position).toBe(20)
    expect(trial.phase).toBe('POST_ACTION')
    expect(trial.pendingRolls).toBe(0)
  })
  it('T06 三次失败强制缴费释放且不移动，包括资金不足', () => {
    let game = active()
    game.players[0].position = 10
    game.players[0].warning.confined = true
    for (let failed = 1; failed <= 3; failed++) {
      game = roll(game, [2,3], 'tryDoubles')
      if (failed !== 3) {
        expect(game.players[0].warning.failures).toBe(failed)
        game = apply(apply(roll(game, [2,3]), {type: 'decline'}), {type: 'endTurn'})
      }
    }
    expect(game.players[0].warning.confined).toBe(false)
    expect(game.players[0].position).toBe(10)
    expect(game.players[0].cash).toBe(145000)
    const poor = active()
    poor.players[0].warning = {confined:true, pass:false, failures:2}
    poor.players[0].cash = 1
    expect(roll(poor, [2,3], 'tryDoubles').phase).toBe('DEBT_RESOLUTION')
  })
  it('T07 7005按原价D档买下，拒买无竞拍，资金不足不欠债', () => {
    const game = active()
    game.players[0].position = 34
    game.players[0].roleId = "R09"
    const offer = roll(game, [2,3])
    expect(apply(offer, {type: 'decline'}).assets.MSMK7005.ownerId).toBeNull()
    const bought = apply(offer, {type: 'buy'})
    expect(bought.assets.MSMK7005).toMatchObject({ ownerId: 0, grade: 0, upgradeLedger: [] })
    expect(bought.players[0].cash).toBe(105000)
    expect(bought.phase).toBe('POST_ACTION')
    offer.players[0].cash = 0
    expect(apply(offer, {type: 'buy'})).toBe(offer)
    expect(apply(offer, {type: 'decline'}).players[0].elimination).toBeNull()
  })
  it.each([[1,2500], [2,5000], [3,10000], [4,balance.mtrFees[4]]])('T13 %i个有效站费为%i', (count, fee) => {
    const game = active()
    for (let i = 1; i <= count; i++) game.assets['MTR0' + i].ownerId = 1
    const next = roll(game, [2,3])
    expect(next.players.map(p => p.cash)).toEqual([150000 - fee,150000 + fee])
  })
  it.each([[1,2500], [2,5000]])('T13 %i个设施按原始点数收费', (count, fee) => {
    const game = active()
    game.players[0].position = 7
    game.assets.U01.ownerId = 1
    if (count === 2) game.assets.U02.ownerId = 1
    expect(roll(game, [2,3]).players.map(p => p.cash)).toEqual([150000 - fee,150000 + fee])
  })
  it.each([null,1])('T14/T33 强制欠款非负，退学清算给债权人 %s', creditor => {
    const game = active()
    game.players[0].cash = 900
    game.assets.MSMK7005.ownerId = 0
    game.assets.MSMK7005.mortgagePrincipal = 22500
    game.assets.MSMK7005.redemptionDue = 24750
    if (creditor === 1) game.assets.MTR01.ownerId = 1
    else game.players[0].position = 33
    if (creditor === null) game.players[0].cash = 0
    const debt = roll(game, [2,3])
    expect(debt.phase).toBe('DEBT_RESOLUTION')
    expect(debt.pendingDebts[0].to).toBe(creditor)
    expect(debt.players[0].cash).toBeGreaterThanOrEqual(0)
    const result = apply(debt, {type: 'bankrupt'})
    expect(result.phase).toBe('GAME_OVER')
    expect(result.winner).toBe(1)
    expect(result.players[0].cash).toBe(0)
    expect(result.players[1].cash).toBe(150000 + (creditor === 1 ? 900 : 0))
    expect(result.assets.MSMK7005).toMatchObject({ownerId: null, grade: 0, redemptionDue: 0, upgradeLedger: []})
  })
  it('T34/T37 确认退学、直接放弃及拒绝过期/非当前玩家指令', () => {
    const game = active()
    const cmd = { actorId: 0, phase: game.phase, version: game.version, commandId: '1', payload: {type:'roll'} } as const
    expect(dispatch(game, {...cmd, actorId: 1})).toBe(game)
    const rolled = dispatch(game, cmd)
    expect(dispatch(rolled, cmd)).toBe(rolled)
    expect(apply(game, {type: 'retire', confirmed:false})).toBe(game)
    const retired = apply(game, {type: 'retire', confirmed:true})
    expect(retired.players[0].elimination?.voluntary).toBe(true)
    expect(retired.winner).toBe(1)
    expect(apply(retired, {type: 'roll'})).toBe(retired)
    expect(apply(game, {type: 'abandon', confirmed:true}).abandoned).toBe(true)
  })
})
