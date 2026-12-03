const { ref, computed, watch, onUnmounted } = Vue;
import { api } from "../lib/api.js";
import { store, toast } from "../lib/store.js";
import { fmtMoney, fmtNumber } from "../lib/format.js";
import { Icon } from "./Icons.js";
import { StatusPill } from "./Bits.js";

export const PushDrawer = {
  components: { Icon, StatusPill },
  props: {
    open: Boolean,
    creatives: { type: Array, default: () => [] },
  },
  emits: ["close", "created"],
  setup(props, { emit }) {
    const step = ref("form");
    const campaign = ref("");
    const objective = ref("安装");
    const landing = ref("");
    const accountIds = ref([]);
    const submitting = ref(false);
    const batch = ref(null);
    let timer = null;

    const accounts = computed(() => store.meta?.accounts || []);
    const groups = computed(() => {
      const platforms = store.meta?.platforms || [];
      return platforms
        .map((platform) => ({
          ...platform,
          accounts: accounts.value.filter((account) => account.platformId === platform.id),
        }))
        .filter((group) => group.accounts.length);
    });
    const selectedAccounts = computed(() =>
      accounts.value.filter((account) => accountIds.value.includes(account.id))
    );
    const total = computed(() => props.creatives.length * accountIds.value.length);
    const canSubmit = computed(
      () => props.creatives.length > 0 && accountIds.value.length > 0 && campaign.value.trim().length > 0 && !submitting.value
    );
    const pending = computed(() => batch.value?.counts?.pending ?? 0);
    const progress = computed(() => {
      if (!batch.value?.counts?.total) return 0;
      return Math.round(((batch.value.counts.success + batch.value.counts.failed) / batch.value.counts.total) * 100);
    });

    function reset() {
      step.value = "form";
      batch.value = null;
      accountIds.value = [];
      objective.value = "安装";
      campaign.value = store.meta?.campaignSuggestions?.[0] || "暮色庄园_安卓大推_1204";
      landing.value = props.creatives[0]?.landing || "";
      submitting.value = false;
      stopPolling();
    }

    watch(
      () => props.open,
      (open) => {
        document.body.style.overflow = open ? "hidden" : "";
        if (open) reset();
      },
      { immediate: true }
    );

    function onKey(event) {
      if (event.key === "Escape" && props.open) close();
    }
    window.addEventListener("keydown", onKey);
    onUnmounted(() => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      stopPolling();
    });

    function close() {
      stopPolling();
      emit("close");
    }

    function toggleAccount(id, disabled) {
      if (disabled) return;
      const index = accountIds.value.indexOf(id);
      if (index >= 0) accountIds.value.splice(index, 1);
      else accountIds.value.push(id);
    }

    function isSelected(id) {
      return accountIds.value.includes(id);
    }

    async function submit() {
      if (!canSubmit.value) return;
      submitting.value = true;
      try {
        const result = await api.post("/api/deliveries", {
          creativeIds: props.creatives.map((item) => item.id),
          accountIds: accountIds.value,
          campaign: campaign.value.trim(),
          objective: objective.value,
          landing: landing.value,
        });
        batch.value = result;
        step.value = "result";
        toast("推送任务已创建", { detail: `${total.value} 条推送正在逐个平台执行` });
        startPolling();
      } catch (err) {
        toast(err.message, { tone: "danger" });
      } finally {
        submitting.value = false;
      }
    }

    function startPolling() {
      stopPolling();
      timer = setInterval(async () => {
        if (!batch.value) return;
        try {
          const result = await api.get(`/api/deliveries/${batch.value.id}`);
          batch.value = result;
          if ((result.counts?.pending ?? 0) === 0) stopPolling();
        } catch {
          stopPolling();
        }
      }, 1400);
    }

    function stopPolling() {
      if (timer) clearInterval(timer);
      timer = null;
    }

    function finish() {
      emit("created", batch.value);
      emit("close");
    }

    return {
      step, campaign, objective, landing, accountIds, groups, selectedAccounts, total, canSubmit,
      submitting, batch, pending, progress, close, toggleAccount, isSelected, submit, finish,
      store, fmtMoney, fmtNumber,
    };
  },
  template: `
    <Teleport to="body">
      <div v-if="open" class="overlay" @mousedown.self="close">
        <aside class="drawer" style="--drawer-w: 620px;" role="dialog" aria-modal="true" aria-label="推送到平台">
          <header class="drawer__head">
            <div class="drawer__head-text">
              <div class="drawer__eyebrow">DISTRIBUTION · 多平台推送</div>
              <h2 class="drawer__title">{{ step === 'form' ? '推送素材到平台' : (batch && batch.counts.pending ? '推送执行中' : '推送完成') }}</h2>
              <p class="drawer__subtitle">{{ step === 'form' ? '一次编排，按平台账户拆分推送任务。平台字段由各自连接器适配，失败项可单独重试。' : (batch && batch.counts.pending ? '每个平台独立回传状态，无需等待全部完成。' : '所有平台已返回结果，失败项可在任务页单独重试。') }}</p>
            </div>
            <button class="icon-btn" @click="close" aria-label="关闭"><Icon name="x" :size="18" /></button>
          </header>

          <div class="drawer__body">
            <template v-if="step === 'form'">
              <div class="push-section">
                <div class="push-section__head">
                  <span class="push-section__title">本次素材</span>
                  <span class="push-section__hint">{{ creatives.length }} 个素材</span>
                </div>
                <div class="push-creatives">
                  <div v-for="item in creatives" :key="item.id" class="push-creative">
                    <img class="thumb" :src="item.image" :alt="item.name" />
                    <span class="push-creative__text"><strong>{{ item.name }}</strong><span>{{ item.id }} · {{ item.type }} {{ item.format }}</span></span>
                    <StatusPill :status="item.status" />
                  </div>
                </div>
              </div>

              <div class="push-section">
                <div class="push-section__head"><span class="push-section__title">计划与目标</span></div>
                <label class="field">
                  <span class="field__label">计划名称</span>
                  <input class="input" v-model="campaign" list="campaign-suggestions" placeholder="例如：暮色庄园_安卓大推_1204" />
                  <datalist id="campaign-suggestions">
                    <option v-for="item in (store.meta?.campaignSuggestions || [])" :key="item" :value="item"></option>
                  </datalist>
                </label>
                <div class="field" style="margin-top: 10px;">
                  <span class="field__label">转化目标</span>
                  <div class="segmented" style="align-self: flex-start;">
                    <button v-for="item in (store.meta?.objectives || ['安装','付费','注册'])" :key="item" :class="['segmented__item', { 'is-active': objective === item }]" @click="objective = item">{{ item }}</button>
                  </div>
                </div>
                <label class="field" style="margin-top: 10px;">
                  <span class="field__label">落地页</span>
                  <input class="input" v-model="landing" placeholder="https://dustline.com/pre-order" />
                </label>
              </div>

              <div class="push-section">
                <div class="push-section__head">
                  <span class="push-section__title">目标账户</span>
                  <span class="push-section__hint">按平台分组 · 未授权账户已禁用</span>
                </div>
                <div v-for="group in groups" :key="group.id" class="picker-group">
                  <div class="picker-group__head">
                    <span class="picker-group__name">
                      <span class="platform-mark platform-mark--sm">{{ group.monogram }}</span>
                      {{ group.name }}
                      <span class="tag tag--muted" style="height: 18px; font-size: 9.5px;">{{ group.region }}</span>
                    </span>
                    <span class="dim" style="font-size: 9.5px;">{{ group.accounts.length }} 个账户</span>
                  </div>
                  <div class="picker-group__accounts">
                    <label v-for="account in group.accounts" :key="account.id"
                      :class="['picker-account', { 'is-disabled': account.connectionStatus === 'disconnected' || account.status === '待授权' }]"
                      @click.prevent="toggleAccount(account.id, account.connectionStatus === 'disconnected' || account.status === '待授权')">
                      <span :class="['creative-card__checkbox', { 'is-on': isSelected(account.id) }]" style="opacity: 1; width: 16px; height: 16px;">
                        <Icon v-if="isSelected(account.id)" name="check" :size="12" :stroke-width="2.4" />
                      </span>
                      <span class="picker-account__text">
                        <strong>{{ account.name }}</strong>
                        <span>{{ account.externalId }} · {{ account.currency }} · 近 30 天 {{ fmtMoney(account.spend30d) }}</span>
                      </span>
                      <span v-if="account.connectionStatus === 'disconnected' || account.status === '待授权'" class="tag tag--warn" style="height: 18px; font-size: 9.5px;">待授权</span>
                    </label>
                  </div>
                </div>
              </div>

              <div class="push-summary">
                <span>将创建 <strong>{{ total }}</strong> 条推送 · {{ creatives.length }} 素材 × {{ accountIds.length }} 账户</span>
                <span class="dim" style="font-size: 10px;">失败项可在任务页重试</span>
              </div>
            </template>

            <template v-else-if="batch">
              <div class="push-result-head">
                <div>
                  <div class="push-result-head__title">{{ batch.id }} · {{ batch.campaign }}</div>
                  <div class="push-result-head__meta">{{ batch.objective }} · {{ batch.creativeCount }} 素材 · {{ batch.platformCount }} 平台 · {{ batch.counts.success }}/{{ batch.counts.total }} 已成功</div>
                </div>
                <StatusPill :status="batch.status" />
              </div>
              <div class="share-bar" style="margin: 12px 0 2px; height: 5px;">
                <span class="share-bar__seg" :style="{ width: progress + '%', background: batch.counts.failed ? 'var(--danger)' : 'var(--ok)' }"></span>
              </div>
              <div class="row row--between" style="margin: 6px 0 12px;">
                <span class="dim" style="font-size: 10px;">成功 {{ batch.counts.success }} · 失败 {{ batch.counts.failed }} · 处理中 {{ batch.counts.pending }}</span>
                <span class="mono dim" style="font-size: 10px;">{{ progress }}%</span>
              </div>
              <div class="push-result-list">
                <div v-for="item in batch.deliveries" :key="item.id" class="push-result-row">
                  <img class="thumb" style="width: 28px; height: 28px;" :src="item.creativeImage" :alt="item.creativeName" />
                  <span class="push-result-row__text">
                    <strong>{{ item.creativeName }} · {{ item.platformShort }}</strong>
                    <span>{{ item.accountName }}<template v-if="item.externalId"> · {{ item.externalId }}</template></span>
                    <span v-if="item.error" class="push-result-row__error">{{ item.error }}</span>
                  </span>
                  <StatusPill :status="item.status" />
                </div>
              </div>
            </template>
          </div>

          <footer class="drawer__foot">
            <template v-if="step === 'form'">
              <button class="btn btn--ghost" @click="close">取消</button>
              <button class="btn btn--primary" :disabled="!canSubmit" @click="submit">
                <Icon name="send" :size="14" />
                <span>{{ submitting ? '创建中…' : '开始推送' }}</span>
              </button>
            </template>
            <template v-else>
              <button class="btn btn--secondary" @click="finish">完成</button>
              <button class="btn btn--primary" @click="finish">查看全部任务 <Icon name="arrowRight" :size="14" /></button>
            </template>
          </footer>
        </aside>
      </div>
    </Teleport>
  `,
};
