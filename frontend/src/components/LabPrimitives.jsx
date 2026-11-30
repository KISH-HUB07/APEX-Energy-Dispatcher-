import React from "react";

export const LAB_COLORS = {
  cyan: "#38bdf8",
  emerald: "#10b981",
  amber: "#f59e0b",
  red: "#ef4444",
  indigo: "#818cf8",
  slate: "#64748b",
  border: "#1d293b",
  text: "#dbe4f0",
  muted: "#7c90ab",
};

export function LabPanel({
  code,
  title,
  subtitle,
  rightSlot,
  accentColor,
  className = "",
  children,
}) {
  return (
    <section
      className={`lab-panel rounded-md flex flex-col overflow-hidden ${className}`}
      style={accentColor ? { borderTop: `2px solid ${accentColor}` } : undefined}
    >
      <header className="px-3.5 py-2 border-b border-slate-800/90 bg-slate-900/50 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {code && (
            <span className="font-mono-tabular text-[10px] font-semibold tracking-wider px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-400 border border-slate-700/70 shrink-0">
              {code}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-200 truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[10px] text-slate-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </header>
      <div className="p-3.5 flex-1 min-h-0 flex flex-col">{children}</div>
    </section>
  );
}

export function KpiCard({
  code,
  label,
  value,
  unit,
  subLeft,
  subRight,
  tone = "cyan",
  alert = false,
}) {
  const toneMap = {
    cyan: { text: "text-sky-400", border: "#38bdf8", dot: "bg-sky-400" },
    emerald: { text: "text-emerald-400", border: "#10b981", dot: "bg-emerald-400" },
    amber: { text: "text-amber-400", border: "#f59e0b", dot: "bg-amber-400" },
    red: { text: "text-rose-400", border: "#ef4444", dot: "bg-rose-400" },
    indigo: { text: "text-indigo-400", border: "#818cf8", dot: "bg-indigo-400" },
  };
  const t = toneMap[tone] || toneMap.cyan;

  return (
    <div
      className={`lab-panel rounded-md px-3.5 py-2.5 flex flex-col justify-between gap-1.5 ${
        alert ? "ring-1 ring-rose-500/40 bg-rose-950/15" : ""
      }`}
      style={{ borderTop: `2px solid ${t.border}` }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400 truncate">
          {label}
        </span>
        <span className="font-mono-tabular text-[9px] text-slate-500 flex items-center gap-1.5 shrink-0">
          <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />
          {code}
        </span>
      </div>

      <div className="flex items-baseline gap-1.5">
        <span className={`font-mono-tabular text-2xl font-semibold tracking-tight ${t.text}`}>
          {value}
        </span>
        {unit && (
          <span className="font-mono-tabular text-[11px] text-slate-500 font-medium">
            {unit}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[10px] font-mono-tabular text-slate-400">
        <span className="truncate">{subLeft ?? "—"}</span>
        <span className="text-slate-500 shrink-0">{subRight ?? ""}</span>
      </div>
    </div>
  );
}

export function StatusPill({ label, tone = "neutral", pulse = false }) {
  const styles = {
    emerald: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    cyan: "bg-sky-500/10 text-sky-400 border-sky-500/30",
    amber: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    red: "bg-rose-500/15 text-rose-400 border-rose-500/40",
    indigo: "bg-indigo-500/10 text-indigo-400 border-indigo-500/30",
    neutral: "bg-slate-800/80 text-slate-300 border-slate-700",
  };
  const dotColors = {
    emerald: "bg-emerald-400",
    cyan: "bg-sky-400",
    amber: "bg-amber-400",
    red: "bg-rose-400",
    indigo: "bg-indigo-400",
    neutral: "bg-slate-400",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-mono-tabular text-[10px] font-semibold tracking-wider uppercase ${
        styles[tone] || styles.neutral
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${dotColors[tone] || dotColors.neutral} ${
          pulse ? "animate-pulse" : ""
        }`}
      />
      {label}
    </span>
  );
}

export function ConfidenceGauge({ value = 1.0 }) {
  const clamped = Math.max(0, Math.min(1, Number(value) || 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  const arcLen = c * 0.75; // 270 degree instrument dial
  const filled = arcLen * clamped;

  const color =
    clamped >= 0.85 ? "#10b981" : clamped >= 0.6 ? "#f59e0b" : "#ef4444";
  const regime =
    clamped >= 0.85
      ? "NOMINAL TRUST"
      : clamped >= 0.6
      ? "KALMAN DAMPED"
      : "HUMAN REVIEW REQ";

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-28 h-24 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 110 100" className="w-full h-full">
          <circle
            cx="55"
            cy="55"
            r={r}
            fill="none"
            stroke="#1e293b"
            strokeWidth="8"
            strokeDasharray={`${arcLen} ${c}`}
            strokeLinecap="round"
            transform="rotate(135 55 55)"
          />
          <circle
            cx="55"
            cy="55"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeDasharray={`${filled} ${c}`}
            strokeLinecap="round"
            transform="rotate(135 55 55)"
          />
          <text
            x="55"
            y="53"
            textAnchor="middle"
            fill="#e2e8f0"
            className="font-mono-tabular"
            fontSize="18"
            fontWeight="700"
          >
            {clamped.toFixed(2)}
          </text>
          <text
            x="55"
            y="67"
            textAnchor="middle"
            fill="#64748b"
            className="font-mono-tabular"
            fontSize="8"
            letterSpacing="1"
          >
            CONF (w)
          </text>
        </svg>
      </div>
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-[10px] uppercase tracking-wider text-slate-500">
          Estimator Integrity
        </span>
        <span
          className="font-mono-tabular text-xs font-semibold"
          style={{ color }}
        >
          {regime}
        </span>
        <span className="text-[11px] text-slate-400 leading-snug">
          Adaptive β penalty activates below w = 0.80; review gate at w &lt; 0.60.
        </span>
      </div>
    </div>
  );
}

export function ChartTooltip({ active, payload, label, unitMap = {} }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-950/95 border border-slate-700 rounded px-3 py-2 shadow-xl backdrop-blur-sm">
      <div className="font-mono-tabular text-[10px] text-slate-400 border-b border-slate-800 pb-1 mb-1.5">
        {label}
      </div>
      <div className="flex flex-col gap-1">
        {payload.map((entry, idx) => {
          const val =
            typeof entry.value === "number" ? entry.value.toFixed(2) : entry.value;
          const unit = unitMap[entry.dataKey] || "";
          return (
            <div
              key={`${entry.dataKey}-${idx}`}
              className="flex items-center justify-between gap-4 font-mono-tabular text-[11px]"
            >
              <span className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2 h-2 rounded-sm"
                  style={{ background: entry.color || "#38bdf8" }}
                />
                {entry.name}
              </span>
              <span className="font-semibold text-slate-100">
                {val}
                {unit ? ` ${unit}` : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

