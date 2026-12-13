import { defineConfig } from '@playwright/test'
import type { BrowserName } from '@playwright/test'

const desktop=[{width:1280,height:720},{width:1920,height:1080}]
const available={
  chrome:{browserName:'chromium' as BrowserName,channel:'chrome'},
  edge:{browserName:'chromium' as BrowserName,channel:'msedge'},
  chromium:{browserName:'chromium' as BrowserName},
  firefox:{browserName:'firefox' as BrowserName},
  webkit:{browserName:'webkit' as BrowserName},
}
const requested=(process.env.HKU_E2E_BROWSERS??'chrome,edge,firefox,webkit').split(',')
const engines=requested.map(name=>{
  if(!(name in available))throw Error('Unknown browser '+name)
  return [name,available[name as keyof typeof available]] as const
})
export default defineConfig({
  testDir:'tests/e2e',
  timeout:30000,
  workers:2,
  use:{baseURL:'http://127.0.0.1:5179',locale:'zh-CN',trace:'retain-on-failure'},
  webServer:{command:'npm run preview -- --host 127.0.0.1 --port 5179',url:'http://127.0.0.1:5179',reuseExistingServer:true},
  projects:engines.flatMap(([name,options])=>desktop.map(viewport=>({name:name+' '+viewport.width,use:{...options,viewport}}))),
})
