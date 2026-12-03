const { ref, computed, watch, reactive, onUnmounted } = Vue;
import { api } from "../lib/api.js";
import { toast } from "../lib/store.js";
import { fmtMoney, fmtDateTime, fmtRelative } from "../lib/format.js";
import { Icon } from "./Icons.js";
import { StatusPill, EmptyState } from "./Bits.js";

export const ConnectorDrawer = {
  components: { Icon, StatusPill, EmptyState },
  props: {
    platform: { type: Object, default: null },
    open: Boolean,
  },
  emits: ["close", "refresh"],
  setup(props, { emit }) {
    const tab = ref("config");
    const form = reactive({ name: "", syncSchedule: "每 2 小时", autoPush: true, values: {} });
    const testing = ref(false);
    const syncing = ref(false);
    const saving = ref(false);
    const testResult = ref(null);

    const connection = computed(() => props.platform?.connection || null);
    const accounts = computed(() => props.platform?.accounts || []);
    const runs = computed(() => connection.value?.runs || []);
    const health = computed(() => props.platform?.health || { tone: "idle", label: "未接入" });
    const configured = computed(() => connection.value?.configured);

    watch(
      () => props.open,
      (open) => {
        document.body.style.overflow = open ? "hidden" : "";
        if (open) {
          tab.value = "config";
          testResult.value = null;
          form.name = connection.value?.name || "";
          form.syncSchedule = connection.value?.syncSchedule || "每 2 小时";
          form.autoPush = connection.value?.autoPush ?? true;
          form.values = {};
        }
      },
      { immediate: true }
    );
    onUnmounted(() => {
      document.body.style.overflow = "";
    });

    function onKey(event) {
      if (event.key === "Escape" && props.open) emit("close");
    }
    window.addEventListener("keydown", onKey);
    onUnmounted(() => window.removeEventListener("keydown", onKey));

    async function test() {
      if (!connection.value) return;
      testing.value = true;
      testResult.value = null;
      try {
        const result = await api.post(`/api/connections/${connection.value.id}/test`, {});
        testResult.value = result;
        toast(result.ok ? "连接测试通过" : "连接测试失败", {
          tone: result.ok ? "ok" : "danger",
          detail: result.message,
        });
      } catch (err) {
        testResult.value = { ok: false, message: err.message };
        toast(err.message, { tone: "danger" });
      } finally {
        testing.value = false;
      }
    }

    async function syncNow() {
      if (!connection.value) return;
      syncing.value = true;
      try {
        const result = await api.post(`/api/connections/${connection.value.id}/sync`, {});
        toast("同步完成", { detail: result.message });
        emit("refresh");
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        syncing.value = false;
      }
    }

    async function save() {
      if (!connection.value) return;
      saving.value = true;
      try {
        const config = {};
        for (const [key, value] of Object.entries(form.values)) {
          if (String(value || "").trim()) config[key] = String(value).trim();
        }
        await api.patch(`/api/connections/${connection.value.id}`, {
          name: form.name,
          config,
          syncSchedule: form.syncSchedule,
          autoPush: form.autoPush,
        });
        toast("连接配置已保存", { detail: `${props.platform.name} · ${form.name}` });
        emit("refresh");
        emit("close");
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        saving.value = false;
      }
    }

    function previewFor(field) {
      const preview = connection.value?.configPreview?.[field.key];
      return preview ? `已配置：${preview}` : field.placeholder;
    }

    return {
      tab, form, testing, syncing, saving, testResult, connection, accounts, runs, health, configured,
      test, syncNow, save, previewFor, fmtMoney, fmtDateTime, fmtRelative,
    };
  },
  template: `
    <Teleport to="body">
      <div v-if="open && platform" class="overlay" @mousedown.self="$emit('close')">
        <aside class="drawer" style="--drawer-w: 620px;" role="dialog" aria-modal="true" :aria-label="platform.name + ' 接入配置'">
          <header class="drawer__head">
            <div class="row" style="gap: 12px; align-items: flex-start;">
              <span class="platform-mark platform-mark--lg">{{ platform.monogram }}</span>
              <div>
                <div class="drawer__eyebrow">{{ platform.region }} · {{ platform.vendor }}</div>
                <h2 class="drawer__title">{{ platform.name }}</h2>
                <p class="drawer__subtitle">{{ platform.authHint }} · 支持 {{ platform.capabilities.join(' / ') }}</p>
              </div>
            </div>
            <button class="icon-btn" @click="$emit('close')" aria-label="关闭"><Icon name="x" :size="18" /></button>
          </header>

          <div class="drawer__body">
            <div class="row row--between" style="margin-bottom: 14px;">
              <StatusPill :status="health.label" />
              <div class="row" style="gap: 8px;">
                <a :href="platform.docs" target="_blank" rel="noreferrer" class="inline-link">开放平台文档 <Icon name="external" :size="12" /></a>
                <button class="btn btn--secondary btn--sm" @click="syncNow" :disabled="syncing || !connection">
                  <Icon name="refresh" :size="13" /><span>{{ syncing ? '同步中…' : '立即同步' }}</span>
                </button>
              </div>
            </div>

            <div class="tabs" style="border-bottom: 1px solid var(--line); margin-bottom: 16px;">
              <button :class="['tabs__item', { 'is-active': tab === 'config' }]" @click="tab = 'config'">连接配置</button>
              <button :class="['tabs__item', { 'is-active': tab === 'accounts' }]" @click="tab = 'accounts'">广告账户 <span class="tabs__count">{{ accounts.length }}</span></button>
              <button :class="['tabs__item', { 'is-active': tab === 'runs' }]" @click="tab = 'runs'">同步记录 <span class="tabs__count">{{ runs.length }}</span></button>
            </div>

            <template v-if="tab === 'config'">
              <div class="connector-form-grid">
                <label class="field" style="grid-column: 1 / -1;">
                  <span class="field__label">连接名称</span>
                  <input class="input" v-model="form.name" placeholder="例如：巨量引擎 · 国内主投" />
                </label>
                <label v-for="field in platform.authFields" :key="field.key" class="field">
                  <span class="field__label">{{ field.label }} <span v-if="field.required" class="field__req">*</span></span>
                  <input class="input" :type="field.secret ? 'password' : 'text'" v-model="form.values[field.key]" :placeholder="previewFor(field)" autocomplete="off" />
                </label>
                <label class="field">
                  <span class="field__label">同步频率</span>
                  <select class="select__native" v-model="form.syncSchedule">
                    <option>每小时</option>
                    <option>每 2 小时</option>
                    <option>每 4 小时</option>
                    <option>每 6 小时</option>
                    <option>手动</option>
                  </select>
                </label>
                <div class="field">
                  <span class="field__label">自动推送</span>
                  <label class="toggle" style="height: 32px;">
                    <input type="checkbox" class="sr-only" v-model="form.autoPush" />
                    <span :class="['toggle__track', { 'is-on': form.autoPush }]"><span class="toggle__thumb"></span></span>
                    <span class="toggle__label">{{ form.autoPush ? '素材审核通过后自动推送' : '仅手动推送' }}</span>
                  </label>
                </div>
              </div>
              <p class="config-hint">凭证仅写入本地 Mock 服务，不会回传给前端；生产环境应接入 KMS / Vault，并按广告主维度隔离。留空的字段保持原值不变。</p>

              <div v-if="testResult" :class="['test-result', testResult.ok ? 'test-result--ok' : 'test-result--fail']">
                <Icon :name="testResult.ok ? 'checkCircle' : 'xCircle'" :size="15" />
                <span>{{ testResult.message }}<template v-if="testResult.latency"> · {{ testResult.latency }}ms</template></span>
              </div>
            </template>

            <template v-else-if="tab === 'accounts'">
              <div v-for="account in accounts" :key="account.id" class="connector-account-row">
                <span class="platform-mark platform-mark--sm">{{ platform.monogram }}</span>
                <span class="connector-account-row__text">
                  <strong>{{ account.name }}</strong>
                  <span>{{ account.externalId }} · {{ account.currency }} · {{ account.timezone }}</span>
                </span>
                <div style="text-align: right;">
                  <div class="mono" style="font-size: 11px; color: var(--text);">{{ fmtMoney(account.spend30d) }}</div>
                  <div class="dim" style="font-size: 9px;">近 30 天消耗</div>
                </div>
                <StatusPill :status="account.status" />
              </div>
              <EmptyState v-if="!accounts.length" title="还没有广告账户" note="完成授权后，平台账户会自动同步到这里。" icon="users" />
            </template>

            <template v-else>
              <div v-for="run in runs" :key="run.id" class="connector-run">
                <span :class="['dot', run.status === 'success' ? 'dot--ok' : 'dot--danger']" style="margin-top: 5px;"></span>
                <span class="connector-run__text">
                  <strong>{{ run.kind }} · {{ run.status === 'success' ? '成功' : '失败' }}</strong>
                  <span>{{ run.message }}</span>
                  <span v-if="run.records">{{ run.records }} 条记录</span>
                </span>
                <span class="connector-run__time">{{ fmtDateTime(run.startedAt) }}</span>
              </div>
              <EmptyState v-if="!runs.length" title="还没有同步记录" note="点击「立即同步」拉取最近 3 天报表。" icon="database" />
            </template>
          </div>

          <footer class="drawer__foot">
            <button class="btn btn--ghost" @click="$emit('close')">关闭</button>
            <button class="btn btn--secondary" @click="test" :disabled="testing || !connection">
              <Icon name="activity" :size="14" /><span>{{ testing ? '测试中…' : '测试连接' }}</span>
            </button>
            <button v-if="tab === 'config'" class="btn btn--primary" @click="save" :disabled="saving">
              <Icon name="check" :size="14" /><span>{{ saving ? '保存中…' : '保存配置' }}</span>
            </button>
          </footer>
        </aside>
      </div>
    </Teleport>
  `,
};
