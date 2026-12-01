# 架构与数据模型

## 两个运行环境，一份协议

微信客户端和云函数分别构建，唯一业务协议位于 [shared/contracts.ts](../shared/contracts.ts)。当前产品只需一个 Node.js 云函数和三个集合，客户端无需管理数据库账号或自建登录服务器。Codex 云工作区承担开发、构建和测试，线上请求从微信直达开发者绑定的 CloudBase 环境。

```text
miniprogram/pages → services/api → platform/transport → wx.cloud.callFunction
          ↓                                             ↓
     view-models                              server/index + handler
                                                ↓
                                   application → domain
                                        ↓ ports
                          infrastructure → CloudBase / 微信文本审核
```

| 模块 | 职责与变更位置 |
| --- | --- |
| `miniprogram/pages`、`components` | 五个页面与可复用饭局卡片。页面控制输入、确认弹窗与操作忙碌状态。 |
| `miniprogram/view-models` | 日期及状态呈现、草稿校验和分页。异步筛选通过代次忽略先发后到的旧结果。 |
| `miniprogram/services`、`platform` | 前者识别 RPC 契约和错误，后者接入微信云调用、地图、剪贴板、存储、头像。 |
| `shared` | 客户端可见的 DTO、地区、限额、SGT 时间及 Google 链接生成。 |
| `server/application`、`domain` | 用例协调资料、审核和存储。纯状态转换集中处理身份、开席锁、席位和版本检查。 |
| `server/infrastructure` | SDK、身份指纹、CloudBase 仓储、文本审核。注入时钟和仓储即可对同一用例做离线验证。 |

加一个饭局字段时，依次修改契约、服务端校验与公开投影、相关视图和接口文档。更换地图或文本审核供应方集中修改对应适配器。CI 检查客户端/服务端依赖边界和循环引用。[边界检查脚本](../scripts/check-boundaries.mjs)

## 持久化与查询

| 集合 | 主键与主要字段 | 使用方 |
| --- | --- | --- |
| `users` | `_id = OPENID`，nickname、avatarUrl、bio、updatedAt | 本人读取与更新。饭局保留创建或申请时的昵称。 |
| `events` | `_id = SHA-256(OPENID:requestId)`，活动字段、ownerId、ownerName、state、revision、createFingerprint、members、participants、createdAt、updatedAt | 同一饭局的活动与席位在一份文档内原子修改。 |
| `limits` | 组织者和 SGT 自然日生成的散列键，count、expiresAt（毫秒时间戳） | 创建事务中的按日计数。过期时间可供运维清理，下一日配额使用新的键。 |
| 云存储 avatars | `avatars/<OPENID>/<文件名>`，资料保存云文件 ID | 当前用户可选的私人头像。 |

`members` 保留每位申请者当桌最新的状态与申请版本。`participants` 包含组织者及曾申请者，用于「我的」和历史查询。席位数从组织者加已批准成员推导。每桌最多 50 人、200 位不同申请人，单文档事务适合这个上限。发现查询限制未来且有效的饭局，个人记录包含相关已取消饭局。每页 20 条，多取一条判断是否还有数据，按 `startAt` 加 `_id` 排序。动态数据跨页可能发生移动，客户端按 ID 去重，下拉刷新从第一页重读。[索引清单](../database/indexes.json)

## 事务、重试与隐私

- 只信任 `cloud.getWXContext().OPENID`。三个集合关闭客户端直读写，云函数每次自行判断组织者权限。公开详情采用字段白名单，只有组织者能取含用户标识的名单。
- 首次发布规范化输入并审核文本。相同身份、请求标识与原始内容可回取原饭局 ID。不同内容复用同一标识会冲突。建桌与消耗每日配额在一个事务内完成。
- 审核时在同一事务重算席位，并与展示该申请时的 `expectedAppliedAt` 比对，编辑时检查 `expectedRevision`。事务内不调用外部服务，避免数据库重试重复发送外部请求。
- 页面在送出创建请求前保存原始载荷和请求标识。未收到结果时可以恢复同一请求。文本审核拒绝或不可用时，服务端终止相应的新增或修改。头像仅本人资料页可见，生产存储权限需单独配置。
- 错误回包使用稳定的业务码。未知错误只返回通用消息，日志记录异常类型。请求正文、OPENID 与昵称不进入业务错误日志。

## 验证边界

本地五页联动测试将真实页面控制器、RPC 客户端、请求处理和业务用例接在一起。SDK 仓储契约测试检查事务调用、回滚、查询条件与排序。微信身份注入、真实数据库隔离/索引命中、平台文本审核、地图和头像权限需要在体验版单独验收。[验收步骤](DEPLOYMENT.md#双账号体验版验收)
