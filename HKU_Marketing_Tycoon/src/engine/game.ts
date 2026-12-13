import { assetById, assetTiles, balance, board, cards, roles, rules, worldEvents } from '../data/config'
import { dice, random, shuffle, streams, total } from './random'
import { courseFee, guaranteedCash, mortgagePrincipal, ownedAssets, refund } from './economy'
import { buyerCanPay, canCounter, canOffer, validTerms } from './trade'
import { adjustFee, attackTargets, canAttack, deckIds, emptyTokens, eventLoss, goReward, purchasePrice, restricted, scheduleStatus, statusActive, upgradeCost } from './effects'
import type { AttackId, Deck, WorldId } from './effects'
import { assignInitialMissions, commitProgress, freshProgress } from './progress'
import type { Dice } from './random'
import type { Action, Asset, Command, Debt, GameEvent, GameState, SetupPlayer } from './types'

function emptyAsset(id: string): Asset {
  return { id, ownerId: null, grade: 0, upgradeLedger: [], mortgagePrincipal: 0, redemptionDue: 0 }
}

export function createGame(setup: SetupPlayer[], seed: number, gameId: string): GameState {
  if (setup.length < rules.minPlayers || setup.length > rules.maxPlayers ||
    setup[0].difficulty !== null || setup.slice(1).some(p => !p.difficulty) ||
    setup.some(p => !p.name.trim())) throw new Error('Invalid player setup')
  const random = streams(seed)
  const assigned = shuffle(roles, random, 'roles')
  return {
    gameId, seed, random, version: 0, phase: 'INITIALIZING', pausedPhase: null, activeTime: 0, clock: null, round: 1, turnOrder: [],
    turnIndex: 0, scheduledOwnTurns: [], effectiveTurn: false,
    players: setup.map((p, id) => ({
      ...p, id, roleId: assigned[id].id, cash: rules.initialCash, position: 0,
      warning: { confined: false, failures: 0, pass: false }, ownTurns: 0, effectiveTurns: 0, initiatedTrade: false, elimination: null,
      progress: freshProgress(), tokens: emptyTokens(), protection: 0, paidAttackLastTurn: -Infinity, usedFreeAttack: false, freeAttacks: [],
    })),
    assets: Object.fromEntries(assetTiles.map(tile => [tile.assetId, emptyAsset(tile.assetId)])),
    continuationStack: [], pendingRolls: 0, diceStreak: 0, lastRawDice: null,
    cardCountThisTurn: 0, pendingDebts: [], decks: {email: [], announcement: [], group_project: [], world: []}, world: null, quietThrough: 0,
    eventHistory: [], eventChoice: null, decision: null, trade: null, tradeHistory: [], emergencyPartners: [], last100Logs: [], lastCommit: [], missionHistory: [],
    winner: null, abandoned: false,
  }
}

export function turnActor(state: GameState) {
  return state.scheduledOwnTurns[state.turnIndex]
}

export function decisionActor(state: GameState) {
  if (state.trade) return state.trade.responder
  if (state.phase === 'INITIALIZING' || state.phase === 'ROUND_START') return 0
  return state.pendingDebts[0]?.from ?? turnActor(state)
}

function log(state: GameState, event: GameEvent) {
  state.lastCommit.push(event)
  state.last100Logs.push(event)
  if (state.last100Logs.length > rules.ui.logLimit) state.last100Logs.shift()
}

export function knownRanks(state: GameState): Record<number, number> {
  if (state.phase !== 'GAME_OVER' || state.abandoned) return {}
  const removed = state.players.filter(p => p.elimination).sort((a, b) =>
    b.elimination!.sequence - a.elimination!.sequence || b.elimination!.netAssets - a.elimination!.netAssets)
  const ranks: Record<number, number> = {}
  if (state.winner !== null) ranks[state.winner] = 1
  removed.forEach((player, index) => {
    const prior = removed[index - 1]
    const tied = prior?.elimination?.sequence === player.elimination?.sequence &&
      prior?.elimination?.netAssets === player.elimination?.netAssets
    ranks[player.id] = tied ? ranks[prior.id] : index + (state.winner === null ? 1 : 2)
  })
  return ranks
}

export function netAssets(state: GameState, actor: number) {
  return Object.values(state.assets).filter(asset => asset.ownerId === actor)
    .reduce((sum, asset) => sum + assetById.get(asset.id)!.purchasePrice - asset.redemptionDue
      + asset.upgradeLedger.reduce((subtotal, level) => subtotal + refund(level), 0),
    state.players[actor].cash)
}

function transfer(state: GameState, { from, to, amount, reason }: Omit<Debt, 'from'> & {from: number | null}) {
  const event = {type:'payment' as const, from, to, amount, reason} as Extract<GameEvent, { type:'payment' }>
  if (!amount) return event
  if (from !== null) state.players[from].cash -= amount
  if (to !== null) state.players[to].cash += amount
  event.fromCash = from === null ? undefined : state.players[from].cash
  event.toCash = to === null ? undefined : state.players[to].cash
  log(state, event)
  return event
}

function charge(state: GameState, debt: Debt) {
  if (state.players[debt.from].cash >= debt.amount) transfer(state, debt)
  else {
    if (!state.pendingDebts.length) state.emergencyPartners = []
    state.pendingDebts.push(debt)
    state.phase = 'DEBT_RESOLUTION'
  }
}

function finishIfDecided(state: GameState): boolean {
  const living = state.players.filter(player => !player.elimination)
  if (living.length > 1 || state.pendingDebts.length > 0) return false
  state.winner = living[0]?.id ?? null
  state.phase = 'GAME_OVER'
  state.continuationStack = []
  state.pendingRolls = 0
  state.decision = null
  state.eventChoice = null
  log(state, { type: 'result', winner: state.winner })
  return true
}

function eliminate(state: GameState, actor: number, voluntary: boolean) {
  const player = state.players[actor]
  const debt = state.pendingDebts[0]
  player.elimination = { round: state.round, cash: player.cash, netAssets: debt?.from === actor ? debt.before ?? netAssets(state, actor) : netAssets(state, actor), voluntary, assets: [], sequence: debt?.from === actor ? debt.batch ?? state.version : state.version }
  player.elimination.assets = ownedAssets(state,actor).map(asset=>({id:asset.id,grade:rules.grades[asset.grade],mortgaged:!!asset.mortgagePrincipal}))
  const retiringWithDebt = debt?.from === actor
  const to = retiringWithDebt ? debt.to : null
  transfer(state, { from: actor, to, amount: Math.min(player.cash, retiringWithDebt ? debt.amount : player.cash), reason: 'liquidation' })
  if (player.cash) transfer(state, { from: actor, to: null, amount: player.cash, reason: 'liquidation' })
  if (retiringWithDebt) state.pendingDebts.shift()
  for (const asset of Object.values(state.assets)) {
    if (asset.ownerId === actor) state.assets[asset.id] = emptyAsset(asset.id)
  }
  player.warning = { confined: false, failures: 0, pass: false }
  player.tokens = emptyTokens()
  player.protection = 0
  player.freeAttacks = []
  player.progress.missions = []
  log(state, { type: 'eliminated', actor })
}

function startTurn(state: GameState) {
  const actor = turnActor(state)
  state.phase = 'TURN_START'
  state.pendingRolls = 1
  state.diceStreak = 0
  state.lastRawDice = null
  state.cardCountThisTurn = 0
  const player = state.players[actor]
  player.initiatedTrade = false
  player.usedFreeAttack = false
  player.ownTurns++
  player.tokens.currentNoBuy = false
  player.tokens.currentNoUpgrade = false
  player.tokens.currentNoBuy = restricted(player, 'noBuy')
  player.tokens.currentNoUpgrade = restricted(player, 'noUpgrade')
  state.effectiveTurn = !player.warning.confined && !statusActive(player, 'skip')
  log(state, { type: 'turn', actor })
  state.phase = 'PRE_ROLL'
  if (statusActive(player, 'skip')) endTurn(state)
}

function endTurn(state: GameState) {
  const ending = state.players[turnActor(state)]
  if (ending && !ending.elimination) {
    log(state,{type:'turnCompleted',actor:ending.id})
    if (ending.protection === ending.ownTurns) ending.protection = 0
    if (ending.tokens.freeze === ending.ownTurns) ending.tokens.freeze = 0
    if (state.effectiveTurn) {
      ending.effectiveTurns++
      if (ending.roleId === 'R05' && ending.effectiveTurns % balance.roles.R05.every === 0) {
        transfer(state, {from:null,to:ending.id,amount:balance.roles.R05.amount,reason:'work'})
      }
    }
  }
  state.phase = 'TURN_END'
  state.eventChoice = null
  state.continuationStack = []
  state.pendingRolls = 0
  state.decision = null
  if (finishIfDecided(state)) return
  do { state.turnIndex++ } while (
    state.turnIndex < state.scheduledOwnTurns.length && state.players[turnActor(state)].elimination
  )
  if (state.turnIndex === state.scheduledOwnTurns.length) {
    state.round++
    state.scheduledOwnTurns = state.turnOrder.filter(id => !state.players[id].elimination)
    state.turnIndex = 0
    beginRound(state)
    return
  }
  startTurn(state)
}

function confine(state: GameState, actor: number) {
  const player = state.players[actor]
  player.position = rules.warning.index
  player.warning.confined = true
  player.warning.failures = 0
  log(state, { type: 'confined', actor })
  if (actor === turnActor(state)) endTurn(state)
}

function release(state: GameState, actor: number) {
  const warning = state.players[actor].warning
  warning.confined = false
  warning.failures = 0
  log(state, { type: 'released', actor })
}

function move(state: GameState, actor: number, steps: number, reward = true) {
  const player = state.players[actor]
  const from = player.position
  const destination = from + steps
  const to = ((destination % board.length) + board.length) % board.length
  player.position = to
  log(state, { type: 'move', actor, from, to, steps })
  if (reward && steps > 0 && destination >= board.length) {
    for (let crossing = 0; crossing < Math.floor(destination / board.length); crossing++) {
      transfer(state, { from: null, to: actor, amount: goReward(player, state.world?.id), reason: 'go' })
    }
  }
  state.continuationStack.push({ type: 'landing', actor })
}

function landing(state: GameState, actor: number) {
  const tile = board[state.players[actor].position]
  if (tile.type === 'go_warning') return confine(state, actor)
  if (tile.type === 'tax') {
    const rate = state.players[actor].roleId === 'R09' ? balance.roles.R09.rate : 0
    return charge(state, { from: actor, to: null, amount: Math.round(tile.amount! * (1 - rate)), reason: 'tax' })
  }
  if (tile.type === 'email' || tile.type === 'announcement') return resolveCard(state, actor, tile.type)
  if (!tile.assetId) return
  const asset = state.assets[tile.assetId]
  if (asset.ownerId === null) {
    if (restricted(state.players[actor], 'noBuy')) return
    state.decision = { assetId: asset.id, type: 'purchase' }
    state.phase = 'WAITING_FOR_DECISION'
    return
  }
  const owner = state.players[asset.ownerId]
  if (asset.mortgagePrincipal || owner.warning.confined) return
  if (owner.id === actor) {
    if (tile.type === 'course' && asset.grade < rules.grades.length - 1 && !restricted(owner, 'noUpgrade')) {
      state.decision = { assetId: asset.id, type: 'upgrade' }
      state.phase = 'WAITING_FOR_DECISION'
    }
    return
  }
  let amount: number
  if (tile.type === 'course') {
    amount = courseFee(state, asset)
  } else {
    const count = assetTiles.filter(candidate => candidate.type === tile.type &&
      state.assets[candidate.assetId].ownerId === owner.id && !state.assets[candidate.assetId].mortgagePrincipal).length
    if (tile.type === 'mtr') amount = balance.mtrFees[count as 1 | 2 | 3 | 4]
    else {
      const raw = state.lastRawDice ?? dice(state.random, 'dice')
      if (!state.lastRawDice) log(state, { type: 'roll', actor, dice: raw, mode: 'utility' })
      amount = total(raw) * balance.utilityDiceMultipliers[count as 1 | 2]
    }
  }
  charge(state, { from: actor, to: owner.id, amount: adjustFee(state, asset, amount, state.players[actor]), reason: tile.type })
}

function drain(state: GameState) {
  while (state.continuationStack.length) {
    const step = state.continuationStack.pop()!
    if (step.type === 'landing') {
      state.phase = 'RESOLVING_TILE'
      landing(state, step.actor)
      if (state.decision || state.eventChoice || state.pendingDebts.length || turnActor(state) !== step.actor || (state.phase as string) === 'GAME_OVER') return
    } else if (step.type === 'releaseAndEnd') {
      release(state, step.actor)
      state.effectiveTurn = true
      endTurn(state)
      return
    } else if (step.type === 'startScheduledTurn') {
      while (state.players[turnActor(state)]?.elimination) state.turnIndex++
      startTurn(state)
      return
    } else if (step.type === 'resumePreRoll') {
      state.phase = 'PRE_ROLL'
    } else if (step.type === 'card') {
      resolveCard(state, step.actor, step.deck)
      if (state.decision || state.eventChoice || state.pendingDebts.length || turnActor(state) !== step.actor) return
    } else {
      if (step.doubles) {
        state.pendingRolls++
        state.continuationStack.push({ type:'afterRoll', actor:step.actor, doubles:false }, {type:'card', actor:step.actor, deck:'group_project'})
        continue
      }
      state.phase = state.pendingRolls ? 'PRE_ROLL' : 'POST_ACTION'
    }
  }
}

function roll(state: GameState, actor: number, trial: boolean) {
  const raw: Dice = state.lastRawDice = dice(state.random, 'dice')
  const doubles = raw[0] === raw[1]
  state.pendingRolls--
  log(state, { type: 'roll', actor, dice: raw, mode: trial ? 'warning' : 'normal' })
  if (trial) {
    if (!doubles) {
      if (++state.players[actor].warning.failures < rules.warning.maxFailedAttempts) return endTurn(state)
      state.continuationStack.push({ type: 'releaseAndEnd', actor })
      charge(state, { from: actor, to: null, amount: rules.warning.fee, reason: 'warning' })
      if (!state.pendingDebts.length) drain(state)
      return
    }
    release(state, actor)
    state.effectiveTurn = true
  } else {
    state.diceStreak = doubles ? state.diceStreak + 1 : 0
    if (state.diceStreak === 3) return confine(state, actor)
  }
  state.continuationStack.push({ type: 'afterRoll', actor, doubles: doubles && !trial })
  state.phase = 'MOVING'
  const player = state.players[actor]
  const half = player.tokens.half || state.world?.id === 'W05'
  player.tokens.half = false
  move(state, actor, half ? Math.ceil(total(raw) / 2) : total(raw))
  drain(state)
}

function setOrder(state: GameState) {
  function order(ids: number[]): number[] {
    if (ids.length === 1) return ids
    const groups = new Map<number, number[]>()
    for (const id of ids) {
      const raw = dice(state.random, 'order')
      log(state, { type: 'order', actor: id, dice: raw })
      const key = total(raw)
      const group = groups.get(key) ?? []
      group.push(id)
      groups.set(key, group)
    }
    return [...groups.keys()].sort((a, b) => b - a).flatMap(key => order(groups.get(key)!))
  }
  state.turnOrder = order(state.players.map(player => player.id))
  state.phase = 'ROUND_START'
}

export function legalActions(state: GameState, actor: number): Action['type'][] {
  if (state.phase === 'GAME_OVER' || !state.players[actor]) return []
  if (state.phase === 'PAUSED') return actor===0 ? ['resume','abandon'] : []
  const actions: Action['type'][] = actor === 0 ? ['abandon', ...(state.scheduledOwnTurns.length ? ['pause' as const] : [])] : []
  if (actor === 0 && !state.trade && !state.players[actor].elimination && state.scheduledOwnTurns.length) actions.push('retire')
  if (decisionActor(state) !== actor || state.players[actor].elimination) return actions
  const player = state.players[actor]
  if (state.phase === 'INITIALIZING') actions.push('setOrder')
  if (state.phase === 'ROUND_START') actions.push('start')
  if (state.trade) {
    actions.push('rejectTrade')
    if (state.trade.replies < rules.trade.maxCounterRounds) actions.push('counterTrade')
    if (validTerms(state, state.trade) && buyerCanPay(state, state.trade)) actions.push('acceptTrade')
    return actions
  }
  const debt = state.pendingDebts[0]
  const management = !player.warning.confined && ['POST_ACTION','PRE_ROLL','WAITING_FOR_DECISION'].includes(state.phase)
  if (management || debt) {
    const owned = ownedAssets(state, actor)
    if (owned.some(a => a.grade > 0)) actions.push('sellGrade')
    if (owned.some(a => a.grade === 0 && !a.mortgagePrincipal)) actions.push('mortgage')
    if (!debt && owned.some(a => a.mortgagePrincipal && a.redemptionDue <= player.cash)) actions.push('redeem')
  }
  if (state.phase === 'DEBT_RESOLUTION' && debt) {
    if (player.cash >= debt.amount) actions.push('settleDebt')
    if (guaranteedCash(state, actor) < debt.amount) actions.push('bankrupt')
    if (ownedAssets(state, actor).some(a => !a.mortgagePrincipal) &&
      state.players.some(p => p.id !== actor && !p.elimination && !state.emergencyPartners.includes(p.id))) actions.push('offerTrade')
  }
  if (management && !player.initiatedTrade &&
    (state.phase === 'POST_ACTION' || state.phase === 'PRE_ROLL' && state.lastRawDice === null)) actions.push('offerTrade')
  if (state.phase === 'WAITING_FOR_DECISION') {
    if (state.eventChoice) return [...actions, state.eventChoice.type === 'course' ? 'chooseCourse' : 'chooseInventory']
    actions.push('decline')
    const decision = state.decision!
    if (decision.type === 'purchase' && player.cash >= purchasePrice(state, decision.assetId, actor)) actions.push('buy')
    if (decision.type === 'upgrade' && !state.assets[decision.assetId].mortgagePrincipal && player.cash >= upgradeCost(state, state.assets[decision.assetId]).pay) actions.push('upgrade')
  }
  if (state.phase === 'POST_ACTION') actions.push('endTurn')
  if (state.phase === 'PRE_ROLL') {
    if (!player.warning.confined) {
      actions.push('roll')
      if ((Object.keys(balance.attacks) as AttackId[]).some(id => canAttack(state, actor, id, player.freeAttacks.includes(id)) || canAttack(state, actor, id, false))) actions.push('attack')
    }
    else {
      actions.push('tryDoubles')
      if (player.warning.pass) actions.push('usePass')
      if (player.cash >= rules.warning.fee) actions.push('payWarning')
    }
  }
  return actions
}

function copyGame(state:GameState):GameState {
  const {eventHistory,tradeHistory,missionHistory,last100Logs,lastCommit,players,assets,...mutable} = state
  return {
    ...structuredClone(mutable), eventHistory:[...eventHistory], tradeHistory:[...tradeHistory],
    missionHistory:[...missionHistory], last100Logs:[...last100Logs], lastCommit:[...lastCommit],
    assets:Object.fromEntries(Object.values(assets).map(a=>[a.id,{...a,upgradeLedger:[...a.upgradeLedger]}])),
    players:players.map(player=>{
      const {progress,...shared}=player
      return {
        ...shared,warning:{...player.warning},tokens:{...player.tokens},freeAttacks:[...player.freeAttacks],
        progress:{...progress,missions:progress.missions.map(slot=>({...slot})),
          completed:[...progress.completed],temporaryAchievements:[...progress.temporaryAchievements],
          curve:[...progress.curve],stat:{...progress.stat,counts:{...progress.stat.counts},attackedBy:[...progress.stat.attackedBy]}},
      }
    }),
  }
}

export function dispatch(state: GameState, command: Command): GameState {
  const { actorId: actor, phase, version, commandId, payload } = command
  if (phase !== state.phase || version !== state.version || !commandId.trim() ||
    !legalActions(state, actor).includes(payload.type)) return state
  if ((payload.type === 'retire' || payload.type === 'abandon') && !payload.confirmed) return state
  if (payload.type === 'offerTrade' && !canOffer(state, actor, payload.terms)) return state
  if (payload.type === 'counterTrade' && !canCounter(state, payload.terms)) return state
  if (payload.type === 'retire' && state.trade) return state
  if (payload.type === 'sellGrade' || payload.type === 'mortgage' || payload.type === 'redeem') {
    const asset = state.assets[payload.assetId]
    if (!asset || asset.ownerId !== actor) return state
    if (payload.type === 'sellGrade' && !asset.grade) return state
    if (payload.type === 'mortgage' && (asset.grade || asset.mortgagePrincipal)) return state
    if (payload.type === 'redeem' && (!asset.mortgagePrincipal || asset.redemptionDue > state.players[actor].cash)) return state
  }
  if (payload.type === 'chooseCourse' && (state.eventChoice?.type !== 'course' || !state.eventChoice.ids.includes(payload.assetId))) return state
  if (payload.type === 'chooseInventory' && payload.replace !== null && !state.players[actor].freeAttacks.includes(payload.replace)) return state
  if (payload.type === 'attack' && !validAttack(state, actor, payload)) return state
  const next = copyGame(state)
  next.version++
  const stamp = command.time !== undefined && Number.isFinite(command.time) ? command.time : null
  if (stamp !== null && next.clock !== null) next.activeTime += Math.max(0,stamp-next.clock)
  next.clock = next.clock !== null && stamp !== null ? Math.max(stamp,next.clock) : next.clock
  if(payload.type==='pause') {
    next.lastCommit=state.lastCommit
    next.pausedPhase=next.phase
    next.phase='PAUSED'
    next.clock=null
    return next
  }
  if(payload.type==='resume') {
    next.lastCommit=state.lastCommit
    next.phase=next.pausedPhase!
    next.pausedPhase=null
    if(!next.players[0].elimination) next.clock=stamp
    return next
  }
  next.lastCommit = []
  switch (payload.type) {
    case 'setOrder': setOrder(next); break
    case 'start':
      next.scheduledOwnTurns = [...next.turnOrder]
      next.clock=stamp
      assignInitialMissions(next)
      beginRound(next)
      break
    case 'roll': roll(next, actor, false); break
    case 'tryDoubles': roll(next, actor, true); break
    case 'payWarning':
      transfer(next, { from: actor, to: null, amount: rules.warning.fee, reason: 'warning' })
      release(next, actor)
      next.effectiveTurn = true
      break
    case 'usePass':
      next.players[actor].warning.pass = false
      release(next, actor)
      next.effectiveTurn = true
      break
    case 'buy': {
      const asset = next.assets[next.decision!.assetId]
      transfer(next, { from: actor, to: null, amount: purchasePrice(next, asset.id, actor), reason: 'purchase' })
      asset.ownerId = actor
      log(next, { type: 'purchase', actor, assetId: asset.id })
      next.decision = null
      drain(next)
      break
    }
    case 'upgrade': {
      const asset = next.assets[next.decision!.assetId]
      const {pay, refundBase} = upgradeCost(next, asset)
      transfer(next, {from: actor, to: null, amount: pay, reason: 'upgrade'})
      next.players[actor].tokens.freeUpgrade = false
      asset.upgradeLedger.push({paid:pay, refundBase})
      asset.grade++
      log(next,{type:'upgraded',actor,assetId:asset.id})
      next.decision = null
      drain(next)
      break
    }
    case 'sellGrade': {
      const asset = next.assets[payload.assetId]
      const amount = refund(asset.upgradeLedger.pop()!)
      asset.grade--
      transfer(next, {from: null, to: actor, amount, reason: 'sellGrade'})
      break
    }
    case 'mortgage': {
      const asset = next.assets[payload.assetId]
      asset.mortgagePrincipal = mortgagePrincipal(asset)
      asset.redemptionDue = Math.round(asset.mortgagePrincipal * rules.redemptionMultiplier)
      transfer(next, {from: null, to: actor, amount: asset.mortgagePrincipal, reason: 'mortgage'})
      break
    }
    case 'redeem': {
      const asset = next.assets[payload.assetId]
      transfer(next, {from: actor, to: null, amount: asset.redemptionDue, reason: 'redeem'})
      asset.redemptionDue = asset.mortgagePrincipal = 0
      break
    }
    case 'offerTrade': {
      const terms = structuredClone(payload.terms)
      const responder = terms.buyer === actor ? terms.seller : terms.buyer
      if (next.phase === 'DEBT_RESOLUTION') next.emergencyPartners.push(responder)
      else next.players[actor].initiatedTrade = true
      next.trade = {...terms, responder, replies: 0, resume: next.phase}
      next.phase = 'TRADING'
      next.tradeHistory.push({actor, terms, stage: 'propose'})
      break
    }
    case 'counterTrade': {
      const trade = next.trade!
      const terms = structuredClone(payload.terms)
      next.trade = {...trade, ...terms, replies: trade.replies + 1,
        responder: terms.buyer === actor ? terms.seller : terms.buyer}
      next.tradeHistory.push({actor, terms, stage: 'counter'})
      break
    }
    case 'acceptTrade':
    case 'rejectTrade': {
      const trade = next.trade!
      if (payload.type === 'acceptTrade') {
        transfer(next, {from: trade.buyer, to: trade.seller, amount: trade.amount, reason: 'trade'})
        for (const id of trade.assetIds) next.assets[id].ownerId = trade.buyer
        log(next,{type:'tradeSettled',buyer:trade.buyer,seller:trade.seller,assetIds:[...trade.assetIds]})
      }
      const {buyer, seller, assetIds, amount} = trade
      next.tradeHistory.push({actor, terms: {buyer, seller, assetIds, amount}, stage: payload.type})
      next.phase = trade.resume
      next.trade = null
      break
    }
    case 'settleDebt':
      transfer(next, next.pendingDebts.shift()!)
      advanceDebts(next)
      break
    case 'chooseCourse': {
      next.eventChoice = null
      const destination = assetById.get(payload.assetId)!.index
      move(next, actor, (destination - next.players[actor].position + board.length) % board.length)
      drain(next)
      break
    }
    case 'chooseInventory': {
      const choice = next.eventChoice!
      if (choice.type === 'inventory' && payload.replace !== null) {
        const inventory = next.players[actor].freeAttacks
        inventory[inventory.indexOf(payload.replace)] = choice.attack
      }
      next.eventChoice = null
      drain(next)
      break
    }
    case 'attack':
      executeAttack(next, actor, payload)
      break
    case 'decline':
      next.decision = null
      drain(next)
      break
    case 'endTurn': endTurn(next); break
    case 'retire':
    case 'bankrupt':
      eliminate(next, actor, payload.type === 'retire')
      if (state.pendingDebts.length && state.pendingDebts[0].from === actor) advanceDebts(next)
      else if (!next.pendingDebts.length && !finishIfDecided(next) && actor === turnActor(next)) endTurn(next)
      break
    case 'abandon':
      next.abandoned = true
      next.phase = 'GAME_OVER'
      next.continuationStack = []
      next.pendingDebts = []
      next.trade = null
      next.pendingRolls = 0
      next.decision = null
      next.eventChoice = null
      break
  }
  if (next.phase==='GAME_OVER' || next.players[0].elimination) next.clock=null
  commitProgress(next,[...next.lastCommit],id=>netAssets(next,id),(id,amount,mission)=>{
    next.missionHistory.push({actor:id,id:mission,amount,round:next.round})
    return transfer(next,{from:null,to:id,amount,reason:mission})
  },state.round)
  return next
}

function recordEffect(state: GameState, event: GameState['eventHistory'][number]) {
  state.eventHistory.push(event)
  log(state, event)
}

function draw(state: GameState, deck: Deck | 'world'): string {
  if (!state.decks[deck].length) {
    const ids = deck === 'world' ? worldEvents.map(event => event.id) : deckIds[deck]
    state.decks[deck] = shuffle(ids, state.random, deck === 'world' ? 'world' : 'cards')
  }
  return state.decks[deck].pop()!
}

function directCash(state: GameState, actor: number, amount: number, reason: string) {
  if (amount < 0) charge(state, {from:actor, to:null, amount:eventLoss(state.players[actor], -amount), reason})
  else transfer(state, {from:null,to:actor,amount,reason})
}

function applyForfeitGrade(asset: Asset) {
  asset.grade--
  asset.upgradeLedger.pop()
}

function beginBatch(state: GameState, actors: number[], amount: number, reason: string) {
  state.pendingDebts = actors.map(from => ({
    from, to:null, amount:eventLoss(state.players[from], amount), reason,
    before: netAssets(state, from), batch: state.version,
  }))
  advanceDebts(state)
}

function advanceDebts(state: GameState) {
  state.emergencyPartners = []
  while (state.pendingDebts.length && state.players[state.pendingDebts[0].from].cash >= state.pendingDebts[0].amount) {
    transfer(state, state.pendingDebts.shift()!)
  }
  if (state.pendingDebts.length) {
    state.phase = 'DEBT_RESOLUTION'
    return
  }
  if (finishIfDecided(state)) return
  if (state.continuationStack.at(-1)?.type !== 'startScheduledTurn' && state.players[turnActor(state)]?.elimination) {
    endTurn(state)
    return
  }
  state.phase = 'RESOLVING_TILE'
  drain(state)
}

function beginRound(state: GameState) {
  state.phase = 'ROUND_START'
  if (state.world && state.round > state.world.lastRound) state.world = null
  state.continuationStack.push({type:'startScheduledTurn'})
  if (!state.world && state.round >= rules.world.firstEligibleRound && state.round > state.quietThrough &&
    random(state.random, 'world') < rules.world.triggerProbability) {
    const id = draw(state, 'world') as WorldId
    const event = worldEvents.find(item => item.id === id)!
    recordEffect(state, {type:'world', actor:null, id})
    const lastRound = state.round + Math.max(1, event.durationRounds) - 1
    state.quietThrough = lastRound + rules.world.minQuietRounds
    if (event.durationRounds) state.world = {id, lastRound}
    const living = state.players.filter(player => !player.elimination)
    if (id === 'W01') {
      for (const player of living) directCash(state, player.id, balance.globalEvents.W01.amount, id)
    }
    if (id === 'W07') {
      beginBatch(state, living.map(player => player.id), -balance.globalEvents.W07.amount, id)
      return
    }
  }
  drain(state)
}

function resolveCard(state: GameState, actor: number, deck: Deck) {
  if (state.cardCountThisTurn >= rules.maxCardsPerOwnTurn) return
  state.phase = 'RESOLVING_EVENT'
  state.cardCountThisTurn++
  const id = draw(state, deck) as keyof typeof balance.cards
  const card = cards.find(item => item.id === id)!
  const params = balance.cards[id]
  const player = state.players[actor]
  recordEffect(state, {type:'card', actor, id})
  switch (card.effect) {
    case 'CASH':
      if ('amount' in params) directCash(state,actor,params.amount,id)
      break
    case 'EXTRA_ROLL':
      if ('rolls' in params) state.pendingRolls += params.rolls
      break
    case 'FREE_UPGRADE': player.tokens.freeUpgrade = true; break
    case 'RENT_WAIVER': player.tokens.waiver = true; break
    case 'HALF_NEXT_ROLL': player.tokens.half = true; break
    case 'WARNING_PASS': player.warning.pass = true; break
    case 'JAIL': confine(state,actor); break
    case 'SKIP_NEXT': scheduleStatus(player,'skip','turns' in params ? params.turns : 1); break
    case 'NO_UPGRADE': scheduleStatus(player,'noUpgrade','turns' in params ? params.turns : 1); break
    case 'RELATIVE_MOVE':
      if ('steps' in params) move(state, actor, params.steps)
      break
    case 'TELEPORT':
      if ('destination' in params) move(state,actor,params.destination - player.position,params.goReward)
      break
    case 'RANDOM_GRADE_DOWN': {
      const eligible = ownedAssets(state,actor).filter(asset => asset.grade > 0 && !asset.mortgagePrincipal)
      if (eligible.length) applyForfeitGrade(eligible[Math.floor(random(state.random,'cards') * eligible.length)])
      break
    }
    case 'LOWEST_GRADE_FINE': {
      const config = balance.cards.A15
      const ranks = state.players.filter(p => !p.elimination).flatMap(p => {
        const eligible = ownedAssets(state,p.id).filter(a => assetById.get(a.id)?.type === 'course' && !a.mortgagePrincipal)
        if (!eligible.length) return []
        const sum = eligible.reduce((value, a) => value + config.gradePoints[rules.grades[a.grade] as keyof typeof config.gradePoints], 0)
        return [{id:p.id, mean:sum / eligible.length}]
      })
      const minimum = Math.min(...ranks.map(rank => rank.mean))
      if (ranks.length) beginBatch(state,ranks.filter(rank => rank.mean === minimum).map(rank => rank.id),config.amount,id)
      break
    }
    case 'FREE_ATTACK': {
      if (!('attackId' in params)) break
      const attack = params.attackId as AttackId
      if (player.freeAttacks.includes(attack)) break
      if (player.freeAttacks.length < rules.attack.maxStoredFree) player.freeAttacks.push(attack)
      else {
        state.eventChoice = {type:'inventory', attack}
        state.phase = 'WAITING_FOR_DECISION'
      }
      break
    }
    case 'NEAREST_FREE_COURSE':
    case 'RANDOM_FREE_COURSE':
    case 'CHOOSE_UNOWNED_COURSE': {
      const remaining = assetTiles.filter(tile => tile.type === 'course' && state.assets[tile.assetId].ownerId === null)
      if (!remaining.length) {
        if ('fallbackCash' in params) directCash(state,actor,params.fallbackCash,id)
      } else if (card.effect === 'CHOOSE_UNOWNED_COURSE') {
        state.eventChoice = {type:'course', ids:remaining.map(tile => tile.assetId)}
        state.phase = 'WAITING_FOR_DECISION'
      } else {
        const clockwise = (index: number) => (index - player.position + board.length) % board.length
        const candidates = remaining.map(tile => {
          const forward = clockwise(tile.index)
          return {tile, steps: forward <= board.length / 2 ? forward : forward - board.length}
        }).sort((a,b) => Math.abs(a.steps) - Math.abs(b.steps) || b.steps - a.steps)
        const selection = card.effect === 'NEAREST_FREE_COURSE' ? candidates[0] :
          candidates[Math.floor(random(state.random,'cards') * candidates.length)]
        if (card.effect === 'NEAREST_FREE_COURSE') {
          move(state,actor,selection.steps)
          state.continuationStack.pop()
        }
        state.assets[selection.tile.assetId].ownerId = actor
        log(state,{type:'purchase', actor, assetId:selection.tile.assetId})
      }
      break
    }
    default: throw new Error('Unhandled card ' + id)
  }
}

type AttackAction = Extract<Action,{type:'attack'}>

function validAttack(state: GameState, actor: number, action: AttackAction) {
  if (!canAttack(state,actor,action.id,action.free)) return false
  const eligible = attackTargets(state,actor,action.id)
  if (action.target === null) return action.free && eligible.length === 0 && action.confirmedDiscard === true
  if (!eligible.some(player => player.id === action.target)) return false
  if (action.id !== 'B') return true
  const asset = state.assets[action.assetId ?? '']
  return !!asset && asset.ownerId === action.target && asset.grade > 0 && !asset.mortgagePrincipal
}

function executeAttack(state: GameState, actor: number, action: AttackAction) {
  const {id, free, target} = action
  const player = state.players[actor]
  const config = balance.attacks[id]
  if (free) {
    player.freeAttacks = player.freeAttacks.filter(attack => attack !== id)
    player.usedFreeAttack = true
  } else {
    player.paidAttackLastTurn = player.ownTurns
    transfer(state,{from:actor,to:null,amount:config.cost,reason:'attack'})
  }
  const report = (outcome: 'miss' | 'immune' | 'success' | 'discard') =>
    recordEffect(state,{type:'attack',actor,target,id,outcome})
  if (target === null) return report('discard')
  if (random(state.random,'attack') >= config.successRate) return report('miss')
  const victim = state.players[target]
  if (victim.roleId === 'R10' && random(state.random,'attack') < balance.roles.R10.chance) return report('immune')
  report('success')
  victim.protection = victim.ownTurns + 1
  switch (id) {
    case 'A': confine(state,target); break
    case 'B': applyForfeitGrade(state.assets[action.assetId!]); break
    case 'C': scheduleStatus(victim,'skip',balance.attacks.C.turns); break
    case 'D': scheduleStatus(victim,'freeze',balance.attacks.D.turns); break
    case 'E': victim.tokens.half = true; break
    case 'F':
      state.continuationStack.push({type:'resumePreRoll'})
      charge(state,{from:target,to:null,amount:balance.attacks.F.amount,reason:'attackFine'})
      if (!state.pendingDebts.length) drain(state)
      break
    case 'G': scheduleStatus(victim,'noBuy',balance.attacks.G.turns); break
    case 'H': scheduleStatus(victim,'noUpgrade',balance.attacks.H.turns); break
  }
}
