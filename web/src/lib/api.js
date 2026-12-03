const { ref, computed, watch, onUnmounted, isRef } = Vue;

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    throw new Error(payload?.error ?? `请求失败（${response.status}）`);
  }
  return payload;
}

export const api = {
  get: (path, signal) => request(path, { signal }),
  post: (path, body) => request(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
  patch: (path, body) => request(path, { method: "PATCH", body: JSON.stringify(body ?? {}) }),
};

export function useResource(path, options = {}) {
  const data = ref(null);
  const loading = ref(true);
  const error = ref(null);
  const source = isRef(path) ? path : computed(() => path);
  let sequence = 0;
  let controller = null;

  async function load() {
    if (!source.value) return;
    const current = ++sequence;
    controller?.abort();
    controller = new AbortController();
    loading.value = true;
    error.value = null;
    try {
      const payload = await api.get(source.value, controller.signal);
      if (current === sequence) data.value = payload;
    } catch (err) {
      if (err.name === "AbortError") return;
      if (current === sequence) error.value = err.message;
    } finally {
      if (current === sequence) loading.value = false;
    }
  }

  watch(source, load, { immediate: true });
  onUnmounted(() => controller?.abort());

  return { data, loading, error, reload: load };
}

export function useInterval(callback, active, delay = 1600) {
  const timer = setInterval(() => {
    if (active.value) callback();
  }, delay);
  onUnmounted(() => clearInterval(timer));
}
