import { cards, roles, worldEvents } from '../data/config'

export const cueNames=['roll','coin','buy','upgrade','card','attack','shield','warning','eliminate','victory'] as const
export type Cue=typeof cueNames[number]
const urls=new Map<string,string>()
let pending:Promise<void>|null=null
const path=(name:string)=>'/assets/'+name
export const localAsset=(name:string)=>urls.get(path(name))??path(name)
const paths=[
  'scenes/hong-kong.svg',
  ...roles.flatMap(role=>['','-avatar','-token','-joy','-worried'].map(suffix=>'victor/'+role.id+suffix+'.svg')),
  ...[...cards,...worldEvents].map(item=>item.illustrationKey),
  ...['campus-evening',...cueNames].map(name=>'audio/'+name+'.wav'),
]
export function preloadAssets() {
  if(pending) return pending
  pending=Promise.all(paths.map(async name=>{
    const url=path(name)
    if(urls.has(url))return
    const response=await fetch(url)
    if(!response.ok)throw Error(url+' '+response.status)
    urls.set(url,URL.createObjectURL(await response.blob()))
  })).then(()=>undefined).catch(error=>{pending=null;throw error})
  return pending
}
