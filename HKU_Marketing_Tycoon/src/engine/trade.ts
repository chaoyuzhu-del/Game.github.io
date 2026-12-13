import { rules } from '../data/config'
import type { GameState, TradeTerms } from './types'

export function validTerms(state: GameState, terms: TradeTerms): boolean {
  const { buyer, seller, amount, assetIds } = terms
  if (buyer === seller || !state.players[buyer] || !state.players[seller] ||
    state.players[buyer].elimination || state.players[seller].elimination ||
    !Number.isSafeInteger(amount) || amount <= 0 ||
    !assetIds.length || new Set(assetIds).size !== assetIds.length) return false
  if (state.phase !== 'DEBT_RESOLUTION' && state.trade?.resume !== 'DEBT_RESOLUTION' &&
    (state.players[buyer].warning.confined || state.players[seller].warning.confined)) return false
  return assetIds.every(id => {
    const asset = state.assets[id]
    return asset?.ownerId === seller && asset.grade === 0 && !asset.mortgagePrincipal
  })
}

export function buyerCanPay(state: GameState, terms: TradeTerms): boolean {
  const reserve = state.pendingDebts.slice(1).filter(debt => debt.from === terms.buyer)
    .reduce((sum, debt) => sum + debt.amount, 0)
  return state.players[terms.buyer].cash - reserve >= terms.amount
}

export function canOffer(state: GameState, actor: number, terms: TradeTerms) {
  if (!validTerms(state, terms) || ![terms.buyer, terms.seller].includes(actor)) return false
  const partner = terms.buyer === actor ? terms.seller : terms.buyer
  return state.phase === 'DEBT_RESOLUTION' ? !state.emergencyPartners.includes(partner) && terms.seller === actor :
    !state.players[actor].initiatedTrade
}

export function canCounter(state: GameState, terms: TradeTerms) {
  const trade = state.trade
  return !!trade && trade.replies < rules.trade.maxCounterRounds && trade.seller === terms.seller &&
    trade.buyer === terms.buyer && validTerms(state, terms)
}
