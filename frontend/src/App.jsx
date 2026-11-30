import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Cell, ComposedChart,
} from "recharts";
import { apexApi } from "./api";
import { SCENARIOS, generateScadaReading, seedInitialHistory } from "./telemetrySim";

// ─── CONSTANTS ───────────────────────────────────────────────────────────────
const WINDOW_SIZE   = 36;
const MAX_SERIES    = 60;
const POLL_INTERVAL = 4000;

const C = {
  cyan:   "#00d4ff",
  green:  "#00e5a0",
  amber:  "#ffb800",
  red:    "#ff3b5c",
  violet: "#a78bfa",
  blue:   "#3b82f6",
  muted:  "#4f5d6e",
  text:   "#e8edf5",
  sub:    "#8b96a8",
};

const TABS = [
  { id: "telemetry",   code: "01", label: "TELEMETRY & DISPATCH",  icon: "⚡" },
  { id: "stochastic",  code: "02", label: "KALMAN & SENSOR HEALTH", icon: "〜" },
  { id: "pareto",      code: "03", label: "CARBON DIAL & PARETO",  icon: "◈" },
  { id: "audit",       code: "04", label: "AUDIT & CALIBRATION",   icon: "▣" },
];

// ─── FORMATTERS ──────────────────────────────────────────────────────────────
const fmtMW    = (n) => (n == null || Number.isNaN(Number(n))) ? "—" : `${Number(n).toFixed(1)}`;
const fmtNum   = (n, d = 1) => (n == null || Number.isNaN(Number(n))) ? "—" : Number(n).toFixed(d);
const fmtPct   = (n) => (n == null || Number.isNaN(Number(n))) ? "—" : `${(Number(n) * 100).toFixed(0)}%`;
const fmtMoney = (n) => (n == null || Number.isNaN(Number(n))) ? "—" : `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const fmtTime  = (ts) => {
  try {
    return new Date(ts).toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "—";
  }
};

function stripMeta(reading) {
  const { _meta, ...payload } = reading;
  return payload;
}

// ─── TOOLTIP ─────────────────────────────────────────────────────────────────
function ApexTooltip({ active, payload, label, unit = "" }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "rgba(9,13,23,0.97)", border: "1px solid rgba(0,212,255,0.25)", borderRadius: 6, padding: "8px 12px", backdropFilter: "blur(16px)" }}>
      <div style={{ fontFamily: "JetBrains Mono", fontSize: 9, color: C.muted, letterSpacing: "0.12em", marginBottom: 6 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
          <span style={{ width: 8, height: 2, background: p.color || C.cyan, display: "inline-block" }} />
          <span style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: p.color || C.text }}>{fmtNum(p.value, 1)}</span>
          <span style={{ fontFamily: "JetBrains Mono", fontSize: 9, color: C.muted }}>{p.name || unit}</span>
        </div>
      ))}
    </div>
  );
}

// ─── FRAME CARD ───────────────────────────────────────────────────────────────
function FrameCard({ children, accent = C.cyan, title, badge, action, className = "", style = {}, noPad = false }) {
  return (
    <div className={`card corner-tl corner-br ${className}`} style={{ "--accent-color": accent, ...style }}>
      <div className="card-accent-top" />
      {title && (
        <div className="card-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="uppercase-label">{title}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {badge}
            {action}
          </div>
        </div>
      )}
      <div style={noPad ? {} : { padding: "12px 14px" }}>{children}</div>
    </div>
  );
}

// ─── KPI CARD ─────────────────────────────────────────────────────────────────
function KpiCard({ label, value, unit, sub, accent = C.cyan, trend }) {
  return (
    <div className="card card-accent-left" style={{ "--accent-color": accent, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
      <span className="uppercase-label" style={{ marginBottom: 2 }}>{label}</span>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
        <span className="kpi-value" style={{ color: accent }}>{value}</span>
        <span className="kpi-unit">{unit}</span>
      </div>
      {sub && <span style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.muted }}>{sub}</span>}
      {trend && trend.length > 1 && (
        <div style={{ marginTop: 4 }}>
          <ResponsiveContainer width="100%" height={24}>
            <LineChart data={trend}>
              <Line type="monotone" dataKey="v" stroke={accent} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

// ─── STATUS PILL ─────────────────────────────────────────────────────────────
function Pill({ label, state = "ok" }) {
  const cls = { ok: "pill-ok", warn: "pill-warn", crit: "pill-crit", info: "pill-info", idle: "pill-idle" }[state] || "pill-idle";
  const dot = { ok: C.green, warn: C.amber, crit: C.red, info: C.blue, idle: C.muted }[state] || C.muted;
  return (
    <span className={`pill ${cls}`}>
      <span className="pill-dot" style={{ background: dot }} />
      {label}
    </span>
  );
}

// ─── PROGRESS ALLOCATION BAR ──────────────────────────────────────────────────
function AllocationBar({ label, sublabel, value, max, color }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div style={{ marginBottom: 9 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
        <span style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.sub }}>
          {label} {sublabel && <span style={{ color: C.muted, fontSize: 9 }}>({sublabel})</span>}
        </span>
        <span style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: value > 0 ? color : C.muted }}>
          {fmtMW(value)} <span style={{ color: C.muted }}>MW</span>
        </span>
      </div>
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${color}80, ${color})` }} />
      </div>
    </div>
  );
}

// ─── CONFIDENCE ARC GAUGE ─────────────────────────────────────────────────────
function ArcGauge({ value, label, color = C.cyan, size = 86 }) {
  const r = 32, cx = 45, cy = 48;
  const circumference = Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  const offset = circumference * (1 - pct);
  const startAngle = -180, endAngle = 0;
  const toXY = (angle) => {
    const rad = (angle * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const s = toXY(startAngle), e = toXY(endAngle);
  const pathD = `M ${s.x} ${s.y} A ${r} ${r} 0 0 1 ${e.x} ${e.y}`;
  const valAngle = startAngle + (endAngle - startAngle) * pct;
  const v = toXY(valAngle);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
      <svg width={size} height={size * 0.65} viewBox="0 0 90 55">
        <path d={pathD} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={8} strokeLinecap="round" />
        <path d={pathD} fill="none" stroke={color} strokeWidth={8} strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.5s cubic-bezier(0.4,0,0.2,1)", filter: `drop-shadow(0 0 6px ${color}60)` }}
        />
        <circle cx={v.x} cy={v.y} r={3} fill={color} style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
        <text x={cx} y={cy - 2} textAnchor="middle" fill={color} fontFamily="Rajdhani,sans-serif" fontSize={16} fontWeight={700}>{Math.round(pct * 100)}%</text>
      </svg>
      <span className="uppercase-label">{label}</span>
    </div>
  );
}

// ─── RATIONALE BUILDER ────────────────────────────────────────────────────────
function buildRationale(res) {
  if (!res) return "Awaiting first backend LSTM + MILP dispatch cycle...";
  const { forecast, decision, sensor_confidence, estimated_state, latency_ms } = res;
  const parts = [];
  parts.push(
    `15m Forecast [${forecast.source.toUpperCase()}, ${forecast.seq_len}T]: P50=${fmtMW(forecast.p50_mw)} MW, P90_cal=${fmtMW(forecast.p90_cal_mw)} MW (Kalman deficit=${fmtMW(estimated_state.deficit_mw)} MW).`
  );
  const actions = [];
  if (decision.hvac_shed) actions.push("HVAC shed (20 MW)");
  if (decision.pump_shed) actions.push("Pump shed (30 MW)");
  if (decision.rolling_full_shed) actions.push("Rolling mill full shed (40 MW)");
  else if (decision.rolling_partial_mw > 0) actions.push(`Rolling mill curtailed (${fmtMW(decision.rolling_partial_mw)} MW)`);
  if (decision.diesel_mw > 0) actions.push(`Diesel genset (${fmtMW(decision.diesel_mw)} MW)`);

  if (actions.length) {
    parts.push(
      `MILP solved [${decision.solver_status}] in ${latency_ms}ms (solver ${decision.solve_time_ms}ms, Phase ${decision.phase}): ${actions.join(" + ")}. Saves ${fmtMoney(decision.savings_hr)}/hr (${fmtNum(decision.savings_pct, 1)}%) vs. naive diesel.`
    );
  } else {
    parts.push(`Solved in ${latency_ms}ms: zero deficit — all plant tiers nominal.`);
  }
  if (sensor_confidence < 0.8) {
    parts.push(`LOW SENSOR CONFIDENCE (${fmtPct(sensor_confidence)}): β raised to ${fmtNum(decision.beta_used, 2)} and decision flagged for human operator review.`);
  }
  return parts.join(" ");
}

// ─────────────────────────────────────────────────────────────────────────────
// ─── MAIN APP ─────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab]               = useState("telemetry");
  const [scenarioId, setScenarioId] = useState("normal");
  const [beta, setBeta]             = useState(1.0);
  const [elapsedMin, setElapsedMin] = useState(5.0);
  const [sensorFaults, setSensorFaults] = useState({ load: false, renewable: false, grid: false });
  const [humanAckId, setHumanAckId] = useState(null);

  const [health, setHealth]         = useState(null);
  const [dispatch, setDispatch]     = useState(null);
  const [series, setSeries]         = useState([]);
  const [paretoData, setParetoData] = useState([]);
  const [auditLog, setAuditLog]     = useState([]);
  const [paretoDeficit, setParetoDeficit] = useState(90);
  const [paretoElapsed, setParetoElapsed] = useState(5);
  const [feedbackDeficit, setFeedbackDeficit] = useState(90);
  const [feedbackContext, setFeedbackContext] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [loading, setLoading]       = useState(false);
  const [ticks, setTicks]           = useState(0);
  const [kalmanHistory, setKalmanHistory] = useState([]);
  const [alerts, setAlerts]         = useState([]);
  const [now, setNow]               = useState(new Date());

  const stepRef    = useRef(WINDOW_SIZE);
  const historyRef = useRef(seedInitialHistory(WINDOW_SIZE, "normal"));
  const seriesRef  = useRef([]);

  // Clock
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Health check
  useEffect(() => {
    apexApi.getHealth().then(setHealth).catch(() => setHealth({ status: "error" }));
  }, [ticks]);

  // Pareto
  useEffect(() => {
    if (tab !== "pareto") return;
    apexApi.getPareto({ deficit_mw: paretoDeficit, elapsed_minutes: paretoElapsed, sensor_confidence: dispatch?.sensor_confidence ?? 1.0 })
      .then((d) => setParetoData(d.pareto_points || []))
      .catch(() => {});
  }, [tab, paretoDeficit, paretoElapsed, dispatch?.sensor_confidence]);

  // Audit log
  useEffect(() => {
    if (tab !== "audit") return;
    apexApi.getAuditRecent(25).then((d) => setAuditLog(d.records || [])).catch(() => {});
  }, [tab, ticks]);

  // Main SCADA → dispatch polling loop
  const poll = useCallback(async (advanceStep = true) => {
    setLoading(true);
    let reading;
    if (advanceStep) {
      stepRef.current += 1;
      const lastTs = new Date(historyRef.current[historyRef.current.length - 1].timestamp).getTime();
      reading = generateScadaReading({
        stepIndex: stepRef.current,
        timestampDate: new Date(lastTs + 15 * 60 * 1000),
        scenarioId,
        sensorFaults,
      });
      historyRef.current = [...historyRef.current.slice(1), reading];
    } else {
      reading = historyRef.current[historyRef.current.length - 1];
    }

    const windowPayload = historyRef.current.slice(-WINDOW_SIZE).map(stripMeta);

    try {
      const res = await apexApi.postDispatch({
        history: windowPayload,
        beta,
        elapsed_incident_minutes: elapsedMin,
      });
      setDispatch(res);

      const rawDeficit = Math.max(0, reading.load_mw - reading.res_output_mw - reading.grid_supply_mw);
      const pt = {
        t:        fmtTime(reading.timestamp),
        load:     reading.load_mw,
        supply:   reading.res_output_mw + reading.grid_supply_mw,
        deficit:  rawDeficit,
        p50:      res.forecast?.p50_mw,
        p90:      res.forecast?.p90_cal_mw,
        kalmEst:  res.estimated_state?.deficit_mw,
        conf:     res.sensor_confidence * 100,
        diesel:   res.decision?.diesel_mw ?? 0,
        pv:       reading._meta?.solar_mw ?? 0,
        wind:     reading._meta?.wind_mw ?? 0,
        grid:     reading.grid_supply_mw,
      };
      if (advanceStep) {
        seriesRef.current = [...seriesRef.current.slice(-(MAX_SERIES - 1)), pt];
        setSeries([...seriesRef.current]);
        setKalmanHistory((h) => [
          ...h.slice(-(MAX_SERIES - 1)),
          {
            t:        pt.t,
            rawDef:   rawDeficit,
            kalmDef:  res.estimated_state?.deficit_mw ?? 0,
            covTrace: res.estimated_state?.state_cov_trace ?? 0,
            conf:     res.sensor_confidence * 100,
          },
        ]);
      }

      if (res.sensor_confidence < 0.8) {
        setAlerts((a) => [{
          id: Date.now(),
          sev: "crit",
          msg: `Sensor fault — confidence ${fmtPct(res.sensor_confidence)}. Escalated to human review.`,
          ts: fmtTime(reading.timestamp),
        }, ...a.slice(0, 14)]);
      } else if (res.decision?.diesel_mw > 0 || res.decision?.rolling_partial_mw > 0 || res.decision?.rolling_full_shed) {
        setAlerts((a) => [{
          id: Date.now(),
          sev: "warn",
          msg: `Gap ${fmtMW(res.forecast?.p90_cal_mw)} MW covered in ${res.latency_ms}ms (Diesel ${fmtMW(res.decision.diesel_mw)} MW, Save ${fmtNum(res.decision.savings_pct, 0)}%)`,
          ts: fmtTime(reading.timestamp),
        }, ...a.slice(0, 14)]);
      }
    } catch (e) {
      setAlerts((a) => [{
        id: Date.now(),
        sev: "crit",
        msg: `Dispatch error: ${e.message}`,
        ts: fmtTime(reading.timestamp),
      }, ...a.slice(0, 14)]);
    }
    setLoading(false);
    setTicks((t) => t + 1);
  }, [scenarioId, beta, elapsedMin, sensorFaults]);

  useEffect(() => {
    poll(true);
    const id = setInterval(() => poll(true), POLL_INTERVAL);
    return () => clearInterval(id);
  }, [poll]);

  const handleScenarioChange = (nextId) => {
    setScenarioId(nextId);
    stepRef.current = WINDOW_SIZE;
    historyRef.current = seedInitialHistory(WINDOW_SIZE, nextId);
    seriesRef.current = [];
    setSeries([]);
    setKalmanHistory([]);
  };

  // ── Derived state ─────────────────────────────────────────────────────────
  const latest        = historyRef.current[historyRef.current.length - 1];
  const dec           = dispatch?.decision;
  const forecast      = dispatch?.forecast;
  const kState        = dispatch?.estimated_state;
  const conf          = dispatch?.sensor_confidence ?? 1;
  const needsHuman    = conf < 0.8 && humanAckId !== dispatch?.request_id;
  const systemStatus  = conf < 0.6 ? "crit" : conf < 0.8 ? "warn" : "ok";
  const dispatchPhase = dec?.phase ?? 0;
  const rawShortfall  = Math.max(0, (latest?.load_mw ?? 0) - (latest?.res_output_mw ?? 0) - (latest?.grid_supply_mw ?? 0));
  const shedTotalMW   = (dec?.hvac_shed ? 20 : 0) + (dec?.pump_shed ? 30 : 0) + (dec?.rolling_full_shed ? 40 : (dec?.rolling_partial_mw ?? 0));
  const activeScenario = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
  const kpiTrend      = useMemo(() => seriesRef.current.slice(-12).map((d) => ({ v: d.load })), [ticks]);

  // ─────────────────────────────────────────────────────────────────────────
  // ─── RENDER ───────────────────────────────────────────────────────────────
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="app-shell">
      {/* ── TOP NAV BAR ──────────────────────────────────────────────────── */}
      <header className="app-header">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 20px", height: 54 }}>
          {/* Left: Brand & Status */}
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 6,
                background: "linear-gradient(135deg, #00d4ff22, #7c3aed33)",
                border: "1px solid rgba(0,212,255,0.35)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 15, filter: "drop-shadow(0 0 8px rgba(0,212,255,0.4))"
              }}>⚡</div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontFamily: "Rajdhani, sans-serif", fontSize: 17, fontWeight: 700, color: "#e8edf5", letterSpacing: "0.08em" }}>APEX</span>
                  <span style={{ fontFamily: "JetBrains Mono", fontSize: 9, color: C.cyan, background: "rgba(0,212,255,0.1)", border: "1px solid rgba(0,212,255,0.25)", padding: "1px 6px", borderRadius: 3 }}>
                    15m FORECAST · ms DISPATCH
                  </span>
                </div>
                <div style={{ fontFamily: "Inter", fontSize: 10, color: C.muted, marginTop: -1 }}>
                  Least-cost &amp; least-CO₂ gap coverage during renewable dips
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 6, marginLeft: 4 }}>
              <Pill label={health?.model_loaded ? "LSTM ONLINE" : "KALMAN ONLY"} state={health?.model_loaded ? "ok" : "warn"} />
              <Pill label={conf < 0.8 ? "HUMAN REVIEW" : `CONF ${fmtPct(conf)}`} state={systemStatus} />
              <Pill label={`PHASE ${dispatchPhase}`} state={dispatchPhase >= 3 ? "crit" : dispatchPhase >= 1 ? "warn" : "ok"} />
            </div>
          </div>

          {/* Center: Live Macro Telemetry */}
          <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
            {[
              { label: "SHORTFALL",  val: fmtMW(rawShortfall), unit: "MW", color: rawShortfall > 15 ? C.amber : C.green },
              { label: "P90 +15m",   val: fmtMW(forecast?.p90_cal_mw), unit: "MW", color: C.cyan },
              { label: "COST / HR",  val: fmtMoney(dec?.total_cost_hr), unit: "", color: C.text },
              { label: "CO₂ / HR",   val: fmtNum(dec?.co2_tonnes_hr, 2), unit: "t", color: C.green },
              { label: "LATENCY",    val: fmtNum(dispatch?.latency_ms, 0), unit: "ms", color: C.violet },
            ].map((k) => (
              <div key={k.label} style={{ textAlign: "center" }}>
                <div className="uppercase-label">{k.label}</div>
                <div style={{ fontFamily: "Rajdhani", fontSize: 18, fontWeight: 700, color: k.color, lineHeight: 1.15 }}>
                  {k.val} <span style={{ fontSize: 10, color: C.muted, fontFamily: "JetBrains Mono" }}>{k.unit}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Right: Clock & Scenario */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ textAlign: "right" }}>
              <div className="uppercase-label">UTC CLOCK</div>
              <div style={{ fontFamily: "JetBrains Mono", fontSize: 12, color: C.text, letterSpacing: "0.08em" }}>
                {now.toUTCString().split(" ")[4]}
              </div>
            </div>
            <select
              value={scenarioId}
              onChange={(e) => handleScenarioChange(e.target.value)}
              title={activeScenario.desc}
              style={{ background: "#0d1420", border: "1px solid rgba(0,212,255,0.25)", borderRadius: 5, color: "#e8edf5", fontFamily: "JetBrains Mono", fontSize: 10, padding: "5px 10px", cursor: "pointer", letterSpacing: "0.06em" }}
            >
              {SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>{s.code} · {s.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* ── TABS ─────────────────────────────────────────────────────── */}
        <div style={{ display: "flex", borderTop: "1px solid rgba(255,255,255,0.05)", paddingLeft: 16 }}>
          {TABS.map((t) => (
            <button key={t.id} className={`nav-tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
              <span style={{ opacity: 0.6 }}>{t.icon}</span>
              <span className="nav-tab-num">{t.code}</span>
              {t.label}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          {loading && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 16px", fontFamily: "JetBrains Mono", fontSize: 10, color: C.cyan }}>
              <span style={{ animation: "pulse-dot 1s ease infinite" }}>◉</span> OPTIMIZING
            </div>
          )}
        </div>
      </header>

      {/* ── TAB CONTENT ──────────────────────────────────────────────────── */}
      <main className="app-content">
        {/* ════════════════════════════════════════════════════════════════
            TAB 01 — TELEMETRY & DISPATCH
        ════════════════════════════════════════════════════════════════ */}
        {tab === "telemetry" && (
          <div className="tab-content">
            {/* Human-in-the-loop Escalation Banner when sensors fail */}
            {needsHuman && (
              <div className="card" style={{ borderColor: C.red, background: "rgba(255,59,92,0.08)", padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 18 }}>⚠️</span>
                  <div>
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, fontWeight: 600, color: C.red }}>
                      LOW SENSOR CONFIDENCE ({fmtPct(conf)}) — ESCALATED TO HUMAN OPERATOR
                    </div>
                    <div style={{ fontFamily: "Inter", fontSize: 11, color: C.sub }}>
                      Kalman filter isolated faulty telemetry and raised risk buffer (β={fmtNum(dec?.beta_used, 2)}). Review MILP mix before committing.
                    </div>
                  </div>
                </div>
                <button className="btn btn-danger" onClick={() => setHumanAckId(dispatch?.request_id)}>
                  ✓ ACKNOWLEDGE &amp; APPROVE DISPATCH
                </button>
              </div>
            )}

            {/* Operator Control Strip: Carbon Dial (β), Diesel 3-min Ramp Timer, Sensor Fault Injection */}
            <div className="card" style={{ padding: "10px 14px", display: "grid", gridTemplateColumns: "1.3fr 1.1fr 1.4fr auto", gap: 18, alignItems: "center" }}>
              {/* Carbon Dial β */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <span className="uppercase-label" style={{ color: C.green }}>CARBON DIAL (β WEIGHT)</span>
                  <span style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.green }}>
                    β = {fmtNum(beta, 1)} <span style={{ color: C.muted, fontSize: 9 }}>(eff {fmtNum(dec?.beta_used ?? beta, 2)})</span>
                  </span>
                </div>
                <input
                  type="range" min={0.5} max={5.0} step={0.1} value={beta}
                  onChange={(e) => setBeta(parseFloat(e.target.value))}
                  className="apex-slider" style={{ "--slider-color": C.green }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "JetBrains Mono", fontSize: 8, color: C.muted, marginTop: 2 }}>
                  <span>0.5 · MIN COST</span>
                  <span>2.5 · BALANCED</span>
                  <span>5.0 · MIN CO₂</span>
                </div>
              </div>

              {/* Diesel 3-min Ramp-up Timer */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <span className="uppercase-label" style={{ color: C.amber }}>DIESEL RAMP WINDOW</span>
                  <span style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: elapsedMin < 3 ? C.amber : C.cyan }}>
                    t = {fmtNum(elapsedMin, 1)} min {elapsedMin < 3 ? "(RAMPING)" : "(ONLINE)"}
                  </span>
                </div>
                <input
                  type="range" min={0} max={6} step={0.5} value={elapsedMin}
                  onChange={(e) => setElapsedMin(parseFloat(e.target.value))}
                  className="apex-slider" style={{ "--slider-color": C.amber }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "JetBrains Mono", fontSize: 8, color: C.muted, marginTop: 2 }}>
                  <span>0m · SHED ONLY</span>
                  <span>3m · DIESEL READY</span>
                  <span>6m</span>
                </div>
              </div>

              {/* Sensor Fault Injection */}
              <div>
                <div className="uppercase-label" style={{ marginBottom: 5 }}>SENSOR FAULT INJECTION (TEST FAILOVER)</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {[
                    { key: "load", label: "LOAD" },
                    { key: "renewable", label: "SOLAR/WIND" },
                    { key: "grid", label: "GRID" },
                  ].map((s) => {
                    const faulted = sensorFaults[s.key];
                    return (
                      <button
                        key={s.key}
                        className={`btn ${faulted ? "btn-danger" : "btn-ghost"}`}
                        style={{ padding: "4px 9px", fontSize: 9 }}
                        onClick={() => setSensorFaults((prev) => ({ ...prev, [s.key]: !prev[s.key] }))}
                      >
                        {faulted ? "✕ " : "● "}{s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Manual Trigger */}
              <button className="btn btn-primary" onClick={() => poll(false)}>
                ⚡ RE-SOLVE
              </button>
            </div>

            {/* KPI Row */}
            <div className="bento-grid bento-4">
              <KpiCard
                label="Plant Load / Grid Cap"
                value={fmtMW(latest?.load_mw)}
                unit="MW"
                accent={C.cyan}
                sub={`Grid ${fmtMW(latest?.grid_supply_mw)}/350 · RES ${fmtMW(latest?.res_output_mw)} MW`}
                trend={kpiTrend}
              />
              <KpiCard
                label="15m Ahead Dip Forecast"
                value={fmtMW(forecast?.p90_cal_mw)}
                unit="MW"
                accent={forecast?.p90_cal_mw > 20 ? C.amber : C.green}
                sub={`P50=${fmtMW(forecast?.p50_mw)} MW · ${forecast?.source?.toUpperCase() ?? "—"}`}
              />
              <KpiCard
                label="Cost Savings vs Naive"
                value={fmtMoney(dec?.savings_hr)}
                unit="/hr"
                accent={C.green}
                sub={`${fmtNum(dec?.savings_pct, 1)}% saved · Baseline ${fmtMoney(dec?.baseline_cost_hr)}/hr`}
              />
              <KpiCard
                label="Decision Speed & CO₂"
                value={fmtNum(dispatch?.latency_ms, 0)}
                unit="ms"
                accent={C.violet}
                sub={`vs 5-10m manual · ${fmtNum(dec?.co2_tonnes_hr, 2)} tCO₂/hr`}
              />
            </div>

            {/* Main Charts & MILP Mix */}
            <div className="bento-grid bento-3-2">
              <FrameCard
                title="PLANT LOAD vs SUPPLY & 15-MIN AHEAD DEFICIT FORECAST"
                accent={C.cyan}
                badge={<Pill label={forecast?.source?.toUpperCase() ?? "—"} state="info" />}
                noPad
              >
                <div style={{ padding: "4px 14px 12px" }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <ComposedChart data={series}>
                      <defs>
                        <linearGradient id="gLoad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={C.cyan} stopOpacity={0.25} />
                          <stop offset="95%" stopColor={C.cyan} stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="gP90" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={C.amber} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={C.amber} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                      <YAxis tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} width={38} />
                      <Tooltip content={<ApexTooltip unit="MW" />} />
                      <Area type="monotone" dataKey="load" name="Plant Load (MW)" stroke={C.cyan} strokeWidth={2} fill="url(#gLoad)" dot={false} />
                      <Line type="monotone" dataKey="supply" name="Grid + RES Supply (MW)" stroke={C.green} strokeWidth={1.5} dot={false} />
                      <Area type="monotone" dataKey="p90" name="15m Deficit P90 (MW)" stroke={C.amber} strokeWidth={1.5} strokeDasharray="4 3" fill="url(#gP90)" dot={false} />
                      <Line type="monotone" dataKey="p50" name="15m Deficit P50 (MW)" stroke={C.violet} strokeWidth={1.5} strokeDasharray="2 2" dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </FrameCard>

              <FrameCard title="MILP OPTIMAL MIX (DIESEL + LOAD SHED)" accent={C.violet} badge={<Pill label={dec?.solver_status ?? "—"} state={dec?.solver_status === "OPTIMAL" ? "ok" : "warn"} />}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                  <ArcGauge value={conf} label="SENSOR CONF" color={conf < 0.7 ? C.red : conf < 0.85 ? C.amber : C.green} />
                  <div style={{ textAlign: "right" }}>
                    <div className="uppercase-label">GAP COVERED</div>
                    <div style={{ fontFamily: "Rajdhani", fontSize: 28, fontWeight: 700, color: C.text, lineHeight: 1.1 }}>
                      {fmtMW(dec?.power_covered_mw)} <span style={{ fontSize: 12, color: C.muted, fontFamily: "JetBrains Mono" }}>MW</span>
                    </div>
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.sub }}>
                      Shed {fmtMW(shedTotalMW)} MW · Diesel {fmtMW(dec?.diesel_mw ?? 0)} MW
                    </div>
                  </div>
                </div>

                <AllocationBar label="HVAC SHED" sublabel="20 MW block" value={dec?.hvac_shed ? 20 : 0} max={20} color={C.amber} />
                <AllocationBar label="PUMP SHED" sublabel="30 MW block" value={dec?.pump_shed ? 30 : 0} max={30} color={C.amber} />
                <AllocationBar label="ROLLING MILL" sublabel="40 MW max" value={dec?.rolling_full_shed ? 40 : (dec?.rolling_partial_mw ?? 0)} max={40} color={C.red} />
                <AllocationBar label="DIESEL GENSET" sublabel="3-min ramp" value={dec?.diesel_mw ?? 0} max={120} color={C.violet} />

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginTop: 10, background: "rgba(0,0,0,0.3)", borderRadius: 5, padding: "8px 10px" }}>
                  <div>
                    <div className="uppercase-label">FUEL</div>
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.text }}>{fmtMoney(dec?.cost_breakdown?.diesel_fuel)}</div>
                  </div>
                  <div>
                    <div className="uppercase-label">CO₂ PENALTY</div>
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.green }}>{fmtMoney(dec?.cost_breakdown?.co2_penalty)}</div>
                  </div>
                  <div>
                    <div className="uppercase-label">SHED COST</div>
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.amber }}>
                      {fmtMoney((dec?.cost_breakdown?.hvac ?? 0) + (dec?.cost_breakdown?.pump ?? 0) + (dec?.cost_breakdown?.rolling ?? 0))}
                    </div>
                  </div>
                </div>
              </FrameCard>
            </div>

            {/* Bottom Row: Generation Mix & Rationale/Alerts */}
            <div className="bento-grid bento-2">
              <FrameCard title="GENERATION MIX (SOLAR + WIND + GRID CAP 350 MW + DIESEL)" accent={C.green} noPad>
                <div style={{ padding: "4px 14px 12px" }}>
                  <ResponsiveContainer width="100%" height={165}>
                    <BarChart data={series.slice(-20)} barGap={1}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 8, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} interval={4} />
                      <YAxis tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} width={34} />
                      <Tooltip content={<ApexTooltip unit="MW" />} />
                      <Bar dataKey="pv" name="Solar PV (MW)" stackId="a" fill={C.amber} />
                      <Bar dataKey="wind" name="Wind (MW)" stackId="a" fill={C.cyan} />
                      <Bar dataKey="grid" name="Grid Supply (MW)" stackId="a" fill={C.blue} />
                      <Bar dataKey="diesel" name="Diesel Backup (MW)" stackId="a" fill={C.violet} radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </FrameCard>

              <FrameCard title="MILLISECOND DECISION RATIONALE & EVENT LOG" accent={C.red}>
                <div style={{ background: "rgba(0,0,0,0.35)", borderRadius: 5, padding: "9px 12px", marginBottom: 10, fontFamily: "JetBrains Mono", fontSize: 10.5, color: C.sub, lineHeight: 1.6 }}>
                  {buildRationale(dispatch)}
                </div>
                <div style={{ maxHeight: 110, overflowY: "auto" }}>
                  {alerts.length === 0 ? (
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.muted, textAlign: "center", padding: 14 }}>
                      All plant tiers nominal — monitoring renewable feed
                    </div>
                  ) : (
                    alerts.map((a) => (
                      <div key={a.id} className={`alert-row alert-row-${a.sev}`}>
                        <div>
                          <div style={{ fontFamily: "JetBrains Mono", fontSize: 10.5, color: a.sev === "crit" ? C.red : C.amber }}>{a.msg}</div>
                          <div className="uppercase-label">{a.ts}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </FrameCard>
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════
            TAB 02 — KALMAN & SENSOR HEALTH
        ════════════════════════════════════════════════════════════════ */}
        {tab === "stochastic" && (
          <div className="tab-content">
            <div className="bento-grid bento-4">
              <KpiCard label="Kalman Load Est." value={fmtMW(kState?.load_mw)} unit="MW" accent={C.cyan} />
              <KpiCard label="Kalman RES Est." value={fmtMW(kState?.renewable_mw)} unit="MW" accent={C.green} />
              <KpiCard label="Kalman Deficit" value={fmtMW(kState?.deficit_mw)} unit="MW" accent={C.amber} />
              <KpiCard label="State Cov Trace" value={fmtNum(kState?.state_cov_trace, 2)} unit="" accent={C.violet} />
            </div>

            <div className="bento-grid bento-2">
              <FrameCard title="RAW SHORTFALL vs KALMAN FILTERED DEFICIT" accent={C.cyan} noPad>
                <div style={{ padding: "4px 14px 12px" }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <ComposedChart data={kalmanHistory}>
                      <defs>
                        <linearGradient id="gKalman" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={C.cyan} stopOpacity={0.2} />
                          <stop offset="95%" stopColor={C.cyan} stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                      <YAxis tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} width={36} />
                      <Tooltip content={<ApexTooltip unit="MW" />} />
                      <Area type="monotone" dataKey="rawDef" name="Raw Sensor Deficit (MW)" stroke={C.amber} strokeWidth={1.5} fill="url(#gKalman)" dot={false} />
                      <Line type="monotone" dataKey="kalmDef" name="Kalman Filtered Deficit (MW)" stroke={C.green} strokeWidth={2} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </FrameCard>

              <FrameCard title="SENSOR CONFIDENCE & HUMAN ESCALATION THRESHOLD" accent={C.green} noPad>
                <div style={{ padding: "4px 14px 12px" }}>
                  <ResponsiveContainer width="100%" height={210}>
                    <AreaChart data={kalmanHistory}>
                      <defs>
                        <linearGradient id="gConf" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={C.green} stopOpacity={0.3} />
                          <stop offset="95%" stopColor={C.green} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                      <YAxis domain={[0, 100]} tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} width={34} />
                      <Tooltip content={<ApexTooltip unit="%" />} />
                      <ReferenceLine y={80} stroke={C.amber} strokeDasharray="4 2" label={{ value: "HUMAN REVIEW (80%)", fill: C.amber, fontSize: 9, fontFamily: "JetBrains Mono" }} />
                      <Area type="monotone" dataKey="conf" name="Sensor Confidence (%)" stroke={C.green} strokeWidth={2} fill="url(#gConf)" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </FrameCard>
            </div>

            <FrameCard title="SENSOR CHANNEL HEALTH & KALMAN NOISE ADAPTATION" accent={C.amber}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
                {[
                  { name: "Plant Load Channel", ok: !sensorFaults.load, raw: fmtMW(latest?.load_mw), est: fmtMW(kState?.load_mw) },
                  { name: "Solar / Wind Channel", ok: !sensorFaults.renewable, raw: fmtMW(latest?.res_output_mw), est: fmtMW(kState?.renewable_mw) },
                  { name: "Grid Interconnect (350 MW Cap)", ok: !sensorFaults.grid, raw: fmtMW(latest?.grid_supply_mw), est: fmtMW(kState?.grid_mw) },
                ].map((ch) => (
                  <div key={ch.name} style={{ background: "rgba(0,0,0,0.3)", borderRadius: 6, padding: "10px 12px", border: `1px solid ${ch.ok ? "rgba(0,229,160,0.2)" : "rgba(255,59,92,0.4)"}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span className="uppercase-label">{ch.name}</span>
                      <Pill label={ch.ok ? "NOMINAL" : "FAULTED (R=1e6)"} state={ch.ok ? "ok" : "crit"} />
                    </div>
                    <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.sub }}>
                      Raw: <span style={{ color: C.text }}>{ch.raw} MW</span> · Kalman: <span style={{ color: C.cyan }}>{ch.est} MW</span>
                    </div>
                  </div>
                ))}
              </div>
            </FrameCard>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════
            TAB 03 — CARBON DIAL & PARETO
        ════════════════════════════════════════════════════════════════ */}
        {tab === "pareto" && (
          <div className="tab-content">
            <div className="bento-grid bento-4">
              <KpiCard label="Simulated Shortfall" value={fmtMW(paretoDeficit)} unit="MW" accent={C.cyan} />
              <KpiCard label="Diesel Ramp Window" value={fmtNum(paretoElapsed, 1)} unit="min" accent={C.amber} />
              <KpiCard label="Lowest Cost (β=0.5)" value={fmtMoney(paretoData[0]?.total_cost_hr)} unit="/hr" accent={C.green} />
              <KpiCard label="Lowest CO₂ (β=3.0)" value={fmtNum(paretoData[paretoData.length - 1]?.co2_tonnes_hr, 2)} unit="t/hr" accent={C.violet} />
            </div>

            <div className="bento-grid bento-2">
              <FrameCard
                title="COST vs CO₂ PARETO FRONTIER ACROSS CARBON DIAL (β)"
                accent={C.cyan}
                noPad
                action={
                  <button className="btn btn-ghost" onClick={() => apexApi.getPareto({ deficit_mw: paretoDeficit, elapsed_minutes: paretoElapsed }).then((d) => setParetoData(d.pareto_points || []))}>
                    ↻ RECOMPUTE
                  </button>
                }
              >
                <div style={{ padding: "4px 14px 12px" }}>
                  <ResponsiveContainer width="100%" height={240}>
                    <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                      <XAxis dataKey="co2_tonnes_hr" name="CO₂" unit=" t/hr" tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <YAxis dataKey="total_cost_hr" name="Cost" unit=" $" tick={{ fill: C.muted, fontSize: 9, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} width={54} />
                      <Tooltip cursor={{ stroke: C.cyan, strokeWidth: 1 }} content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0]?.payload;
                        return (
                          <div style={{ background: "rgba(9,13,23,0.97)", border: "1px solid rgba(0,212,255,0.25)", borderRadius: 6, padding: "8px 12px" }}>
                            <div style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.violet }}>β = {d?.beta}</div>
                            <div style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.amber }}>Cost: {fmtMoney(d?.total_cost_hr)}/hr</div>
                            <div style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.green }}>CO₂: {fmtNum(d?.co2_tonnes_hr, 2)} t/hr</div>
                            <div style={{ fontFamily: "JetBrains Mono", fontSize: 10, color: C.cyan }}>Diesel: {fmtMW(d?.diesel_mw)} MW</div>
                          </div>
                        );
                      }} />
                      <Scatter data={paretoData} fill={C.cyan}>
                        {paretoData.map((_, i) => (
                          <Cell key={i} fill={i === 0 ? C.amber : i === paretoData.length - 1 ? C.green : C.cyan} />
                        ))}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </FrameCard>

              <FrameCard title="PARETO SWEEP CONTROLS & MIX TABLE" accent={C.violet}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 12 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <label className="uppercase-label">SHORTFALL (MW)</label>
                      <span style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.cyan }}>{paretoDeficit} MW</span>
                    </div>
                    <input type="range" min={10} max={180} step={5} value={paretoDeficit} onChange={(e) => setParetoDeficit(Number(e.target.value))} className="apex-slider" style={{ "--slider-color": C.cyan }} />
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <label className="uppercase-label">ELAPSED RAMP (MIN)</label>
                      <span style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.amber }}>{paretoElapsed} min</span>
                    </div>
                    <input type="range" min={0} max={10} step={1} value={paretoElapsed} onChange={(e) => setParetoElapsed(Number(e.target.value))} className="apex-slider" style={{ "--slider-color": C.amber }} />
                  </div>
                </div>

                <div style={{ maxHeight: 205, overflowY: "auto" }}>
                  <table className="apex-table">
                    <thead>
                      <tr>
                        <th>β DIAL</th>
                        <th>TOTAL $/HR</th>
                        <th>CO₂ t/HR</th>
                        <th>DIESEL MW</th>
                        <th>SAVINGS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paretoData.map((d, i) => (
                        <tr key={i} onClick={() => setBeta(d.beta)} style={{ cursor: "pointer" }} title="Click to apply this β to live dispatch">
                          <td style={{ color: C.violet, fontWeight: 600 }}>β = {fmtNum(d.beta, 1)}</td>
                          <td style={{ color: C.amber }}>{fmtMoney(d.total_cost_hr)}</td>
                          <td style={{ color: C.green }}>{fmtNum(d.co2_tonnes_hr, 2)}</td>
                          <td style={{ color: C.cyan }}>{fmtMW(d.diesel_mw)}</td>
                          <td><Pill label={`${fmtNum(d.savings_pct, 1)}%`} state={d.savings_pct > 0 ? "ok" : "idle"} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </FrameCard>
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════
            TAB 04 — AUDIT & CALIBRATION
        ════════════════════════════════════════════════════════════════ */}
        {tab === "audit" && (
          <div className="tab-content">
            <div className="bento-grid bento-4">
              <KpiCard label="Audit Records" value={auditLog.length} unit="recent" accent={C.cyan} />
              <KpiCard label="Dispatch Cycles" value={ticks} unit="live" accent={C.violet} />
              <KpiCard label="LSTM Predictions" value={health?.predict_calls ?? 0} unit="calls" accent={C.green} />
              <KpiCard label="Calibration" value={health?.calibration_active ? "ACTIVE" : "WARMING"} unit="" accent={health?.calibration_active ? C.green : C.amber} />
            </div>

            <div className="bento-grid bento-2">
              <FrameCard title="DECISION AUDIT LOG (RECENT 25)" accent={C.cyan}>
                {auditLog.length === 0 ? (
                  <div style={{ fontFamily: "JetBrains Mono", fontSize: 11, color: C.muted, textAlign: "center", padding: 24 }}>No audit records yet</div>
                ) : (
                  <div style={{ maxHeight: 280, overflowY: "auto" }}>
                    <table className="apex-table">
                      <thead>
                        <tr>
                          <th>TIME</th>
                          <th>DEFICIT P90</th>
                          <th>DIESEL MW</th>
                          <th>COST/HR</th>
                          <th>LATENCY</th>
                          <th>STATUS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLog.slice().reverse().map((r, i) => (
                          <tr key={r.event_id || i}>
                            <td style={{ color: C.muted, fontSize: 10 }}>{fmtTime(r.timestamp_utc)}</td>
                            <td style={{ color: C.cyan }}>{fmtMW(r.forecast?.p90_cal_mw)}</td>
                            <td style={{ color: (r.decision?.diesel_mw ?? 0) > 0 ? C.amber : C.muted }}>{fmtMW(r.decision?.diesel_mw)}</td>
                            <td style={{ color: C.text }}>{fmtMoney(r.decision?.total_cost_hr)}</td>
                            <td style={{ color: C.violet }}>{fmtNum(r.latency_ms, 0)} ms</td>
                            <td><Pill label={r.decision?.solver_status ?? r.event_type} state={r.decision?.solver_status === "OPTIMAL" ? "ok" : "info"} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </FrameCard>

              <FrameCard title="CALIBRATION FEEDBACK & HONEST SCOPE" accent={C.violet}>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <div className="uppercase-label" style={{ marginBottom: 4 }}>OBSERVED DEFICIT (MW)</div>
                      <input
                        type="number" value={feedbackDeficit} min={0} max={500} step={1}
                        onChange={(e) => setFeedbackDeficit(Number(e.target.value))}
                        style={{ width: "100%", background: "var(--bg-inset)", border: "1px solid var(--border-base)", borderRadius: 5, color: C.text, fontFamily: "JetBrains Mono", fontSize: 12, padding: "6px 10px" }}
                      />
                    </div>
                    <div>
                      <div className="uppercase-label" style={{ marginBottom: 4 }}>PREDICTED P90 (MW)</div>
                      <input
                        type="text" readOnly value={fmtMW(forecast?.p90_mw)}
                        style={{ width: "100%", background: "var(--bg-inset)", border: "1px solid var(--border-dim)", borderRadius: 5, color: C.muted, fontFamily: "JetBrains Mono", fontSize: 12, padding: "6px 10px" }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="uppercase-label" style={{ marginBottom: 4 }}>OPERATOR CONTEXT</div>
                    <input
                      type="text" value={feedbackContext} onChange={(e) => setFeedbackContext(e.target.value)}
                      placeholder="e.g. Cloud transient cleared after 12 min"
                      style={{ width: "100%", background: "var(--bg-inset)", border: "1px solid var(--border-base)", borderRadius: 5, color: C.text, fontFamily: "JetBrains Mono", fontSize: 11, padding: "6px 10px" }}
                    />
                  </div>
                  <button
                    className="btn btn-primary"
                    onClick={async () => {
                      try {
                        const res = await apexApi.postFeedback({
                          actual_deficit_mw: Number(feedbackDeficit),
                          pred_p90_mw: Number(forecast?.p90_mw ?? feedbackDeficit),
                          context: feedbackContext || "operator_calibration",
                        });
                        setFeedbackMsg(`Recorded (residual=${res.residual} MW, buffer=${res.buffer_size})`);
                      } catch (e) {
                        setFeedbackMsg(`Error: ${e.message}`);
                      }
                    }}
                  >
                    ✓ SUBMIT CALIBRATION RESIDUAL
                  </button>
                  {feedbackMsg && (
                    <div style={{ background: "var(--green-dim)", border: "1px solid rgba(0,229,160,0.2)", borderRadius: 5, padding: "6px 10px", fontFamily: "JetBrains Mono", fontSize: 10, color: C.green }}>
                      {feedbackMsg}
                    </div>
                  )}

                  <div style={{ background: "rgba(255,184,0,0.06)", border: "1px solid rgba(255,184,0,0.2)", borderRadius: 5, padding: "10px 12px", marginTop: 4 }}>
                    <div className="uppercase-label" style={{ color: C.amber, marginBottom: 4 }}>SYSTEM SCOPE &amp; LIMITATIONS</div>
                    <div style={{ fontFamily: "Inter", fontSize: 11, color: C.sub, lineHeight: 1.55 }}>
                      APEX cuts cost and CO₂ waste during renewable dips, but does not remove diesel backup or expand the 350 MW grid cap. Current telemetry uses simulated SCADA profiles; live plant validation is required before production commissioning.
                    </div>
                  </div>
                </div>
              </FrameCard>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
