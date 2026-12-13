import { expect,test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function openMatch(page:Page){
  await page.addInitScript(()=>{
    const random=crypto.getRandomValues.bind(crypto)
    Object.defineProperty(crypto,'getRandomValues',{value:(array:ArrayBufferView)=>{
      if(array instanceof Uint32Array && array.length===1){array[0]=7331;return array}
      return random(array)
    }})
  })
  await page.goto('/')
  await page.getByRole('button',{name:'开始新游戏',exact:true}).click()
  await page.getByRole('button',{name:'随机分配角色',exact:true}).click()
  await page.getByRole('button',{name:'掷骰决定顺序',exact:true}).click()
  await page.getByRole('button',{name:'开始第一轮',exact:true}).click()
}

test('U05/U06/U12 暂停、Escape、设置与离线继续',async({page,context})=>{
  const external:string[]=[]
  page.on('request',request=>{
    if(request.url().startsWith('http')&&!request.url().startsWith('http://127.0.0.1:5179/'))external.push(request.url())
  })
  await openMatch(page)
  await page.getByRole('button',{name:'暂停',exact:true}).click()
  await expect(page.getByRole('button',{name:'继续游戏',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'设置',exact:true}).click()
  const settings=page.getByRole('dialog')
  await settings.getByLabel('主题',{exact:true}).selectOption('dark')
  await settings.getByLabel('动画速度',{exact:true}).selectOption('skip')
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
  await expect(page.locator('.paused')).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button',{name:'继续游戏',exact:true}).click()
  await page.getByRole('button',{name:'掷骰',exact:true}).click()
  await expect(page.locator('.dice-readout')).toBeVisible()
  expect(await page.locator('img[src^="blob:"]').count()).toBeGreaterThan(0)
  expect(external).toEqual([])
})

test('U07/U08 放弃后没有恢复入口，偏好独立无对局字段',async({page})=>{
  await openMatch(page)
  page.on('dialog',dialog=>dialog.accept())
  await page.getByRole('button',{name:'放弃本局',exact:true}).click()
  await page.getByRole('button',{name:'返回主菜单',exact:true}).click()
  const stored=await page.evaluate(()=>Object.entries(localStorage))
  expect(stored.map(([key])=>key)).toEqual(['hku-marketing-tycoon-preferences'])
  expect(Object.keys(JSON.parse(stored[0][1])).sort()).toEqual(
    ['camera','language','music','muted','name','reduced','sound','speed','theme'].sort())
  await page.reload()
  await expect(page.getByRole('button',{name:'开始新游戏',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'继续上局',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'我的港硕生涯',exact:true}).click()
  await expect(page.getByText('0 局 · 0 胜 / 0 负 / 0 平',{exact:false})).toBeVisible()
})
