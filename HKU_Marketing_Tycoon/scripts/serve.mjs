import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { extname, resolve, sep } from 'node:path'

const dist=fileURLToPath(new URL('../dist/',import.meta.url))
const root=resolve(dist)
const port=Number(process.env.HKU_PORT||4173)
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml','.wav':'audio/wav','.json':'application/json; charset=utf-8'}
try{await stat(resolve(root,'index.html'))}catch{throw Error('The dist build is missing. Run npm ci and npm run build.')}
const server=createServer(async(req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
  try{
    const uri=new URL(req.url,'http://127.0.0.1')
    const name=uri.pathname==='/'?'/index.html':decodeURIComponent(uri.pathname)
    const file=resolve(root,'.'+name)
    if(!file.startsWith(root+sep)){res.writeHead(404).end();return}
    const info=await stat(file)
    if(!info.isFile()){res.writeHead(404).end();return}
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Content-Length':info.size,
      'X-Content-Type-Options':'nosniff','Cache-Control':name==='/index.html'?'no-cache':'public, max-age=3600'})
    if(req.method==='HEAD')res.end()
    else createReadStream(file).on('error',()=>res.destroy()).pipe(res)
  }catch{res.writeHead(404).end()}
})
server.listen(port,'127.0.0.1',()=>{
  console.log('港大营销大富翁 · http://127.0.0.1:'+port+'/')
  if(process.argv.includes('--open')&&process.platform==='darwin')import('node:child_process').then(({spawn})=>{
    spawn('open',['http://127.0.0.1:'+port+'/'],{stdio:'ignore'}).unref()
  })
})
