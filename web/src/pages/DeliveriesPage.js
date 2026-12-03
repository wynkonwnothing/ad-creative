const { ref, computed, onUnmounted } = Vue;
import { useResource, api } from "../lib/api.js";
import { navigate, toast } from "../lib/store.js";
import { fmtNumber, fmtDateTime, fmtMoney, fmtRelative } from "../lib/format.js";
import { Icon } from "../components/Icons.js";
import { PageHeader, StatusPill, EmptyState, ErrorState, LoadingState } from "../components/Bits.js";

export const DeliveriesPage = {
  components: { Icon, PageHeader, StatusPill, EmptyState, ErrorState, LoadingState },
  setup() {
    const { data, loading, error, reload } = useResource("/api/deliveries");
    const filter = ref("all");
    const expanded = ref(null);
    const retrying = ref({});
    let timer = null;

    const summary = computed(() => data.value?.summary || { batches: 0, deliveries: 0, success: 0, failed: 0, pending: 0, successRate: 0 });
    const batches = computed(() => {
      const items = data.value?.items || [];
      if (filter.value === "active") return items.filter((batch) => batch.status === "推送中");
      if (filter.value === "failed") return items.filter((batch) => batch.counts.failed > 0);
      return items;
    });
    const hasPending = computed(() => (data.value?.items || []).some((batch) => batch.counts.pending > 0));

    function toggle(batch) {
      expanded.value = expanded.value === batch.id ? null : batch.id;
    }

    function progress(batch) {
      if (!batch.counts.total) return 0;
      return ((batch.counts.success + batch.counts.failed) / batch.counts.total) * 100;
    }

    function startPolling() {
      if (timer) clearInterval(timer);
      timer = setInterval(async () => {
        if (!hasPending.value) {
          clearInterval(timer);
          timer = null;
          return;
        }
        await reload();
      }, 1600);
    }

    if (typeof window !== "undefined") startPolling();

    async function retry(item) {
      retrying.value[item.id] = true;
      try {
        await api.post(`/api/deliveries/${item.id}/retry`, {});
        toast("已重新推送", { detail: `${item.creativeName} · ${item.platformShort}` });
        await reload();
        startPolling();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        retrying.value[item.id] = false;
      }
    }

    onUnmounted(() => {
      if (timer) clearInterval(timer);
    });

    return {
      data, loading, error, reload, filter, expanded, retrying, summary, batches, hasPending,
      toggle, progress, retry, navigate, fmtNumber, fmtDateTime, fmtMoney, fmtRelative,
    };
  },
  template: `
    <div class="deliveries">
      <PageHeader
        eyebrow="DELIVERY QUEUE · 推送执行"
        title="推送任务"
        description="每个素材 × 账户是一条独立推送记录。平台审核、余额、版位要求导致的失败会保留原始错误，可单条重试。">
        <template #actions>
          <button class="btn btn--secondary" @click="reload" :disabled="loading"><Icon name="refresh" :size="15" /><span>刷新</span></button>
          <button class="btn btn--primary" @click="navigate('/creatives')"><Icon name="plus" :size="15" /><span>新建推送</span></button>
        </template>
      </PageHeader>

      <LoadingState v-if="loading && !data" :rows="5" />
      <ErrorState v-else-if="error" :message="error" @retry="reload" />
      <template v-else-if="data">
        <div class="deliveries-summary">
          <div class="summary-cell"><span class="summary-cell__label">近 7 天推送</span><span class="summary-cell__value">{{ summary.deliveries }}</span><span class="summary-cell__note">{{ summary.batches }} 个批次 · 去重前</span></div>
          <div class="summary-cell"><span class="summary-cell__label">成功率</span><span class="summary-cell__value" style="color: var(--ok);">{{ summary.successRate }}%</span><span class="summary-cell__note">{{ summary.success }} 条成功</span></div>
          <div class="summary-cell"><span class="summary-cell__label">失败</span><span class="summary-cell__value" style="color: var(--danger-text);">{{ summary.failed }}</span><span class="summary-cell__note">可逐条重试，不阻塞同批次</span></div>
          <div class="summary-cell"><span class="summary-cell__label">处理中</span><span class="summary-cell__value">{{ summary.pending }}</span><span class="summary-cell__note">{{ hasPending ? '队列仍在执行，自动刷新' : '队列已清空' }}</span></div>
        </div>

        <div class="deliveries-toolbar">
          <div class="deliveries-tabs">
            <button :class="['deliveries-tabs__item', { 'is-active': filter === 'all' }]" @click="filter = 'all'">全部批次</button>
            <button :class="['deliveries-tabs__item', { 'is-active': filter === 'active' }]" @click="filter = 'active'">执行中</button>
            <button :class="['deliveries-tabs__item', { 'is-active': filter === 'failed' }]" @click="filter = 'failed'">含失败</button>
          </div>
          <span class="creatives-count">{{ batches.length }} 个批次 · 点击行展开逐条状态</span>
          <span style="flex: 1;"></span>
          <span class="status-pill" :class="hasPending ? 'status-pill--accent' : 'status-pill--ok'">
            <span class="dot" :class="hasPending ? 'dot--accent' : 'dot--ok'"></span>{{ hasPending ? '实时轮询中' : '队列空闲' }}
          </span>
        </div>

        <EmptyState v-if="!batches.length" title="没有符合条件的推送批次" note="去素材库选择素材，或切换筛选条件。" icon="send" />
        <div v-else class="batch-list">
          <article v-for="batch in batches" :key="batch.id" :class="['batch-card', { 'is-open': expanded === batch.id }]">
            <div class="batch-head" @click="toggle(batch)">
              <span class="platform-mark platform-mark--sm" style="width: 30px; height: 30px; font-size: 12px;">{{ (batch.campaign || 'P').slice(0, 1) }}</span>
              <div class="batch-head__main">
                <div class="batch-head__title">{{ batch.campaign }}<StatusPill :status="batch.status" /></div>
                <div class="batch-head__meta">
                  <span>{{ batch.id }}</span><span>·</span><span>{{ fmtDateTime(batch.createdAt) }}</span><span>·</span><span>{{ batch.operator }}</span>
                  <span class="batch-head__platforms">
                    <span v-for="item in batch.deliveries.slice(0, 4)" :key="item.id + 'p'" class="platform-mark platform-mark--sm" style="width: 17px; height: 17px; font-size: 8.5px;">{{ item.monogram }}</span>
                  </span>
                </div>
              </div>
              <div class="batch-head__counts">
                <div class="batch-count"><span>素材 × 账户</span><strong>{{ batch.counts.total }}</strong></div>
                <div class="batch-count"><span>成功</span><strong>{{ batch.counts.success }}</strong></div>
                <div :class="['batch-count', { 'batch-count--failed': batch.counts.failed }]"><span>失败</span><strong>{{ batch.counts.failed }}</strong></div>
              </div>
              <Icon :name="expanded === batch.id ? 'chevronDown' : 'chevronRight'" :size="16" style="color: var(--text-3);" />
            </div>
            <div class="batch-progress">
              <div class="batch-progress__fill" :style="{ width: progress(batch) + '%', background: batch.counts.failed ? 'var(--warn)' : 'var(--ok)' }"></div>
            </div>
            <div v-if="expanded === batch.id" class="batch-body">
              <table class="data-table batch-table">
                <thead><tr><th>素材</th><th>平台 / 账户</th><th>目标</th><th>状态</th><th>外部 ID / 错误</th><th class="is-right">操作</th></tr></thead>
                <tbody>
                  <tr v-for="item in batch.deliveries" :key="item.id">
                    <td>
                      <div class="cell-creative">
                        <img class="cell-creative__img" :src="item.creativeImage" :alt="item.creativeName" />
                        <span class="cell-creative__text"><span class="cell-creative__name">{{ item.creativeName }}</span><span class="cell-creative__meta">{{ item.creativeId }}</span></span>
                      </div>
                    </td>
                    <td><div class="row" style="gap: 7px;"><span class="platform-mark platform-mark--sm">{{ item.monogram }}</span><span>{{ item.platformShort }} · <span class="dim">{{ item.accountName }}</span></span></div></td>
                    <td>{{ item.objective }}</td>
                    <td><StatusPill :status="item.status" /></td>
                    <td>
                      <span v-if="item.error" class="batch-error">{{ item.error }}</span>
                      <span v-else-if="item.externalId" class="mono dim" style="font-size: 10px;">{{ item.externalId }}</span>
                      <span v-else class="dim">—</span>
                    </td>
                    <td class="is-right">
                      <button v-if="item.status === '失败'" class="btn btn--secondary btn--sm" @click="retry(item)" :disabled="retrying[item.id]">
                        <Icon name="refresh" :size="12" /><span>{{ retrying[item.id] ? '重试中' : '重试' }}</span>
                      </button>
                      <span v-else class="dim" style="font-size: 10px;">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </template>
    </div>
  `,
};
