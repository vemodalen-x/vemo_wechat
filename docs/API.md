# 云函数接口

客户端通过 `wx.cloud.callFunction` 调用名为 `mealmeet` 的微信云函数。请求为 `{ action, data }`，服务端从微信上下文取当前用户身份。下列时间均是 Unix 毫秒时间戳，日期筛选按 Asia/Singapore（UTC+8）解释。[TypeScript 契约](../shared/contracts.ts) · [服务端输入校验](../server/validation.ts)

```ts
const { result } = await wx.cloud.callFunction({
  name: 'mealmeet',
  data: { action: 'list', data: { region: 'Central', day: '2027-01-15', page: 0 } },
});
// 成功示例  { ok: true, data: { events: [], hasMore: false } }
// 失败示例  { ok: false, error: { code: 'FULL', message: '没有剩余名额' } }
```

页面通过 `rpc(action, input)` 获得类型化的 `data`，失败会抛 `ApiError`。云函数适配器读取 SDK 返回值的 `result`。组织者身份、已确认人数、报名状态和用户标识均由服务端决定。

## 12 个操作

| action | data | 成功时的 data | 访问与行为 |
| --- | --- | --- | --- |
| `login` | `{}` | `{userId, profile: Profile 或 null}` | 当前微信用户，首次使用可没有资料。 |
| `saveProfile` | `Profile` | `Profile` | 更新本人。昵称和简介须通过文本审核。 |
| `list` | `{region?, day?, page?}` | `EventList` | 未开始且有效的饭局，按开始时间升序，同时间按 ID 升序。 |
| `detail` | `{id}` | `EventView` | 指定饭局，返回针对调用者的状态与权限。 |
| `create` | `EventInput & {requestId}` | `{id}` | 需要昵称，原始请求携带稳定标识，成功重放返回原 ID。 |
| `edit` | `{id, expectedRevision, event: EventInput}` | `EventView` | 组织者提交完整活动字段，版本须与当前饭局一致。 |
| `cancel` | `{id}` | `EventView` | 组织者在开席前取消，已取消的重复请求返回现状。 |
| `apply` | `{id}` | `EventView` | 有昵称可申请，已等待或已批准的重复申请保留原状。 |
| `withdraw` | `{id}` | `EventView` | 申请人退出，可释放已占用的席位。 |
| `review` | `{id, userId, decision, expectedAppliedAt?}` | `EventView` | 限组织者。decision 为 `approve`、`reject` 或 `remove`。userId 是审核对象。 |
| `roster` | `{id}` | `Member[]` | 限组织者，返回申请记录，组织者本人由活动字段显示。 |
| `mine` | `{tab, page?}` | `EventList` | 仅本人。tab 为 `hosted`、`joined`、`history`。 |

## 字段与上限

| 类型或字段 | 约束 |
| --- | --- |
| `Profile` | `nickname` 1–30 字符，`avatarUrl` 可为空，非空时须为当前用户 `cloud://<bucket>/avatars/<userId>/<filename.ext>` 路径，最多 512 字符，`bio` 0–200 字符。三个键均传字符串。 |
| `EventInput` 文本 | `title` 2–60、`description` 0–1000、`restaurant` 2–100、`address` 5–200。服务端去除首尾空白后检查长度（JavaScript string.length）。 |
| `region`、坐标 | `Central`、`East`、`North`、`North-East`、`West`，纬度 `latitude` 1.1–1.5，经度 `longitude` 103.5–104.2。保存微信选点返回的数值。 |
| `startAt`、`endAt` | 新建或编辑时距当前至少 1 分钟、至多 366 天，时长 15 分钟至 24 小时。 |
| `capacity`、`budget`、`payment` | 含组织者 2–50 人，预算每人 S$0–1000、至多两位小数，`payment` 固定 `AA`。 |
| `vibe?` | `easygoing`（默认）、`foodie`、`afterwork` 或 `newfriends`。 |
| `requestId`、`id` | 创建标识长 16–80 字符，按用户隔离。活动/用户 ID 限 1–128 位字母、数字、下划线或连字符。来自 API 的 ID 按原样传回。 |
| `EventView` | 活动字段加 `id, revision, ownerName, state, confirmed, pending, isOwner, myStatus`。state 为 `active/cancelled`，myStatus 为 `none/organizer/pending/approved/rejected/withdrawn`。 |
| `Member` | `{userId, nickname, status, appliedAt}`，status 为四种报名状态之一，appliedAt 用于区分同一人的不同次申请。 |
| `EventList` | `{events: EventView[], hasMore: boolean}`，page 从 0 开始，最大 100，每页最多 20 条，day 为有效的 `YYYY-MM-DD`。 |

`hosted` 与 `joined` 列出未来的饭局，包括已取消的记录。`joined` 排除自己发起的活动，保留已退出或未通过的记录。开席时活动移至 `history`，按开始时间倒序，仅含本人发起或曾申请的饭局。

## 写入示例与并发约定

```ts
// requestId 在首次提交前保存在草稿中，重试使用原始载荷。
const { id } = await rpc('create', {
  requestId: draft.requestId,
  title: '周五麦士威午餐', description: '', restaurant: 'Maxwell Food Centre',
  address: '1 Kadayanallur St, Singapore', region: 'Central',
  latitude: 1.2803, longitude: 103.8448,
  startAt: Date.parse('2027-01-15T12:30:00+08:00'),
  endAt: Date.parse('2027-01-15T14:00:00+08:00'),
  capacity: 4, budget: 20, payment: 'AA',
});
// 以下两次调用分别由饭友和组织者的微信会话执行。
await rpc('apply', { id });
const members = await rpc('roster', { id });
const applicant = members.find(m => m.status === 'pending');
if (applicant) {
  await rpc('review', { id, userId: applicant.userId, decision: 'approve',
    expectedAppliedAt: applicant.appliedAt });
}
```

同一创建标识与不同内容组合返回 `CONFLICT`。已成功发布的原请求，即使饭局已开席或后来被编辑，也能回取原 ID。席位在批准时占用，拒绝只适用于等待中的申请，移除只适用于已批准成员。新客户端必须回送所展示记录的 `appliedAt`。为兼容旧调用方，服务端允许省略它，省略时无法辨别已退出后重新提交的申请。编辑冲突需要重新读详情后让组织者再次确认。

## 错误处理

| code | 含义与客户端动作 |
| --- | --- |
| `UNAUTHORIZED`、`PROFILE_REQUIRED` | 检查微信登录环境，或引导保存昵称后返回原页面。 |
| `INVALID_ACTION`、`INVALID` | 操作名、字段、时间、坐标或标识无效，修正请求。 |
| `NOT_FOUND`、`FORBIDDEN`、`OWNER` | 活动不存在、需组织者权限、组织者不能申请或退出自己的一桌。 |
| `FULL`、`CAPACITY`、`APPLICATION_LIMIT`、`RATE_LIMIT` | 已满员、容量低于确认数、已有 200 位不同申请者、当日已建 5 桌。以刷新后的可用操作为准。 |
| `STALE`、`CONFLICT` | 名单/编辑版本过期，或创建请求标识与原载荷不匹配。重读相应记录，避免盲目重交。 |
| `CANCELLED`、`STARTED`、`REJECTED`、`NOT_APPLIED`、`STATE` | 当前活动或申请状态不允许该操作，刷新详情。 |
| `CONTENT_REJECTED`、`MODERATION_UNAVAILABLE` | 文本审核未通过，或暂不可用。调整内容或稍后重试。 |
| `INTERNAL` | 服务端未知错误，客户端保留草稿和创建标识。 |
| `NETWORK`、`PROTOCOL`、`CONFIGURATION` | 客户端产生的错误，分别代表等待响应失败、回包异常、缺少云环境配置。 |
