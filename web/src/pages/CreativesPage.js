const { ref, computed, watch } = Vue;
import { useResource } from "../lib/api.js";
import { store, navigate, toast } from "../lib/store.js";
import { fmtMoney, fmtNumber, fmtPct, fmtDate } from "../lib/format.js";
import { Icon } from "../components/Icons.js";
import { PageHeader, StatusPill, PlatformStack, EmptyState, ErrorState, LoadingState } from "../components/Bits.js";
import { CreativeDrawer } from "../components/CreativeDrawer.js";
import { PushDrawer } from "../components/PushDrawer.js";
import { UploadModal } from "../components/UploadModal.js";

export const CreativesPage = {
  components: {
    Icon, PageHeader, StatusPill, PlatformStack, EmptyState, ErrorState, LoadingState,
    CreativeDrawer, PushDrawer, UploadModal,
  },
  props: { route: { type: String, default: "/creatives" } },
  setup(props) {
    const q = ref("");
    const formatFilter = ref("");
    const type = ref("all");
    const status = ref("all");
    const platform = ref("all");
    const sort = ref("spend");
    const days = ref(7);
    const selected = ref([]);
    const activeCreative = ref(null);
    const pushOpen = ref(false);
    const pushCreatives = ref([]);
    const uploadOpen = ref(false);

    const path = computed(() => {
      const params = new URLSearchParams({
        days: days.value,
        q: q.value,
        platform: platform.value,
        type: type.value,
        status: status.value,
        sort: sort.value,
      });
      return `/api/creatives?${params.toString()}`;
    });
    const { data, loading, error, reload } = useResource(path);

    function readRoute() {
      const query = props.route.split("?")[1] || "";
      const params = new URLSearchParams(query);
      q.value = params.get("q") || "";
      formatFilter.value = params.get("format") || "";
      if (params.get("type")) type.value = params.get("type");
      if (params.get("creative")) activeCreative.value = params.get("creative");
    }

    watch(() => props.route, readRoute, { immediate: true });
    watch([type, status, platform, sort], () => {
      selected.value = [];
    });

    const items = computed(() => {
      let rows = data.value?.items || [];
      if (formatFilter.value) rows = rows.filter((row) => row.format === formatFilter.value);
      return rows;
    });
    const selectedItems = computed(() => items.value.filter((row) => selected.value.includes(row.id)));
    const allSelected = computed(() => items.value.length > 0 && selected.value.length === items.value.length);
    const platformOptions = computed(() => [
      { id: "all", short: "全部平台" },
      ...(store.meta?.platforms || []),
    ]);
    const statusOptions = ["all", "在投", "测试中", "待推送", "审核中", "已暂停"];
    const sortOptions = [
      { value: "spend", label: "消耗降序" },
      { value: "installs", label: "安装降序" },
      { value: "cpa", label: "CPA 升序" },
      { value: "roas", label: "ROAS 降序" },
      { value: "newest", label: "最近入库" },
    ];

    function toggleSelect(id) {
      const index = selected.value.indexOf(id);
      if (index >= 0) selected.value.splice(index, 1);
      else selected.value.push(id);
    }

    function toggleAll() {
      selected.value = allSelected.value ? [] : items.value.map((row) => row.id);
    }

    function clearFilters() {
      q.value = "";
      formatFilter.value = "";
      type.value = "all";
      status.value = "all";
      platform.value = "all";
      navigate("/creatives");
    }

    function openPush(rows) {
      if (!rows.length) return;
      pushCreatives.value = rows.map((row) => ({
        id: row.id,
        name: row.name,
        image: row.image,
        type: row.type,
        format: row.format,
        duration: row.duration,
        status: row.status,
        landing: row.landing,
      }));
      pushOpen.value = true;
    }

    function onPushCreated() {
      pushOpen.value = false;
      toast("推送任务已创建", { detail: "正在跳转到推送任务，查看逐条状态" });
      navigate("/deliveries");
    }

    function onUploaded() {
      uploadOpen.value = false;
      reload();
    }

    function exportList() {
      const rows = selectedItems.value.length ? selectedItems.value : items.value;
      if (!rows.length) return;
      const header = ["编号", "名称", "类型", "版式", "状态", "消耗", "安装", "CPA", "ROAS", "CTR"];
      const lines = rows.map((row) =>
        [row.id, row.name, row.type, row.format, row.status, row.metrics.spend, row.metrics.installs, row.metrics.cpa, row.metrics.roas, row.metrics.ctr].join(",")
      );
      const csv = "\uFEFF" + [header.join(","), ...lines].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "prism-creatives.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast("素材清单已导出", { detail: `${rows.length} 条` });
    }

    return {
      q, formatFilter, type, status, platform, sort, days, selected, activeCreative, pushOpen, pushCreatives,
      uploadOpen, data, loading, error, reload, items, selectedItems, allSelected, platformOptions, statusOptions,
      sortOptions, toggleSelect, toggleAll, clearFilters, openPush, onPushCreated, onUploaded, exportList,
      store, fmtMoney, fmtNumber, fmtPct, fmtDate, navigate,
    };
  },
  template: `
    <div class="creatives">
      <PageHeader
        eyebrow="CREATIVE LIBRARY · 素材资产"
        title="素材库"
        :description="'统一管理图片与视频素材，查看每个素材在各平台的消耗与转化。支持批量选择后按平台账户拆分推送。'">
        <template #actions>
          <button class="btn btn--secondary" @click="exportList"><Icon name="download" :size="15" /><span>导出清单</span></button>
          <button class="btn btn--primary" @click="uploadOpen = true"><Icon name="upload" :size="15" /><span>上传素材</span></button>
        </template>
      </PageHeader>

      <div class="creatives-toolbar">
        <div class="creatives-search">
          <Icon name="search" :size="15" />
          <input class="control control--search" v-model="q" placeholder="搜索素材名称、标签、编号或文案" aria-label="搜索素材" />
        </div>
        <div class="creatives-tabs">
          <button v-for="item in [{ value: 'all', label: '全部' }, { value: '视频', label: '视频' }, { value: '图片', label: '图片' }]" :key="item.value"
            :class="['creatives-tabs__item', { 'is-active': type === item.value }]" @click="type = item.value">{{ item.label }}</button>
        </div>
        <span class="creatives-toolbar__spacer"></span>
        <select class="control control--select" v-model="platform" aria-label="平台">
          <option v-for="item in platformOptions" :key="item.id" :value="item.id">{{ item.short || item.name }}</option>
        </select>
        <select class="control control--select" v-model="status" aria-label="状态">
          <option v-for="item in statusOptions" :key="item" :value="item">{{ item === 'all' ? '全部状态' : item }}</option>
        </select>
        <select class="control control--select" v-model="sort" aria-label="排序">
          <option v-for="item in sortOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </div>

      <div class="row row--between" style="margin: 0 2px 12px;">
        <span class="creatives-count">
          <template v-if="data">{{ items.length }} / {{ data.total }} 个素材 · {{ data.active }} 在投 · {{ data.pending }} 待推送</template>
          <template v-else>加载素材中…</template>
        </span>
        <div class="row" style="gap: 10px;">
          <span v-if="formatFilter" class="tag tag--accent">版式 {{ formatFilter }} <button class="table-link" style="padding: 0 0 0 4px;" @click="formatFilter = ''; navigate('/creatives')">×</button></span>
          <button v-if="q || formatFilter || type !== 'all' || status !== 'all' || platform !== 'all'" class="inline-link" @click="clearFilters">清空筛选</button>
        </div>
      </div>

      <LoadingState v-if="loading && !data" :rows="6" />
      <ErrorState v-else-if="error" :message="error" @retry="reload" />
      <EmptyState v-else-if="!items.length" title="没有符合条件的素材" note="调整关键词或清空筛选条件后重试。" icon="image" />
      <div v-else class="creative-grid">
        <article v-for="item in items" :key="item.id"
          :class="['creative-card', { 'is-selected': selected.includes(item.id), 'is-paused': item.status === '已暂停' }]"
          @click="activeCreative = item.id">
          <div class="creative-card__media">
            <img :src="item.image" :alt="item.name" loading="lazy" />
            <span class="creative-card__shade"></span>
            <div class="creative-card__top">
              <button :class="['creative-card__checkbox', { 'is-on': selected.includes(item.id) }]"
                @click.stop="toggleSelect(item.id)" :aria-label="selected.includes(item.id) ? '取消选择' : '选择素材'">
                <Icon v-if="selected.includes(item.id)" name="check" :size="13" :stroke-width="2.4" />
              </button>
              <span class="creative-card__type">
                <Icon :name="item.type === '视频' ? 'play' : 'image'" :size="10" />
                {{ item.type }}<template v-if="item.duration"> · {{ item.duration }}s</template>
              </span>
            </div>
            <div class="creative-card__bottom">
              <div class="creative-card__platforms">
                <PlatformStack :platforms="item.platforms" :max="4" />
                <span class="creative-card__platform-label">{{ item.platforms.length ? item.platforms.length + ' 个平台' : '未投放' }}</span>
              </div>
              <StatusPill :status="item.status" />
            </div>
          </div>
          <div class="creative-card__body">
            <div class="creative-card__tags">
              <span v-for="tag in item.tags.slice(0, 3)" :key="tag" class="tag tag--muted">{{ tag }}</span>
            </div>
            <h3 class="creative-card__title">{{ item.name }}</h3>
            <p class="creative-card__copy">{{ item.copy }}</p>
            <div class="creative-card__metrics">
              <div class="creative-card__metric"><span>消耗</span><strong>{{ fmtMoney(item.metrics.spend, { compact: true }) }}</strong></div>
              <div class="creative-card__metric"><span>CPA</span><strong>{{ item.metrics.cpa ? fmtMoney(item.metrics.cpa, { decimals: true }) : '—' }}</strong></div>
              <div class="creative-card__metric"><span>ROAS</span><strong>{{ item.metrics.roas ? Number(item.metrics.roas).toFixed(2) : '—' }}</strong></div>
            </div>
            <div class="creative-card__foot">
              <span>{{ item.id }} · {{ item.owner }} · {{ fmtDate(item.createdAt) }}</span>
              <span class="row" style="gap: 3px;">详情 <Icon name="arrowUpRight" :size="12" /></span>
            </div>
          </div>
        </article>
      </div>

      <div v-if="selected.length" class="selection-bar">
        <span class="selection-bar__count">已选 {{ selected.length }} 个素材</span>
        <span class="selection-bar__divider"></span>
        <button class="btn btn--primary btn--sm" @click="openPush(selectedItems)">
          <Icon name="send" :size="14" /><span>推送到平台</span>
        </button>
        <button class="btn btn--ghost btn--sm" @click="exportList">导出清单</button>
        <button class="btn btn--ghost btn--sm" @click="toggleAll">{{ allSelected ? '取消全选' : '全选当前' }}</button>
        <button class="selection-bar__close" @click="selected = []" aria-label="取消选择"><Icon name="x" :size="16" /></button>
      </div>

      <CreativeDrawer :creative-id="activeCreative" @close="activeCreative = null" @push="(item) => { activeCreative = null; openPush([item]); }" />
      <PushDrawer :open="pushOpen" :creatives="pushCreatives" @close="pushOpen = false" @created="onPushCreated" />
      <UploadModal :open="uploadOpen" @close="uploadOpen = false" @created="onUploaded" />
    </div>
  `,
};
