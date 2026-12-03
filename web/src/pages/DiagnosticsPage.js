const { ref, computed, watch } = Vue;
import { useResource, api } from "../lib/api.js";
import { navigate, toast } from "../lib/store.js";
import { fmtMoney, fmtNumber, fmtPct, fmtDelta, fmtDateTime, fmtTime, deltaTone } from "../lib/format.js";
import { Icon } from "../components/Icons.js";
import { PageHeader, StatusPill, DeltaTag, EmptyState, ErrorState, LoadingState } from "../components/Bits.js";
import { TrendChart } from "../components/Charts.js";

export const DiagnosticsPage = {
  components: { Icon, PageHeader, StatusPill, DeltaTag, TrendChart, EmptyState, ErrorState, LoadingState },
  props: { route: { type: String, default: "/diagnostics" } },
  setup(props) {
    const { data, loading, error, reload } = useResource("/api/diagnostics");
    const selectedId = ref(null);
    const severity = ref("all");
    const acting = ref(false);
    const syncing = ref(false);

    const filters = [
      { value: "all", label: "全部" },
      { value: "高", label: "高优" },
      { value: "中", label: "中优" },
      { value: "低", label: "低优" },
      { value: "已解决", label: "已解决" },
    ];

    const summary = computed(() => data.value?.summary || { open: 0, high: 0, medium: 0, low: 0, resolved: 0 });
    const items = computed(() => data.value?.items || []);
    const visibleItems = computed(() => {
      if (severity.value === "all") return items.value.filter((item) => item.status !== "已解决");
      if (severity.value === "已解决") return items.value.filter((item) => item.status === "已解决");
      return items.value.filter((item) => item.severity === severity.value && item.status !== "已解决");
    });
    const selected = computed(() => items.value.find((item) => item.id === selectedId.value) || null);

    const rateRows = computed(() => {
      const rates = selected.value?.tree?.rates || [];
      return rates.map((rate) => {
        const delta = rate.prev ? (rate.value / rate.prev - 1) * 100 : null;
        const inverse = rate.format === "money";
        const tone = deltaTone(delta, inverse);
        return {
          ...rate,
          delta,
          tone,
          valueText: rate.format === "money" ? fmtMoney(rate.value, { decimals: true }) : fmtPct(rate.value),
          prevText: rate.format === "money" ? fmtMoney(rate.prev, { decimals: true }) : fmtPct(rate.prev),
          benchmarkText: rate.format === "money" ? fmtMoney(rate.benchmark, { decimals: true }) : fmtPct(rate.benchmark),
        };
      });
    });

    function applySelectionFromRoute() {
      const query = new URLSearchParams(props.route.split("?")[1] || "");
      const anomalyId = query.get("anomaly");
      const creativeId = query.get("creative");
      if (anomalyId && items.value.some((item) => item.id === anomalyId)) {
        selectedId.value = anomalyId;
        return;
      }
      if (creativeId) {
        const match = items.value.find((item) => item.creativeId === creativeId && item.status !== "已解决");
        if (match) {
          selectedId.value = match.id;
          return;
        }
      }
      if (!selectedId.value || !items.value.some((item) => item.id === selectedId.value)) {
        const first = items.value.find((item) => item.status !== "已解决");
        selectedId.value = first?.id || items.value[0]?.id || null;
      }
    }

    watch(
      () => data.value,
      () => {
        if (data.value) applySelectionFromRoute();
      },
      { immediate: true }
    );
    watch(() => props.route, applySelectionFromRoute);

    function severityDot(item) {
      if (item.status === "已解决") return "idle";
      return item.severity === "高" ? "danger" : item.severity === "中" ? "warn" : "accent";
    }

    async function mark(status) {
      if (!selected.value) return;
      acting.value = true;
      try {
        await api.patch(`/api/anomalies/${selected.value.id}`, { status });
        toast(status === "已解决" ? "异常已标记解决" : "异常状态已更新");
        await reload();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        acting.value = false;
      }
    }

    async function pauseCreative() {
      if (!selected.value) return;
      acting.value = true;
      try {
        await api.patch(`/api/anomalies/${selected.value.id}`, { action: "pause_creative" });
        toast("素材已暂停", { detail: selected.value.creative?.name });
        await reload();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        acting.value = false;
      }
    }

    async function retrySync() {
      const platformId = selected.value?.platformId;
      const connection = (data.value?.freshness || []).find((item) => item.platformId === platformId);
      if (!connection) {
        toast("未找到对应连接", { tone: "warn" });
        return;
      }
      syncing.value = true;
      try {
        const result = await api.post(`/api/connections/${connection.id}/sync`, {});
        toast("同步完成", { detail: result.message });
        await reload();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        syncing.value = false;
      }
    }

    function primaryAction() {
      if (!selected.value) return;
      if (selected.value.action === "pause_creative") return pauseCreative();
      if (selected.value.action === "retry_sync") return retrySync();
      if (selected.value.action === "reauth") return navigate("/connectors");
      if (selected.value.creative) return navigate(`/creatives?q=${encodeURIComponent(selected.value.creative.id)}`);
      return navigate("/creatives");
    }

    function actionLabel() {
      if (!selected.value) return "处理";
      switch (selected.value.action) {
        case "pause_creative": return "暂停素材";
        case "retry_sync": return "重新同步";
        case "reauth": return "去重新授权";
        default: return "打开素材库";
      }
    }

    function openCreative(item) {
      if (item.creative) navigate(`/creatives?q=${encodeURIComponent(item.creative.id)}`);
    }

    return {
      data, loading, error, reload, selectedId, selected, severity, filters, summary, items, visibleItems,
      rateRows, severityDot, mark, pauseCreative, retrySync, primaryAction, actionLabel, openCreative,
      acting, syncing, fmtMoney, fmtNumber, fmtPct, fmtDelta, fmtDateTime, fmtTime, navigate, deltaTone,
    };
  },
  template: `
    <div class="diagnostics">
      <PageHeader
        eyebrow="DIAGNOSTICS · 异常排查"
        title="排查中心"
        description="把 CPA 异常拆到曝光、点击、安装、付费四层，定位是素材疲劳、账户问题还是归因口径。">
        <template #actions>
          <button class="btn btn--secondary" @click="reload" :disabled="loading"><Icon name="refresh" :size="15" /><span>重新检测</span></button>
          <button class="btn btn--primary" @click="navigate('/connectors')"><Icon name="plug" :size="15" /><span>数据源</span></button>
        </template>
      </PageHeader>

      <LoadingState v-if="loading && !data" :rows="6" />
      <ErrorState v-else-if="error" :message="error" @retry="reload" />
      <template v-else-if="data">
        <div class="diag-summary">
          <div class="summary-cell"><span class="summary-cell__label">待处理</span><span class="summary-cell__value">{{ summary.open }}</span><span class="summary-cell__note">按严重度自动排序</span></div>
          <div class="summary-cell"><span class="summary-cell__label">高优</span><span class="summary-cell__value" style="color: var(--danger-text);">{{ summary.high }}</span><span class="summary-cell__note">CPA / CTR 突破阈值</span></div>
          <div class="summary-cell"><span class="summary-cell__label">已解决</span><span class="summary-cell__value" style="color: var(--ok);">{{ summary.resolved }}</span><span class="summary-cell__note">含已暂停 / 已重推</span></div>
          <div class="summary-cell"><span class="summary-cell__label">数据滞后</span><span class="summary-cell__value">1<span class="dim" style="font-size: 12px;"> 小时</span></span><span class="summary-cell__note">Meta 最近一次同步失败</span></div>
        </div>

        <div class="diag-layout">
          <section class="diag-queue">
            <div class="diag-queue__head">
              <div class="diag-queue__tabs">
                <button v-for="item in filters" :key="item.value" :class="['diag-queue__tab', { 'is-active': severity === item.value }]" @click="severity = item.value">{{ item.label }}</button>
              </div>
            </div>
            <div class="diag-queue__list">
              <button v-for="item in visibleItems" :key="item.id"
                :class="['anomaly-row', { 'is-active': selectedId === item.id, 'is-high': item.severity === '高' }]"
                @click="selectedId = item.id">
                <div class="anomaly-row__top">
                  <span class="anomaly-row__severity"><span class="dot" :class="'dot--' + severityDot(item)"></span>{{ item.id }}</span>
                  <span class="anomaly-row__type">{{ item.type }}</span>
                  <span class="anomaly-row__time">{{ fmtTime(item.detectedAt) }}</span>
                </div>
                <div class="anomaly-row__title">{{ item.title }}</div>
                <div class="anomaly-row__meta">
                  <StatusPill :status="item.status" />
                  <span>·</span>
                  <span>{{ item.owner }}</span>
                  <span class="anomaly-row__delta">{{ item.delta }}</span>
                </div>
              </button>
              <div v-if="!visibleItems.length" class="diag-empty">该筛选下没有异常</div>
            </div>
          </section>

          <section v-if="selected" class="diag-detail">
            <div class="diag-detail__head">
              <div class="diag-detail__top">
                <span class="status-pill" :class="selected.severity === '高' ? 'status-pill--danger' : selected.severity === '中' ? 'status-pill--warn' : 'status-pill--accent'">{{ selected.severity }}优</span>
                <span class="tag tag--muted">{{ selected.type }}</span>
                <StatusPill :status="selected.status" />
                <span class="dim" style="margin-left: auto; font-size: 9.5px;">{{ fmtDateTime(selected.detectedAt) }}</span>
              </div>
              <h2 class="diag-detail__title">{{ selected.title }}</h2>
              <div class="diag-detail__meta">
                <span v-if="selected.platform"><span class="platform-mark platform-mark--sm">{{ selected.platform.monogram }}</span> {{ selected.platform.name }}</span>
                <span v-if="selected.creative">· {{ selected.creative.id }} {{ selected.creative.name }}</span>
                <span>· {{ selected.owner }}</span>
                <span>· 指标 {{ selected.metric }} {{ selected.delta }}</span>
              </div>
            </div>
            <div class="diag-detail__body">
              <p class="muted" style="font-size: 11.5px; line-height: 1.75;">{{ selected.detail }}</p>

              <div class="diag-block">
                <div class="diag-block__head"><span class="diag-block__title">证据</span><span class="diag-block__meta">近 7 天</span></div>
                <div class="evidence-grid">
                  <div v-for="cell in selected.evidence" :key="cell.label" :class="['evidence-cell', 'evidence-cell--' + cell.tone]">
                    <span>{{ cell.label }}</span><strong>{{ cell.value }}</strong>
                  </div>
                </div>
              </div>

              <div class="diag-block">
                <div class="diag-block__head"><span class="diag-block__title">建议动作</span><span class="diag-block__meta">由规则与历史处理记录生成</span></div>
                <div class="recommend"><strong>处理建议：</strong>{{ selected.recommendation }}</div>
              </div>

              <template v-if="selected.tree">
                <div class="diag-block">
                  <div class="diag-block__head"><span class="diag-block__title">指标拆解 · 近 7 天</span><span class="diag-block__meta">对比前 7 天</span></div>
                  <div class="tree-nodes">
                    <div v-for="node in selected.tree.nodes" :key="node.key" class="tree-node">
                      <span>{{ node.label }}</span>
                      <strong>{{ node.key === 'impressions' || node.key === 'clicks' ? fmtNumber(node.value, true) : fmtNumber(node.value) }}</strong>
                      <em :class="deltaTone(node.delta) === 'bad' ? 'dim' : 'dim'">{{ fmtDelta(node.delta) }}</em>
                    </div>
                  </div>
                  <table class="rate-table">
                    <thead><tr><th>效率指标</th><th>本期</th><th>上期</th><th>全局基准</th><th>变化</th></tr></thead>
                    <tbody>
                      <tr v-for="row in rateRows" :key="row.key">
                        <td>{{ row.label }}</td>
                        <td>{{ row.valueText }}</td>
                        <td>{{ row.prevText }}</td>
                        <td>{{ row.benchmarkText }}</td>
                        <td :class="row.tone === 'bad' ? 'is-bad' : row.tone === 'good' ? 'is-good' : ''">{{ fmtDelta(row.delta) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div class="diag-block">
                  <div class="diag-block__head"><span class="diag-block__title">14 天走势</span><span class="diag-block__meta">柱=消耗 · 线=CPA</span></div>
                  <TrendChart :data="selected.series" :height="200" />
                </div>
              </template>

              <div v-else class="diag-block">
                <div class="recommend" style="border-color: var(--line); background: var(--sunken);">
                  该异常来自连接器或口径层，不涉及单个素材。优先处理数据源，再评估对看板与自动出价的影响。
                </div>
              </div>
            </div>
            <div class="diag-actions">
              <button class="btn btn--ghost btn--sm" @click="mark('已解决')" :disabled="acting">标记已解决</button>
              <button v-if="selected.creative" class="btn btn--ghost btn--sm" @click="openCreative(selected)">查看素材</button>
              <span class="spacer"></span>
              <button v-if="selected.status !== '已解决'" class="btn btn--danger btn--sm" @click="primaryAction" :disabled="acting || syncing">
                <Icon :name="selected.action === 'retry_sync' ? 'refresh' : selected.action === 'pause_creative' ? 'pause' : 'arrowRight'" :size="13" />
                <span>{{ syncing ? '同步中…' : actionLabel() }}</span>
              </button>
            </div>
          </section>
          <section v-else class="diag-detail diag-empty">选择左侧异常查看拆解</section>
        </div>

        <div class="quality-grid">
          <section class="section-card">
            <header class="section-head"><div class="section-head__text"><h2 class="section-title">归因差异</h2><span class="section-meta">平台回传 vs MMP · 近 7 天</span></div></header>
            <div class="section-body">
              <div class="attribution-row" style="color: var(--text-3); font-size: 9px; border-bottom: 0; padding-top: 0;">
                <span class="attribution-row__name">平台</span><span class="attribution-row__num">MMP</span><span class="attribution-row__num">平台</span><span class="attribution-row__gap">差异</span>
              </div>
              <div v-for="row in data.attribution" :key="row.platformId" class="attribution-row">
                <span class="attribution-row__name">{{ row.platformName }}</span>
                <span class="attribution-row__num">{{ fmtNumber(row.conversions) }}</span>
                <span class="attribution-row__num">{{ fmtNumber(row.platformConversions) }}</span>
                <span class="attribution-row__gap"><span :class="['delta-tag', 'delta-tag--' + (Math.abs(row.gap) > 10 ? 'bad' : 'neutral')]">{{ fmtDelta(row.gap) }}</span></span>
              </div>
            </div>
          </section>

          <section class="section-card">
            <header class="section-head"><div class="section-head__text"><h2 class="section-title">最近同步</h2><span class="section-meta">连接器执行记录</span></div><a href="#/connectors" class="inline-link">管理 <Icon name="arrowUpRight" :size="11" /></a></header>
            <div class="section-body">
              <div v-for="run in data.syncRuns.slice(0, 6)" :key="run.id" class="sync-row">
                <span :class="['dot', run.status === 'success' ? 'dot--ok' : 'dot--danger']" style="margin-top: 4px;"></span>
                <span class="sync-row__text"><strong>{{ run.platformShort || '批量' }} · {{ run.kind }}</strong><span>{{ run.message }}</span></span>
                <span class="sync-row__time">{{ fmtTime(run.startedAt) }}</span>
              </div>
            </div>
          </section>
        </div>
      </template>
    </div>
  `,
};
