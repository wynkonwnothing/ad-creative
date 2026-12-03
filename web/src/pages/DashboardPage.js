const { ref, computed } = Vue;
import { useResource } from "../lib/api.js";
import { store, navigate, toast } from "../lib/store.js";
import { fmtMoney, fmtNumber, fmtPct } from "../lib/format.js";
import { Icon } from "../components/Icons.js";
import {
  PageHeader,
  StatusPill,
  DeltaTag,
  MetricTile,
  Sparkline,
  EmptyState,
  ErrorState,
  LoadingState,
} from "../components/Bits.js";
import { TrendChart, FunnelBars, ScatterChart, ShareBar } from "../components/Charts.js";
import { CreativeDrawer } from "../components/CreativeDrawer.js";
import { PushDrawer } from "../components/PushDrawer.js";

export const DashboardPage = {
  components: {
    Icon, PageHeader, StatusPill, DeltaTag, MetricTile, Sparkline, TrendChart, FunnelBars,
    ScatterChart, ShareBar, EmptyState, ErrorState, LoadingState, CreativeDrawer, PushDrawer,
  },
  setup() {
    const days = ref(7);
    const platform = ref("all");
    const activeCreative = ref(null);
    const pushCreative = ref(null);
    const path = computed(() => `/api/dashboard?days=${days.value}&platform=${platform.value}`);
    const { data, loading, error, reload } = useResource(path);

    const presets = [
      { value: 7, label: "近 7 天" },
      { value: 14, label: "近 14 天" },
      { value: 30, label: "近 30 天" },
    ];

    const platformOptions = computed(() => [
      { id: "all", short: "全部平台" },
      ...(store.meta?.platforms || data.value?.platforms || []),
    ]);

    const kpis = computed(() => {
      if (!data.value) return [];
      const { current, deltas, trend } = data.value;
      return [
        {
          label: "消耗",
          value: fmtMoney(current.spend),
          delta: deltas.spend,
          note: "较前 " + days.value + " 天",
          spark: trend.map((row) => row.spend),
          tone: "accent",
        },
        {
          label: "安装",
          value: fmtNumber(current.installs),
          delta: deltas.installs,
          note: "较前 " + days.value + " 天",
          spark: trend.map((row) => row.installs),
          tone: "mint",
        },
        {
          label: "CPA",
          value: fmtMoney(current.cpa, { decimals: current.cpa < 100 }),
          delta: deltas.cpa,
          inverse: true,
          note: "目标 ≤ $20",
          spark: trend.map((row) => row.cpa),
          tone: "mint",
        },
        {
          label: "ROAS",
          value: Number(current.roas).toFixed(2),
          delta: deltas.roas,
          note: "回收口径 MMP",
          spark: trend.map((row) => row.roas),
          tone: "accent",
        },
        {
          label: "CTR",
          value: fmtPct(current.ctr),
          delta: deltas.ctr,
          note: "点击 / 曝光",
          spark: trend.map((row) => row.ctr),
          tone: "blue",
        },
      ];
    });

    const trendNarrative = computed(() => {
      if (!data.value) return "";
      const delta = data.value.deltas;
      if (delta.cpa < 0 && delta.installs > 0) return "成本下降、量级增长，账户处于健康放量区间";
      if (delta.cpa > 0 && delta.installs < 0) return "成本抬升且量级收缩，优先检查疲劳素材与预算";
      return "量级与成本基本持平，继续观察素材结构变化";
    });

    function exportCsv() {
      if (!data.value) return;
      const header = ["素材编号", "素材名称", "类型", "版式", "消耗", "安装", "CPA", "ROAS", "CTR", "消耗占比"];
      const lines = data.value.ranking.map((row) =>
        [row.id, row.name, row.type, row.format, row.spend, row.installs, row.cpa, row.roas, row.ctr, row.share].join(",")
      );
      const csv = "\uFEFF" + [header.join(","), ...lines].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `prism-creative-report-${days.value}d.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast("报表已导出", { detail: `近 ${days.value} 天素材表现 · ${data.value.ranking.length} 条` });
    }

    function openPush(creative) {
      activeCreative.value = null;
      pushCreative.value = [creative];
    }

    function onPushCreated() {
      pushCreative.value = null;
      toast("推送任务已创建", { detail: "在推送任务页查看每个平台的实时状态" });
      navigate("/deliveries");
    }

    return {
      days, platform, presets, platformOptions, kpis, path, data, loading, error, reload,
      activeCreative, pushCreative, trendNarrative, exportCsv, openPush, onPushCreated, store,
      fmtMoney, fmtNumber, fmtPct, navigate,
    };
  },
  template: `
    <div class="dashboard">
      <PageHeader
        eyebrow="MATERIAL PERFORMANCE · 素材表现"
        title="素材看板"
        description="从素材到转化，定位每一美元的去向。切换时间与平台，查看效率变化、预算结构与需要排查的素材。">
        <template #actions>
          <div class="dashboard-toolbar">
            <div class="segmented">
              <button v-for="preset in presets" :key="preset.value" :class="['segmented__item', { 'is-active': days === preset.value }]" @click="days = preset.value">{{ preset.label }}</button>
            </div>
            <select class="control control--select" v-model="platform" aria-label="平台筛选">
              <option v-for="item in platformOptions" :key="item.id" :value="item.id">{{ item.short || item.name }}</option>
            </select>
            <button class="btn btn--secondary btn--sm" @click="exportCsv">
              <Icon name="download" :size="14" /><span>导出</span>
            </button>
            <button class="btn btn--secondary btn--sm" @click="reload" :disabled="loading">
              <Icon name="refresh" :size="14" /><span>{{ loading ? '刷新中' : '刷新' }}</span>
            </button>
          </div>
        </template>
      </PageHeader>

      <template v-if="loading && !data">
        <div class="kpi-grid">
          <div v-for="i in 5" :key="i" class="skeleton skeleton--tile"></div>
        </div>
        <div class="skeleton skeleton--chart"></div>
      </template>

      <ErrorState v-else-if="error" :message="error" @retry="reload" />

      <template v-else-if="data">
        <div v-if="data.health.openAnomalies" class="alert-banner dashboard-alert" role="button" tabindex="0" @click="navigate('/diagnostics')" @keydown.enter="navigate('/diagnostics')">
          <span class="alert-banner__icon"><Icon name="alertTriangle" :size="16" /></span>
          <span class="alert-banner__title">{{ data.health.openAnomalies }} 项需要排查</span>
          <span class="alert-banner__meta">晨光阳台 CPA 连续抬升 · Meta 同步滞后约 1 小时 · TikTok 归因差异 18%</span>
          <span class="alert-banner__action">去处理 <Icon name="arrowRight" :size="13" /></span>
        </div>

        <div class="kpi-grid">
          <MetricTile v-for="kpi in kpis" :key="kpi.label" v-bind="kpi" />
        </div>

        <div class="grid12 dashboard-main">
          <section class="section-card trend-card span-8">
            <header class="section-head">
              <div class="section-head__text">
                <h2 class="section-title">消耗与 CPA</h2>
                <span class="section-meta">{{ data.range.start }} 至 {{ data.range.end }} · 统一折算 USD</span>
              </div>
              <span class="status-pill status-pill--ok"><span class="dot dot--ok"></span>{{ trendNarrative }}</span>
            </header>
            <div class="chart-legend">
              <span class="legend-item"><span class="legend-swatch legend-swatch--block"></span>消耗</span>
              <span class="legend-item"><span class="legend-swatch legend-swatch--mint"></span>CPA</span>
              <span class="legend-item" style="margin-left: auto;">柱状为日消耗，折线为 CPA</span>
            </div>
            <div class="section-body">
              <TrendChart :data="data.trend" />
            </div>
          </section>

          <section class="section-card funnel-card span-4">
            <header class="section-head">
              <div class="section-head__text">
                <h2 class="section-title">转化漏斗</h2>
                <span class="section-meta">曝光 → 付费</span>
              </div>
            </header>
            <div class="section-body">
              <div class="funnel-card__summary">
                <strong>{{ fmtPct(data.funnel.installRate) }}</strong>
                <span>点击 → 安装</span>
              </div>
              <FunnelBars :funnel="data.funnel" />
            </div>
          </section>

          <section class="section-card platform-card span-7">
            <header class="section-head">
              <div class="section-head__text">
                <h2 class="section-title">平台结构</h2>
                <span class="section-meta">按消耗排序 · 含国内与海外</span>
              </div>
              <a href="#/connectors" class="inline-link">管理接入 <Icon name="arrowUpRight" :size="12" /></a>
            </header>
            <div class="section-body">
              <div class="platform-card__bar"><ShareBar :rows="data.platforms" /></div>
              <table class="data-table platform-table">
                <thead>
                  <tr><th>平台</th><th class="is-right">消耗</th><th class="is-right">CPA</th><th class="is-right">ROAS</th><th class="is-right">安装</th><th>占比</th></tr>
                </thead>
                <tbody>
                  <tr v-for="row in data.platforms" :key="row.id">
                    <td>
                      <div class="platform-name">
                        <span class="platform-mark">{{ row.monogram }}</span>
                        <span class="platform-name__text"><strong>{{ row.short }}</strong><span>{{ row.region }}</span></span>
                      </div>
                    </td>
                    <td class="is-right mono is-strong">{{ fmtMoney(row.spend) }}</td>
                    <td class="is-right mono">{{ fmtMoney(row.cpa, { decimals: true }) }}</td>
                    <td class="is-right mono">{{ Number(row.roas).toFixed(2) }}</td>
                    <td class="is-right mono">{{ fmtNumber(row.installs) }}</td>
                    <td>
                      <div class="platform-share">
                        <span class="platform-share__track"><span class="platform-share__fill" :style="{ width: row.share + '%' }"></span></span>
                        <span class="mono dim" style="font-size: 10px;">{{ row.share.toFixed(1) }}%</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="section-card span-5">
            <header class="section-head">
              <div class="section-head__text">
                <h2 class="section-title">效率矩阵</h2>
                <span class="section-meta">气泡大小 = 消耗 · 虚线为均值</span>
              </div>
            </header>
            <div class="section-body" style="padding: 8px 10px 4px;">
              <ScatterChart :rows="data.ranking.filter((row) => row.cpa > 0)" />
              <div class="chart-legend" style="padding: 0 6px 8px;">
                <span class="legend-item"><span class="legend-swatch" style="width: 8px; height: 8px; border-radius: 50%; background: var(--accent);"></span>视频</span>
                <span class="legend-item"><span class="legend-swatch" style="width: 8px; height: 8px; border-radius: 50%; background: var(--chart-3);"></span>图片</span>
              </div>
            </div>
          </section>

          <section class="section-card ranking-card span-12">
            <header class="section-head">
              <div class="section-head__text">
                <h2 class="section-title">素材消耗榜</h2>
                <span class="section-meta">按消耗降序 · 点击行查看素材详情</span>
              </div>
              <a href="#/creatives" class="inline-link">查看全部素材 <Icon name="arrowRight" :size="12" /></a>
            </header>
            <div class="section-body">
              <table class="data-table">
                <thead>
                  <tr><th>素材</th><th class="is-right">消耗</th><th class="is-right">安装</th><th class="is-right">CPA</th><th class="is-right">ROAS</th><th class="is-right">CTR</th><th>近 7 天</th><th class="is-right">操作</th></tr>
                </thead>
                <tbody>
                  <tr v-for="row in data.ranking" :key="row.id" style="cursor: pointer;" @click="activeCreative = row.id">
                    <td>
                      <div class="cell-creative ranking-name">
                        <img class="cell-creative__img" :src="row.image" :alt="row.name" loading="lazy" />
                        <span class="cell-creative__text">
                          <span class="cell-creative__name">{{ row.name }}</span>
                          <span class="cell-creative__meta">{{ row.id }} · {{ row.type }} {{ row.format }} · {{ row.platformCount }} 个平台</span>
                        </span>
                      </div>
                    </td>
                    <td class="is-right mono is-strong">{{ fmtMoney(row.spend) }}</td>
                    <td class="is-right mono">{{ fmtNumber(row.installs) }}</td>
                    <td class="is-right mono">{{ fmtMoney(row.cpa, { decimals: true }) }}</td>
                    <td class="is-right mono">{{ Number(row.roas).toFixed(2) }}</td>
                    <td class="is-right mono">{{ fmtPct(row.ctr) }}</td>
                    <td>
                      <div class="ranking-spark">
                        <Sparkline :values="row.spark.map((item) => item.spend)" :width="64" :height="20" />
                        <span class="ranking-spark__label">{{ row.share.toFixed(1) }}%</span>
                      </div>
                    </td>
                    <td class="is-right">
                      <span class="ranking-actions">
                        <button class="table-link" @click.stop="activeCreative = row.id">详情</button>
                        <a class="table-link" :href="'#/diagnostics?creative=' + row.id" @click.stop>排查 <Icon name="chevronRight" :size="11" /></a>
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </template>

      <CreativeDrawer :creative-id="activeCreative" @close="activeCreative = null" @push="openPush" />
      <PushDrawer :open="Boolean(pushCreative)" :creatives="pushCreative || []" @close="pushCreative = null" @created="onPushCreated" />
    </div>
  `,
};
