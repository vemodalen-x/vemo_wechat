# MealMeet 代码审查与验收记录

审查日期为 2026-12-01（新加坡）。远端初始提交 `433d0f0` 仅包含 `.gitignore`，历史压缩包未能取得。本次按留存的 Phase 1.2 代码与接口信息恢复五页产品，再审查当前源码。无法逐文件确认与旧压缩包一致，下表的结果均针对本次交付。

## 按严重度排列的发现

| 严重度 / 状态 | 问题与影响 | 处理与证据 |
| --- | --- | --- |
| P1 · 待处理 | 微信云函数 SDK 的生产依赖仍有安全告警，影响发布风险判断 | 对恢复基线的 `wx-server-sdk@3.0.4` 执行生产依赖审计，12 项依赖记录被标记（2 critical、6 high、4 moderate）。升级到 `4.0.2`，独立部署包的审计仍标记 6 项（5 high、1 moderate）。[锁文件](../cloudfunctions/mealmeet/package-lock.json) |
| P1 · 已修复 | 创建已经写入，但网络丢了回包。原处理顺序会重新验证开席时间、再调审核服务，饭友可能看到发布失败 | 按组织者和原请求先查创建指纹，只有新建才进行时效与内容审核。页面落盘原始请求，恢复后可在开席后查回发布结果。[创建用例](../server/application/events.ts) · [页面重试与跨层测试](../tests/pages-flow.test.ts) |
| P1 · 已修复 | 旧报名名单可能把一次拒绝或批准应用在同一人退出后提交的新申请上 | 本次前端传回页面所展示的 `appliedAt`，服务端在事务内比对。兼容旧客户端的可选字段仍需调用方主动传入。[管理页](../miniprogram/pages/manage/index.ts) · [状态转换](../server/domain/event.ts) · [回归测试](../tests/review-regressions.test.ts) |
| P1 · 已修复 | 恢复后的部分 WXML 条件使用了 XML 转义写法，微信模板编译器报 `Bad attr wx:if`，相应页面无法正常构建 | 使用 WXML 表达式支持的逻辑运算符，加入原生 wcc/wcsc 编译。覆盖所有模板和样式。[编译检查](../scripts/check-templates.mjs) |
| P2 · 已修复 | 报名与下拉刷新并发时，过期读取能覆盖已成功的报名，把「等待组织者确认」变回「申请参加」 | 报名或退出成功时淘汰先于写入确认的读取响应。回归用例修复前返回 `none/apply`，修复后为 `pending/refresh`。[详情页](../miniprogram/pages/detail/index.ts) · [页面回归](../tests/pages-flow.test.ts) |
| P2 · 已修复 | 宽松的头像路径匹配会接受其他目录中碰巧含用户路径的文件 ID | 限定云文件路径结构并与当前用户逐段核对，覆盖合法路径、错误目录和外部 URL。实际云存储读写权限仍需双账号实测。[校验](../server/validation.ts) · [用例](../tests/service.test.ts) |

生产审计涉及直接与间接依赖聚合项，包括 `@cloudbase/node-sdk`、`@cloudbase/database`、`axios`、`lodash.set`、`lodash.unset` 和 `wx-server-sdk`。6 是被标记的依赖记录数。仓库使用固定查询字段，没有开放实时订阅或任意 URL 请求入口。发布负责人仍需结合锁定版本、SDK 实际调用链和上游修复作出风险决定。npm 给出的自动调整会降级 SDK，本次保留通过接口与加载检查的版本。

# Phase 1 — MVP 恢复与工程审查

状态：PARTIAL

## 1. 已完成功能

- [x] 两个入口、五个原生页面、十二个类型化 RPC 操作，覆盖两种角色的核心流程。
- [x] 创建请求重试、审核版本、事务席位、资料权限、地图和分享入口、分页与筛选。
- [x] 前后端分别构建。开发/用户/接口/交互/部署文档可从 README 进入。
- [ ] 真实微信身份、CloudBase 事务与索引、微信分享、地图及头像权限的体验版验收。

## 2. 代码变更

| 文件路径 | 变更类型 | 作用 |
| --- | --- | --- |
| `miniprogram/`、`shared/` | CREATE | 原生小程序、平台接口与跨端协议 |
| `server/`、`cloudfunctions/mealmeet/` | CREATE | 用例、领域、云适配器与独立部署包定义 |
| `database/`、`scripts/`、`tests/`、`.github/workflows/ci.yml` | CREATE | 集合规则和索引、构建、可重复验证与 CI |
| `README.md`、`docs/` | CREATE | 工程、产品、使用和运行手册 |
| `.gitignore` | UPDATE | 排除本地配置、依赖和生成产物 |

## 3. 测试结果

| 测试项 | 结果 | 说明 |
| --- | --- | --- |
| TypeScript / Lint | PASS | 服务端、共享契约、测试和独立客户端通过类型检查，ESLint 无警告。 |
| 架构与构建 | PASS | 37 个 TypeScript 文件的分层与循环检查，7 个客户端入口和 1 个云函数完成打包。 |
| Unit Tests / 本地 Integration | PASS | 55 项，失败 0。服务契约 35、仓储契约 4、表现层 8、专项回归 3、页面联动 5。 |
| 页面注册、WXML、WXSS | PASS | 5 页、1 个组件、49 处事件绑定，wcc 编译 6 份 WXML，wcsc 编译 3 份 WXSS。 |
| 云函数独立安装 / SDK 加载 | PASS | 从独立目录只安装生产依赖，实际 SDK 加载成功，没有微信身份时返回 `UNAUTHORIZED`。 |
| 生产依赖审计 | FAIL | 独立云函数部署锁标记 5 high、1 moderate，详见首项发现。 |
| 生产配置预检 | FAIL | 默认游客 AppID、未配置真实环境 ID，预检明确报告两项配置。 |
| 微信开发者工具、真机与真实云环境 | NOT RUN | 没有本次验收所需的真实 AppID、可用云环境及已授权测试设备。 |

实际执行的主要命令：

```sh
npm ci
npm run check
npm test -- tests/review-regressions.test.ts
npm test -- tests/pages-flow.test.ts
npm run preflight
# 在独立的云函数部署包副本目录执行
npm ci --omit=dev --ignore-scripts
npm audit --omit=dev --json
```

首组三个专项回归在修复前全部失败，修复后全部通过。下拉刷新用例也单独验证了失败和修复。页面联动调用真实控制器、RPC 处理和业务用例，微信 API 与数据库由本地替身提供。WXML/WXSS 使用锁定的独立编译器，本地验证不包含微信客户端渲染和生产数据。

## 4. 未完成事项 / 已知问题

账号与环境资质、API 授权、数据规则与索引的云端效果、地图位置偏差和实际机型的视觉表现待体验版验证。公开运营前还需落地投诉、资料删除处理渠道并复核 UGC 与隐私要求。当前结果在应用内刷新，线上订阅消息未实现。小程序码、日历用户入口和后续功能见[路线图](ROADMAP.md)。

## 5. 下一阶段计划

完成上游依赖风险处置，按[双账号体验版验收](DEPLOYMENT.md#双账号体验版验收)逐项记录结果。MVP 的核心业务通过本地验收，生产发布验收仍为 PARTIAL。
