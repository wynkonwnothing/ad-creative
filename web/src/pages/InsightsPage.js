const { ref, computed } = Vue;
import { useResource } from "../lib/api.js";
import { fmtMoney, fmtNumber, fmtPct, fmtDelta, fmtRelative } from "../lib/format.js";
import { Icon } from "../components/Icons.js";
import { PageHeader, DeltaTag, StatusPill, EmptyState, ErrorState, LoadingState } from "../components/Bits.js";

export const InsightsPage = {
  components: { Icon, PageHeader, DeltaTag, StatusPill, EmptyState, ErrorState, LoadingState },
  setup() {
    const days = ref(7);
    const path = computed(() => `/api/insights?days=${days.value}`);
    const { data, loading, error, reload } = useResource(path);
    const { data: diag } = useResource("/api/diagnostics");

    const presets = [
      { value: 7, label: "近 7 天" },
      { value: 14, label: "近 14 天" },
      { value: 30, label: "近 30 天" },
    ];

    const summaryTiles = computed(() => {
      if (!data.value) return [];
      const s = data.value.summary;
      return [
        { label: "消耗", value: fmtMoney(s.spend), delta: s.spendDelta },
        { label: "安装", value: fmtNumber(s.installs), delta: s.installsDelta },
        { label: "CPA", value: fmtMoney(s.cpa, { decimals: true }), delta: s.cpaDelta, inverse: true },
        { label: "ROAS", value: Number(s.roas).toFixed(2), delta: s.roasDelta },
      ];
    });

    const conclusions = computed(() => {
      if (!data.value) return [];
      return [
        `竖版视频贡献 ${data.value.summary.verticalShare.toFixed(1)}% 消耗，CPA 比横版低约 25%，仍是主放量形态。`,
        "晨光阳台进入疲劳期，建议本周内暂停并复用高原公路素材补位。",
        "Meta 同步滞后影响海外归因判断，先恢复数据再评估放量。",
      ];
    });

    const maxShare = computed(() => Math.max(1, ...(data.value?.formats || []).map((row) => row.share)));

    function goDiagnostics(item) {
      if (item.creativeId) window.location.hash = `/diagnostics?creative=${item.creativeId}`;
      else window.location.hash = "/diagnostics";
    }

    return {
      days, presets, data, diag, loading, error, reload, summaryTiles, conclusions, maxShare,
      fmtMoney, fmtNumber, fmtPct, fmtDelta, fmtRelative, goDiagnostics,
    };
  },
  template: `
    <div class="insights">
      <PageHeader
        eyebrow="DATA INSIGHTS · 自动洞察"
        title="数据洞察"
        description="把分散在各平台的素材表现收敛成可执行的结论：哪一种版式有效、预算卡在哪、哪些素材正在失效。">
        <template #actions>
          <div class="segmented">
            <button v-for="preset in presets" :key="preset.value" :class="['segmented__item', { 'is-active': days === preset.value }]" @click="days = preset.value">{{ preset.label }}</button>
          </div>
          <button class="btn btn--secondary" @click="reload" :disabled="loading"><Icon name="refresh" :size="15" /><span>刷新</span></button>
        </template>
      </PageHeader>

      <LoadingState v-if="loading && !data" :rows="6" />
      <ErrorState v-else-if="error" :message="error" @retry="reload" />
      <template v-else-if="data">
        <div class="insights-summary">
          <div v-for="tile in summaryTiles" :key="tile.label" class="summary-cell">
            <span class="summary-cell__label">{{ tile.label }}</span>
            <span class="summary-cell__value">{{ tile.value }}</span>
            <DeltaTag :value="tile.delta" :inverse="Boolean(tile.inverse)" />
          </div>
        </div>

        <div class="grid12 insights-grid">
          <div class="span-8 insight-list">
            <article v-for="card in data.cards" :key="card.id" :class="['insight-card', 'insight-card--' + card.tone]">
              <div class="insight-card__top">
                <span class="insight-card__category">
                  <Icon :name="card.tone === 'risk' ? 'alertTriangle' : card.tone === 'opportunity' ? 'spark' : 'info'" :size="12" />
                  {{ card.category }}
                </span>
                <span class="insight-card__confidence">置信度 {{ card.confidence }}</span>
              </div>
              <h3 class="insight-card__title">{{ card.title }}</h3>
              <p class="insight-card__body">{{ card.body }}</p>
              <div class="insight-card__bottom">
                <div class="insight-card__metric"><span>{{ card.metricLabel }}</span><strong>{{ card.metricValue }}</strong></div>
                <div class="insight-card__impact">{{ card.impact }}</div>
                <a class="insight-card__action" :href="'#' + card.action.href">{{ card.action.label }} <Icon name="arrowRight" :size="12" /></a>
              </div>
            </article>
          </div>

          <aside class="span-4 insights-rail">
            <section class="rail-card">
              <div class="rail-card__title">本期结论</div>
              <div class="rail-card__meta">基于 {{ data.range.start }} 至 {{ data.range.end }} · 自动生成</div>
              <div class="rail-list">
                <div v-for="(line, index) in conclusions" :key="index" class="rail-item">
                  <span class="rail-item__index">{{ ('0' + (index + 1)).slice(-2) }}</span>
                  <span>{{ line }}</span>
                </div>
              </div>
            </section>

            <section class="rail-card">
              <div class="rail-card__title">数据新鲜度</div>
              <div class="rail-card__meta">各平台最近一次成功同步</div>
              <div class="rail-list" style="gap: 0;">
                <div v-for="item in (diag?.freshness || []).slice(0, 7)" :key="item.id" class="freshness-row">
                  <span :class="['dot', 'dot--' + (item.health.tone === 'ok' ? 'ok' : item.health.tone === 'warn' ? 'warn' : 'danger')]"></span>
                  <span class="freshness-row__name">{{ item.platformShort }}</span>
                  <span class="freshness-row__time">{{ item.lastSyncAt ? fmtRelative(item.lastSyncAt) : '未同步' }}</span>
                </div>
              </div>
            </section>

            <section class="rail-card">
              <div class="rail-card__title">口径提醒</div>
              <div class="rail-card__meta">平台口径 vs MMP 口径</div>
              <div class="rail-list">
                <div class="rail-item"><span class="rail-item__index">A</span><span>素材排序使用平台口径，结算与考核使用 MMP 口径。</span></div>
                <div class="rail-item"><span class="rail-item__index">B</span><span>TikTok 归因窗口更宽，近 7 天转化高估约 18%。</span></div>
                <div class="rail-item"><span class="rail-item__index">C</span><span>消耗统一按当日汇率折算 USD，不含税与返点。</span></div>
              </div>
            </section>
          </aside>
        </div>

        <div class="grid12 insights-bottom">
          <section class="section-card span-7">
            <header class="section-head">
              <div class="section-head__text"><h2 class="section-title">版式效率对比</h2><span class="section-meta">按消耗排序 · 同口径聚合</span></div>
            </header>
            <div class="section-body" style="padding: 0;">
              <table class="data-table format-table">
                <thead><tr><th>版式</th><th class="is-right">素材数</th><th class="is-right">消耗占比</th><th class="is-right">CPA</th><th class="is-right">ROAS</th><th class="is-right">安装</th></tr></thead>
                <tbody>
                  <tr v-for="row in data.formats" :key="row.key">
                    <td>
                      <div class="format-name">
                        <span class="platform-mark platform-mark--sm">{{ row.type === '视频' ? '▶' : '▣' }}</span>
                        <span>{{ row.type }} {{ row.format }}</span>
                      </div>
                    </td>
                    <td class="is-right mono">{{ row.creatives }}</td>
                    <td class="is-right">
                      <div class="row" style="justify-content: flex-end; gap: 8px;">
                        <span class="format-bar"><span :style="{ width: (row.share / maxShare) * 100 + '%' }"></span></span>
                        <span class="mono" style="font-size: 10.5px;">{{ row.share.toFixed(1) }}%</span>
                      </div>
                    </td>
                    <td class="is-right mono">{{ fmtMoney(row.cpa, { decimals: true }) }}</td>
                    <td class="is-right mono">{{ Number(row.roas).toFixed(2) }}</td>
                    <td class="is-right mono">{{ fmtNumber(row.installs) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="section-card span-5">
            <header class="section-head">
              <div class="section-head__text"><h2 class="section-title">素材疲劳监测</h2><span class="section-meta">近 7 天 vs 前 7 天</span></div>
            </header>
            <div class="section-body">
              <div class="fatigue-list">
                <div v-for="row in data.fatigue.slice(0, 5)" :key="row.id" class="fatigue-row" @click="goDiagnostics(row)">
                  <img class="thumb" style="width: 32px; height: 32px;" :src="row.image" :alt="row.name" />
                  <span class="fatigue-row__text"><strong>{{ row.name }}</strong><span>消耗 {{ fmtMoney(row.spend) }} · CPA {{ fmtMoney(row.cpa, { decimals: true }) }}</span></span>
                  <span class="fatigue-row__deltas">
                    <DeltaTag :value="row.ctrDelta" suffix="CTR" />
                    <DeltaTag :value="row.cpaDelta" :inverse="true" suffix="CPA" />
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </template>
    </div>
  `,
};
