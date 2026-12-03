const { ref, computed, reactive } = Vue;
import { useResource, api } from "../lib/api.js";
import { toast } from "../lib/store.js";
import { fmtMoney, fmtRelative, fmtNumber } from "../lib/format.js";
import { Icon } from "../components/Icons.js";
import { PageHeader, StatusPill, EmptyState, ErrorState, LoadingState } from "../components/Bits.js";
import { ConnectorDrawer } from "../components/ConnectorDrawer.js";

export const ConnectorsPage = {
  components: { Icon, PageHeader, StatusPill, EmptyState, ErrorState, LoadingState, ConnectorDrawer },
  setup() {
    const { data, loading, error, reload } = useResource("/api/connections");
    const selected = ref(null);
    const drawerOpen = ref(false);
    const testing = reactive({});
    const syncing = reactive({});

    const domestic = computed(() => (data.value?.platforms || []).filter((item) => item.region === "国内"));
    const overseas = computed(() => (data.value?.platforms || []).filter((item) => item.region === "海外"));
    const summary = computed(() => data.value?.summary || { total: 7, connected: 0, attention: 0, disconnected: 0, accounts: 0 });
    const spend = computed(() => (data.value?.platforms || []).reduce((sum, item) => sum + item.spend30d, 0));

    function openConfig(platform) {
      selected.value = platform;
      drawerOpen.value = true;
    }

    async function testPlatform(platform) {
      if (!platform.connection) return;
      testing[platform.id] = true;
      try {
        const result = await api.post(`/api/connections/${platform.connection.id}/test`, {});
        toast(result.ok ? `${platform.name} 连接正常` : `${platform.name} 连接失败`, {
          tone: result.ok ? "ok" : "danger",
          detail: result.message,
        });
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        testing[platform.id] = false;
      }
    }

    async function syncPlatform(platform) {
      if (!platform.connection) return;
      syncing[platform.id] = true;
      try {
        const result = await api.post(`/api/connections/${platform.connection.id}/sync`, {});
        toast(`${platform.name} 同步完成`, { detail: result.message });
        reload();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        syncing[platform.id] = false;
      }
    }

    async function refreshAndKeep() {
      const id = selected.value?.id;
      await reload();
      if (id && data.value) {
        const next = data.value.platforms.find((item) => item.id === id);
        if (next) selected.value = next;
      }
    }

    return {
      data, loading, error, reload, selected, drawerOpen, testing, syncing, domestic, overseas,
      summary, spend, openConfig, testPlatform, syncPlatform, refreshAndKeep,
      fmtMoney, fmtRelative, fmtNumber,
    };
  },
  template: `
    <div class="connectors">
      <PageHeader
        eyebrow="MARKETING CONNECTORS · 媒体接入"
        title="平台接入"
        description="用统一的连接器管理 7 家国内与海外媒体。授权、账户同步、素材推送与报表拉取都收敛在这里，业务侧只面对一套接口。">
        <template #actions>
          <button class="btn btn--secondary" @click="reload" :disabled="loading"><Icon name="refresh" :size="15" /><span>{{ loading ? '刷新中' : '刷新状态' }}</span></button>
        </template>
      </PageHeader>

      <LoadingState v-if="loading && !data" :rows="5" />
      <ErrorState v-else-if="error" :message="error" @retry="reload" />
      <template v-else-if="data">
        <div class="connectors-summary">
          <div class="summary-cell">
            <span class="summary-cell__label">已接入媒体</span>
            <span class="summary-cell__value">{{ summary.connected }}<span class="dim" style="font-size: 12px;"> / {{ summary.total }}</span></span>
            <span class="summary-cell__note">百度营销待重新授权</span>
          </div>
          <div class="summary-cell">
            <span class="summary-cell__label">广告账户</span>
            <span class="summary-cell__value">{{ summary.accounts }}</span>
            <span class="summary-cell__note">覆盖国内 / 海外 2 个区域 · 11 个账户</span>
          </div>
          <div class="summary-cell">
            <span class="summary-cell__label">近 30 天消耗</span>
            <span class="summary-cell__value">{{ fmtMoney(spend) }}</span>
            <span class="summary-cell__note">来自 6 家已产生数据的平台</span>
          </div>
          <div class="summary-cell">
            <span class="summary-cell__label">待处理</span>
            <span class="summary-cell__value" style="color: var(--warn-text);">{{ summary.attention }}<span class="dim" style="font-size: 12px;"> 项</span></span>
            <span class="summary-cell__note">Meta 同步失败 · 快手 Token 将过期</span>
          </div>
        </div>

        <section class="connector-section">
          <div class="connector-section__head">
            <h2 class="connector-section__title">国内媒体</h2>
            <span class="connector-section__meta">{{ domestic.length }} 家 · 巨量 / 腾讯 / 快手 / 百度</span>
          </div>
          <div class="connector-grid">
            <article v-for="platform in domestic" :key="platform.id"
              :class="['connector-card', { 'is-attention': platform.health.tone === 'warn', 'is-disconnected': !platform.connection || platform.connection.status === 'disconnected' }]">
              <div class="connector-card__head">
                <span class="platform-mark platform-mark--lg">{{ platform.monogram }}</span>
                <div class="connector-card__title">
                  <span class="connector-card__name">{{ platform.name }}</span>
                  <span class="connector-card__vendor">{{ platform.vendor }} · {{ platform.connection?.authType || platform.authHint }}</span>
                </div>
                <span class="connector-card__region">{{ platform.region }}</span>
                <StatusPill :status="platform.health.label" />
              </div>

              <div class="connector-card__connection">
                {{ platform.connection?.name || '尚未创建连接' }}
                <span v-if="platform.connection"> · {{ platform.connection.syncSchedule }}</span>
              </div>

              <div class="connector-card__stats">
                <div class="connector-card__stat"><span>广告账户</span><strong>{{ platform.accounts.length }}</strong></div>
                <div class="connector-card__stat"><span>近 30 天消耗</span><strong>{{ fmtMoney(platform.spend30d, { compact: true }) }}</strong></div>
                <div class="connector-card__stat"><span>最近同步</span><strong>{{ platform.connection?.lastSyncAt ? fmtRelative(platform.connection.lastSyncAt) : '—' }}</strong></div>
              </div>

              <div v-if="platform.health.tone !== 'ok'" class="connector-card__reason">
                <Icon :name="platform.health.tone === 'danger' ? 'alertCircle' : 'alertTriangle'" :size="13" />
                <span>{{ platform.health.reason }}<template v-if="platform.openAnomalies"> · {{ platform.openAnomalies }} 项待排查</template></span>
              </div>

              <div class="connector-capabilities">
                <span v-for="cap in platform.capabilities.slice(0, 4)" :key="cap" class="tag tag--muted">{{ cap }}</span>
              </div>

              <div class="connector-card__actions">
                <button class="btn btn--secondary btn--sm" @click="openConfig(platform)"><Icon name="sliders" :size="13" /><span>配置</span></button>
                <button class="btn btn--ghost btn--sm" @click="testPlatform(platform)" :disabled="testing[platform.id] || !platform.connection">
                  <Icon name="activity" :size="13" /><span>{{ testing[platform.id] ? '测试中' : '测试' }}</span>
                </button>
                <span class="spacer"></span>
                <button class="icon-btn" title="立即同步" @click="syncPlatform(platform)" :disabled="syncing[platform.id] || !platform.connection">
                  <Icon name="refresh" :size="15" />
                </button>
              </div>
            </article>
          </div>
        </section>

        <section class="connector-section">
          <div class="connector-section__head">
            <h2 class="connector-section__title">海外媒体</h2>
            <span class="connector-section__meta">{{ overseas.length }} 家 · Meta / Google / TikTok</span>
          </div>
          <div class="connector-grid">
            <article v-for="platform in overseas" :key="platform.id"
              :class="['connector-card', { 'is-attention': platform.health.tone === 'warn', 'is-disconnected': !platform.connection || platform.connection.status === 'disconnected' }]">
              <div class="connector-card__head">
                <span class="platform-mark platform-mark--lg">{{ platform.monogram }}</span>
                <div class="connector-card__title">
                  <span class="connector-card__name">{{ platform.name }}</span>
                  <span class="connector-card__vendor">{{ platform.vendor }} · {{ platform.connection?.authType || platform.authHint }}</span>
                </div>
                <span class="connector-card__region">{{ platform.region }}</span>
                <StatusPill :status="platform.health.label" />
              </div>

              <div class="connector-card__connection">
                {{ platform.connection?.name || '尚未创建连接' }}
                <span v-if="platform.connection"> · {{ platform.connection.syncSchedule }}</span>
              </div>

              <div class="connector-card__stats">
                <div class="connector-card__stat"><span>广告账户</span><strong>{{ platform.accounts.length }}</strong></div>
                <div class="connector-card__stat"><span>近 30 天消耗</span><strong>{{ fmtMoney(platform.spend30d, { compact: true }) }}</strong></div>
                <div class="connector-card__stat"><span>最近同步</span><strong>{{ platform.connection?.lastSyncAt ? fmtRelative(platform.connection.lastSyncAt) : '—' }}</strong></div>
              </div>

              <div v-if="platform.health.tone !== 'ok'" class="connector-card__reason">
                <Icon :name="platform.health.tone === 'danger' ? 'alertCircle' : 'alertTriangle'" :size="13" />
                <span>{{ platform.health.reason }}<template v-if="platform.openAnomalies"> · {{ platform.openAnomalies }} 项待排查</template></span>
              </div>

              <div class="connector-capabilities">
                <span v-for="cap in platform.capabilities.slice(0, 4)" :key="cap" class="tag tag--muted">{{ cap }}</span>
              </div>

              <div class="connector-card__actions">
                <button class="btn btn--secondary btn--sm" @click="openConfig(platform)"><Icon name="sliders" :size="13" /><span>配置</span></button>
                <button class="btn btn--ghost btn--sm" @click="testPlatform(platform)" :disabled="testing[platform.id] || !platform.connection">
                  <Icon name="activity" :size="13" /><span>{{ testing[platform.id] ? '测试中' : '测试' }}</span>
                </button>
                <span class="spacer"></span>
                <button class="icon-btn" title="立即同步" @click="syncPlatform(platform)" :disabled="syncing[platform.id] || !platform.connection">
                  <Icon name="refresh" :size="15" />
                </button>
              </div>
            </article>
          </div>
        </section>
      </template>

      <ConnectorDrawer :platform="selected" :open="drawerOpen" @close="drawerOpen = false" @refresh="refreshAndKeep" />
    </div>
  `,
};
