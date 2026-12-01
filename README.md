# MealMeet · 新加坡约饭

微信原生小程序。组织者选餐厅、定时间和人均预算，饭友申请后由组织者确认。已确认的饭友可以直接打开餐厅导航。所有活动采用新加坡时间，费用以新币显示，现场 AA。

## 从这里开始

| 读者 | 入口 |
| --- | --- |
| 使用小程序的饭友、组织者 | [用户指南](docs/USER_GUIDE.md) |
| 产品与设计 | [产品范围和验收条件](docs/PRD.md) · [五页交互与视觉规范](docs/UI_UX.md) |
| 前后端开发 | [架构与数据模型](docs/ARCHITECTURE.md) · [云函数接口](docs/API.md) · [类型契约](shared/contracts.ts) |
| 准备体验版或上线 | [配置、部署和双账号验收](docs/DEPLOYMENT.md) |
| 审查本次交付 | [代码审查与测试证据](docs/REVIEW.md) · [开发路线图](docs/ROADMAP.md) |

## 本地运行

使用 Node.js 22.13 或以上版本和 npm。在仓库根目录执行以下命令。

```sh
npm ci
npm run check
```

检查包含前后端类型校验、Lint、分层与循环依赖检查、Vitest、打包、页面注册、事件绑定以及 WXML/WXSS 编译。模板检查使用锁定的原生编译器。Apple Silicon 可能需要 Rosetta。生成的客户端 JS 和云函数 JS 由构建产生。

用微信开发者工具导入**仓库根目录**。默认游客 AppID 只适合查看项目。体验完整流程还需要配置真实 AppID、CloudBase 环境、集合权限和云函数。修改本地配置后重新运行 `npm run build`。详见[部署说明](docs/DEPLOYMENT.md)。

## 代码位置

| 路径 | 职责 |
| --- | --- |
| `miniprogram/` | 原生页面、组件、交互状态、微信平台调用 |
| `shared/` | 跨端 TypeScript 协议、新加坡时间、链接适配和产品限制 |
| `server/` | 服务端用例、业务状态变更、CloudBase 适配与入口 |
| `cloudfunctions/mealmeet/` | 可独立安装的云函数部署包定义、依赖锁和权限配置 |
| `database/` | 数据库访问规则与查询所需索引清单 |
| `scripts/`、`tests/`、`.github/workflows/` | 构建、发布前检查、自动化测试及 CI |

当前交付覆盖五页 MVP。Google Maps 链接通过剪贴板打开，报名结果在详情与「我的」内更新。线上订阅通知、自动候补和日历同步的进度记录在[路线图](docs/ROADMAP.md)。
