# 本地素材记录

- `reference/victor_reference.jpg` 为用户提供的参考图，只用于人物外观参考。它保留在原资料及源包的 reference 下。生产构建不载入照片、校徽或照片中的品牌元素。
- `public/assets/victor` 包含11套原创矢量角色，每套提供立绘、头像、棋子、庆祝及担忧表情。配饰按给定角色设定绘制。
- `public/assets/event-cards` 和 `public/assets/global-events` 包含72个本地 SVG。每张卡有单独的主题画面组合、色彩及场景参数。素材沿用统一的 Victor 造型语言及道具库。
- `public/assets/scenes/hong-kong.svg` 为原创建筑与港岛校园主题拼景。界面采用操作系统自带字体。
- `public/assets/audio` 由 `scripts/compose-audio.mjs` 生成，含原创校园 Lo-fi 循环及10个操作音效，使用合成乐器，无第三方采样。
- `node scripts/draw-assets.mjs` 与 `node scripts/compose-audio.mjs` 可重新生成资源。

GitHub 源码副本省略了原始 `reference/victor_reference.jpg`。文档中对该图的引用记录的是初始开发资料，运行时使用 `public/assets/` 下的正式本地资源。

为便于 GitHub 网页上传，此版本提交素材生成器。运行 `npm run assets:generate` 会在本地生成全部 SVG 和 WAV，`npm run dev` 及 `npm run build` 也会自动执行。
