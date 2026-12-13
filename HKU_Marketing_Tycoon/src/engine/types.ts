import type { AttackId, Deck, EffectStatus, WorldId } from './effects'
import type { Progress } from './progress'
import type { Dice, RandomStreams } from './random'

export type Phase = 'INITIALIZING' | 'ROUND_START' | 'TURN_START' | 'PRE_ROLL'
  | 'ROLLING_DICE' | 'MOVING' | 'RESOLVING_TILE' | 'WAITING_FOR_DECISION' | 'RESOLVING_EVENT'
  | 'POST_ACTION' | 'TURN_END' | 'GAME_OVER' | 'DEBT_RESOLUTION' | 'TRADING' | 'PAUSED' | 'ELIMINATED'
export type Difficulty = 'easy' | 'normal' | 'hard'
export interface SetupPlayer { name: string; difficulty: Difficulty | null }
export interface Player extends SetupPlayer {
  id: number
  roleId: string
  cash: number
  position: number
  warning: { confined: boolean; failures: number; pass: boolean }
  ownTurns: number
  initiatedTrade: boolean
  effectiveTurns: number
  progress: Progress
  tokens: Record<EffectStatus, number> & {noBuyDuration:number; noUpgradeDuration:number;
    currentNoBuy:boolean; currentNoUpgrade:boolean; half:boolean; waiver:boolean; freeUpgrade:boolean}
  protection: number
  paidAttackLastTurn: number
  usedFreeAttack: boolean
  freeAttacks: AttackId[]
  elimination: { round: number; cash: number; netAssets: number; voluntary: boolean; sequence: number; assets: {id:string;grade:string;mortgaged:boolean}[] } | null
}
export interface Asset {
  id: string
  ownerId: number | null
  grade: number
  upgradeLedger: { paid: number; refundBase: number }[]
  mortgagePrincipal: number
  redemptionDue: number
}
export type GameEvent =
  | { type: 'order'; actor: number; dice: Dice }
  | { type: 'turn'; actor: number }
  | { type: 'roll'; actor: number; dice: Dice; mode: 'normal' | 'warning' | 'utility' }
  | { type: 'move'; actor: number; from: number; to: number; steps: number }
  | { type: 'payment'; from: number | null; to: number | null; amount: number; reason: string; fromCash?: number; toCash?: number }
  | { type: 'purchase'; actor: number; assetId: string }
  | { type:'upgraded'; actor:number; assetId:string }
  | { type:'tradeSettled'; buyer:number; seller:number; assetIds:string[] }
  | { type:'turnCompleted'; actor:number }
  | { type: 'confined' | 'released' | 'eliminated'; actor: number }
  | { type: 'card' | 'world'; actor: number | null; id: string }
  | { type: 'attack'; actor: number; target: number | null; id: AttackId; outcome: 'miss' | 'immune' | 'success' | 'discard' }
  | { type: 'result'; winner: number | null }
export interface Debt { from: number; to: number | null; amount: number; reason: string; before?: number; batch?: number }
export type Continuation =
  | { type: 'landing'; actor: number }
  | { type: 'afterRoll'; actor: number; doubles: boolean }
  | { type: 'releaseAndEnd'; actor: number }
  | { type: 'card'; actor: number; deck: Deck }
  | { type: 'startScheduledTurn' }
  | { type: 'resumePreRoll' }
export type TradeTerms = { buyer: number; seller: number; assetIds: string[]; amount: number }
export interface Trade extends TradeTerms { responder: number; replies: number; resume: Phase }
export interface GameState {
  gameId: string
  seed: number
  random: RandomStreams
  version: number
  phase: Phase
  pausedPhase: Phase | null
  activeTime: number
  clock: number | null
  round: number
  turnOrder: number[]
  turnIndex: number
  effectiveTurn: boolean
  scheduledOwnTurns: number[]
  players: Player[]
  assets: Record<string, Asset>
  continuationStack: Continuation[]
  pendingRolls: number
  diceStreak: number
  lastRawDice: Dice | null
  cardCountThisTurn: number
  pendingDebts: Debt[]
  decks: Record<Deck | 'world', string[]>
  world: { id: WorldId; lastRound: number } | null
  quietThrough: number
  eventHistory: Extract<GameEvent, {type:'card' | 'world' | 'attack'}>[]
  eventChoice: { type: 'course'; ids: string[] } | { type: 'inventory'; attack: AttackId } | null
  decision: { assetId: string; type: 'purchase' | 'upgrade' } | null
  trade: Trade | null
  tradeHistory: { actor: number; terms: TradeTerms; stage: string }[]
  emergencyPartners: number[]
  last100Logs: GameEvent[]
  lastCommit: GameEvent[]
  missionHistory: {actor:number; id:string; amount:number; round:number}[]
  winner: number | null
  abandoned: boolean
}
export type Action =
  | { type: 'setOrder' | 'start' | 'pause' | 'resume' | 'roll' | 'buy' | 'decline' | 'endTurn' | 'payWarning' | 'usePass' | 'tryDoubles' | 'bankrupt' | 'upgrade' | 'settleDebt' | 'acceptTrade' | 'rejectTrade' }
  | { type: 'chooseCourse'; assetId: string }
  | { type: 'chooseInventory'; replace: AttackId | null }
  | { type: 'attack'; id: AttackId; free: boolean; target: number | null; assetId?: string; confirmedDiscard?: boolean }
  | { type: 'sellGrade' | 'mortgage' | 'redeem'; assetId: string }
  | { type: 'offerTrade' | 'counterTrade'; terms: TradeTerms }
  | { type: 'retire' | 'abandon'; confirmed: boolean }
export type Command = {
  actorId: number
  phase: Phase
  version: number
  commandId: string
  time?: number
  payload: Action
}
