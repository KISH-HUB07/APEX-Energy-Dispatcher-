const API_BASE = import.meta.env.VITE_API_BASE || "/api";

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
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
