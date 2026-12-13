# 港大营销大富翁 · HKU Marketing Tycoon

Victor Edition 是一款电脑端 Web 游戏。1 名玩家与 1–5 名本地 AI 在固定 40 格棋盘上竞逐，通过购买课程、升级、交易和筹资经营资产，最后仍留在场上的玩家获胜。

## 上传到 GitHub

解压 ZIP 后，在仓库页面打开 **Add file → Upload files**。将 `HKU_Marketing_Tycoon` 文件夹的**内容**拖入上传区，保留子文件夹结构。确保提交后 `package.json` 和 `README.md` 位于仓库根目录。上传前请保留隐藏的 `.gitignore` 文件。

## 本地运行

使用 Node.js 22.12+（22 系列）或 24+ 和 npm。在仓库根目录运行：

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。开发启动与生产构建都会从随仓库提供的脚本生成本地图片和音频。生成并运行静态构建：

```sh
npm run build
npm start
```

默认访问 [http://127.0.0.1:4173/](http://127.0.0.1:4173/)。macOS 也可在首次构建后双击 `启动游戏.command`。

## 测试与文档

- `npm test` 运行单元与集成测试。
- `npm run test:e2e` 运行 Playwright 浏览器验收。先构建，再按[运行说明](docs/RUN.md)安装对应的测试浏览器。
- `npm run simulate` 生成当前配置的 1,500 局基础与 120 局专项模拟报告。
- [八阶段开发清单](docs/DEVELOPMENT_CHECKLIST.md) · [实际测试报告](docs/TEST_REPORT.md) · [经济平衡记录](docs/BALANCE_LOG.md) · [本地素材记录](docs/ASSETS.md)

当前已验证 165 项单元与集成用例。四款桌面浏览器的完整验收仍待完成，具体范围见测试报告。

本游戏为非官方校园主题学生创作，游戏金额均为虚构。仓库发布副本含正式本地美术与音频。原始 Victor 参考照片保留在本地开发资料中。
