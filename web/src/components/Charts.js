const { computed, ref } = Vue;
import { fmtMoney, fmtNumber, fmtPct, fmtShortDate } from "../lib/format.js";

export const TrendChart = {
  props: {
    data: { type: Array, default: () => [] },
    height: { type: Number, default: 240 },
    lineMetric: { type: String, default: "cpa" },
  },
  setup(props) {
    const hover = ref(null);
    const W = 760;
    const H = 244;
    const margin = { left: 46, right: 46, top: 18, bottom: 26 };

    const geometry = computed(() => {
      const rows = props.data || [];
      const plotW = W - margin.left - margin.right;
      const plotH = H - margin.top - margin.bottom;
      const rawSpendMax = Math.max(1, ...rows.map((row) => Number(row.spend) || 0));
      const spendStep = rawSpendMax > 4000 ? 1000 : rawSpendMax > 1000 ? 250 : 50;
      const spendMax = Math.max(spendStep, Math.ceil(rawSpendMax / spendStep) * spendStep);
      const cpaMaxRaw = Math.max(1, ...rows.map((row) => Number(row[props.lineMetric]) || 0));
      const cpaMax = Math.ceil(cpaMaxRaw / 5) * 5;
      const step = rows.length > 1 ? plotW / (rows.length - 1) : 0;
      const barW = Math.max(3, Math.min(22, (plotW / Math.max(1, rows.length)) * 0.46));
      const points = rows.map((row, index) => {
        const x = margin.left + (rows.length === 1 ? plotW / 2 : index * step);
        const y = margin.top + plotH - (Number(row[props.lineMetric]) / cpaMax) * plotH;
        return { x, y, row };
      });
      const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
      const ticks = [0, 1, 2, 3, 4, 5].map((index) => ({
        y: margin.top + (plotH / 5) * index,
        value: spendMax - (spendMax / 5) * index,
        index,
      }));
      const xTicks = [];
      if (rows.length) {
        const indices = [...new Set([0, Math.floor((rows.length - 1) / 3), Math.floor(((rows.length - 1) * 2) / 3), rows.length - 1])];
        for (const index of indices) {
          xTicks.push({ x: points[index].x, label: fmtShortDate(rows[index].date) });
        }
      }
      return { rows, plotW, plotH, spendMax, cpaMax, step, barW, points, line, ticks, xTicks };
    });

    const hoverData = computed(() => {
      if (hover.value === null) return null;
      const item = geometry.value.points[hover.value];
      if (!item) return null;
      const left = Math.min(88, Math.max(12, (item.x / W) * 100));
      return { ...item, left };
    });

    function onMove(event) {
      const rows = geometry.value.rows;
      if (!rows.length) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * W;
      const relative = (x - margin.left) / Math.max(1, geometry.value.plotW);
      const index = Math.round(relative * (rows.length - 1));
      hover.value = Math.max(0, Math.min(rows.length - 1, index));
    }

    return { hover, geometry, hoverData, onMove, W, H, margin };
  },
  methods: {
    barHeight(row) {
      return (Number(row.spend) / this.geometry.spendMax) * this.geometry.plotH;
    },
    money(value) {
      return fmtMoney(value);
    },
    number(value) {
      return fmtNumber(value);
    },
    pct(value) {
      return fmtPct(value);
    },
    shortDate(value) {
      return fmtShortDate(value);
    },
    axisMoney(value) {
      if (value >= 1000) {
        const thousands = value / 1000;
        return `$${thousands % 1 === 0 ? thousands.toFixed(0) : thousands.toFixed(1)}k`;
      }
      return `$${Math.round(value)}`;
    },
  },
  template: `
    <div class="chart-wrap">
      <svg class="chart-svg" :viewBox="'0 0 ' + W + ' ' + H"
        @pointermove="onMove" @pointerleave="hover = null" role="img" aria-label="消耗与 CPA 趋势">
        <g v-for="(tick, index) in geometry.ticks" :key="'t' + index">
          <line :x1="margin.left" :x2="W - margin.right" :y1="tick.y" :y2="tick.y" stroke="var(--line)" stroke-width="1"/>
          <text :x="margin.left - 8" :y="tick.y + 3" text-anchor="end" fill="var(--text-3)" font-size="9" font-family="var(--mono)">{{ axisMoney(tick.value) }}</text>
          <text :x="W - margin.right + 8" :y="tick.y + 3" fill="var(--text-3)" font-size="9" font-family="var(--mono)">\${{ (geometry.cpaMax - (geometry.cpaMax / 5) * index).toFixed(0) }}</text>
        </g>
        <g v-for="(point, index) in geometry.points" :key="'b' + index">
          <rect :x="point.x - geometry.barW / 2" :y="margin.top + geometry.plotH - barHeight(point.row)"
            :width="geometry.barW" :height="Math.max(1, barHeight(point.row))" rx="2"
            fill="var(--accent)" :opacity="hover === index ? 0.48 : 0.2"/>
        </g>
        <path :d="geometry.line" fill="none" stroke="var(--chart-2)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        <circle v-for="(point, index) in geometry.points" :key="'p' + index" :cx="point.x" :cy="point.y" r="2" fill="var(--chart-2)" opacity="0.8"/>
        <line v-if="hoverData" :x1="hoverData.x" :x2="hoverData.x" :y1="margin.top" :y2="margin.top + geometry.plotH" stroke="var(--line-strong)" stroke-width="1" stroke-dasharray="3 3"/>
        <circle v-if="hoverData" :cx="hoverData.x" :cy="hoverData.y" r="3.5" fill="var(--chart-2)" stroke="var(--surface)" stroke-width="2"/>
        <g v-for="tick in geometry.xTicks" :key="'x' + tick.x">
          <text :x="tick.x" :y="H - 8" text-anchor="middle" fill="var(--text-3)" font-size="9" font-family="var(--mono)">{{ tick.label }}</text>
        </g>
        <text :x="margin.left" :y="12" fill="var(--text-3)" font-size="9" font-family="var(--mono)">SPEND</text>
        <text :x="W - margin.right" :y="12" text-anchor="end" fill="var(--text-3)" font-size="9" font-family="var(--mono)">CPA</text>
      </svg>
      <div v-if="hoverData" class="chart-tooltip" :style="{ left: hoverData.left + '%', top: '12px' }">
        <div class="chart-tooltip__date">{{ hoverData.row.date }}</div>
        <div class="chart-tooltip__row"><span>消耗</span><strong>{{ money(hoverData.row.spend) }}</strong></div>
        <div class="chart-tooltip__row"><span>安装</span><strong>{{ number(hoverData.row.installs) }}</strong></div>
        <div class="chart-tooltip__row"><span>CPA</span><strong>{{ money(hoverData.row.cpa) }}</strong></div>
        <div class="chart-tooltip__row"><span>ROAS</span><strong>{{ Number(hoverData.row.roas || 0).toFixed(2) }}</strong></div>
      </div>
    </div>
  `,
};

export const FunnelBars = {
  props: { funnel: { type: Object, required: true } },
  computed: {
    steps() {
      const f = this.funnel || {};
      const rows = [
        { label: "曝光", value: f.impressions, rate: "CTR " + fmtPct(f.clickRate) + " →", className: "" },
        { label: "点击", value: f.clicks, rate: "安装率 " + fmtPct(f.installRate) + " →", className: "funnel__bar--soft" },
        { label: "安装", value: f.installs, rate: "付费率 " + fmtPct(f.conversionRate) + " →", className: "funnel__bar--faint" },
        { label: "付费", value: f.conversions, rate: "LTV 回收中", className: "funnel__bar--soft" },
      ];
      const first = Math.max(1, f.impressions || 1);
      return rows.map((row, index) => ({
        ...row,
        width: index === 0 ? 100 : Math.max(5, Math.pow((row.value || 0) / first, 0.32) * 100),
        text: this.number(row.value),
      }));
    },
  },
  methods: {
    number(value) {
      const number = Number(value || 0);
      if (number >= 1_000_000) return (number / 1_000_000).toFixed(2) + "M";
      return fmtNumber(number);
    },
  },
  template: `
    <div class="funnel">
      <div v-for="step in steps" :key="step.label" class="funnel__step">
        <span class="funnel__label">{{ step.label }}</span>
        <span class="funnel__value">{{ step.text }}</span>
        <span class="funnel__rate">{{ step.rate }}</span>
        <span :class="['funnel__bar', step.className]"><span :style="{ width: step.width + '%' }"></span></span>
      </div>
      <p class="funnel__note">口径：安装归属 MMP，付费含首日及 7 日内回传。漏斗按当前筛选范围聚合，不做去重。</p>
    </div>
  `,
};

export const ShareBar = {
  props: { rows: { type: Array, default: () => [] } },
  computed: {
    segments() {
      return this.rows.map((row, index) => ({
        ...row,
        color: `var(--chart-${(index % 5) + 1})`,
      }));
    },
  },
  template: `
    <div>
      <div class="share-bar">
        <span v-for="row in segments" :key="row.id" class="share-bar__seg" :style="{ width: row.share + '%', background: row.color }" :title="row.name + ' ' + row.share + '%'"></span>
      </div>
      <div class="share-legend">
        <span v-for="row in segments" :key="row.id" class="share-legend__item">
          <span class="share-legend__dot" :style="{ background: row.color }"></span>
          {{ row.short }}
          <span class="share-legend__value">{{ row.share.toFixed(1) }}%</span>
        </span>
      </div>
    </div>
  `,
};

export const ScatterChart = {
  props: { rows: { type: Array, default: () => [] } },
  setup(props) {
    const hover = ref(null);
    const W = 560;
    const H = 290;
    const margin = { left: 40, right: 16, top: 18, bottom: 32 };
    const geometry = computed(() => {
      const rows = props.rows || [];
      const plotW = W - margin.left - margin.right;
      const plotH = H - margin.top - margin.bottom;
      const cpaValues = rows.map((row) => Number(row.cpa) || 0);
      const cpaMin = Math.max(0, Math.floor((Math.min(...cpaValues, 10) - 3) / 5) * 5);
      const cpaMax = Math.max(cpaMin + 10, Math.ceil((Math.max(...cpaValues, 10) + 4) / 5) * 5);
      const cpaSpan = cpaMax - cpaMin;
      const roasMax = Math.max(2, Math.ceil(Math.max(...rows.map((row) => Number(row.roas) || 0), 1) * 10) / 10 + 0.2);
      const avgCpa = rows.reduce((sum, row) => sum + (Number(row.cpa) || 0), 0) / Math.max(1, rows.length);
      const avgRoas = rows.reduce((sum, row) => sum + (Number(row.roas) || 0), 0) / Math.max(1, rows.length);
      const maxSpend = Math.max(...rows.map((row) => Number(row.spend) || 0), 1);
      const points = rows.map((row, index) => {
        const x = margin.left + ((Number(row.cpa) - cpaMin) / cpaSpan) * plotW;
        const y = margin.top + plotH - (Number(row.roas) / roasMax) * plotH;
        const radius = 4 + Math.sqrt((Number(row.spend) || 0) / maxSpend) * 9;
        return {
          ...row,
          x,
          y,
          radius,
          color: row.type === "视频" ? "var(--accent)" : "var(--chart-3)",
          showLabel: index < 2,
          labelDy: index === 0 ? -8 : 13,
        };
      });
      const xTicks = [cpaMin, (cpaMin + cpaMax) / 2, cpaMax].map((value) => ({
        value,
        x: margin.left + ((value - cpaMin) / cpaSpan) * plotW,
      }));
      const yTicks = [0, roasMax / 2, roasMax].map((value) => ({
        value,
        y: margin.top + plotH - (value / roasMax) * plotH,
      }));
      return { rows, plotW, plotH, cpaMin, cpaMax, roasMax, avgCpa, avgRoas, points, xTicks, yTicks };
    });

    function onHover(point) {
      hover.value = point;
    }

    return { hover, onHover, geometry, W, H, margin };
  },
  methods: {
    money(value) {
      return fmtMoney(value);
    },
  },
  template: `
    <div class="scatter-wrap">
      <svg class="scatter-svg" :viewBox="'0 0 ' + W + ' ' + H" preserveAspectRatio="xMidYMid meet">
        <line :x1="margin.left" :x2="W - margin.right" :y1="margin.top + geometry.plotH" :y2="margin.top + geometry.plotH" stroke="var(--line-strong)"/>
        <line :x1="margin.left" :x2="margin.left" :y1="margin.top" :y2="margin.top + geometry.plotH" stroke="var(--line-strong)"/>
        <line :x1="margin.left" :x2="W - margin.right" :y1="margin.top + geometry.plotH - (geometry.avgRoas / geometry.roasMax) * geometry.plotH" :y2="margin.top + geometry.plotH - (geometry.avgRoas / geometry.roasMax) * geometry.plotH" class="scatter-avg"/>
        <line :x1="margin.left + ((geometry.avgCpa - geometry.cpaMin) / (geometry.cpaMax - geometry.cpaMin)) * geometry.plotW" :x2="margin.left + ((geometry.avgCpa - geometry.cpaMin) / (geometry.cpaMax - geometry.cpaMin)) * geometry.plotW" :y1="margin.top" :y2="margin.top + geometry.plotH" class="scatter-avg"/>
        <text x="48" y="30" class="scatter-quadrant">高 ROAS · 低 CPA</text>
        <text :x="W - 20" y="30" text-anchor="end" class="scatter-quadrant">高 ROAS · 高 CPA</text>
        <text x="48" :y="H - 48" class="scatter-quadrant">低 ROAS · 低 CPA</text>
        <text :x="W - 20" :y="H - 48" text-anchor="end" class="scatter-quadrant">低 ROAS · 高 CPA</text>
        <g v-for="point in geometry.points" :key="point.id" class="scatter-point" @mouseenter="onHover(point)" @mouseleave="onHover(null)">
          <circle :cx="point.x" :cy="point.y" :r="point.radius" :fill="point.color" fill-opacity="0.22" :stroke="point.color" stroke-width="1.4"/>
          <text v-if="point.showLabel" :x="point.x" :y="point.y + point.labelDy" text-anchor="middle" class="scatter-label">{{ point.name.split('_')[0] }}</text>
        </g>
        <text v-for="tick in geometry.xTicks" :key="'x' + tick.value" :x="tick.x" :y="H - 24" text-anchor="middle" class="scatter-axis">\${{ Math.round(tick.value) }}</text>
        <text v-for="tick in geometry.yTicks" :key="'y' + tick.value" :x="margin.left - 6" :y="tick.y + 3" text-anchor="end" class="scatter-axis">{{ tick.value.toFixed(1) }}</text>
        <text :x="W - margin.right" :y="H - 8" text-anchor="end" class="scatter-axis">CPA →</text>
        <text :x="margin.left" :y="margin.top - 6" class="scatter-axis">ROAS ↑</text>
      </svg>
      <div v-if="hover" class="chart-tooltip" :style="{ left: Math.min(86, Math.max(14, (hover.x / W) * 100)) + '%', top: '18px' }">
        <div class="chart-tooltip__date">{{ hover.name }}</div>
        <div class="chart-tooltip__row"><span>CPA</span><strong>{{ money(hover.cpa) }}</strong></div>
        <div class="chart-tooltip__row"><span>ROAS</span><strong>{{ Number(hover.roas).toFixed(2) }}</strong></div>
        <div class="chart-tooltip__row"><span>消耗</span><strong>{{ money(hover.spend) }}</strong></div>
        <div class="chart-tooltip__row"><span>安装</span><strong>{{ hover.installs }}</strong></div>
      </div>
    </div>
  `,
};
