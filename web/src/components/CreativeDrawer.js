const { computed, watch, onUnmounted, ref } = Vue;
import { api, useResource } from "../lib/api.js";
import { toast } from "../lib/store.js";
import { fmtMoney, fmtNumber, fmtPct, fmtDate, fmtDateTime } from "../lib/format.js";
import { Icon } from "./Icons.js";
import { StatusPill, DeltaTag, ErrorState, LoadingState } from "./Bits.js";
import { TrendChart } from "./Charts.js";

export const CreativeDrawer = {
  components: { Icon, StatusPill, DeltaTag, TrendChart, ErrorState, LoadingState },
  props: { creativeId: { type: String, default: null } },
  emits: ["close", "push"],
  setup(props, { emit }) {
    const path = computed(() => (props.creativeId ? `/api/creatives/${props.creativeId}` : null));
    const { data, loading, error, reload } = useResource(path);
    const acting = ref(false);

    watch(
      () => props.creativeId,
      (id) => {
        document.body.style.overflow = id ? "hidden" : "";
      },
      { immediate: true }
    );
    onUnmounted(() => {
      document.body.style.overflow = "";
    });

    function onKey(event) {
      if (event.key === "Escape") emit("close");
    }
    window.addEventListener("keydown", onKey);
    onUnmounted(() => window.removeEventListener("keydown", onKey));

    async function togglePause() {
      if (!data.value) return;
      acting.value = true;
      const next = data.value.status === "已暂停" ? "在投" : "已暂停";
      try {
        await api.patch(`/api/creatives/${data.value.id}/status`, { status: next });
        toast(next === "已暂停" ? "素材已暂停" : "素材已恢复投放", { detail: data.value.name });
        reload();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        acting.value = false;
      }
    }

    function push() {
      if (!data.value) return;
      emit("push", {
        id: data.value.id,
        name: data.value.name,
        image: data.value.image,
        type: data.value.type,
        format: data.value.format,
        duration: data.value.duration,
        status: data.value.status,
      });
    }

    return {
      data, loading, error, reload, acting, togglePause, push,
      fmtMoney, fmtNumber, fmtPct, fmtDate, fmtDateTime,
    };
  },
  template: `
    <Teleport to="body">
      <div v-if="creativeId" class="overlay" @mousedown.self="$emit('close')">
        <aside class="drawer" style="--drawer-w: 590px;" role="dialog" aria-modal="true" aria-label="素材详情">
          <header class="drawer__head">
            <div class="drawer__head-text">
              <div class="drawer__eyebrow">CREATIVE DETAIL · {{ creativeId }}</div>
              <h2 class="drawer__title">{{ data ? data.name : '素材详情' }}</h2>
              <p v-if="data" class="drawer__subtitle">{{ data.copy }}</p>
            </div>
            <button class="icon-btn" @click="$emit('close')" aria-label="关闭"><Icon name="x" :size="18" /></button>
          </header>
          <div class="drawer__body">
            <LoadingState v-if="loading && !data" />
            <ErrorState v-else-if="error" :message="error" @retry="reload" />
            <template v-else-if="data">
              <div class="creative-preview">
                <img :src="data.image" :alt="data.name" />
                <span class="creative-preview__shade"></span>
                <span class="creative-preview__badge">{{ data.type }} {{ data.format }}<template v-if="data.duration"> · {{ data.duration }}s</template></span>
                <div class="creative-preview__copy">
                  <div class="creative-preview__headline">{{ data.copy }}</div>
                  <span class="creative-preview__cta">{{ data.cta }}</span>
                </div>
              </div>

              <div class="detail-title-row">
                <div>
                  <div class="detail-title">{{ data.name }}</div>
                  <div class="detail-meta">{{ data.id }} · {{ data.owner }} · 入库 {{ fmtDate(data.createdAt) }} · {{ data.size }}</div>
                </div>
                <StatusPill :status="data.status" />
              </div>

              <div class="chip-row" style="margin-top: 10px;">
                <span v-for="tag in data.tags" :key="tag" class="tag tag--muted">{{ tag }}</span>
              </div>

              <div class="detail-metrics">
                <div class="detail-metric"><span>30 天消耗</span><strong>{{ fmtMoney(data.totals.spend) }}</strong></div>
                <div class="detail-metric"><span>30 天安装</span><strong>{{ fmtNumber(data.totals.installs) }}</strong></div>
                <div class="detail-metric"><span>CPA</span><strong>{{ fmtMoney(data.totals.cpa, { decimals: true }) }}</strong></div>
                <div class="detail-metric"><span>ROAS</span><strong>{{ Number(data.totals.roas).toFixed(2) }}</strong></div>
              </div>

              <div class="detail-block">
                <div class="detail-block__head">
                  <span class="detail-block__title">近 7 天 vs 前 7 天</span>
                  <div class="row">
                    <DeltaTag :value="data.deltas.cpa" :inverse="true" suffix="CPA" />
                    <DeltaTag :value="data.deltas.ctr" suffix="CTR" />
                  </div>
                </div>
                <div class="detail-note" v-if="data.anomaly">
                  <strong>{{ data.anomaly.title }}</strong>
                  <div style="margin-top: 4px;">已进入排查中心，建议先核对素材疲劳与落地页承接。</div>
                </div>
              </div>

              <div class="detail-block">
                <div class="detail-block__head">
                  <span class="detail-block__title">近 30 天消耗与 CPA</span>
                  <span class="dim" style="font-size: 10px;">{{ data.daily.length }} 天</span>
                </div>
                <TrendChart :data="data.daily" :height="220" />
              </div>

              <div class="detail-block">
                <div class="detail-block__head"><span class="detail-block__title">平台拆分</span></div>
                <table class="data-table">
                  <thead><tr><th>平台</th><th>账户</th><th class="is-right">消耗</th><th class="is-right">安装</th><th class="is-right">CPA</th><th class="is-right">ROAS</th></tr></thead>
                  <tbody>
                    <tr v-for="row in data.platforms" :key="row.id">
                      <td><div class="row"><span class="platform-mark platform-mark--sm">{{ row.monogram }}</span><span class="is-strong">{{ row.short }}</span></div></td>
                      <td class="dim" style="font-size: 10.5px;">{{ row.account }}</td>
                      <td class="is-right mono">{{ fmtMoney(row.spend) }}</td>
                      <td class="is-right mono">{{ fmtNumber(row.installs) }}</td>
                      <td class="is-right mono">{{ fmtMoney(row.cpa, { decimals: true }) }}</td>
                      <td class="is-right mono">{{ Number(row.roas).toFixed(2) }}</td>
                    </tr>
                    <tr v-if="!data.platforms.length"><td colspan="6" class="dim" style="text-align:center; padding: 18px;">尚未产生投放数据</td></tr>
                  </tbody>
                </table>
              </div>

              <div class="detail-block">
                <div class="detail-block__head"><span class="detail-block__title">最近推送</span><span class="dim" style="font-size: 10px;">实时状态在推送任务页查看</span></div>
                <div class="detail-history">
                  <div v-for="item in data.deliveries" :key="item.id" class="detail-history__row">
                    <StatusPill :status="item.status" />
                    <span class="grow">{{ item.platform }} · {{ item.account }}</span>
                    <span class="dim">{{ fmtDateTime(item.createdAt) }}</span>
                  </div>
                  <div v-if="!data.deliveries.length" class="dim" style="font-size: 10.5px; padding: 8px 0;">还没有推送记录，可直接推送到已接入平台。</div>
                </div>
              </div>
            </template>
          </div>
          <footer v-if="data" class="drawer__foot">
            <button v-if="data.status !== '待推送' && data.status !== '审核中'" class="btn btn--secondary" @click="togglePause" :disabled="acting">
              <Icon :name="data.status === '已暂停' ? 'play' : 'pause'" :size="14" />
              <span>{{ data.status === '已暂停' ? '恢复投放' : '暂停投放' }}</span>
            </button>
            <button class="btn btn--primary" @click="push"><Icon name="send" :size="14" /><span>推送到平台</span></button>
          </footer>
        </aside>
      </div>
    </Teleport>
  `,
};
