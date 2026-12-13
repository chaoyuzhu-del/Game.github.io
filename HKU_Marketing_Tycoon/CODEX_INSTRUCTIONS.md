# Codex 开发指令

## 权限与优先级

主规范是已确认玩法的完整基线。固定棋盘、课程原价、规则与数值引用以对应JSON为权威，显示说明必须与当前配置一致。若有不一致，先核对最新确认规则并记录，不得静默删除或重写玩法。可优化技术实现、文件组织、性能与正式美术细节；只可调整 BALANCE_GUIDELINES.md 白名单数值，不能加未授权功能。主规范最后一节为显式工程口径，不是用户额外逐项确认。不要自行宣称官方授权。

## 项目结构建议

- `src/engine/`：game、economy、movement、events、combat、trading、characters、missions、bankruptcy；纯TypeScript，无React依赖，导出确定性状态转换和合法行动列表。
- `src/ai/`：strategies、personalities、difficulty；输入受限公开视图，必要时Worker。AI RNG与真实骰/牌随机流分离。
- `src/data/`：本包配置；加载时验证ID/数量/引用及固定规则。
- `src/components/`、`pages/`、`state/`：React UI、命令分发；SVG棋盘；状态机不由动画驱动。
- `src/i18n/`：zh-CN/en-US；结构化日志、动态金额；棋盘始终双语。
- `src/storage/`：LocalStorage偏好、IndexedDB正式结果与成就，严禁写入当前对局状态。
- `src/animations/`、`audio/`、`types/`；`public/assets/` 本地角色、校园、棋盘、事件、全局事件、图标、音乐、音效。
- `tests/unit/`、`integration/`、`simulation/`、`e2e/`；生产不包含可用调试工具。

## 状态与命令合同

GameState须包括gameId、seed及分流随机状态（仅引擎可见）、round、turnOrder、scheduledOwnTurns、phase、continuationStack、pendingRolls、diceStreak、lastRawDice、cardCountThisTurn、players、assets、decks、worldEvent/cooldown、pendingDebts、trade、mission progress/completed、temporaryAchievements、statistics、last100Logs、separateHistories、paused/activeTime。Player须包括roleId、difficulty、cash、position、warning（拘禁/失败次数/通行证）、status tokens、paidAttackLastTurn、freeAttackInventory、protection、owned assets、turn counters、elimination snapshot。Asset须含ownerId、grade、upgradeLedger、mortgagePrincipal、redemptionDue。禁止对局存储；GameState仅内存。

命令须含actorId、phase/版本、commandId和payload；校验回合、状态、资产归属、金额和合法目标后一次性提交；无效命令无副作用。结算生成结构化领域事件，任务和统计仅消费已提交事件。暂停与中断保留 continuation；UI渲染、异步音频和AI结果无权重复结算。随机流由引擎注入，测试可覆盖指定随机值，正式AI不能访问隐藏流。

## 八阶段验收门

| 阶段 | 交付 | 通过条件 |
| --- | --- | --- |
| 1 | 基础引擎、棋盘、骰子、移动、购买收费、退学和胜利、最小UI | 固定数据校验，正常回合/三对子/GO/退出与胜负测试 |
| 2 | 绩点、抵押、赎回、组、交易、债务 | 金额、原子成交、筹资与清算测试 |
| 3 | 11角色、60普通卡、12全局事件、8攻击 | 逐ID效果、状态优先级、批次债务 |
| 4 | 3难度与11性格、本地AI | 合法行动、无隐藏信息、谈判、风险/随机性、AI可终止回合 |
| 5 | 24任务、20成就、统计、个人生涯 | 去重、角色限定、正式与放弃结算、IndexedDB |
| 6 | 正式Victor及全套UI | 11角色资源、72独立卡插画、本地素材、两分辨率、双语棋盘 |
| 7 | 动画、音效、音乐、暂停、离线及主题 | 三速度、无动画规则等价、离线无外部请求、暂停不结算 |
| 8 | 完整模拟、跨浏览器、修复、性能与交付 | TEST_PLAN全部关键测试通过，1,500基础局+专项，报告真实结果 |

每阶段维护实现清单及测试结果；失败先修复再继续。最终运行命令（建议）`npm install`、`npm run dev`、`npm run build`、`npm run test`、`npm run test:e2e`、`npm run simulate`，实际命令必须在最终项目README验证并说明。不要把本包当成已有代码。最终项目应含构建、配置校验、真实测试结果、平衡记录及限制。
