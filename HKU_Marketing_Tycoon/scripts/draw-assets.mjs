import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const root = new URL('../public/assets/', import.meta.url)
function write(name, body, width, height, viewBox = `0 0 ${width} ${height}`) {
  const path = new URL(name, root)
  mkdirSync(new URL('.', path), { recursive:true })
  writeFileSync(path, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>\n`)
}
const line = '#252b44'
const ink = `stroke="${line}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`
const ellipse = (cx,cy,rx,ry,fill) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`
const rect = (x,y,w,h,r,fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const path = (d, fill='none') => `<path d="${d}" fill="${fill}"/>`
const group = (transform,body)=>`<g transform="${transform}">${body}</g>`
const motifs = {
  crown:'M4 39 3 12l17 10L30 5l11 17 16-10-3 27Z M12 46h36',
  coin:'M30 4a26 26 0 1 0 .1 0Z M30 11v38m9-29q-15-8-18 3c-2 8 22 4 18 14-3 7-13 7-20 2',
  book:'M30 12Q15 0 4 9v38q11-9 26 3 16-12 26-3V9Q44 0 30 12Zm0 0v38 M9 16q11-4 16 1M9 26q12-4 16 1m10-10q12-5 16 0m-16 10q12-5 16 0',
  briefcase:'M5 21h50v32H5z M20 21V10h20v11 M5 32q25 12 50 0m-31 7h12v-8H24Z',
  phone:'M16 4h28v52H16z M22 12h16m-16 33h16m-12 6h8',
  calendar:'M5 12h50v42H5z M5 23h50M16 6v13M44 6v13M15 33h7m10 0h8m-25 11h7m10 0h8',
  fish:'M7 28c11-18 28-19 39 0l11-12v26L46 30C36 49 17 46 7 28Zm8-2h2m13-9q-8 13 0 22',
  medal:'M17 4l11 20m15-20L32 24m-2 1a15 15 0 1 0 .1 0Zm0 4 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z',
  train:'M12 8h36l5 8v28H7V16Zm1 12h34v14H13zm4 24-7 11m33-11 7 11m-35-6h30m-30-9h4m22 0h4',
  calculator:'M9 4h42v52H9z M16 11h28v10H16zm2 20h3m8 0h3m8 0h3m-25 9h3m8 0h3m8 0h3m-25 9h3m8 0h3m8 0h3',
  map:'M5 12l16-6 17 8 17-5v41l-17 5-17-8-16 6Zm16-6v41m17-33v41M12 36l9-10 17 15 10-16',
  cap:'M3 23 30 9 57 23 30 38Zm12 7v14q15 12 30 0V30m9-5v23',
  cup:'M11 14h37l-5 36H16Zm37 6h7l1 12-12 4M16 5l5 5m6-5 5 5m6-5 5 5',
  paper:'M14 4h24l10 10v40H14zm24 0v11h10M21 24h20m-20 8h20m-20 8h15',
  heart:'M30 52 8 29C-6 7 20 1 30 17 41 1 65 8 52 29Z',
  broken:'M30 53 7 30C-7 7 20-1 30 17 40-1 67 7 53 30Z M32 13l-12 17h13l-7 17',
  laptop:'M9 8h42v33H9zm-7 38h56l-5 6H7Zm21-24 4 5 10-11',
  clock:'M30 4a26 26 0 1 0 .1 0Zm0 8v18l13 8',
  cloud:'M11 39a8 8 0 0 1-2-16 12 12 0 0 1 22-7 11 11 0 0 1 19 7 8 8 0 1 1 0 16Zm4 6-7 10m21-10-7 10m21-10-7 10',
  warning:'M30 6 56 53H4Zm0 16v15m0 7v2',
  shield:'M30 5 51 12v16c0 14-13 23-21 28C22 51 9 42 9 28V12Zm-9 24 7 7 12-14',
  plug:'M19 5v14m22-14v14M12 19h36v7c0 11-7 17-18 17S12 37 12 26Zm18 24v12',
  key:'M14 9a12 12 0 1 0 11 17l27 27 6-7-6-6-5 4-6-6 4-4-17-17a12 12 0 0 0-14-8Z',
  suitcase:'M7 16h46v38H7zm14 0V5h18v11m-22 1v36m26-36v36',
  bollard:'M4 49h52v7H4zm7 0V7h11v42M38 49V7h11v42M22 17h16m-16 11h16',
  home:'M3 27 30 5l27 22m-48-5v32h42V22M25 54V38h12v16',
  sign:'M29 5v51M5 11h39l10 8-10 8H5Zm52 24H18l-10 8 10 8h39Z',
  ticket:'M5 15h50v10a6 6 0 0 0 0 12v8H5v-8a6 6 0 0 0 0-12Zm32 2v4m0 5v4m0 5v4',
  bell:'M5 46h50l-7-8V23c0-12-7-18-18-18s-18 6-18 18v15Zm18 4a7 7 0 0 0 14 0',
  award:'M17 8h26l-4 24H21Zm3 8H7v8l12 7m21-15h13v8l-12 7M30 32v13m-12 8v-8h24v8Z',
  bag:'M9 19h42l5 36H4Zm12 0V11a9 9 0 0 1 18 0v8',
  chart:'M5 6v47h50M12 42l13-14 9 6 17-20m-12 0h12v12',
  mail:'M3 12h54v37H3Zm0 0 27 22 27-22M3 48l19-19m35 19L38 29',
  group:'M30 6a7 7 0 1 0 0.1 0ZM12 16a6 6 0 1 0 .1 0ZM48 16a6 6 0 1 0 .1 0ZM18 39V28a12 12 0 0 1 24 0v11ZM4 49V35a8 8 0 0 1 11-7m41 21V35a8 8 0 0 0-11-7',
  music:'M22 44V12l29-6v30m-29-11 29-6M22 42a8 8 0 1 1-8-4 9 9 0 0 1 8 4Zm29-8a8 8 0 1 1-8-4 9 9 0 0 1 8 4Z',
  pencil:'M7 51l4-16L44 3l12 12-32 33Zm4-16 13 13M39 8l12 12',
  lightning:'M32 3 9 32h18l-2 25 27-34H33Z',
  bed:'M6 50V10m0 32h48v10m-48-23h48v13M12 28V18h12v11',
  screen:'M3 7h54v36H3Zm22 36v10m10-10v10m-17 0h24',
  star:'M30 4 37 22l20 2-15 13 5 20-17-11-17 11 5-20L3 24l20-2Z',
  fishhook:'M30 3v36a12 12 0 1 1-24 0l4-9m20-9 19 12m-19-5 19-12',
  lock:'M10 25h40v29H10zm8 0V15a12 12 0 0 1 24 0v10m-12 8v12',
  money:'M4 10h52v39H4zm26 9a11 11 0 1 0 .1 0ZM9 16h4m34 27h4',
}
const prop = (type,x,y,scale=1,color='#f4ce83')=>group(`translate(${x} ${y}) scale(${scale})`,`<path ${ink} fill="${color}" d="${motifs[type]}"/>`)
const palettes = [
  ['#bfd9fa','#dcebf8','#366299','#eac37d'],['#efdcaa','#fff2ce','#a46543','#377bbd'],['#c4dfcc','#ecf2da','#497c76','#e3a278'],
  ['#ead0d4','#f5e3dc','#936488','#6d8fc4'],['#adc6df','#dce3ef','#475b86','#eb9972'],['#f1cfab','#f6e5d3','#b96c56','#4274a4'],
]
function victor(role=0, emotion='smile') {
  const clothes=['#237fc4','#31558f','#1a70b1','#237fc4','#3c8ab4','#206ec5','#2666a0','#233c80','#1381c1','#3d699c','#193767'][role]
  const ears=`${ellipse(53,56,21,22,'#c88b57')}${ellipse(147,56,21,22,'#c88b57')}${ellipse(52,55,12,13,'#eac095')}${ellipse(149,55,12,13,'#eac095')}`
  const base=`${ellipse(107,241,68,10,'#b9bfcd')}${path('M145 200q41-16 34-36q14 8 10 26q-4 13-39 24','#b77b51')}
    ${ellipse(71,223,26,20,'#f4e3ba')}${ellipse(127,223,26,20,'#f4e3ba')}
    ${path('M55 137Q40 170 55 210Q97 229 147 210q17-39-7-73Z',clothes)}
    ${ellipse(50,184,14,19,'#f5e3bb')}${ellipse(150,184,14,19,'#f5e3bb')}
    ${path('M79 154l20 15 23-16-17 24H92Z','#95c4e2')}${path('M67 203q34 10 67 0')}`
  const mane=path('M45 45Q46 31 69 31Q83 16 97 27Q119 15 132 33Q154 31 158 48Q178 51 174 73Q188 92 177 104Q182 128 164 140Q159 157 139 160Q130 179 110 169Q92 184 79 170Q55 176 49 155Q25 154 28 134Q8 125 21 104Q11 82 27 70Q23 54 45 45Z','#b77b51')
  const fringe=path('M35 71q8-22 24-24m22-6q10-10 22-6m25 7q15 1 25 19m12 48q-1 14-13 22m-111-12q3 13 12 21m20 12q12 11 23 6','#c58354')
  const face=ellipse(100,103,56,52,'#f5dfb7')+ellipse(99,121,40,29,'#fff1d5')+ellipse(63,109,10,6,'#dfa486')+ellipse(136,109,10,6,'#dfa486')
  const brows=path(emotion==='worried'?'M65 83l14-9m42 0 14 9':'M66 78q8-5 17-2m34 0q9-3 17 2')
  const eyes=emotion==='joy'?path('M69 96q8-14 16 0m31 0q8-14 16 0'):ellipse(77,94,4.5,8,line)+
    (emotion==='wink'?path('M115 96q7-10 17 0'):ellipse(123,94,4.5,8,line))
  const mouth=path('M90 108q10-5 20 0l-10 9Z',line)+
    path(emotion==='worried'?'M87 128q12-12 25 0':emotion==='joy'?'M86 124q14 7 29 0-4 19-15 19-11 0-14-19Z':'M99 116q-3 14-15 10m16-10q3 14 15 10',emotion==='joy'?'#bc6d66':'none')
  const personal=[
    path('M61 86h77m-76 5v8q11 10 23 2l3-10m24 0 3 10q12 8 23-2v-8','#315172')+prop('bag',125,179,0.55)+prop('cup',29,153,0.37),
    `${ellipse(77,95,15,14,'none')}${ellipse(123,95,15,14,'none')}${path('M92 94h16')}`+prop('book',55,184,1.1,'#d0a373'),
    path('M58 145q-18 18-11 31l24 1 11-19','#68a7d7')+prop('phone',141,164,0.55,'#d2ada9'),
    path('M54 139q42 32 91 0l2 16q-24 14-44 16l14 26-15 4-15-29q-24-1-39-16Z','#d35650')+prop('fish',125,181,0.48,'#e9a36e'),
    path('M98 161l19 38m-19-38L80 194')+rect(83,181,24,28,3,'#f1e4bb')+prop('briefcase',130,184,0.56,'#985c48'),
    path('M48 62Q54 19 97 16q42-2 55 41l-18-9Q99 21 52 70Z','#206ec5')+prop('calendar',66,181,1,'#d8e7f1'),
    path('M45 54q10-41 58-41 33 2 47 39-31-14-52 1-27 10-53 1Z','#2583c3')+prop('train',135,176,0.62,'#d3d9e5'),
    prop('cap',46,3,1.72,'#203d72')+prop('medal',80,147,0.76,'#ffc45f'),
    prop('calculator',80,171,0.8,'#d0dae5')+prop('coin',128,166,0.34),
    path('M44 58q-4-34 36-44 37-7 58 24l-30 12-46-2Z','#4779aa')+path('M100 39q35-15 57-1l-20 12-29 2Z','#294c76')+prop('map',84,173,.82,'#daddc1'),
    path('M75 152l25 14 26-14-13 39-13 16-15-18Z','#ebeeeb')+path('M96 171h9l7 18-12 12-10-12Z','#d5a956')+prop('briefcase',137,176,.55,'#8e6b67'),
  ][role]
  return `<g ${ink}>${base}${ears}${mane}${fringe}${face}${brows}${eyes}${mouth}${personal}</g>`
}
for (let index=0; index<11; index++) {
  const id='R'+String(index+1).padStart(2,'0')
  write(`victor/${id}.svg`,victor(index,index===3?'wink':'smile'),200,255)
  write(`victor/${id}-avatar.svg`,victor(index),200,165,'25 12 150 159')
  write(`victor/${id}-token.svg`,victor(index),200,220,'18 12 165 225')
  write(`victor/${id}-joy.svg`,victor(index,'joy'),200,255)
  write(`victor/${id}-worried.svg`,victor(index,'worried'),200,255)
}
function backdrop(index,palette){
  const [sky,light,mid]=palette
  const buildings=Array.from({length:11},(_,n)=>{
    const x=n*34-8
    const h=15+((index*17+n*47)%72)
    return rect(x,145-h,29,h,3,n%3===0?light:mid)
      +Array.from({length:Math.floor(h/11)},(_,i)=>rect(x+7,151-h+i*10,3,4,1,sky)+rect(x+17,151-h+i*10,3,4,1,sky)).join('')
  }).join('')
  if(index%3===0) return `${rect(0,0,360,220,0,sky)}${ellipse(273,52,37,37,light)}${buildings}${path('M0 144q90 14 180 0t180 0v76H0Z',light)}
    <path d="M2 163h60m146 3h103m-87 12h131m-350 21h48m190 5h92" stroke="${mid}" opacity=".25" stroke-width="3"/>`
  if(index%3===1) return `${rect(0,0,360,220,0,sky)}${ellipse(55,40,64,24,light)}${buildings}${path('M0 146 53 149 137 137 242 152 360 140v80H0Z',light)}
    <path d="m8 214 127-71m73 0 127 71" stroke="${mid}" opacity=".25" stroke-width="6"/>`
  return `${rect(0,0,360,220,0,light)}${rect(14,12,332,137,18,sky)}${ellipse(269,56,31,31,'#fcf1c8')}${buildings}${rect(0,147,360,73,0,light)}
    <path d="M12 179h336m-336 14h336" stroke="${mid}" opacity=".23" stroke-width="3"/>`
}
const scenes = {
 E01:['calendar','book'],E02:['award','coin'],E03:['briefcase','mail'],E04:['screen','heart'],E05:['bag','money'],E06:['briefcase','clock'],E07:['ticket','music'],E08:['train','coin'],
 E09:['heart','cup'],E10:['cap','pencil'],E11:['paper','warning'],E12:['broken','phone'],E13:['group','map'],E14:['bed','cloud'],E15:['key','money'],E16:['phone','lock'],
 E17:['clock','train'],E18:['laptop','cup'],E19:['book','bell'],E20:['cloud','lightning'],E21:['warning','paper'],E22:['screen','lock'],
 A01:['home','key'],A02:['paper','shield'],A03:['suitcase','train'],A04:['ticket','key'],A05:['group','star'],A06:['bell','calendar'],A07:['money','home'],A08:['cap','bell'],
 A09:['coin','book'],A10:['paper','heart'],A11:['chart','paper'],A12:['home','clock'],A13:['suitcase','lock'],A14:['book','money'],A15:['calculator','chart'],
 A16:['cap','calendar'],A17:['book','broken'],A18:['pencil','warning'],A19:['group','ticket'],A20:['plug','lightning'],A21:['mail','shield'],A22:['pencil','paper'],A23:['laptop','plug'],A24:['paper','lock'],
 G01:['group','award'],G02:['map','group'],G03:['award','star'],G04:['cup','group'],G05:['clock','paper'],G06:['sign','group'],G07:['group','warning'],G08:['laptop','lightning'],
 G09:['group','calculator'],G10:['group','broken'],G11:['map','paper'],G12:['phone','group'],G13:['fishhook','group'],G14:['clock','lightning'],
 W01:['award','money'],W02:['laptop','chart'],W03:['briefcase','chart'],W04:['train','ticket'],W05:['cloud','warning'],W06:['train','bollard'],
 W07:['chart','money'],W08:['calculator','coin'],W09:['clock','book'],W10:['chart','broken'],W11:['shield','paper'],W12:['bag','cup'],
}
for(const [i,[id,[hero,detail]]] of Object.entries(scenes).entries()){
  const palette=palettes[i%palettes.length]
  const facing=i%2===0
  const emotion=/E(1[1-9]|20)|A1[1-9]|G(0[7-9]|1[0-2])|W(0[5-9]|10)/.test(id)?'worried':i%3===0?'joy':'smile'
  const file=(id.startsWith('W')?'global-events/':'event-cards/')+id+'.svg'
  const mainX=facing?227:44
  const lionX=facing?32:192
  const plates=ellipse(mainX+43,106,62,55,palette[1])+ellipse(mainX+43,106,54,47,palette[3])
  write(file,backdrop(i,palette)+plates+
    group(`translate(${lionX} 35) scale(.70)`,victor(i%11,emotion))+
    prop(hero,mainX+6,67,1.23,palette[1])+prop(detail,mainX+53,133,.56,palette[3])+
    prop('star',facing?173:136,46,.26,palette[3]),360,220)
}
const hills=path('M0 139Q62 106 116 130q80-98 199-17 62-48 161-13 90-53 164-11v128H0Z','#6f92b2')+
  path('M0 157q75-34 146-18 56-60 141-8 116-33 182 8 104-28 171-6v99H0Z','#4b6d93')
const waterfront=Array.from({length:12},(_,i)=>rect(296+i*26,150-(19+i*13%57),23,19+i*13%57,3,i%2?'#597b9f':'#3a608a')).join('')
const school=`${rect(78,141,158,59,4,'#d29d76')}${path('m69 146 87-40 88 40Z','#93565a')}${rect(144,99,27,86,4,'#e8bf89')}
  ${path('m139 102 19-22 19 22Z','#93565a')}${ellipse(158,111,6,6,'#fff3cf')}
  ${Array.from({length:7},(_,i)=>rect(89+i*20,155,10,23,6,'#6e7285')).join('')}${rect(148,158,20,42,7,'#765766')}`
const waves=`<path d="M7 216h127m153 18h110m-257-16h159m-73 26h232m-390 14h76m293 2h180m-90-42h97" fill="none" stroke="#9ebfde" stroke-width="4" stroke-linecap="round"/>`
write('scenes/hong-kong.svg',`${rect(0,0,640,460,0,'#f1dfba')}${ellipse(502,86,68,68,'#f8bd6d')}${hills}${waterfront}
  ${rect(0,150,640,125,0,'#759fc1')}${school}${waves}
  ${path('M0 302Q94 248 179 283 282 264 384 291 534 249 640 300v160H0Z','#fff1d7')}
  ${group('translate(40 190) scale(.90)',victor(0,'wink'))}
  ${group('translate(200 155) scale(1.08)',victor(7,'joy'))}
  ${group('translate(420 192) scale(.88)',victor(6))}
  ${prop('train',518,132,.8,'#ead29f')}${prop('cup',26,174,.7,'#ebb87d')}`,640,460)
