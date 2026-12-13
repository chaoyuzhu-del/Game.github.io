import { mkdirSync, writeFileSync } from 'node:fs'
const rate=22050
const out=new URL('../public/assets/audio/',import.meta.url)
mkdirSync(out,{recursive:true})
const tau=2*Math.PI
const hz=note=>440*2**((note-69)/12)
const wave=(frequency,t)=>Math.sin(tau*frequency*t)
function file(name,samples){
  const buffer=Buffer.alloc(44+samples.length*2)
  buffer.write('RIFF');buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8)
  buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22)
  buffer.writeUInt32LE(rate,24);buffer.writeUInt32LE(rate*2,28);buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34)
  buffer.write('data',36);buffer.writeUInt32LE(samples.length*2,40)
  samples.forEach((sample,i)=>buffer.writeInt16LE(Math.round(Math.max(-1,Math.min(1,sample))*32767),44+2*i))
  writeFileSync(new URL(name+'.wav',out),buffer)
}
const beat=60/82
const bars=[[50,57,60,65,69],[55,62,65,69,72],[48,55,59,64,67],[45,52,55,60,64],
  [53,60,64,67,69],[55,62,65,69,71],[52,59,62,67,71],[57,64,67,72,76]]
const melody=[[69,65,67,72],[74,72,69,65],[67,64,62,64],[67,69,72,76],[77,76,72,69],[71,74,76,74],[71,67,64,62],[64,67,69,72]]
const length=beat*4*bars.length
const music=new Float32Array(Math.round(length*rate))
function add(start,duration,fn){
  const first=Math.round(start*rate)
  for(let i=0;i<duration*rate;i++)music[(first+i)%music.length]+=fn(i/rate,i)
}
let noiseSeed=8021
const noise=()=>{
  noiseSeed=(Math.imul(noiseSeed,1664525)+1013904223)>>>0
  return noiseSeed/2147483648-1
}
const note=(pitch,t)=>wave(hz(pitch),t)+.22*wave(hz(pitch)*2,t)+.08*wave(hz(pitch)*3,t)
const env=(t,attack,decay)=>Math.min(1,t/attack)*Math.exp(-t/decay)
bars.forEach((chord,bar)=>{
  const offset=bar*4*beat
  chord.slice(1).forEach((pitch,i)=>add(offset+.043*i,3.1,t=>.045*note(pitch,t)*env(t,.018,.87)))
  for(let i=0;i<4;i++){
    const when=offset+i*beat
    if(i%2===0)add(when,1.2,t=>.095*note(chord[0]+(i?7:0),t)*env(t,.014,.30))
    const pitch=melody[bar][i]
    add(when+(i%2?.27:.08)*beat,.9,t=>.046*note(pitch,t)*env(t,.008,.24))
    if(i===0 || i===2)add(when,.24,t=>.11*wave(48,t*1.25)*env(t,.004,.057))
    else add(when,.13,t=>.035*noise()*env(t,.002,.025))
    add(when+.62*beat,.10,t=>.015*noise()*env(t,.002,.018))
  }
})
file('campus-evening',music)
const cues={roll:[53,50,48,65],coin:[72,79],buy:[60,64,67],upgrade:[65,69,74,79],
  card:[66,68,72],attack:[56,49],shield:[67,76,79],warning:[52,51,45],eliminate:[58,55,47],
  victory:[69,72,76,81,84]}
for(const [name,pitches] of Object.entries(cues)){
  const duration=pitches.length*.075+.17
  const samples=Float32Array.from({length:Math.round(rate*duration)},(_,i)=>{
    const time=i/rate
    return pitches.reduce((result,pitch,index)=>{
      const t=time-index*.075
      return result+(t>=0?.20*note(pitch,t)*env(t,.006,.041):0)
    },0)
  })
  file(name,samples)
}
