import boardData from '../../data/board.json'
import courses from '../../data/courses.json'
import rules from '../../data/game_rules.json'
import balance from '../../data/balance_config.json'
import roles from '../../data/characters.json'
import cards from '../../data/event_cards.json'
import worldEvents from '../../data/global_events.json'
import attacks from '../../data/attacks.json'
import missions from '../../data/missions.json'
import achievements from '../../data/achievements.json'

type Group = keyof typeof rules.groupColors
export type TileType = 'go' | 'course' | 'announcement' | 'email' | 'warning' | 'tax' | 'mtr' | 'utility' | 'rest' | 'go_warning'
export interface Tile {
  index: number
  type: TileType
  nameZh: string
  nameEn: string
  shortEn?: string
  group?: Group
  assetId?: string
  purchasePrice?: number
  amount?: number
}
export interface AssetTile extends Tile {
  type: 'course' | 'mtr' | 'utility'
  assetId: string
  purchasePrice: number
}
export const board = boardData as Tile[]
export const assetTiles = board.filter((tile): tile is AssetTile => !!tile.assetId)
export const assetById = new Map(assetTiles.map(tile => [tile.assetId, tile]))
export { courses, rules, balance, roles, cards, worldEvents, attacks, missions, achievements }

export function validateConfig() {
  function require(condition: unknown, detail: string): asserts condition {
    if (!condition) throw new Error(`Invalid game data: ${detail}`)
  }
  const fixed = 'go MSMK7013 announcement MSMK7032 tax MTR01 MSMK7023 email MSMK7029 MSMK7034 warning MSMK7011 U01 MSMK7025 MSMK7015 MTR02 MSMK7024 announcement MSMK7028 MSMK7031 rest MSMK7027 email MSMK7041 MSMK7045 MTR03 MSMK7016 MSMK7021 U02 MSMK7044 go_warning MSMK7001 MSMK7004 announcement MSMK7002 MTR04 email MSMK7003 tax MSMK7005'.split(' ')
  const prices = [6000, 7000, 20000, 8000, 9000, 10000, 11000, 15000, 12000, 13000, 20000, 14000, 15000, 16000, 18000, 19000, 20000, 20000, 24000, 25000, 15000, 26000, 30000, 32000, 34000, 20000, 36000, 45000]
  require(board.length === 40 && board.every((tile, i) => tile.index === i && (tile.assetId ?? tile.type) === fixed[i]), 'fixed board order')
  require(assetTiles.length === 28 && assetById.size === 28 && assetTiles.every((tile, i) =>
    tile.purchasePrice === prices[i] && tile.type === (tile.assetId.startsWith('MSMK') ? 'course' : tile.assetId.startsWith('MTR') ? 'mtr' : 'utility')), 'asset types and fixed prices')
  require(rules.initialCash === 150000 && rules.goReward === 20000 && board[0].amount === rules.goReward
    && rules.tuition === 20000 && board[4].amount === rules.tuition
    && rules.luxuryTax === 10000 && board[38].amount === rules.luxuryTax, 'fixed cash rules')
  require(courses.length === 30 && new Set(courses.map(c => c.id)).size === 30 && courses.filter(c => c.category === 'core').length === 5, 'course database')
  require(!courses.some(c => c.id === 'MSMK7033') && courses.filter(c => c.playable).length === 22
    && courses.every(c => c.playable
      ? board[c.boardIndex ?? -1]?.assetId === c.id && assetById.get(c.id)?.purchasePrice === c.purchasePrice && assetById.get(c.id)?.group === c.group
      : c.boardIndex === null && !assetById.has(c.id)), 'course references')
  require(Object.keys(rules.groupColors).every((group, i) => assetTiles.filter(tile => tile.group === group).length === [2,3,3,3,3,3,4,1][i])
    && rules.groupBonusExcluded.length === 1 && rules.groupBonusExcluded.includes('MSMK7005'), 'color groups')
  function ids(list: {id: string; nameZh: string; nameEn: string}[], prefix: string, count: number) {
    require(list.length === count && new Set(list.map(entry => entry.id)).size === count
      && list.every((entry, i) => entry.nameZh && entry.nameEn &&
        entry.id === (prefix ? prefix + String(i + 1).padStart(2, '0') : String.fromCharCode(65 + i))), `${prefix || 'attack'} IDs and names`)
  }
  ids(roles, 'R', 11)
  ids(attacks, '', 8)
  ids(cards.filter(c => c.deck === 'email'), 'E', 22)
  ids(cards.filter(c => c.deck === 'announcement'), 'A', 24)
  ids(cards.filter(c => c.deck === 'group_project'), 'G', 14)
  require(cards.length === 60, 'ordinary deck total')
  ids(worldEvents, 'W', 12)
  ids(missions, 'M', 24)
  ids(achievements, 'P', 20)
  function checkRef(ref: string, id: string, table: keyof typeof balance) {
    require(ref === `${table}.${id}` && Object.hasOwn(Object(balance[table]), id), ref)
  }
  roles.forEach(entry => checkRef(entry.paramsRef, entry.id, 'roles'))
  attacks.forEach(entry => checkRef(entry.paramsRef, entry.id, 'attacks'))
  cards.forEach(entry => checkRef(entry.paramsRef, entry.id, 'cards'))
  worldEvents.forEach(entry => checkRef(entry.paramsRef, entry.id, 'globalEvents'))
  missions.forEach(entry => checkRef(entry.rewardRef, entry.id, 'missionRewards'))
  require(Object.values(balance.cards).every(card => !('attackId' in card) || attacks.some(attack => attack.id === card.attackId)), 'free attack references')
  for (const entry of [...roles, ...attacks, ...cards, ...worldEvents, ...missions, ...achievements]) {
    require(entry.descriptionZh.trim() && entry.descriptionEn.trim(), entry.id)
  }
  require([...board, ...courses].every(entry => entry.nameZh.trim() && entry.nameEn.trim()), 'bilingual board')
}
validateConfig()
