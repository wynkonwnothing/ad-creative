# PRISM 架构说明

## 1. 目标与边界

PRISM 解决三件事：

1. **素材一处管理**：图片 / 视频、版式、标签、文案、落地页、投放状态。
2. **多平台分发**：同一批素材按平台账户拆分推送，独立回传审核与失败原因。
3. **数据回流与排查**：把平台报表与 MMP 转化收敛到统一指标，支持素材看板、自动洞察和异常拆解。

MVP 不包含：真实 OAuth 凭证、素材转码/切片、出价与预算自动调整、复杂权限系统。这些在接口层预留了替换点。

## 2. 总体结构

```text
┌───────────────────────────────────────────────────────────────┐
│ Vue 3 SPA（web/）                                             │
│  素材看板 · 素材库 · 平台接入 · 推送任务 · 数据洞察 · 排查中心 │
└───────────────┬───────────────────────────────────────────────┘
                │ fetch /api/*
┌───────────────▼───────────────────────────────────────────────┐
│ Go HTTP 服务（server-go/）                                    │
│  Router → Service → Store（读写锁 + 原子落盘）                 │
│                    │                                          │
│                    ├── Connector Registry（7 家平台适配器）    │
│                    │     test / push / pull                   │
│                    └── Rule Engine（洞察、异常、指标拆解）      │
└───────────────┬───────────────────────────────┬───────────────┘
                │                               │
        data/state.json                  uploads/*.png|jpg
        （MVP 状态库）                    （素材封面）
```

### 为什么 MVP 用文件状态库

数据规模是「14 个素材 × 30 天 × 3~4 个平台」量级，JSON + 读写锁足以支撑单机演示，且零依赖、便于交付。接口层只暴露聚合结果，不暴露存储细节；迁移到 Postgres + ClickHouse 时，`service_*.go` 的输入输出不变。

生产建议：

- **业务库**：Postgres（素材、连接、批次、异常）
- **分析库**：ClickHouse（日报明细，按 date/platform/creative 排序）
- **对象存储**：S3/OSS 存原片与转码产物
- **队列**：Redis Streams / Kafka 承载推送和拉数任务

## 3. 领域模型

| 实体 | 关键字段 | 说明 |
| --- | --- | --- |
| `Platform` | id, region, capabilities, auth fields | 媒体能力与授权元数据 |
| `Connection` | platformId, config, status, lastSync | 一次授权对应一个连接 |
| `Account` | connectionId, externalId, currency, timezone | 广告账户，推送与拉数的实际维度 |
| `Creative` | type, format, duration, tags, copy, status | 素材主数据 |
| `Metric` | date, creativeId, platformId, accountId, 指标 | 日报粒度，平台与 MMP 双口径 |
| `Batch` | campaign, objective, creativeCount, status | 一次推送编排 |
| `Delivery` | batchId, creativeId, accountId, status, externalId, error | 一条独立推送记录 |
| `SyncRun` | kind, status, records, message | 拉数 / 推送 / 账户同步审计 |
| `Anomaly` | severity, type, evidence, recommendation | 可处理的异常项 |

### 指标粒度

```text
date × platform × account × creative
  impressions, clicks, spend
  installs, conversions, platformConversions
  revenue, videoViews, retentionD1, frequency
```

- `installs` / `conversions`：MMP 口径（结算、考核）
- `platformConversions`：平台回传口径（素材排序、平台内优化）
- `spend`：统一 USD；账户原币种保存在 `Account.currency`

## 4. 连接器契约

```go
type Connector interface {
    TestConnection(conn Connection) TestResult
    PushCreative(conn Connection, account Account, creative Creative, opts PushOptions) PushResult
    PullInsights(conn Connection, account Account, since, until string) PullResult
}
```

MVP 以函数形式实现，签名保持等价。每个平台在 `connectorSpecs` 中声明：

- `AuthFields`：前端动态渲染授权表单，secret 字段不回传
- `FailureRate` / `Errors`：模拟平台审核、余额、版位、限流
- `Latency`：模拟网络耗时
- `Prefix`：外部素材 ID 前缀（OC/TX/KS/BD/MT/GG/TT）

### 新增平台步骤

1. 在 `connectorSpecs` 增加平台配置与错误文案。
2. 实现推送：素材上传 → 创建素材库记录 → 绑定广告计划 → 返回 externalId / 审核状态。
3. 实现拉数：按账户时区分页拉取 → 字段映射 → 写入 `Metric`。
4. 在 `connectionHealth` 中增加平台特有的健康判断（token、余额、审核）。
5. 在前端 `connectors` 页面无需改动，配置表单由 `authFields` 驱动。

## 5. 推送状态机

```text
创建批次
  └─ Delivery: 排队
        └─ 推送中
              ├─ 成功（externalId + 审核状态）
              └─ 失败（平台原始错误）
                    └─ 重试 → 排队 → 推送中 → ...
批次状态 = 所有 Delivery 的聚合
  有排队/推送中 → 推送中
  全部成功     → 全部成功
  全部失败     → 失败
  其余         → 部分失败
```

实现要点：

- 每个素材 × 账户一条 Delivery，互不阻塞。
- 批次创建后异步执行，前端每 1.4s 轮询批次详情。
- 失败保留原始错误，重试只影响单条记录。
- 批次结束后写 `SyncRun(kind=素材推送)`，形成审计链。

## 6. 看板与洞察

### 看板

- 当前区间与前一个等长区间对比，输出 `deltas`。
- 趋势按日聚合；平台按消耗排序并计算 share。
- 效率矩阵：X=CPA、Y=ROAS、气泡=消耗、颜色=素材类型；虚线为均值。
- 素材榜按消耗排序，点击进入素材详情。

### 自动洞察规则

| 规则 | 计算 | 输出 |
| --- | --- | --- |
| 版式效率 | 9:16 vs 16:9 的 CPA | 预算迁移建议 |
| 市场结构 | 国内/海外 CPA 与 ROAS | 出价策略建议 |
| 预算集中度 | Top 3 消耗占比 | 抗疲劳测试建议 |
| 素材疲劳 | 近 7 天 vs 前 7 天 CTR / CPA | 暂停或替换建议 |
| 低预算高潜 | ROAS > 1.6 且 share < 12% | 放量建议 |
| 归因差异 | platformConversions / conversions - 1 | 口径提醒 |

### 排查规则

- **素材疲劳**：CTR 下滑 + CPA 抬升 + 频次上升。
- **成本异常**：CPA 超过全局均值阈值。
- **同步异常**：最近一次 SyncRun 失败 / 数据滞后。
- **归因差异**：TikTok 等平台回传显著高于 MMP。
- **审核驳回**：Delivery 失败且错误来自平台审核。
- **频次过高**：frequency 超阈值且 CTR 衰减。
- **凭证过期**：token 到期 < 3 天。

每条异常包含证据、建议动作、指标树（曝光/点击/安装/付费 + CPM/CTR/CVR/CPA 对比基准）和 14 天走势。

## 7. 前端结构

- **无构建步骤**：`web/vendor/vue.global.prod.js` + 原生 ES Modules，Go 直接托管，减少部署面。
- **Hash 路由**：`#/dashboard` 等，刷新与深链不依赖服务端 rewrite。
- **组件**：Shell、KPI、图表（SVG 手写）、抽屉、上传、连接器配置、Toast。
- **设计令牌**：`tokens.css` 统一石墨色阶、黄铜强调色、语义色与图表色；页面不手写颜色。
- **可访问性**：键盘 Esc 关闭浮层、焦点可见、按钮 aria-label、图表 aria-label。

## 8. 生产化路线

1. **凭证与权限**：OAuth 回调、refresh token、KMS 加密、团队/游戏/账户三级权限。
2. **任务系统**：推送与拉数 worker 化，幂等键 `batchId:creativeId:accountId`，指数退避。
3. **数据层**：明细入仓，日报预聚合；平台/MMP 双口径分区。
4. **素材处理**：上传转码、封面抽帧、文字占比预检、版位适配。
5. **对账**：MMP postback 与平台报表按日对账，差异进入异常队列。
6. **可观测性**：连接器成功率、P95 延迟、滞后分钟数、错误码 Top N。
7. **自动化**：基于洞察的预算建议 / 暂停建议，先人工确认再执行。
