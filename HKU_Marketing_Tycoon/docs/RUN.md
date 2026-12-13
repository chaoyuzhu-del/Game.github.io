# 港大营销大富翁 · 运行说明

仅支持电脑浏览器，建议使用 1280×720 或更大窗口。此游戏为非官方校园主题学生创作，所有游戏金额均为虚构港币。

## 直接运行

解压发布包后，在 macOS 双击 `启动游戏.command`。启动器只在本机监听，不开放局域网端口。它优先使用系统 Node.js，也可使用此电脑上的 ChatGPT 应用内置 Node 运行预构建版本。保持启动终端打开，浏览器访问 [本地游戏](http://127.0.0.1:4173/)。

Windows、Linux 或终端启动方式如下。已附带 `dist/` 的发布包无需安装前端依赖即可启动。

```sh
node scripts/serve.mjs
```

默认端口为 4173。端口已占用时，可设置 `HKU_PORT` 后再次运行。

## 从源码开发和验收

使用独立安装的 Node.js 22.12+ 或 24+ 和 npm。实际验收使用 macOS arm64 上的 Node.js 24.11.1。

```sh
npm ci
npm run dev
npm run build
npm run preview
npm test
npm run test:e2e
npm run simulate
```

浏览器自动化需要 Playwright 的 Firefox 与 WebKit，以及机器上安装的 Chrome、Edge。可使用 `npx playwright install firefox webkit` 安装测试引擎。可通过 `HKU_E2E_BROWSERS` 选择逗号分隔的 `chrome,edge,chromium,firefox,webkit`，默认使用 Chrome、Edge、Firefox、WebKit。Playwright WebKit 是 Safari 所用的引擎测试，不能替代实机 Safari 验收。

`npm run simulate` 生成当前配置结果，`npm run simulate -- --baseline` 复跑原始基线，`npm run simulate -- --intermediate` 复跑第一次调参。各使用同一组 1,620 个种子。模拟上限 500 轮，正式游戏无轮次上限。

## 对局与本地数据

1. 从主菜单开始，配置 1–5 名本地 AI，随机抽取角色，掷骰排定顺序，再开始第一轮。
2. 合法时用空格掷骰。棋盘可缩放，放大后可拖动。方向键在棋盘聚焦时平移，Esc 先关闭详情，再用于暂停。
3. 开局预载完成后，当前标签页可断网继续。暂停和切换标签时会冻结对局，回到页面后手动继续。
4. 当前对局保存在页面内存中。关闭、刷新或放弃会清除本局。只有偏好和正式结算后的生涯报告保存在当前浏览器与站点。

实际覆盖见 [测试报告](TEST_REPORT.md)，经济结果与调参见 [平衡记录](BALANCE_LOG.md)。
