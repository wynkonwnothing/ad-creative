const money0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const money2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function fmtMoney(value, options = {}) {
  const number = Number(value ?? 0);
  if (options.compact) {
    if (Math.abs(number) >= 1_000_000) return `$${(number / 1_000_000).toFixed(2)}M`;
    if (Math.abs(number) >= 1_000) return `$${(number / 1_000).toFixed(1)}k`;
  }
  return options.decimals ? money2.format(number) : money0.format(number);
}

export function fmtNumber(value, compact = false) {
  const number = Number(value ?? 0);
  if (compact) {
    if (Math.abs(number) >= 1_000_000) return `${(number / 1_000_000).toFixed(2)}M`;
    if (Math.abs(number) >= 1_000) return `${(number / 1_000).toFixed(1)}k`;
  }
  return integer.format(number);
}

export function fmtPct(value, digits = 2) {
  return `${Number(value ?? 0).toFixed(digits)}%`;
}

export function fmtDelta(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const number = Number(value);
  return `${number >= 0 ? "+" : ""}${number.toFixed(digits)}%`;
}

export function fmtDate(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

export function fmtShortDate(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}`;
}

export function fmtDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(
    date.getHours()
  ).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function fmtTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function fmtRelative(value) {
  if (!value) return "从未";
  const date = new Date(value);
  const diff = (Date.now() - date.getTime()) / 60000;
  if (diff < 1) return "刚刚";
  if (diff < 60) return `${Math.round(diff)} 分钟前`;
  if (diff < 1440) return `${Math.round(diff / 60)} 小时前`;
  return `${Math.round(diff / 1440)} 天前`;
}

export function deltaTone(value, inverse = false) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "neutral";
  const number = Number(value);
  if (Math.abs(number) < 0.05) return "neutral";
  const positive = number >= 0;
  const good = inverse ? !positive : positive;
  return good ? "good" : "bad";
}

export function statusTone(status) {
  switch (status) {
    case "在投":
    case "成功":
    case "全部成功":
    case "运行正常":
    case "已解决":
    case "可使用":
    case "投放中":
      return "ok";
    case "测试中":
    case "推送中":
    case "处理中":
    case "排队":
      return "accent";
    case "待推送":
    case "审核中":
    case "待处理":
    case "同步异常":
    case "凭证将过期":
    case "部分失败":
      return "warn";
    case "已暂停":
    case "失败":
    case "待授权":
      return "danger";
    default:
      return "neutral";
  }
}

export function fmtDuration(seconds) {
  if (!seconds) return "";
  return `${seconds}s`;
}
