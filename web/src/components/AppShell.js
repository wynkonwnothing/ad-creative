const { computed, onMounted, onUnmounted, ref } = Vue;
import { Icon, LogoMark } from "./Icons.js";
import { ToastStack } from "./Bits.js";
import { store, navigate } from "../lib/store.js";

export const AppShell = {
  components: { Icon, LogoMark, ToastStack },
  props: { path: { type: String, default: "/dashboard" } },
  setup(props) {
    const collapsed = ref(false);
    const search = ref("");
    const searchInput = ref(null);

    const groups = computed(() => {
      const meta = store.meta;
      const anomalies = meta?.counts?.anomalies ?? 0;
      const attention = meta?.counts?.attention ?? 0;
      return [
        {
          label: "概览",
          items: [
            { to: "/dashboard", label: "素材看板", icon: "chart" },
            { to: "/insights", label: "数据洞察", icon: "spark" },
            { to: "/diagnostics", label: "排查中心", icon: "alertTriangle", badge: anomalies || null, alert: true },
          ],
        },
        {
          label: "资产",
          items: [{ to: "/creatives", label: "素材库", icon: "grid" }],
        },
        {
          label: "投放",
          items: [
            { to: "/deliveries", label: "推送任务", icon: "send" },
            { to: "/connectors", label: "平台接入", icon: "plug", badge: attention || null },
          ],
        },
      ];
    });

    const routePath = computed(() => props.path.split("?")[0]);

    function isActive(to) {
      return routePath.value === to;
    }

    function go(to) {
      navigate(to);
    }

    function submitSearch() {
      const query = search.value.trim();
      navigate(query ? `/creatives?q=${encodeURIComponent(query)}` : "/creatives");
      search.value = "";
    }

    function onKeydown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInput.value?.focus();
      }
    }

    onMounted(() => window.addEventListener("keydown", onKeydown));
    onUnmounted(() => window.removeEventListener("keydown", onKeydown));

    return { collapsed, search, searchInput, groups, isActive, go, submitSearch, store };
  },
  template: `
    <div :class="['shell', { 'is-collapsed': collapsed }]">
      <aside class="sidebar">
        <div class="sidebar__brand">
          <span class="brand-mark"><LogoMark :size="22" /></span>
          <span class="brand-text">
            <span class="brand-name">PRISM</span>
            <span class="brand-sub">素材中枢</span>
          </span>
          <button class="icon-btn brand-collapse" @click="collapsed = !collapsed" :aria-label="collapsed ? '展开侧栏' : '收起侧栏'">
            <Icon name="panel" :size="16" />
          </button>
        </div>

        <form class="sidebar__search" @submit.prevent="submitSearch">
          <Icon name="search" :size="15" />
          <input ref="searchInput" v-model="search" placeholder="搜索素材、标签、编号" aria-label="搜索素材" />
          <span class="kbd">⌘K</span>
        </form>

        <nav class="sidebar__nav">
          <div v-for="group in groups" :key="group.label" class="nav-group">
            <div class="nav-group__label">{{ group.label }}</div>
            <a v-for="item in group.items" :key="item.to" :href="'#' + item.to"
              :class="['nav-item', { 'is-active': isActive(item.to) }]"
              :aria-current="isActive(item.to) ? 'page' : undefined" :title="item.label">
              <Icon :name="item.icon" :size="16" />
              <span class="nav-item__label">{{ item.label }}</span>
              <span v-if="item.badge" :class="['nav-item__badge', { 'nav-item__badge--alert': item.alert }]">{{ item.badge }}</span>
            </a>
          </div>
        </nav>

        <div class="sidebar__foot">
          <div class="sidebar__status">
            <span class="dot dot--ok"></span>
            <span>数据源 <strong>{{ store.meta?.counts?.connected ?? '—' }}/{{ store.meta?.counts?.platforms ?? 7 }}</strong> 在线</span>
          </div>
          <div class="user">
            <span class="user__avatar">李</span>
            <span class="user__text">
              <span class="user__name">李策划</span>
              <span class="user__team">买量二组 · AdOps</span>
            </span>
          </div>
        </div>
      </aside>

      <div class="main">
        <header class="topbar">
          <div class="topbar__left">
            <span class="crumb">全球买量中台</span>
            <span class="crumb-sep">/</span>
            <span class="crumb crumb--strong">全部游戏</span>
            <span class="scope-chip">国内 + 海外</span>
          </div>
          <div class="topbar__right">
            <span class="status-chip"><span class="dot dot--ok"></span>数据更新 00:36</span>
            <button class="icon-btn" title="数据新鲜度" @click="go('/connectors')">
              <Icon name="database" :size="16" />
            </button>
            <a href="#/diagnostics" class="icon-btn" title="待处理异常">
              <Icon name="bell" :size="16" />
            </a>
            <a href="#/connectors" class="btn btn--secondary btn--sm">
              <Icon name="plug" :size="14" />
              <span>管理数据源</span>
            </a>
          </div>
        </header>

        <main class="page">
          <slot></slot>
        </main>
      </div>
      <ToastStack />
    </div>
  `,
};
