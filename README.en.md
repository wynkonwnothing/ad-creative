# PRISM · Creative Operations Hub

[简体中文](README.md) | **English**

A multi-platform ad creative management platform for game user-acquisition teams. It brings **creative upload → multi-platform delivery → performance sync → insights & diagnostics** into one interface, and normalizes the differences between Ocean Engine, Tencent Ads, Kuaishou, Baidu, Meta, Google and TikTok behind a single connector and data model.

- Backend: **Go 1.22+**, standard library only
- Frontend: **Vue 3.5**, vendored runtime + native ES Modules, no build step
- Storage: file-backed state store (MVP), `server-go/data/state.json`, seeded on first launch
- Routing: hash-based; the Go server hosts both the API and the static UI

> This is a runnable MVP. Platform authorization and delivery are simulated by mock connectors (review, throttling and failure retries included); reporting uses seeded data. Real platform integration only replaces the connector implementation — the UI and reporting layers stay unchanged.
>
> Architecture, metric definitions and the production roadmap: [docs/architecture.md](docs/architecture.md) (Chinese).

## Project Description

### Context

Game UA teams juggle creative assets across seven ad platforms every day. The same image has to be uploaded to Ocean Engine, Tencent, Meta and TikTok separately, each with its own naming, tags, aspect ratio and landing page. Once campaigns are live, spend, installs, CPA and ROAS are scattered across different reports, and platform-reported conversions rarely match MMP numbers. Questions like "is this creative fatiguing?", "is the budget on the wrong format?" and "why did one platform suddenly lose volume?" usually end up in a spreadsheet.

PRISM is a **creative and delivery data hub** for this workflow. It pulls creative master data, platform connections, delivery jobs, reporting syncs and diagnostics into one system, so a creative becomes a traceable object across the entire acquisition funnel instead of a file sitting in several ad consoles.

### Problems it solves

- **Fragmented creative assets**: one place for creative IDs, type, format, tags, copy, landing page and delivery status, with search, filters and bulk actions.
- **Repeated multi-platform uploads**: authorize each platform once, split the same creative set across accounts, and get external IDs, review states and failure reasons back per delivery.
- **Inconsistent measurement**: platform reports and MMP conversions are modeled separately. Installs/purchases use MMP as the source of truth, platform conversions are kept for creative ranking, and attribution gaps are surfaced explicitly.
- **Fatigue discovered too late**: CTR, CPA, frequency and spend live on the same dashboard, with automatic detection of fatiguing creatives, abnormal costs and budget concentration.
- **Manual troubleshooting**: a CPA anomaly is decomposed into impressions → clicks → installs → purchases, with evidence, recommended actions and a 14-day trend.

### Product loop

```text
Upload → Connect → Push to accounts → Platform review / postback
   ↑                                            │
   └──── next creative iteration ← Insights & diagnostics ← Reporting sync ┘
```

### Who it's for

- **UA strategists / media buyers**: find creatives, read performance, decide when to scale or pause.
- **Creative ops**: upload, maintain tags, push in bulk, handle review rejections.
- **UA leads / analysts**: compare platforms, inspect budget efficiency, attribution gaps and the anomaly queue.

### Current scope

This is a runnable MVP: authorization and delivery for the 7 platforms use mock connectors, reporting is seeded, and state is stored in a local file. Real OAuth, creative transcoding, job queues and a data warehouse are listed in the [architecture notes](docs/architecture.md). Pages, APIs and the connector contract are already separated so a real platform integration does not require rewriting the dashboards or diagnostics.

![Creative dashboard](docs/dashboard-full.png)

## Quick Start

```bash
cd server-go
go run .
```

Open <http://127.0.0.1:8787>.

On first launch, `seed.json` initializes `data/state.json`. Subsequent changes (deliveries, connection settings, anomaly handling, uploads) are persisted to that file. The compiled `server-go/prism-server.exe` is available locally, but binaries are not committed to the repository.

```bash
# Build a single binary
go build -o prism-server.exe .
./prism-server.exe

# Reset demo data
rm data/state.json        # Windows: Remove-Item data\state.json
# or reset at runtime
curl -X POST http://127.0.0.1:8787/api/admin/reset

# Unit tests
go test ./...
```

Flags:

| Flag | Default | Description |
| --- | --- | --- |
| `-addr` | `127.0.0.1:8787` | Listen address |
| `-web` | `../web` | Frontend directory |
| `-data` | `data/state.json` | State file |
| `-uploads` | `uploads` | Upload directory |

## Pages

| Route | Page | Highlights |
| --- | --- | --- |
| `#/dashboard` | Creative Dashboard | KPIs, spend/CPA trend, funnel, platform mix, efficiency matrix, top creatives, CSV export |
| `#/creatives` | Creative Library | Search, type/platform/status filters, sorting, bulk selection, creative detail, upload, bulk push |
| `#/connectors` | Connections | 7 platform cards, credentials, ad accounts, connection test, sync now, sync history |
| `#/deliveries` | Deliveries | Batches, per creative × account status, external IDs / platform errors, single retry, live polling |
| `#/insights` | Insights | Auto-generated findings, format/region comparison, creative fatigue, data freshness, measurement notes |
| `#/diagnostics` | Diagnostics | Anomaly queue, evidence, recommended actions, metric tree, 14-day trend, attribution gap, sync history |

## UI Preview

The full dashboard is shown above; below are the other five pages and the push composer.

| Creative Library | Connections |
| :---: | :---: |
| [![Creative Library](docs/creatives.png)](docs/creatives.png) | [![Connections](docs/connectors.png)](docs/connectors.png) |

| Deliveries | Insights |
| :---: | :---: |
| [![Deliveries](docs/deliveries.png)](docs/deliveries.png) | [![Insights](docs/insights.png)](docs/insights.png) |

| Diagnostics | Push composer |
| :---: | :---: |
| [![Diagnostics](docs/diagnostics.png)](docs/diagnostics.png) | [![Push composer](docs/drawer-push-form.png)](docs/drawer-push-form.png) |

### UI details

| Creative detail | Connection settings | Upload |
| :---: | :---: | :---: |
| [![Creative detail](docs/drawer-creative.png)](docs/drawer-creative.png) | [![Connection settings](docs/drawer-connector.png)](docs/drawer-connector.png) | [![Upload](docs/modal-upload.png)](docs/modal-upload.png) |

### End-to-end flows

1. **Connect**: platform card → fill credentials → test connection → sync now → sync history is written back.
2. **Push**: select creatives → choose accounts/campaign/objective → create a batch → each creative × account runs independently → poll results → retry failures.
3. **Sync back**: connector sync → dashboard/insights refresh → anomaly detection → decompose into impressions/clicks/installs/purchases → pause a creative or retry sync.
4. **Upload**: drag/drop or select an image → fill format, copy and tags → save under `uploads/` → the new creative enters `Pending push`.

## Repository Layout

```text
prism/
  README.md                 Chinese README
  README.en.md              English README
  server-go/
    main.go                 HTTP routes, static hosting, CORS
    models.go               Domain models
    store.go                State access (RWMutex + atomic write)
    connectors.go           Connector framework and 7 platform adapters
    service_dashboard.go    Dashboard aggregation
    service_creatives.go    Creative search/detail/upload
    service_connections.go  Connection management/test/sync
    service_deliveries.go   Delivery batches and async state machine
    service_insights.go     Insight rules
    service_diagnostics.go  Anomaly detection and metric decomposition
    service_helpers.go      Metric aggregation, dates, formatting
    seed.json               Seed data (14 creatives / 840 daily rows / 7 platforms)
    uploads/                User uploads
    data/state.json         Runtime state
  web/
    index.html              Vue entry and stylesheet loading
    vendor/vue.global.prod.js
    src/app.js              Hash router and page mounting
    src/components/         Shell, charts, drawers, upload, connector settings
    src/pages/              6 business pages
    src/lib/                API / formatting / global store
    src/styles/             Design tokens and page styles
    assets/                 Creative images
  docs/
    architecture.md         Architecture and production notes
    *.png                   UI screenshots
```

## Connector Design

`server-go/connectors.go` declares `AuthField`, failure rate, latency and error messages for each platform, and exposes three actions:

```go
testConnector(conn, platform, accountCount) TestResult
pushToPlatform(platformID, conn, account, creative, campaign) PushResult
// Pulling is driven by SyncConnection: per-account fetch → write SyncRun → update connection freshness
```

To integrate a real platform:

1. Add the platform's capabilities and auth fields to `connectorSpecs`.
2. Replace the mock latency/random failures in `pushToPlatform` with real HTTP calls.
3. Implement pagination, rate limiting and incremental windows in `SyncConnection`.
4. Map the response to `Metric`: `impressions/clicks/spend/installs/conversions/platformConversions/revenue`.
5. Store `externalId` and review status on upload so the delivery page can query them later.

Platform quirks (review, balance, placement, duration, attribution window) stay in the adapter and anomaly rules, never in the page layer.

## Metric Definitions

- Spend is normalized to **USD**; accounts keep their original currency (CNY/USD) for reconciliation.
- **Installs / purchases** use MMP postbacks as the source of truth; platform-reported `platformConversions` are stored separately for attribution-gap checks.
- The dashboard defaults to the last 7 days; 14/30-day ranges compare against the previous equal-length period.
- CPA = spend / installs; ROAS = revenue / spend; CTR = clicks / impressions; CVR = installs / clicks.
- Creative fatigue: last 7 days vs. previous 7 days on CTR, together with CPA, frequency and spend.
- Attribution gap: `platformConversions / conversions - 1`; anything beyond ±10% enters the diagnostics queue.

## API Summary

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/meta` | Workspace, platforms, accounts, objectives, date presets |
| GET | `/api/dashboard?days=7&platform=all` | Dashboard aggregation |
| GET | `/api/creatives?days=7&q=&type=&status=&platform=&sort=` | Creative list |
| GET | `/api/creatives/{id}` | Creative detail, 30-day trend, platform split, delivery history |
| POST | `/api/creatives` | Upload a creative (JSON + base64 cover) |
| PATCH | `/api/creatives/{id}/status` | Pause / resume |
| GET | `/api/connections` | Connections, accounts, health, sync history |
| PATCH | `/api/connections/{id}` | Save credentials and sync policy |
| POST | `/api/connections/{id}/test` | Test connection |
| POST | `/api/connections/{id}/sync` | Pull now |
| GET | `/api/deliveries` | Batch list and per-delivery status |
| POST | `/api/deliveries` | Create a delivery batch |
| GET | `/api/deliveries/{batchId}` | Single batch status (polling) |
| POST | `/api/deliveries/{deliveryId}/retry` | Retry a failed delivery |
| GET | `/api/insights?days=7` | Insight cards, format/region breakdown, fatigue |
| GET | `/api/diagnostics` | Anomaly queue, metric tree, attribution, sync |
| PATCH | `/api/anomalies/{id}` | Mark handled / pause creative |
| POST | `/api/admin/reset` | Reset to seed data |

## Production Checklist

- [ ] Real OAuth: authorization URL, callback, refresh token, per-advertiser isolation
- [ ] Credential security: KMS / Vault, log redaction, least privilege
- [ ] Job queue: move push/pull to workers, idempotency keys + backoff + dead-letter queue
- [ ] Rate limits and quotas: per-platform/account token buckets, handle 429 / code 17
- [ ] Data warehouse: details in Postgres / ClickHouse, pre-aggregated reporting tables
- [ ] FX and time zones: day boundaries per account timezone, end-of-day FX snapshots
- [ ] MMP postbacks: reconcile Adjust / AppsFlyer / Singular conversions
- [ ] Permissions and audit: team/game/account scopes, full action log
- [ ] Observability: connector success rate, lag, error-code distribution, alerts
- [ ] Creative compliance: text ratio, duration, resolution, licensing and pre-review
