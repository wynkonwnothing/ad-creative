# PRISM · 素材中枢

**简体中文** | [English](README.en.md)

面向游戏买量团队的多平台广告素材管理平台。一个界面里完成 **素材入库 → 多平台推送 → 报表回流 → 洞察与排查**，把巨量、腾讯、快手、百度、Meta、Google、TikTok 的差异收敛到统一的连接器与数据模型里。

- 后端：**Go 1.22+**，只依赖标准库
- 前端：**Vue 3.5**，vendored 运行时 + 原生 ES Modules，无构建步骤
- 存储：文件型状态库（MVP），`server-go/data/state.json`，首次启动自动 seed
- 交互：Hash 路由，Go 同时托管 API 与静态页面

> 当前为可运行的 MVP：平台侧使用 mock 连接器模拟授权、审核、限流与失败重试，数据为 2026-11-04 至 2026-12-03 的种子数据。接入真实平台时只替换连接器实现，页面与报表层无需改动。
>
> 架构、指标口径与生产化路线见 [docs/architecture.md](docs/architecture.md)。

## 项目描述

### 背景

游戏买量团队每天要面对一批分散在 7 家媒体后台的素材：同一张图要在巨量、腾讯、Meta、TikTok 分别上传，命名、标签、版式和落地页各写一套；投放跑起来后，消耗、安装、CPA、ROAS 又散落在不同报表里，平台口径和 MMP 口径经常对不上。素材是否疲劳、预算是否押错、某个平台为什么突然掉量，往往要靠人工拉表排查。

PRISM 是面向这个场景的**素材与投放数据中枢**：把素材主数据、平台连接、推送任务、报表回流、异常排查收敛到一个系统里，让「素材」成为贯穿投放全链路的可追踪对象，而不是散落在各个媒体后台的文件。

### 解决的核心问题

- **素材资产分散**：统一素材编号、类型、版式、标签、文案、落地页和投放状态，支持检索、筛选与批量操作。
- **多平台重复上传**：通过连接器配置一次授权，把同一批素材按平台账户拆分推送，逐条回传外部 ID、审核状态和失败原因。
- **数据口径不一致**：平台报表与 MMP 转化分开建模，安装/付费以 MMP 为准，平台回传用于素材排序，并显式暴露归因差异。
- **低效素材发现太晚**：把 CTR、CPA、频次、消耗放在同一张看板上，自动识别疲劳素材、异常成本和预算集中风险。
- **排查靠人肉**：把 CPA 异常拆到曝光 → 点击 → 安装 → 付费四层，给出证据、建议动作和 14 天走势。

### 产品闭环

```text
素材入库 → 授权接入 → 多平台推送 → 平台审核/回传
   ↑                                      │
   └──── 下一轮素材迭代 ← 洞察与排查 ← 报表回流 ┘
```

### 目标用户

- **买量策划 / 优化师**：找素材、看表现、判断是否放量或暂停。
- **素材管理员**：上传入库、维护标签、批量推送、处理审核失败。
- **投放负责人 / 数据分析**：看跨平台结构、预算效率、归因差异和异常队列。

### 当前范围

这是一个可运行的 MVP：7 家平台的授权与推送使用 mock 连接器，报表为种子数据，状态保存在本地文件；真实 OAuth、素材转码、任务队列、数据仓库等生产化能力在 [架构文档](docs/architecture.md) 中列出。页面、接口和连接器契约已经按可替换的方式拆分，接入真实平台时不需要重写看板和排查逻辑。

![素材看板](docs/dashboard-full.png)

## 快速启动

```bash
cd server-go
go run .
```

打开 <http://127.0.0.1:8787>。

首次启动会从 `seed.json` 初始化 `data/state.json`；之后的数据修改（推送、连接配置、异常处理、上传）都会持久化到该文件。本机可直接运行编译产物 `server-go/prism-server.exe`（源码仓库不提交二进制）。

```bash
# 编译为单文件服务
go build -o prism-server.exe .
./prism-server.exe

# 重置演示数据
rm data/state.json        # Windows: Remove-Item data\state.json
# 或热重置
curl -X POST http://127.0.0.1:8787/api/admin/reset

# 单元测试
go test ./...
```

可用参数：

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-addr` | `127.0.0.1:8787` | 监听地址 |
| `-web` | `../web` | 前端目录 |
| `-data` | `data/state.json` | 状态文件 |
| `-uploads` | `uploads` | 上传文件目录 |

## 页面

| 路由 | 页面 | 核心能力 |
| --- | --- | --- |
| `#/dashboard` | 素材看板 | KPI、消耗/CPA 趋势、转化漏斗、平台结构、效率矩阵、素材消耗榜、CSV 导出 |
| `#/creatives` | 素材库 | 搜索、类型/平台/状态/排序、批量选择、素材详情、上传入库、批量推送 |
| `#/connectors` | 平台接入 | 7 家媒体卡片、授权配置、广告账户、测试连接、立即同步、同步记录 |
| `#/deliveries` | 推送任务 | 批次列表、逐素材 × 账户状态、外部 ID / 平台错误、失败单条重试、实时轮询 |
| `#/insights` | 数据洞察 | 自动结论、版式/区域效率对比、素材疲劳、数据新鲜度、口径提醒 |
| `#/diagnostics` | 排查中心 | 异常队列、证据、建议动作、指标树、14 天走势、归因差异、同步记录 |

## 界面预览

顶部是完整的素材看板；下面是其余五个业务页面和推送编排。

| 素材库 | 平台接入 |
| :---: | :---: |
| [![素材库](docs/creatives.png)](docs/creatives.png) | [![平台接入](docs/connectors.png)](docs/connectors.png) |

| 推送任务 | 数据洞察 |
| :---: | :---: |
| [![推送任务](docs/deliveries.png)](docs/deliveries.png) | [![数据洞察](docs/insights.png)](docs/insights.png) |

| 排查中心 | 推送编排 |
| :---: | :---: |
| [![排查中心](docs/diagnostics.png)](docs/diagnostics.png) | [![推送编排](docs/drawer-push-form.png)](docs/drawer-push-form.png) |

### 界面细节

| 素材详情 | 授权配置 | 上传入库 |
| :---: | :---: | :---: |
| [![素材详情](docs/drawer-creative.png)](docs/drawer-creative.png) | [![授权配置](docs/drawer-connector.png)](docs/drawer-connector.png) | [![上传入库](docs/modal-upload.png)](docs/modal-upload.png) |

### 已覆盖的交互链路

1. **接入**：平台卡片 → 配置授权字段 → 测试连接 → 立即同步 → 同步记录回写。
2. **推送**：素材库勾选素材 → 选择平台账户/计划/目标 → 创建批次 → 每个素材 × 账户独立执行 → 轮询结果 → 失败项重试。
3. **回流**：连接器同步 → 看板/洞察刷新 → 异常检测 → 拆解到曝光/点击/安装/付费 → 暂停素材或重试同步。
4. **上传**：拖拽/选择图片 → 填写版式、文案、标签 → 保存到 `uploads/` → 新素材进入「待推送」。

## 目录

```text
prism/
  README.md                 中文说明
  README.en.md              English README
  server-go/
    main.go                 HTTP 路由、静态托管、CORS
    models.go               领域模型
    store.go                状态读写（读写锁 + 原子落盘）
    connectors.go           连接器框架与 7 家平台适配
    service_dashboard.go    看板聚合
    service_creatives.go    素材检索/详情/上传
    service_connections.go  连接管理/测试/同步
    service_deliveries.go   推送批次与异步状态机
    service_insights.go     自动洞察规则
    service_diagnostics.go  异常检测与指标拆解
    service_helpers.go      指标聚合、日期、格式化
    seed.json               种子数据（14 素材 / 840 条日报 / 7 平台）
    uploads/                用户上传文件
    data/state.json         运行时状态
  web/
    index.html              Vue 入口与样式装载
    vendor/vue.global.prod.js
    src/app.js              Hash 路由与页面挂载
    src/components/         Shell、图表、抽屉、上传、连接器配置
    src/pages/              6 个业务页面
    src/lib/                API / 格式化 / 全局状态
    src/styles/             设计令牌与页面样式
    assets/                 素材图片
  docs/
    architecture.md         架构与生产化说明
    *.png                   界面截图
```

## 连接器设计

`server-go/connectors.go` 为每家媒体声明 `AuthField`、失败率、延迟与错误文案，并提供三个动作：

```go
testConnector(conn, platform, accountCount) TestResult
pushToPlatform(platformID, conn, account, creative, campaign) PushResult
// 拉数由 SyncConnection 统一驱动：按账户拉取 → 写 SyncRun → 更新连接新鲜度
```

真实接入时：

1. 在 `connectorSpecs` 中补充平台能力与授权字段；
2. 把 `pushToPlatform` 里的 mock 延迟/随机失败替换为平台 HTTP 调用；
3. 在 `SyncConnection` 中按平台实现分页、限流、增量窗口；
4. 统一映射到 `Metric`：`impressions/clicks/spend/installs/conversions/platformConversions/revenue`；
5. 素材入库时记录 `externalId` 与审核状态，供推送任务页回查。

平台差异（审核、余额、版位、时长、归因窗口）保留在适配器和异常规则里，不泄漏到页面层。

## 指标口径

- 消耗统一折算 **USD**；账户保留原币种（CNY/USD）用于对账。
- **安装 / 付费** 以 MMP 回传为准；平台回传的 `platformConversions` 单独保存，用于归因差异检查。
- 看板默认近 7 天，可切 14/30 天；对比区间为前一个等长周期。
- CPA = spend / installs；ROAS = revenue / spend；CTR = clicks / impressions；CVR = installs / clicks。
- 素材疲劳：近 7 天 CTR 与前 7 天对比，同时观察 CPA、频次与消耗。
- 归因差异：`platformConversions / conversions - 1`，超过 ±10% 进入排查队列。

## API 摘要

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/meta` | 工作区、平台、账户、目标、日期预设 |
| GET | `/api/dashboard?days=7&platform=all` | 看板聚合 |
| GET | `/api/creatives?days=7&q=&type=&status=&platform=&sort=` | 素材列表 |
| GET | `/api/creatives/{id}` | 素材详情、30 天走势、平台拆分、推送历史 |
| POST | `/api/creatives` | 上传素材（JSON + base64 封面） |
| PATCH | `/api/creatives/{id}/status` | 暂停 / 恢复 |
| GET | `/api/connections` | 平台连接、账户、健康度、同步记录 |
| PATCH | `/api/connections/{id}` | 保存授权配置与同步策略 |
| POST | `/api/connections/{id}/test` | 测试连接 |
| POST | `/api/connections/{id}/sync` | 立即拉取 |
| GET | `/api/deliveries` | 批次列表与逐条状态 |
| POST | `/api/deliveries` | 创建推送批次 |
| GET | `/api/deliveries/{batchId}` | 单批次状态（轮询） |
| POST | `/api/deliveries/{deliveryId}/retry` | 重试失败推送 |
| GET | `/api/insights?days=7` | 自动洞察卡片、版式/区域、疲劳 |
| GET | `/api/diagnostics` | 异常队列、指标树、归因、同步 |
| PATCH | `/api/anomalies/{id}` | 标记处理 / 暂停素材 |
| POST | `/api/admin/reset` | 重置为种子数据 |

## 生产化清单

- [ ] 真实 OAuth：授权链接、回调、refresh token、按广告主隔离
- [ ] 凭证加密：KMS / Vault，日志脱敏，最小权限
- [ ] 任务队列：推送与拉数拆到 worker，幂等键 + 重试退避 + 死信
- [ ] 限流与配额：按平台/账户维度令牌桶，处理 429 / code 17
- [ ] 数据仓库：明细落 Postgres / ClickHouse，报表走预聚合
- [ ] 汇率与时区：按账户时区切日，日终汇率快照
- [ ] MMP 回传：Adjust / AppsFlyer / Singular postback 对账
- [ ] 权限与审计：团队/游戏/账户范围，操作留痕
- [ ] 可观测性：连接器成功率、滞后、错误码分布、告警
- [ ] 素材合规：文字占比、时长、分辨率、版权与审核预检
