import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'
import { build } from 'esbuild'

const config=JSON.parse(readFileSync('data/game_rules.json','utf8'))
const samples=process.argv.includes('--smoke')?2:config.test.gamesPerHomogeneousConfig
const difficulty=['easy','normal','hard']
const runs=[]
for(let size=2;size<=6;size++){
  for(const [skill,level] of difficulty.entries()){
    for(let i=0;i<samples;i++)runs.push({label:size+'-'+level,seed:70250000+size*10000+skill*100+i,difficulties:Array(size).fill(level)})
  }
}
for(let i=0;i<(samples===2?3:60);i++){
  const size=3+i%4
  runs.push({label:'mixed',seed:70500000+i,difficulties:Array.from({length:size},(_,seat)=>difficulty[(i+seat)%3])})
}
for(let i=0;i<(samples===2?2:30);i++){
  runs.push({label:'role-combinations',seed:70600000+i,difficulties:Array(4).fill('normal'),
    roles:Array.from({length:4},(_,seat)=>'R'+String(1+(i+seat*3)%11).padStart(2,'0'))})
}
for(let i=0;i<(samples===2?2:30);i++){
  runs.push({label:'extreme-cash',seed:70700000+i,difficulties:Array(2+i%5).fill('hard'),extreme:true})
}
const variant=process.argv.includes('--baseline')?'baseline':process.argv.includes('--intermediate')?'intermediate':'adjusted'
const balanceFile=variant==='baseline'?'docs/results/balance-before.json':variant==='intermediate'?
  'docs/results/balance-intermediate.json':'data/balance_config.json'
const configBytes=readFileSync(balanceFile)
function originalStrategy(source){
  return source
    .replace(/  const special=.*\n/, '')
    .replace('+special', '')
    .replace('a.listed * (Object.values(balance.courseRentMultipliers)[a.grade+1]-Object.values(balance.courseRentMultipliers)[a.grade])',
      'a.listed * [0.2,0.4,0.5,0.55][a.grade]')
    .replace(/    const task=view.difficulty=.*\n      \? balance.missionRewards.M01.*\n/, '')
    .replace('(gain+task)/Math.max(price,1)', 'gain/Math.max(price,1)')
    .replace(/view.proposals.filter\(terms=>\{\n      if\(terms.buyer.*?\n    \}\),/s,
      'view.proposals.filter(terms=>terms.buyer===view.actor && view.cash-terms.amount>cushion*0.8),')
}
const variants={
  name:'simulation-config',
  setup(build){
    build.onLoad({filter:/balance_config\.json$/},()=>({contents:configBytes,loader:'json'}))
    if(variant==='baseline')build.onLoad({filter:/[/\\]ai[/\\]strategy\.ts$/},args=>({
      contents:originalStrategy(readFileSync(args.path,'utf8')),loader:'ts',
    }))
  },
}
const result=await build({entryPoints:['tests/simulation/match.ts'],bundle:true,platform:'node',format:'esm',write:false,plugins:[variants]})
const code=new URL('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
const threads=Math.max(1,Math.min(Number(process.env.HKU_SIM_WORKERS)||availableParallelism(),12,runs.length))
const results=[]
const shards=Array.from({length:threads},(_,i)=>runs.filter((_,n)=>n%threads===i))
const start=performance.now()
await Promise.all(shards.map(workerData=>new Promise((resolve,reject)=>{
  const worker=new Worker(code,{workerData})
  worker.on('message',message=>{
    if(message.error)reject(Error(message.error))
    if(message.match){
      results.push(message.match)
      if(results.length%100===0 || results.length===runs.length)console.log(results.length+'/'+runs.length+' completed')
    }
  })
  worker.on('error',reject)
  worker.on('exit',status=>status===0?resolve():reject(Error('Simulator worker exited '+status)))
})))
results.sort((a,b)=>a.seed-b.seed)
const avg=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null
const q=(xs,p)=>xs.length?xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]:null
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const groups=Object.fromEntries(Object.entries(Object.groupBy(results,row=>row.label)).map(([label,rows])=>{
  const done=rows.filter(r=>r.result!=='timeout')
  const rounds=done.map(r=>r.rounds)
  const players=rows.flatMap(r=>r.players)
  return [label,{
    count:rows.length,completed:done.length,draws:rows.filter(r=>r.result==='draw').length,timeouts:rows.length-done.length,
    roundsMean:avg(rounds),roundsMedian:q(rounds,.5),roundsP90:q(rounds,.9),
    firstEliminationMedian:q(rows.flatMap(r=>r.firstElimination===null?[]:[r.firstElimination]),.5),
    playerAssetIncomeMean:avg(players.map(p=>p.rent)), totalAssetIncome:sum(players.map(p=>p.rent)),
    totalCourseIncome:sum(players.map(p=>p.courseRent)),totalInvestment:sum(players.map(p=>p.investment)),
    gradeDToAPlus:[0,1,2,3,4].map(i=>sum(rows.map(r=>r.grades[i]))),
    attempts:sum(players.map(p=>p.attacks)),baseSuccess:sum(players.map(p=>p.baseSuccess)),
    immunities:sum(players.map(p=>p.immunities)), landed:sum(players.map(p=>p.landed)),
    trades:sum(players.map(p=>p.trades))/2, tradeAttempts:sum(rows.map(r=>r.tradeAttempts)),
    finalCashMean:avg(rows.map(r=>r.cash)),peakObservedTotalCashMean:avg(rows.map(r=>r.maxCash)),
  }]
}))
const appearances=results.flatMap(row=>row.players)
function winsBy(key,players){
  return Object.fromEntries(Object.entries(Object.groupBy(players,p=>p[key])).map(([id,rows])=>
    [id,{appearances:rows.length,wins:rows.filter(p=>p.won).length,winRate:rows.filter(p=>p.won).length/rows.length}]))
}
const report={
  version:config.schemaVersion,balanceSHA256:createHash('sha256').update(configBytes).digest('hex'),
  node:process.version,platform:process.platform,arch:process.arch,threads,elapsedMs:Math.round(performance.now()-start),
  games:results.length,groups,byRole:winsBy('role',appearances),
  mixedWinRate:winsBy('difficulty',results.filter(r=>r.label==='mixed').flatMap(r=>r.players)),
  matches:results,
}
mkdirSync('docs/results',{recursive:true})
const target='docs/results/simulation-'+(samples===2?'smoke':variant)+'.json'
writeFileSync(target,JSON.stringify(report,null,2)+'\n')
console.log(target+' · '+report.games+' games · '+(report.elapsedMs/1000).toFixed(1)+' seconds')
