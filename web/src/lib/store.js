const { reactive } = Vue;

export const store = reactive({
  meta: null,
  metaError: null,
  metaLoading: true,
  toasts: [],
});

let toastId = 0;

export async function loadMeta(force = false) {
  if (store.meta && !force) return store.meta;
  store.metaLoading = true;
  store.metaError = null;
  try {
    const response = await fetch("/api/meta");
    if (!response.ok) throw new Error(`元数据加载失败（${response.status}）`);
    store.meta = await response.json();
    return store.meta;
  } catch (error) {
    store.metaError = error.message;
    return null;
  } finally {
    store.metaLoading = false;
  }
}

export function toast(message, options = {}) {
  const id = ++toastId;
  store.toasts.push({
    id,
    message,
    detail: options.detail,
    tone: options.tone ?? "ok",
  });
  setTimeout(() => dismissToast(id), options.duration ?? 4200);
}

export function dismissToast(id) {
  const index = store.toasts.findIndex((item) => item.id === id);
  if (index >= 0) store.toasts.splice(index, 1);
}

export function navigate(path) {
  if (window.location.hash.slice(1) === path) return;
  window.location.hash = path;
}

export function currentPath() {
  return window.location.hash.slice(1) || "/dashboard";
}
