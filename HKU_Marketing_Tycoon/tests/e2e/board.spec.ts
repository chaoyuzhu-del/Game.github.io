import { test, expect } from '@playwright/test'

test('U01/U02/U03 双尺寸棋盘、角色素材、双语、跟随及详情',async({page})=>{
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'港大营销大富翁',exact:true})).toBeVisible()
  await expect(page.locator('.landing-art')).toHaveJSProperty('complete',true)
  await page.getByRole('button',{name:'开始新游戏'}).click()
  await page.getByRole('button',{name:'随机分配角色'}).click()
  await expect(page.locator('.reveal-role')).toHaveCount(2)
  await page.getByRole('button',{name:'掷骰决定顺序'}).click()
  await expect(page.getByRole('button',{name:'开始第一轮'})).toBeVisible()
  const tiles=page.locator('.board-tile')
  await expect(tiles).toHaveCount(40)
  await expect(page.locator('.board text').getByText('Group Project',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'营销战略模拟 / Marketing Strategy Simulation'}).click()
  await expect(page.getByRole('dialog')).toContainText('MSMK7005')
  await page.getByRole('button',{name:'关闭',exact:true}).click()
  const before=await page.locator('svg.board').getAttribute('viewBox')
  await page.getByRole('button',{name:'跟随',exact:true}).click()
  await expect(page.locator('svg.board')).not.toHaveAttribute('viewBox',before!)
  await page.getByRole('button',{name:'English',exact:true}).click()
  await expect(page.getByRole('button',{name:'Begin round one'})).toBeVisible()
  await expect(page.getByRole('button',{name:'营销战略模拟 / Marketing Strategy Simulation'})).toHaveCount(1)
  const bounds=await Promise.all(['.players-panel','svg.board','.action-panel'].map(s=>page.locator(s).boundingBox()))
  expect(bounds.every(Boolean)).toBe(true)
  expect(bounds[0]!.x+bounds[0]!.width).toBeLessThan(bounds[1]!.x)
  expect(bounds[1]!.x+bounds[1]!.width).toBeLessThan(bounds[2]!.x)
  expect(bounds[2]!.x+bounds[2]!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.getByRole('button',{name:'Begin round one'}).click()
  expect(errors).toEqual([])
})

test('U11 每个角色及每张普通与全局卡的本地 SVG 可访问',async({request})=>{
  const range=(prefix:string,count:number)=>Array.from({length:count},(_,i)=>prefix+String(i+1).padStart(2,'0'))
  const paths=[...range('R',11).flatMap(id=>['','-avatar','-token','-joy','-worried'].map(suffix=>'victor/'+id+suffix)),
    ...[...range('E',22),...range('A',24),...range('G',14)].map(id=>'event-cards/'+id),...range('W',12).map(id=>'global-events/'+id)]
  const art=await Promise.all(paths.map(async path=>{
    const result=await request.get('/assets/'+path+'.svg')
    expect(result.ok()).toBe(true)
    expect(result.headers()['content-type']).toContain('image/svg+xml')
    return result.text()
  }))
  expect(new Set(art).size).toBe(127)
})
