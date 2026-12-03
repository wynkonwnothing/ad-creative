const { createApp, ref, computed, onMounted, onUnmounted } = Vue;
import { AppShell } from "./components/AppShell.js";
import { loadMeta, store } from "./lib/store.js";
import { DashboardPage } from "./pages/DashboardPage.js";
import { CreativesPage } from "./pages/CreativesPage.js";
import { ConnectorsPage } from "./pages/ConnectorsPage.js";
import { DeliveriesPage } from "./pages/DeliveriesPage.js";
import { InsightsPage } from "./pages/InsightsPage.js";
import { DiagnosticsPage } from "./pages/DiagnosticsPage.js";

const routes = {
  "/dashboard": DashboardPage,
  "/creatives": CreativesPage,
  "/connectors": ConnectorsPage,
  "/deliveries": DeliveriesPage,
  "/insights": InsightsPage,
  "/diagnostics": DiagnosticsPage,
};

const NotFoundPage = {
  components: {},
  template: `
    <div class="empty-state" style="min-height: 60vh;">
      <div>
        <div class="muted" style="font-size: 16px;">页面不存在</div>
        <div class="dim" style="margin-top: 6px; font-size: 11.5px;">检查地址是否正确，或从左侧导航进入。</div>
        <a href="#/dashboard" class="btn btn--secondary btn--sm" style="margin-top: 14px;">回到素材看板</a>
      </div>
    </div>
  `,
};

const App = {
  components: { AppShell },
  setup() {
    const path = ref(window.location.hash.slice(1) || "/dashboard");

    function syncRoute() {
      path.value = window.location.hash.slice(1) || "/dashboard";
      window.scrollTo({ top: 0 });
    }

    if (!window.location.hash) {
      window.history.replaceState(null, "", "#/dashboard");
    }

    onMounted(() => {
      loadMeta();
      window.addEventListener("hashchange", syncRoute);
    });
    onUnmounted(() => window.removeEventListener("hashchange", syncRoute));

    const page = computed(() => {
      const base = path.value.split("?")[0] || "/dashboard";
      return routes[base] || NotFoundPage;
    });

    return { path, page, store };
  },
  template: `
    <AppShell :path="path">
      <component :is="page" :route="path" :key="path.split('?')[0]" />
    </AppShell>
  `,
};

createApp(App).mount("#app");
