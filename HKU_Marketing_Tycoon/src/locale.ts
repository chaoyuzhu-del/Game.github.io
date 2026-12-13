import { createContext, useContext } from 'react'
import { attacks, balance, cards, roles, worldEvents } from './data/config'

export type Language='zh'|'en'
export const Locale=createContext<Language>('zh')
export const useLocale=()=>{
  const language=useContext(Locale)
  return {language,t:(zh:string,en:string)=>language==='zh'?zh:en,
    name:(item:{nameZh:string;nameEn:string})=>language==='zh'?item.nameZh:item.nameEn}
}
export const currency=(amount:number)=>'HK$'+amount.toLocaleString('en-HK')
const parameters=['HK$12,000','HK$10,000','HK$9,000','HK$8,000','HK$7,000','HK$6,000','HK$5,000','HK$4,000','HK$3,000','HK$2,000']

export function effectDescription(id:string,language:Language) {
  const item=[...cards,...worldEvents,...attacks,...roles].find(entry=>entry.id===id)
  if(!item) return id
  let text=language==='zh'?item.descriptionZh:item.descriptionEn
  const config=balance.cards[id as keyof typeof balance.cards] ?? balance.globalEvents[id as keyof typeof balance.globalEvents]
  if(config && ('amount' in config || 'fallbackCash' in config)){
    const amount=Math.abs('amount' in config ? config.amount : config.fallbackCash)
    for(const formatted of parameters){
      if(text.includes(formatted)){text=text.replace(formatted,currency(amount));break}
    }
  }
  if(id==='W10')text=text.replace('30%',Math.round((1-balance.globalEvents.W10.factor)*100)+'%')
  return text
}
