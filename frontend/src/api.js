const STORAGE_KEY = "apex_api_base";

export function isNativeMobile() {
  return Boolean(typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.());
}

export function getApiBase() {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(STORAGE_KEY)?.trim();
    if (saved) return saved.replace(/\/+$/, "");
  }
  if (import.meta.env.VITE_API_BASE) {
    return import.meta.env.VITE_API_BASE.replace(/\/+$/, "");
  }
  // In Capacitor Android, "/api" hits local assets; default to Android Emulator host loopback
  if (isNativeMobile()) {
    return "http://10.0.2.2:8000";
  }
  return "/api";
}

export function setApiBase(url) {
  if (typeof window === "undefined") return;
  const cleaned = (url || "").trim().replace(/\/+$/, "");
  if (cleaned) {
    window.localStorage.setItem(STORAGE_KEY, cleaned);
  } else {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

async function request(path, options = {}) {
  const base = getApiBase();
  const res = await fetch(`${base}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = `${res.status}: ${body.detail}`;
    } catch {
      // keep status text
    }
    throw new Error(detail);
  }
  return res.json();
}

export const apexApi = {
  getHealth: () => request("/health"),
  getStatus: () => request("/status"),
  postDispatch: (payload) =>
    request("/dispatch", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getPareto: ({ deficit_mw = 90, elapsed_minutes = 5, sensor_confidence = 1 } = {}) =>
    request(
      `/pareto?deficit_mw=${encodeURIComponent(deficit_mw)}&elapsed_minutes=${encodeURIComponent(
        elapsed_minutes
      )}&sensor_confidence=${encodeURIComponent(sensor_confidence)}`
    ),
  getAuditRecent: (limit = 30) => request(`/audit/recent?limit=${encodeURIComponent(limit)}`),
  postFeedback: (payload) =>
    request("/feedback", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
