const { computed } = Vue;
import { Icon } from "./Icons.js";
import { store, dismissToast } from "../lib/store.js";
import { fmtDelta, deltaTone, statusTone } from "../lib/format.js";

export const PageHeader = {
  props: {
    eyebrow: String,
    title: { type: String, required: true },
    description: String,
  },
  template: `
    <header class="page-head">
      <div class="page-head__text">
        <div v-if="eyebrow" class="page-head__eyebrow"><span>{{ eyebrow }}</span></div>
        <h1 class="page-head__title">{{ title }}</h1>
        <p v-if="description" class="page-head__desc">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="page-head__actions"><slot name="actions"></slot></div>
    </header>
  `,
};

export const StatusPill = {
  props: { status: { type: String, required: true } },
  computed: {
    tone() {
      return statusTone(this.status);
    },
  },
  template: `
    <span :class="['status-pill', 'status-pill--' + tone]">
      <span class="dot" :class="'dot--' + (tone === 'ok' ? 'ok' : tone === 'warn' ? 'warn' : tone === 'danger' ? 'danger' : tone === 'accent' ? 'accent' : 'idle')"></span>
      <span>{{ status }}</span>
    </span>
  `,
};

export const DeltaTag = {
  props: {
    value: { type: [Number, String], default: null },
    inverse: { type: Boolean, default: false },
    suffix: { type: String, default: "较上期" },
  },
  computed: {
    tone() {
      return deltaTone(this.value, this.inverse);
    },
    positive() {
      return Number(this.value) >= 0;
    },
    text() {
      return fmtDelta(this.value);
    },
  },
  template: `
    <span :class="['delta-tag', 'delta-tag--' + tone]" :title="suffix">
      <svg v-if="value !== null && value !== undefined" width="7" height="7" viewBox="0 0 8 8" aria-hidden="true">
        <path v-if="positive" d="M4 1 7 6H1Z" fill="currentColor"/>
        <path v-else d="M4 7 1 2h6Z" fill="currentColor"/>
      </svg>
      <span>{{ text }}</span>
    </span>
  `,
};

export const PlatformMark = {
  props: {
    platform: { type: Object, default: () => ({}) },
    size: { type: String, default: "md" },
    showName: { type: Boolean, default: false },
  },
  template: `
    <span class="row" :title="platform.name">
      <span :class="['platform-mark', size === 'sm' ? 'platform-mark--sm' : size === 'lg' ? 'platform-mark--lg' : '']">{{ platform.monogram || '?' }}</span>
      <span v-if="showName" class="muted">{{ platform.short || platform.name }}</span>
    </span>
  `,
};

export const PlatformStack = {
  props: {
    platforms: { type: Array, default: () => [] },
    max: { type: Number, default: 3 },
  },
  computed: {
    visible() {
      return this.platforms.slice(0, this.max);
    },
    extra() {
      return Math.max(0, this.platforms.length - this.max);
    },
  },
  template: `
    <span class="platform-stack">
      <span v-for="p in visible" :key="p.id" class="platform-mark platform-mark--sm" :title="p.name">{{ p.monogram }}</span>
      <span v-if="extra" class="platform-stack__more">+{{ extra }}</span>
    </span>
  `,
};

export const Sparkline = {
  props: {
    values: { type: Array, default: () => [] },
    width: { type: Number, default: 88 },
    height: { type: Number, default: 26 },
    tone: { type: String, default: "accent" },
    filled: { type: Boolean, default: true },
  },
  computed: {
    numbers() {
      return this.values.map((value) => Number(value) || 0);
    },
    geometry() {
      const values = this.numbers;
      if (!values.length) return { line: "", area: "", last: null };
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = max - min || 1;
      const pad = 2;
      const w = this.width;
      const h = this.height;
      const points = values.map((value, index) => {
        const x = values.length === 1 ? w / 2 : pad + (index / (values.length - 1)) * (w - pad * 2);
        const y = h - pad - ((value - min) / span) * (h - pad * 2);
        return [x, y];
      });
      const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point[0].toFixed(1)},${point[1].toFixed(1)}`).join(" ");
      const area = `${line} L${points[points.length - 1][0].toFixed(1)},${h} L${points[0][0].toFixed(1)},${h} Z`;
      return { line, area, last: points[points.length - 1] };
    },
    color() {
      return this.tone === "mint" ? "var(--chart-2)" : this.tone === "blue" ? "var(--chart-3)" : "var(--accent)";
    },
  },
  template: `
    <svg :width="width" :height="height" :viewBox="'0 0 ' + width + ' ' + height" fill="none" aria-hidden="true">
      <path v-if="filled && geometry.area" :d="geometry.area" :fill="color" opacity="0.1"/>
      <path v-if="geometry.line" :d="geometry.line" :stroke="color" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle v-if="geometry.last" :cx="geometry.last[0]" :cy="geometry.last[1]" r="1.8" :fill="color"/>
    </svg>
  `,
};

export const MetricTile = {
  components: { DeltaTag, Sparkline },
  props: {
    label: String,
    value: String,
    delta: { type: [Number, String], default: null },
    inverse: Boolean,
    note: String,
    spark: { type: Array, default: () => [] },
    tone: { type: String, default: "accent" },
  },
  template: `
    <article class="metric-tile">
      <div class="metric-tile__label">
        <span>{{ label }}</span>
        <Sparkline v-if="spark.length" :values="spark" :tone="tone" :width="62" :height="20" />
      </div>
      <div class="metric-tile__value">{{ value }}</div>
      <div class="metric-tile__foot">
        <DeltaTag :value="delta" :inverse="inverse" />
        <span class="metric-tile__note">{{ note }}</span>
      </div>
    </article>
  `,
};

export const EmptyState = {
  props: { title: String, note: String, icon: { type: String, default: "inbox" } },
  components: { Icon },
  template: `
    <div class="empty-state">
      <span class="empty-state__icon"><Icon :name="icon" :size="18" /></span>
      <div>
        <div class="muted">{{ title || '暂无数据' }}</div>
        <div v-if="note" class="dim" style="margin-top: 4px; font-size: 11px;">{{ note }}</div>
      </div>
    </div>
  `,
};

export const LoadingState = {
  props: { rows: { type: Number, default: 3 } },
  template: `
    <div class="stack" style="padding: 16px;">
      <div v-for="row in rows" :key="row" class="skeleton skeleton--line" :style="{ width: (100 - row * 13) + '%' }"></div>
    </div>
  `,
};

export const ErrorState = {
  components: { Icon },
  props: { message: String },
  emits: ["retry"],
  template: `
    <div class="error-state">
      <span class="error-state__icon"><Icon name="alertCircle" :size="18" /></span>
      <div>{{ message || '加载失败' }}</div>
      <button class="btn btn--secondary btn--sm" @click="$emit('retry')">重试</button>
    </div>
  `,
};

export const ToastStack = {
  components: { Icon },
  setup() {
    return { store, dismissToast };
  },
  template: `
    <div class="toast-stack" aria-live="polite">
      <div v-for="item in store.toasts" :key="item.id" :class="['toast', 'toast--' + item.tone]">
        <span class="toast__icon">
          <Icon :name="item.tone === 'danger' ? 'alertCircle' : item.tone === 'warn' ? 'alertTriangle' : 'checkCircle'" :size="17" />
        </span>
        <div class="toast__text">
          <p class="toast__message">{{ item.message }}</p>
          <p v-if="item.detail" class="toast__detail">{{ item.detail }}</p>
        </div>
        <button class="toast__close" @click="dismissToast(item.id)" aria-label="关闭提示">
          <Icon name="x" :size="14" />
        </button>
      </div>
    </div>
  `,
};
