import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Cell, ComposedChart,
} from "recharts";
import { apexApi, getApiBase, setApiBase } from "./api";
import { SCENARIOS, generateScadaReading, seedInitialHistory } from "./telemetrySim";

const WINDOW_SIZE   = 36;
const MAX_SERIES    = 40;
const POLL_INTERVAL = 4000;

const TABS = [
  { id: "control",   label: "Control Center",    icon: "grid" },
  { id: "load",      label: "Load Intelligence", icon: "bolt" },
  { id: "sensors",   label: "Sensor Network",    icon: "network" },
  { id: "esg",       label: "ESG Analytics",     icon: "leaf" },
  { id: "history",   label: "Incident History",  icon: "pulse" },
];

const fmtMW    = (n) => (n == null || Number.isNaN(Number(n))) ? "—" : Number(n).toFixed(1);
const fmtNum   = (n, d = 1) => (n == null || Number.isNaN(Number(n))) ? "—" : Number(n).toFixed(d);
const fmtMoney = (n) => (n == null || Number.isNaN(Number(n))) ? "$0" : `$${Math.round(Number(n)).toLocaleString("en-US")}`;
const fmtTime  = (ts) => {
  try {
    return new Date(ts).toLocaleTimeString("en-GB", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "00:00:00";
  }
};

function stripMeta(reading) {
  const { _meta, ...payload } = reading;
  return payload;
}

// ─── SVG ICONS ────────────────────────────────────────────────────────────────
function NavIcon({ name, className = "w-4 h-4" }) {
  switch (name) {
    case "grid":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "bolt":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "network":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <rect x="3" y="17" width="6" height="4" rx="1" />
          <rect x="15" y="17" width="6" height="4" rx="1" />
          <path d="M12 7v5M6 17v-3a2 2 0 012-2h8a2 2 0 012 2v3" />
        </svg>
      );
    case "leaf":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M11 20A7 7 0 014 13C4 6 11 3 20 3c0 9-3 17-9 17z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 20l8-8" strokeLinecap="round" />
        </svg>
      );
    case "pulse":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 12h4l3-7 4 14 3-7h4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "shield":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "alert":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
          <circle cx="12" cy="17" r="0.8" fill="currentColor" />
        </svg>
      );
    case "settings":
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
        </svg>
      );
    default:
      return null;
  }
}

// ─── CIRCULAR DONUT GAUGES ────────────────────────────────────────────────────
function SelectedPlanRing({ selectedMw, targetMw }) {
  const size = 132;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const ratio = targetMw > 0 ? Math.min(1, selectedMw / targetMw) : 1;
  const dashOffset = circ * (1 - ratio);

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#132529" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#2dd4a0" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="flex items-baseline gap-1">
          <span className="font-mono-num text-[28px] font-bold text-[#e6f0f2] leading-none">
            {Math.round(selectedMw)}
          </span>
          <span className="text-[11px] font-medium text-[#8ba3a7]">MW</span>
        </div>
        <span className="micro-label mt-1" style={{ fontSize: 9 }}>DISPATCHED</span>
      </div>
    </div>
  );
}

function SensorHealthDonut({ confPct, healthyCount, faultedCount }) {
  const size = 128;
  const stroke = 11;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const total = Math.max(1, healthyCount + faultedCount);
  const hLen = (healthyCount / total) * circ;
  const fLen = (faultedCount / total) * circ;

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#132529" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#2dd4a0" strokeWidth={stroke} strokeDasharray={`${hLen} ${circ}`} strokeDashoffset={0} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ef4444" strokeWidth={stroke} strokeDasharray={`${fLen} ${circ}`} strokeDashoffset={-hLen} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono-num text-[20px] font-bold text-[#e6f0f2] leading-none">
          {confPct.toFixed(0)}%
        </span>
        <span className="micro-label mt-1" style={{ fontSize: 9, color: confPct >= 80 ? "#2dd4a0" : "#f5a623" }}>
          {confPct >= 80 ? "HEALTHY" : "DEGRADED"}
        </span>
      </div>
    </div>
  );
}

function ChartTooltip({ active, payload, label, unit = "MW" }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-[#1e3338] bg-[#091113]/95 px-3 py-2 shadow-xl backdrop-blur">
      <div className="micro-label mb-1">{label}</div>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs font-mono-num">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-[#8ba3a7]">{p.name}:</span>
          <span className="font-semibold text-[#e6f0f2]">{fmtNum(p.value, 1)} {unit}</span>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ─── MAIN APPLICATION ─────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [activeTab, setActiveTab]             = useState("control");
  const [scenarioId, setScenarioId]           = useState("res_drop");
  const [automated, setAutomated]             = useState(true);
  const [beta, setBeta]                       = useState(1.2);
  const [elapsedMin, setElapsedMin]           = useState(0.0);
  const [overrideDeficit, setOverrideDeficit] = useState("");
  const [sensorFaults, setSensorFaults]       = useState({ load: false, renewable: false, grid: false });
  const [humanAckId, setHumanAckId]           = useState(null);
  const [facilityMenuOpen, setFacilityMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen]       = useState(false);
  const [apiBaseInput, setApiBaseInput]         = useState(() => getApiBase());
  const [apiSavedMsg, setApiSavedMsg]           = useState("");

  const [health, setHealth]         = useState(null);
  const [statusInfo, setStatusInfo] = useState(null);
  const [dispatch, setDispatch]     = useState(null);
  const [series, setSeries]         = useState([]);
  const [paretoData, setParetoData] = useState([]);
  const [auditLog, setAuditLog]     = useState([]);
  const [paretoDeficit, setParetoDeficit] = useState(90);
  const [paretoElapsed, setParetoElapsed] = useState(5);
  const [feedbackDeficit, setFeedbackDeficit] = useState(90);
  const [feedbackContext, setFeedbackContext] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [ticks, setTicks]           = useState(0);
  const [now, setNow]               = useState(new Date());
  const [incidents, setIncidents]   = useState([]);

  const stepRef    = useRef(WINDOW_SIZE);
  const historyRef = useRef(seedInitialHistory(WINDOW_SIZE, "res_drop"));
  const seriesRef  = useRef([]);

  // Seed initial chart series from initial 36-step history
  useEffect(() => {
    const initialPts = historyRef.current.slice(-20).map((r) => ({
      t: fmtTime(r.timestamp).slice(0, 5),
      demand: r.load_mw,
      supply: r.res_output_mw + r.grid_supply_mw,
      p50: Math.max(0, r.load_mw - (r.res_output_mw + r.grid_supply_mw)),
      p90: Math.max(0, r.load_mw - (r.res_output_mw + r.grid_supply_mw)) * 1.03,
      pv: r._meta?.solar_mw ?? 0,
      wind: r._meta?.wind_mw ?? 0,
      grid: r.grid_supply_mw,
      deficit: Math.max(0, r.load_mw - r.res_output_mw - r.grid_supply_mw),
    }));
    seriesRef.current = initialPts;
    setSeries(initialPts);
  }, []);

  // Clock + real-time diesel ramp progression when deficit is active
  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
      setElapsedMin((prev) => {
        const latestR = historyRef.current[historyRef.current.length - 1];
        const rawDef = Math.max(0, (latestR?.load_mw ?? 0) - (latestR?.res_output_mw ?? 0) - (latestR?.grid_supply_mw ?? 0));
        if (rawDef > 5) return Math.min(6.5, Number((prev + 1 / 60).toFixed(3)));
        return 0.0;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Backend /health and /status polling
  useEffect(() => {
    apexApi.getHealth().then(setHealth).catch(() => setHealth({ status: "error" }));
    apexApi.getStatus().then(setStatusInfo).catch(() => {});
  }, [ticks]);

  // Pareto polling
  useEffect(() => {
    if (activeTab !== "esg") return;
    apexApi
      .getPareto({
        deficit_mw: paretoDeficit,
        elapsed_minutes: paretoElapsed,
        sensor_confidence: dispatch?.sensor_confidence ?? 1.0,
      })
      .then((d) => setParetoData(d.pareto_points || []))
      .catch(() => {});
  }, [activeTab, paretoDeficit, paretoElapsed, dispatch?.sensor_confidence]);

  // Audit log polling
  useEffect(() => {
    if (activeTab !== "history") return;
    apexApi.getAuditRecent(30).then((d) => setAuditLog(d.records || [])).catch(() => {});
  }, [activeTab, ticks]);

  // Core SCADA -> FastAPI dispatch loop
  const poll = useCallback(async (advanceStep = true) => {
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
    const manualOverride = !automated && overrideDeficit !== "" && !Number.isNaN(Number(overrideDeficit))
      ? Math.max(0, Number(overrideDeficit))
      : null;

    try {
      const res = await apexApi.postDispatch({
        history: windowPayload,
        beta,
        elapsed_incident_minutes: elapsedMin,
        override_deficit_mw: manualOverride,
      });
      setDispatch(res);

      const supply = reading.res_output_mw + reading.grid_supply_mw;
      const deficit = Math.max(0, reading.load_mw - supply);
      const pt = {
        t: fmtTime(reading.timestamp).slice(0, 5),
        demand: reading.load_mw,
        supply,
        p50: res.forecast?.p50_mw ?? deficit,
        p90: res.forecast?.p90_cal_mw ?? deficit,
        pv: reading._meta?.solar_mw ?? 0,
        wind: reading._meta?.wind_mw ?? 0,
        grid: reading.grid_supply_mw,
        deficit,
        kalmanDeficit: res.estimated_state?.deficit_mw ?? deficit,
        conf: res.sensor_confidence * 100,
      };

      if (advanceStep) {
        seriesRef.current = [...seriesRef.current.slice(-(MAX_SERIES - 1)), pt];
        setSeries([...seriesRef.current]);
      }

      const tsLabel = fmtTime(new Date().toISOString());
      if (res.sensor_confidence < 0.8) {
        setIncidents((prev) => [
          {
            id: Date.now(),
            ts: tsLabel,
            msg: `Low sensor confidence (${Math.round(res.sensor_confidence * 100)}%) — adaptive β=${res.decision?.beta_used?.toFixed(2)}, human review required`,
            tag: "ALERT",
            tone: "amber",
          },
          ...prev.slice(0, 14),
        ]);
      } else if (res.decision?.power_covered_mw > 0) {
        setIncidents((prev) => [
          {
            id: Date.now(),
            ts: tsLabel,
            msg: `Phase ${res.decision.phase}: ${fmtMW(res.decision.power_covered_mw)} MW covered in ${Math.round(res.latency_ms)} ms (Save ${fmtMoney(res.decision.savings_hr)}/hr)`,
            tag: "PLAN",
            tone: "mint",
          },
          ...prev.slice(0, 14),
        ]);
      } else {
        setIncidents((prev) => [
          {
            id: Date.now(),
            ts: tsLabel,
            msg: `LSTM 15m forecast P90=${fmtMW(res.forecast?.p90_cal_mw)} MW — plant nominal`,
            tag: "SYSTEM",
            tone: "cyan",
          },
          ...prev.slice(0, 14),
        ]);
      }
    } catch (e) {
      setIncidents((prev) => [
        { id: Date.now(), ts: fmtTime(new Date().toISOString()), msg: `Backend error: ${e.message}`, tag: "ALERT", tone: "amber" },
        ...prev.slice(0, 14),
      ]);
    }
    setTicks((t) => t + 1);
  }, [scenarioId, beta, elapsedMin, sensorFaults, automated, overrideDeficit]);

  useEffect(() => {
    poll(true);
    if (!automated) return undefined;
    const id = setInterval(() => poll(true), POLL_INTERVAL);
    return () => clearInterval(id);
  }, [poll, automated]);

  const switchScenario = (nextId) => {
    setScenarioId(nextId);
    setFacilityMenuOpen(false);
    setElapsedMin(nextId === "normal" ? 0.0 : 0.5);
    stepRef.current = WINDOW_SIZE;
    const seeded = seedInitialHistory(WINDOW_SIZE, nextId);
    historyRef.current = seeded;
    const pts = seeded.slice(-20).map((r) => ({
      t: fmtTime(r.timestamp).slice(0, 5),
      demand: r.load_mw,
      supply: r.res_output_mw + r.grid_supply_mw,
      p50: Math.max(0, r.load_mw - (r.res_output_mw + r.grid_supply_mw)),
      p90: Math.max(0, r.load_mw - (r.res_output_mw + r.grid_supply_mw)) * 1.03,
      pv: r._meta?.solar_mw ?? 0,
      wind: r._meta?.wind_mw ?? 0,
      grid: r.grid_supply_mw,
      deficit: Math.max(0, r.load_mw - r.res_output_mw - r.grid_supply_mw),
    }));
    seriesRef.current = pts;
    setSeries(pts);
  };

  // ── Derived Values (100% from real backend & SCADA state) ─────────────────
  const latest         = historyRef.current[historyRef.current.length - 1];
  const currentDemand  = latest?.load_mw ?? 0;
  const availSupply    = (latest?.res_output_mw ?? 0) + (latest?.grid_supply_mw ?? 0);
  const activeDeficit  = Math.max(0, currentDemand - availSupply);
  const forecastDef    = dispatch?.forecast?.p90_cal_mw ?? activeDeficit;
  const dec            = dispatch?.decision;
  const kState         = dispatch?.estimated_state;
  const conf           = dispatch?.sensor_confidence ?? 1.0;
  const confPct        = conf * 100;
  const needsHuman     = conf < 0.8 && humanAckId !== dispatch?.request_id;

  const hvacMw         = dec?.hvac_shed ? 20 : 0;
  const pumpMw         = dec?.pump_shed ? 30 : 0;
  const rollingMw      = dec?.rolling_full_shed ? 40 : (dec?.rolling_partial_mw ?? 0);
  const dieselMw       = dec?.diesel_mw ?? 0;
  const selectedPlanMw = hvacMw + pumpMw + rollingMw + dieselMw;

  // Real 3-channel SCADA health
  const channels = [
    { name: "Plant Load Channel",     ok: !sensorFaults.load,      raw: latest?.load_mw,        est: kState?.load_mw },
    { name: "Solar / Wind Channel",   ok: !sensorFaults.renewable, raw: latest?.res_output_mw,  est: kState?.renewable_mw },
    { name: "Grid Interconnect (350)", ok: !sensorFaults.grid,     raw: latest?.grid_supply_mw, est: kState?.grid_mw },
  ];
  const faultedCount   = channels.filter((c) => !c.ok).length;
  const healthyCount   = channels.length - faultedCount;

  const remainingSec   = Math.max(0, Math.round((3.0 - elapsedMin) * 60));
  const countdownStr   = `${String(Math.floor(remainingSec / 60)).padStart(2, "0")}:${String(remainingSec % 60).padStart(2, "0")}`;

  const avgDemand      = series.length ? series.reduce((a, b) => a + b.demand, 0) / series.length : currentDemand;
  const demandDeltaPct = avgDemand > 0 ? ((currentDemand - avgDemand) / avgDemand) * 100 : 0;
  const activeScenario = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
  const dropMarkerT    = series.length > 4 ? series[series.length - 4]?.t : undefined;
  const esgScore       = beta >= 2.5 ? "A+" : beta >= 1.5 ? "A" : beta >= 1.0 ? "A-" : "B+";
  const carbonLabel    = beta < 0.9 ? "COST PRIORITY" : beta > 1.8 ? "CARBON PRIORITY" : "BALANCED";
  const sparkData      = useMemo(() => series.slice(-10), [series]);

  return (
    <div className="flex h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-[#080f11] text-[#e6f0f2]">
      {/* ═══════════════════════════════════════════════════════════════════
          MOBILE NAVIGATION DRAWER (visible < lg)
      ═══════════════════════════════════════════════════════════════════ */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-[264px] max-w-[82vw] h-full flex-col justify-between border-r border-[#162529] bg-[#0a1214] safe-top safe-bottom overflow-y-auto">
            <div>
              <div className="flex items-center justify-between px-4 py-4 border-b border-[#162529]/60">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#2dd4a0] text-[#080f11]">
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <path d="M4 16l6-6 4 4 6-7" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M16 7h4v4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div>
                    <div className="text-[15px] font-bold tracking-[0.14em] text-[#e6f0f2] leading-tight">APEX</div>
                    <div className="text-[9px] font-medium tracking-[0.18em] text-[#4d666b]">ENERGY INTELLIGENCE</div>
                  </div>
                </div>
                <button
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-[#162529] bg-[#0d1719] text-[#8ba3a7] hover:text-[#e6f0f2]"
                >
                  ✕
                </button>
              </div>

              <div className="px-3 pt-4 pb-3 relative">
                <div className="micro-label px-1 mb-2">ACTIVE SCENARIO</div>
                <button
                  onClick={() => setFacilityMenuOpen((v) => !v)}
                  className="w-full apex-card px-3 py-2.5 flex items-center justify-between hover:border-[#2dd4a0]/40 transition-colors text-left"
                >
                  <div>
                    <div className="text-[13px] font-semibold text-[#e6f0f2]">Plant Alpha</div>
                    <div className="text-[11px] text-[#8ba3a7] mt-0.5 truncate">{activeScenario.label}</div>
                  </div>
                  <span className="text-[#4d666b] text-sm">›</span>
                </button>

                {facilityMenuOpen && (
                  <div className="mt-1.5 rounded-md border border-[#1e3338] bg-[#0d1719] p-1.5 shadow-2xl">
                    <div className="micro-label px-2 py-1">SCADA SCENARIO</div>
                    {SCENARIOS.map((sc) => (
                      <button
                        key={sc.id}
                        onClick={() => {
                          switchScenario(sc.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded text-xs transition-colors ${
                          sc.id === scenarioId ? "bg-[#2dd4a0]/15 text-[#2dd4a0]" : "text-[#8ba3a7] hover:bg-[#132529]"
                        }`}
                      >
                        <div className="font-medium">{sc.label}</div>
                        <div className="text-[10px] text-[#4d666b] truncate">{sc.desc}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2">
                <div className="micro-label px-4 mb-2">OPERATIONS</div>
                <nav className="flex flex-col gap-0.5">
                  {TABS.map((t) => {
                    const isActive = activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => {
                          setActiveTab(t.id);
                          setMobileNavOpen(false);
                        }}
                        className={`nav-item min-h-[42px] ${isActive ? "active" : ""}`}
                      >
                        <span className="flex items-center gap-2.5">
                          <NavIcon name={t.icon} className={`w-4 h-4 ${isActive ? "text-[#2dd4a0]" : "text-[#4d666b]"}`} />
                          <span>{t.label}</span>
                        </span>
                        {t.id === "sensors" && faultedCount > 0 && (
                          <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#ef4444]/20 px-1.5 text-[10px] font-semibold text-[#ef4444]">
                            {faultedCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>

            <div className="p-3 flex flex-col gap-2.5 border-t border-[#162529]/70">
              <div className="apex-card px-3 py-2.5">
                <div className="flex items-center gap-2 text-[11px] text-[#8ba3a7]">
                  <span className={`h-2 w-2 rounded-full ${health?.model_loaded ? "bg-[#2dd4a0]" : "bg-[#f5a623]"}`} />
                  <span>{health?.model_loaded ? "LSTM + MILP Online" : "Kalman Fallback"}</span>
                </div>
                <div className="font-mono-num text-[11px] font-semibold text-[#2dd4a0] mt-1 pl-4">
                  {health?.predict_calls ?? 0} predictions
                </div>
              </div>

              <button
                onClick={() => {
                  setActiveTab("settings");
                  setMobileNavOpen(false);
                }}
                className={`flex items-center gap-2.5 px-2.5 py-2.5 rounded text-[12px] transition-colors ${
                  activeTab === "settings" ? "bg-[#2dd4a0]/10 text-[#2dd4a0]" : "text-[#8ba3a7] hover:text-[#e6f0f2]"
                }`}
              >
                <NavIcon name="settings" className="w-4 h-4 text-[#4d666b]" />
                <span>System Settings</span>
              </button>

              <div className="flex items-center justify-between px-2 pt-1 border-t border-[#162529]/60">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#132529] text-[11px] font-semibold text-[#8ba3a7]">
                    OP
                  </div>
                  <div>
                    <div className="text-[12px] font-medium text-[#e6f0f2] leading-tight">Plant Operator</div>
                    <div className="text-[10px] text-[#4d666b]">Simulated SCADA</div>
                  </div>
                </div>
                <span className="h-2 w-2 rounded-full bg-[#2dd4a0]" />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          LEFT SIDEBAR (Desktop lg+)
      ═══════════════════════════════════════════════════════════════════ */}
      <aside className="hidden lg:flex w-[224px] shrink-0 flex-col justify-between border-r border-[#162529] bg-[#0a1214]">
        <div>
          <div className="flex items-center gap-3 px-4 py-4 border-b border-[#162529]/60">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#2dd4a0] text-[#080f11]">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path d="M4 16l6-6 4 4 6-7" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 7h4v4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-[0.14em] text-[#e6f0f2] leading-tight">APEX</div>
              <div className="text-[9px] font-medium tracking-[0.18em] text-[#4d666b]">ENERGY INTELLIGENCE</div>
            </div>
          </div>

          <div className="px-3 pt-4 pb-3 relative">
            <div className="micro-label px-1 mb-2">ACTIVE SCENARIO</div>
            <button
              onClick={() => setFacilityMenuOpen((v) => !v)}
              className="w-full apex-card px-3 py-2.5 flex items-center justify-between hover:border-[#2dd4a0]/40 transition-colors text-left"
            >
              <div>
                <div className="text-[13px] font-semibold text-[#e6f0f2]">Plant Alpha</div>
                <div className="text-[11px] text-[#8ba3a7] mt-0.5 truncate">{activeScenario.label}</div>
              </div>
              <span className="text-[#4d666b] text-sm">›</span>
            </button>

            {facilityMenuOpen && (
              <div className="absolute left-3 right-3 top-[92px] z-30 rounded-md border border-[#1e3338] bg-[#0d1719] p-1.5 shadow-2xl">
                <div className="micro-label px-2 py-1">SCADA SCENARIO</div>
                {SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => switchScenario(sc.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-colors ${
                      sc.id === scenarioId ? "bg-[#2dd4a0]/15 text-[#2dd4a0]" : "text-[#8ba3a7] hover:bg-[#132529]"
                    }`}
                  >
                    <div className="font-medium">{sc.label}</div>
                    <div className="text-[10px] text-[#4d666b] truncate">{sc.desc}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2">
            <div className="micro-label px-4 mb-2">OPERATIONS</div>
            <nav className="flex flex-col gap-0.5">
              {TABS.map((t) => {
                const isActive = activeTab === t.id;
                return (
                  <button key={t.id} onClick={() => setActiveTab(t.id)} className={`nav-item ${isActive ? "active" : ""}`}>
                    <span className="flex items-center gap-2.5">
                      <NavIcon name={t.icon} className={`w-4 h-4 ${isActive ? "text-[#2dd4a0]" : "text-[#4d666b]"}`} />
                      <span>{t.label}</span>
                    </span>
                    {t.id === "sensors" && faultedCount > 0 && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#ef4444]/20 px-1.5 text-[10px] font-semibold text-[#ef4444]">
                        {faultedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="p-3 flex flex-col gap-2.5 border-t border-[#162529]/70">
          <div className="apex-card px-3 py-2.5">
            <div className="flex items-center gap-2 text-[11px] text-[#8ba3a7]">
              <span className={`h-2 w-2 rounded-full ${health?.model_loaded ? "bg-[#2dd4a0]" : "bg-[#f5a623]"}`} />
              <span>{health?.model_loaded ? "LSTM + MILP Online" : "Kalman Fallback"}</span>
            </div>
            <div className="font-mono-num text-[11px] font-semibold text-[#2dd4a0] mt-1 pl-4">
              {health?.predict_calls ?? 0} predictions
            </div>
          </div>

          <button
            onClick={() => setActiveTab("settings")}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded text-[12px] transition-colors ${
              activeTab === "settings" ? "bg-[#2dd4a0]/10 text-[#2dd4a0]" : "text-[#8ba3a7] hover:text-[#e6f0f2]"
            }`}
          >
            <NavIcon name="settings" className="w-4 h-4 text-[#4d666b]" />
            <span>System Settings</span>
          </button>

          <div className="flex items-center justify-between px-2 pt-1 border-t border-[#162529]/60">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#132529] text-[11px] font-semibold text-[#8ba3a7]">
                OP
              </div>
              <div>
                <div className="text-[12px] font-medium text-[#e6f0f2] leading-tight">Plant Operator</div>
                <div className="text-[10px] text-[#4d666b]">Simulated SCADA</div>
              </div>
            </div>
            <span className="h-2 w-2 rounded-full bg-[#2dd4a0]" />
          </div>
        </div>
      </aside>

      {/* ═══════════════════════════════════════════════════════════════════
          MAIN WORKSPACE
      ═══════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b border-[#162529] bg-[#091113] px-3 sm:px-6 py-2.5 safe-top shrink-0 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#162529] bg-[#0d1719] text-[#e6f0f2] hover:border-[#2dd4a0]/50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" strokeLinecap="round" />
                <line x1="3" y1="12" x2="21" y2="12" strokeLinecap="round" />
                <line x1="3" y1="18" x2="21" y2="18" strokeLinecap="round" />
              </svg>
            </button>
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.12em] text-[#2dd4a0] shrink-0">
              <span className="h-2 w-2 rounded-full bg-[#2dd4a0] animate-pulse" />
              <span className="hidden xs:inline">LIVE OPERATIONS</span>
              <span className="xs:hidden">LIVE</span>
            </span>
            <span className="hidden sm:inline text-[12px] text-[#8ba3a7] truncate">Plant Alpha • 350 MW Grid Cap</span>
            <span className="sm:hidden text-[11px] text-[#8ba3a7] truncate">Plant Alpha</span>
          </div>

          <div className="flex items-center gap-3 sm:gap-6 shrink-0">
            <div className="hidden sm:block text-right">
              <div className="font-mono-num text-[12px] font-medium text-[#e6f0f2]">
                {Math.round(latest?.irradiance_wm2 ?? 0)} W/m²
              </div>
              <div className="text-[10px] text-[#4d666b] font-mono-num">
                Wind {fmtNum(latest?.wind_speed_ms ?? 0, 1)} m/s
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono-num text-[12px] sm:text-[13px] font-semibold text-[#e6f0f2]">
                {now.toLocaleTimeString("en-GB", { hour12: false })}
              </div>
              <div className="hidden sm:block text-[10px] text-[#4d666b] font-mono-num">
                {now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()} • LOCAL
              </div>
            </div>
            <button
              onClick={() => setActiveTab("history")}
              aria-label="Open incident history"
              className="relative flex h-9 w-9 items-center justify-center rounded-md border border-[#162529] bg-[#0d1719] text-[#8ba3a7] hover:text-[#e6f0f2]"
            >
              <NavIcon name="alert" className="w-4 h-4" />
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#ef4444] text-[9px] font-bold text-white">
                {Math.min(9, incidents.length)}
              </span>
            </button>
          </div>
        </header>

        {/* Sub-header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 py-2 sm:py-2.5 border-b border-[#162529]/50 bg-[#080f11] shrink-0">
          <span className="text-[11px] sm:text-[12px] text-[#8ba3a7] leading-snug">
            15-min ahead dip forecast + millisecond Cost/CO₂ MILP dispatch
          </span>
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {!automated && (
              <div className="flex items-center gap-2">
                <span className="micro-label">OVERRIDE (MW)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder="auto"
                  value={overrideDeficit}
                  onChange={(e) => setOverrideDeficit(e.target.value)}
                  className="w-20 rounded border border-[#1e3338] bg-[#0d1719] px-2 py-1.5 font-mono-num text-xs text-[#e6f0f2]"
                />
                <button
                  onClick={() => poll(false)}
                  className="rounded bg-[#2dd4a0] px-3 py-1.5 text-[11px] font-semibold text-[#080f11]"
                >
                  Solve
                </button>
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <span className="micro-label hidden sm:inline">APEX AUTONOMY</span>
              <span className={`text-[12px] font-semibold ${automated ? "text-[#2dd4a0]" : "text-[#f5a623]"}`}>
                {automated ? "Automated" : "Manual Override"}
              </span>
              <button
                onClick={() => setAutomated((v) => !v)}
                aria-label="Toggle APEX autonomy mode"
                className={`relative h-6 w-10 rounded-full transition-colors ${automated ? "bg-[#2dd4a0]/30 border border-[#2dd4a0]" : "bg-[#162529] border border-[#f5a623]"}`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full transition-transform ${
                    automated ? "translate-x-4 bg-[#2dd4a0]" : "translate-x-0.5 bg-[#f5a623]"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-3 sm:py-4 space-y-4">
          {activeTab === "control" && (
            <>
              {/* Human-in-the-Loop Escalation Banner when sensors fail */}
              {needsHuman && (
                <div className="rounded-lg border border-[#ef4444]/60 bg-[#ef4444]/10 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <NavIcon name="alert" className="w-5 h-5 text-[#ef4444] shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold tracking-wider text-[#ef4444] uppercase">
                        LOW SENSOR CONFIDENCE ({confPct.toFixed(0)}%) — ESCALATED TO HUMAN OPERATOR
                      </div>
                      <div className="text-[12px] text-[#e6f0f2]">
                        Kalman filter isolated faulted channel(s) and boosted adaptive β to {fmtNum(dec?.beta_used, 2)}. Review shedding plan before execution.
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setHumanAckId(dispatch?.request_id)}
                    className="rounded-md bg-[#ef4444] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#dc2626]"
                  >
                    Approve &amp; Acknowledge
                  </button>
                </div>
              )}

              {/* 1. ACTIVE POWER EVENT BANNER */}
              <div
                className={`rounded-lg border px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 ${
                  activeDeficit > 5
                    ? "border-[#f5a623]/45 bg-gradient-to-r from-[#f5a623]/10 via-[#0d1719] to-[#0d1719]"
                    : "border-[#2dd4a0]/35 bg-gradient-to-r from-[#2dd4a0]/10 via-[#0d1719] to-[#0d1719]"
                }`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                      activeDeficit > 5
                        ? "border-[#f5a623]/40 bg-[#f5a623]/15 text-[#f5a623]"
                        : "border-[#2dd4a0]/40 bg-[#2dd4a0]/15 text-[#2dd4a0]"
                    }`}
                  >
                    <NavIcon name="alert" className="w-5 h-5" />
                  </div>
                  <div>
                    <div className={`text-[10px] font-semibold tracking-[0.14em] uppercase ${activeDeficit > 5 ? "text-[#f5a623]" : "text-[#2dd4a0]"}`}>
                      {activeDeficit > 5 ? `ACTIVE POWER EVENT • PHASE ${dec?.phase ?? 1}` : "SYSTEM NOMINAL"}
                    </div>
                    <div className="text-[16px] font-semibold text-[#e6f0f2] mt-0.5">
                      {activeDeficit > 5
                        ? `${fmtMW(activeDeficit)} MW live shortfall • ${fmtMW(forecastDef)} MW 15m P90 forecast`
                        : `Supply & demand balanced • 15m P90 forecast ${fmtMW(forecastDef)} MW`}
                    </div>
                    <div className="text-[11px] text-[#8ba3a7]">
                      Renewable feed {fmtMW(latest?.res_output_mw)} MW • Grid import {fmtMW(latest?.grid_supply_mw)} / 350 MW cap
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 sm:gap-7">
                  <div>
                    <div className="micro-label">DIESEL RAMP WINDOW</div>
                    <div className="font-mono-num text-[20px] font-bold text-[#f5a623] leading-tight mt-0.5">
                      {countdownStr}
                    </div>
                    <div className="text-[10px] text-[#4d666b]">
                      {remainingSec > 0 ? "until 3-min diesel start" : `ramping (${elapsedMin.toFixed(1)}m)`}
                    </div>
                  </div>

                  <div>
                    <div className="micro-label">SAVINGS VS NAIVE DIESEL</div>
                    <div className="font-mono-num text-[20px] font-bold text-[#2dd4a0] leading-tight mt-0.5">
                      {fmtMoney(dec?.savings_hr ?? 0)}
                    </div>
                    <div className="text-[10px] text-[#4d666b]">
                      {fmtNum(dec?.savings_pct ?? 0, 1)}% saved / hr
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveTab("load")}
                    className="rounded-md border border-[#1e3338] bg-[#101e22] px-3.5 py-2 text-[12px] font-medium text-[#e6f0f2] hover:border-[#2dd4a0]/50 transition-colors"
                  >
                    15m Forecast ›
                  </button>
                </div>
              </div>

              {/* 2. 4 KPI CARDS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                <div className="apex-card border-l-2 border-l-[#38bdf8] p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="micro-label">CURRENT DEMAND</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded border border-[#38bdf8]/30 bg-[#38bdf8]/10 text-[#38bdf8]">
                      <NavIcon name="pulse" className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-mono-num text-[28px] font-bold text-[#e6f0f2] leading-none">{fmtMW(currentDemand)}</span>
                    <span className="text-[12px] text-[#8ba3a7]">MW</span>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-[#38bdf8]/15 px-1.5 py-0.5 font-mono-num text-[10px] text-[#38bdf8]">
                        {demandDeltaPct >= 0 ? "+" : ""}{demandDeltaPct.toFixed(1)}%
                      </span>
                      <span className="text-[#4d666b]">vs window avg</span>
                    </div>
                    <div className="h-7 w-16">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sparkData}>
                          <Line type="monotone" dataKey="demand" stroke="#38bdf8" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="apex-card border-l-2 border-l-[#f5a623] p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="micro-label">AVAILABLE SUPPLY</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded border border-[#f5a623]/30 bg-[#f5a623]/10 text-[#f5a623]">
                      <NavIcon name="bolt" className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-mono-num text-[28px] font-bold text-[#e6f0f2] leading-none">{fmtMW(availSupply)}</span>
                    <span className="text-[12px] text-[#8ba3a7]">MW</span>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-[#f5a623]/15 px-1.5 py-0.5 font-mono-num text-[10px] text-[#f5a623]">
                        {fmtMW(latest?.res_output_mw)} MW RES
                      </span>
                      <span className="text-[#4d666b]">+ grid</span>
                    </div>
                    <div className="h-7 w-16">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sparkData}>
                          <Line type="monotone" dataKey="supply" stroke="#f5a623" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="apex-card border-l-2 border-l-[#ef4444] p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="micro-label">15M P90 DEFICIT</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded border border-[#ef4444]/30 bg-[#ef4444]/10 text-[#ef4444]">
                      <NavIcon name="alert" className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-mono-num text-[28px] font-bold text-[#e6f0f2] leading-none">{fmtMW(forecastDef)}</span>
                    <span className="text-[12px] text-[#8ba3a7]">MW</span>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${forecastDef > 20 ? "bg-[#ef4444]/20 text-[#ef4444]" : "bg-[#2dd4a0]/15 text-[#2dd4a0]"}`}>
                        {forecastDef > 20 ? "CRITICAL" : "NOMINAL"}
                      </span>
                      <span className="text-[#4d666b]">P50 {fmtMW(dispatch?.forecast?.p50_mw)} MW</span>
                    </div>
                    <div className="h-7 w-16">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sparkData}>
                          <Line type="monotone" dataKey="p90" stroke="#ef4444" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                <div className="apex-card border-l-2 border-l-[#2dd4a0] p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="micro-label">SENSOR CONFIDENCE</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded border border-[#2dd4a0]/30 bg-[#2dd4a0]/10 text-[#2dd4a0]">
                      <NavIcon name="shield" className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-mono-num text-[28px] font-bold text-[#e6f0f2] leading-none">{confPct.toFixed(0)}</span>
                    <span className="text-[12px] text-[#8ba3a7]">%</span>
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-[#2dd4a0]/15 px-1.5 py-0.5 font-mono-num text-[10px] text-[#2dd4a0]">
                        {healthyCount} / {channels.length}
                      </span>
                      <span className="text-[#4d666b]">SCADA channels ok</span>
                    </div>
                    <div className="h-7 w-16">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={sparkData}>
                          <Line type="monotone" dataKey="supply" stroke="#2dd4a0" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. MAIN 2-COLUMN WORKSPACE */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-8 space-y-4">
                  {/* Live Balance: Supply vs. demand */}
                  <div className="apex-card p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="micro-label">LIVE BALANCE</div>
                        <h2 className="text-[16px] font-semibold text-[#e6f0f2] mt-0.5">Supply vs. demand</h2>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] text-[#8ba3a7]">
                        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#38bdf8]" /> Demand</span>
                        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#2dd4a0]" /> Supply</span>
                      </div>
                    </div>

                    <div className="h-[230px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={series} margin={{ top: 14, right: 12, left: -12, bottom: 0 }}>
                          <defs>
                            <linearGradient id="fillDemand" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.01} />
                            </linearGradient>
                            <linearGradient id="fillSupply" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#2dd4a0" stopOpacity={0.18} />
                              <stop offset="95%" stopColor="#2dd4a0" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#152428" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="t" tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
                          <Tooltip content={<ChartTooltip unit="MW" />} />
                          {dropMarkerT && activeDeficit > 10 && (
                            <ReferenceLine
                              x={dropMarkerT}
                              stroke="#f5a623"
                              strokeDasharray="4 4"
                              label={{ value: "GENERATION DROP", position: "top", fill: "#f5a623", fontSize: 9, fontFamily: "JetBrains Mono" }}
                            />
                          )}
                          <Area type="monotone" dataKey="demand" name="Demand" stroke="#38bdf8" strokeWidth={2} fill="url(#fillDemand)" dot={false} />
                          <Area type="monotone" dataKey="supply" name="Supply" stroke="#2dd4a0" strokeWidth={2} fill="url(#fillSupply)" dot={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Data Integrity: Real 3-channel Kalman + FaultDetector */}
                  <div className="apex-card p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="micro-label">DATA INTEGRITY (KALMAN + FAULT DETECTOR)</div>
                        <h2 className="text-[16px] font-semibold text-[#e6f0f2] mt-0.5">Sensor network health</h2>
                      </div>
                      <button onClick={() => setActiveTab("sensors")} className="text-[12px] text-[#8ba3a7] hover:text-[#2dd4a0]">
                        Inject fault / inspect ›
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-6 mb-4">
                      <SensorHealthDonut confPct={confPct} healthyCount={healthyCount} faultedCount={faultedCount} />

                      <div className="flex-1 w-full space-y-2.5">
                        {channels.map((ch) => (
                          <div key={ch.name} className="flex items-center justify-between text-[12px]">
                            <span className="flex items-center gap-2 text-[#8ba3a7]">
                              <span className={`h-2 w-2 rounded-full ${ch.ok ? "bg-[#2dd4a0]" : "bg-[#ef4444]"}`} />
                              {ch.name}
                            </span>
                            <span className="font-mono-num text-[#e6f0f2]">
                              {fmtMW(ch.raw)} MW → <span className="text-[#2dd4a0]">{fmtMW(ch.est)} MW</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="apex-card-inset px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <NavIcon name="pulse" className="w-4 h-4 text-[#2dd4a0] shrink-0" />
                        <div>
                          <div className="text-[12px] font-medium text-[#e6f0f2]">
                            {conf < 0.8 ? "Kalman R=1e6 isolation active — Escalated to human" : "Kalman filter nominal"}
                          </div>
                          <div className="text-[11px] text-[#4d666b]">
                            Estimated deficit {fmtMW(kState?.deficit_mw)} MW • Covariance trace {fmtNum(kState?.state_cov_trace, 2)}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-[#2dd4a0]">β_eff {fmtNum(dec?.beta_used ?? beta, 2)}</span>
                    </div>
                  </div>

                  {/* Impact Optimization: Cost & carbon balance */}
                  <div className="apex-card p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="micro-label">IMPACT OPTIMIZATION (OR-TOOLS MILP)</div>
                        <h2 className="text-[16px] font-semibold text-[#e6f0f2] mt-0.5">Cost &amp; carbon balance</h2>
                      </div>
                      <span className="font-mono-num text-[10px] tracking-widest text-[#4d666b]">
                        BASELINE {fmtMoney(dec?.baseline_cost_hr ?? 0)}/hr
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
                      <div>
                        <div className="text-[11px] text-[#8ba3a7]">Optimal dispatch cost</div>
                        <div className="font-mono-num text-[24px] font-bold text-[#e6f0f2] mt-0.5">
                          {fmtMoney(dec?.total_cost_hr ?? 0)}
                        </div>
                        <div className="text-[10px] text-[#2dd4a0]">Saves {fmtMoney(dec?.savings_hr ?? 0)}/hr ({fmtNum(dec?.savings_pct ?? 0, 1)}%)</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#8ba3a7]">CO₂ emissions</div>
                        <div className="font-mono-num text-[24px] font-bold text-[#2dd4a0] mt-0.5">
                          {fmtNum(dec?.co2_tonnes_hr ?? 0, 2)} <span className="text-[14px] font-normal">t/hr</span>
                        </div>
                        <div className="text-[10px] text-[#4d666b]">CO₂ penalty {fmtMoney(dec?.cost_breakdown?.co2_penalty ?? 0)}/hr</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#8ba3a7]">Fuel + Shedding</div>
                        <div className="font-mono-num text-[24px] font-bold text-[#f5a623] mt-0.5">
                          {fmtMoney((dec?.cost_breakdown?.diesel_fuel ?? 0) + (dec?.cost_breakdown?.hvac ?? 0) + (dec?.cost_breakdown?.pump ?? 0) + (dec?.cost_breakdown?.rolling ?? 0))}
                        </div>
                        <div className="text-[10px] text-[#4d666b]">Risk buffer {fmtMoney(dec?.cost_breakdown?.risk_buffer ?? 0)}</div>
                      </div>
                    </div>

                    {/* Carbon Dial Slider */}
                    <div className="mb-4">
                      <div className="flex items-center justify-between text-[11px] mb-2">
                        <span className="text-[#8ba3a7]">Cost priority (0.5)</span>
                        <span className="font-mono-num text-[10px] font-semibold tracking-wider text-[#e6f0f2]">
                          CARBON DIAL: {carbonLabel} (β = {beta.toFixed(1)})
                        </span>
                        <span className="text-[#8ba3a7]">Carbon priority (5.0)</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={5.0}
                        step={0.1}
                        value={beta}
                        onChange={(e) => setBeta(parseFloat(e.target.value))}
                        className="carbon-slider"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-3 mb-4">
                      <div className="apex-card-inset py-3 px-3 text-center">
                        <div className="text-[10px] text-[#4d666b]">Diesel dispatched</div>
                        <div className="font-mono-num text-[14px] font-semibold text-[#e6f0f2] mt-0.5">{fmtMW(dieselMw)} MW</div>
                      </div>
                      <div className="apex-card-inset py-3 px-3 text-center">
                        <div className="text-[10px] text-[#4d666b]">API + MILP latency</div>
                        <div className="font-mono-num text-[14px] font-semibold text-[#e6f0f2] mt-0.5">
                          {dispatch?.latency_ms ? `${Math.round(dispatch.latency_ms)} ms` : "—"}
                        </div>
                      </div>
                      <div className="apex-card-inset py-3 px-3 text-center">
                        <div className="text-[10px] text-[#4d666b]">ESG rating</div>
                        <div className="font-mono-num text-[14px] font-semibold text-[#2dd4a0] mt-0.5">{esgScore}</div>
                      </div>
                    </div>

                    <button
                      onClick={() => setActiveTab("esg")}
                      className="w-full rounded-md border border-[#1e3338] bg-[#0a1315] py-2.5 text-[12px] font-medium text-[#e6f0f2] hover:border-[#2dd4a0]/50 transition-colors"
                    >
                      Explore Cost vs CO₂ Pareto Frontier ›
                    </button>
                  </div>
                </div>

                {/* RIGHT 4 COLUMNS: AUTONOMOUS RESPONSE */}
                <div className="lg:col-span-4 apex-card p-5 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="micro-label">AUTONOMOUS RESPONSE</div>
                        <h2 className="text-[16px] font-semibold text-[#e6f0f2] mt-0.5">Optimal dispatch mix</h2>
                      </div>
                      <span className="rounded border border-[#2dd4a0]/35 bg-[#2dd4a0]/10 px-2.5 py-1 font-mono-num text-[10px] font-semibold tracking-wider text-[#2dd4a0]">
                        {dec?.solver_status ?? "READY"}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-[#162529]">
                      <SelectedPlanRing selectedMw={selectedPlanMw} targetMw={forecastDef} />
                      <div className="w-full flex-1 space-y-2 text-[12px]">
                        <div className="flex justify-between">
                          <span className="text-[#8ba3a7]">15m P90 target</span>
                          <span className="font-mono-num font-semibold text-[#e6f0f2]">{fmtMW(forecastDef)} MW</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8ba3a7]">Rolling mill impact</span>
                          <span className={`font-semibold ${rollingMw > 0 ? "text-[#f5a623]" : "text-[#2dd4a0]"}`}>
                            {rollingMw > 0 ? `${fmtMW(rollingMw)} MW cut` : "Protected"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8ba3a7]">Solver time</span>
                          <span className="font-mono-num font-semibold text-[#e6f0f2]">{fmtNum(dec?.solve_time_ms, 1)} ms</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2.5">
                      {[
                        { name: "HVAC - Zone B",      tag: "20 MW block ($3k/hr)",  mw: hvacMw,    active: !!dec?.hvac_shed },
                        { name: "Cooling Pump P-04",  tag: "30 MW block ($5k/hr)",  mw: pumpMw,    active: !!dec?.pump_shed },
                        { name: "Rolling Mill",       tag: "40 MW max ($375/MW)",   mw: rollingMw, active: rollingMw > 0 },
                        { name: "Diesel Backup",      tag: `Ramp ${elapsedMin.toFixed(1)}m / 3m`, mw: dieselMw, active: dieselMw > 0 },
                      ].map((item) => (
                        <div
                          key={item.name}
                          className={`flex items-center justify-between rounded-md border px-3 py-2.5 ${
                            item.active ? "border-[#2dd4a0]/35 bg-[#0a1618]" : "border-[#162529] bg-[#091113]"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold ${
                                item.active ? "bg-[#2dd4a0] text-[#080f11]" : "border border-[#274046] text-transparent"
                              }`}
                            >
                              ✓
                            </span>
                            <div>
                              <div className="text-[12px] font-medium text-[#e6f0f2]">{item.name}</div>
                              <div className="text-[10px] text-[#4d666b]">{item.tag}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={`text-[10px] font-mono-num ${item.active ? "text-[#2dd4a0]" : "text-[#4d666b]"}`}>
                              ● {item.active ? "ACTIVE" : "STANDBY"}
                            </span>
                            <span className="font-mono-num text-[12px] font-semibold text-[#e6f0f2] w-14 text-right">
                              {fmtMW(item.mw)} MW
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={() => {
                        setHumanAckId(dispatch?.request_id || Date.now());
                        setIncidents((prev) => [
                          {
                            id: Date.now(),
                            ts: fmtTime(new Date().toISOString()),
                            msg: `Operator executed ${fmtMW(selectedPlanMw)} MW MILP dispatch plan (Phase ${dec?.phase ?? 1})`,
                            tag: "PLAN",
                            tone: "mint",
                          },
                          ...prev.slice(0, 14),
                        ]);
                        poll(false);
                      }}
                      className="w-full rounded-md bg-[#2dd4a0] hover:bg-[#24be8e] py-3 text-[13px] font-semibold text-[#080f11] flex items-center justify-center gap-2 transition-colors shadow-lg shadow-[#2dd4a0]/15"
                    >
                      <NavIcon name="bolt" className="w-4 h-4" />
                      Execute {Math.round(selectedPlanMw)} MW plan
                    </button>
                    <div className="mt-2.5 text-center text-[10px] text-[#4d666b]">
                      {conf < 0.8
                        ? "⚠ Low confidence — Human review required"
                        : "Simulated SCADA • Live plant validation pending"}
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. EVENT TIMELINE */}
              <div className="apex-card p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <div className="micro-label">EVENT TIMELINE</div>
                    <h2 className="text-[16px] font-semibold text-[#e6f0f2] mt-0.5">Live dispatch &amp; sensor log</h2>
                  </div>
                  <button onClick={() => setActiveTab("history")} className="text-[12px] text-[#8ba3a7] hover:text-[#2dd4a0]">
                    Open audit trail ›
                  </button>
                </div>

                <div className="divide-y divide-[#162529]">
                  {incidents.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 py-2.5 text-[12px]">
                      <div className="flex items-start sm:items-center gap-2.5 sm:gap-4 min-w-0">
                        <span className="font-mono-num text-[#4d666b] shrink-0">{ev.ts}</span>
                        <span className={`mt-1.5 sm:mt-0 h-2 w-2 shrink-0 rounded-full ${ev.tone === "amber" ? "bg-[#f5a623]" : ev.tone === "cyan" ? "bg-[#38bdf8]" : "bg-[#2dd4a0]"}`} />
                        <span className="text-[#e6f0f2] break-words">{ev.msg}</span>
                      </div>
                      <span
                        className={`self-start sm:self-auto shrink-0 rounded px-2 py-0.5 font-mono-num text-[10px] font-semibold tracking-wider ${
                          ev.tone === "amber"
                            ? "bg-[#f5a623]/15 text-[#f5a623] border border-[#f5a623]/30"
                            : ev.tone === "cyan"
                            ? "bg-[#38bdf8]/15 text-[#38bdf8] border border-[#38bdf8]/30"
                            : "bg-[#2dd4a0]/15 text-[#2dd4a0] border border-[#2dd4a0]/30"
                        }`}
                      >
                        {ev.tag}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              TAB: LOAD INTELLIGENCE (15m LSTM Forecast + Generation Mix)
          ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "load" && (
            <div className="space-y-4">
              <div className="apex-card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="micro-label">15-MINUTE AHEAD LSTM FORECAST</div>
                    <h2 className="text-[16px] font-semibold text-[#e6f0f2]">Predicted P50 vs Calibrated P90 Deficit</h2>
                  </div>
                  <span className="font-mono-num text-xs text-[#2dd4a0]">
                    Source: {dispatch?.forecast?.source?.toUpperCase() ?? "LSTM"} ({dispatch?.forecast?.seq_len ?? 16} steps)
                  </span>
                </div>
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series}>
                      <CartesianGrid stroke="#152428" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="t" tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip unit="MW" />} />
                      <Area type="monotone" dataKey="p90" name="P90 Calibrated" stroke="#f5a623" fill="#f5a623" fillOpacity={0.14} strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="p50" name="P50 Median" stroke="#38bdf8" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="deficit" name="Actual Deficit" stroke="#2dd4a0" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="apex-card p-5">
                <div className="micro-label">PLANT GENERATION MIX</div>
                <h2 className="text-[16px] font-semibold text-[#e6f0f2] mb-4">Solar PV, Wind &amp; Capped Grid Import (350 MW)</h2>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={series.slice(-20)}>
                      <CartesianGrid stroke="#152428" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="t" tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip unit="MW" />} />
                      <Bar dataKey="pv" name="Solar PV" stackId="s" fill="#f5a623" />
                      <Bar dataKey="wind" name="Wind" stackId="s" fill="#38bdf8" />
                      <Bar dataKey="grid" name="Grid Supply" stackId="s" fill="#2dd4a0" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              TAB: SENSOR NETWORK (Kalman + Fault Injection)
          ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "sensors" && (
            <div className="space-y-4">
              <div className="apex-card p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="micro-label">SENSOR FAULT INJECTION</div>
                  <h2 className="text-[16px] font-semibold text-[#e6f0f2]">Test Kalman Failover &amp; Human Escalation</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: "load", label: "Load Sensor" },
                    { key: "renewable", label: "Renewable Sensor" },
                    { key: "grid", label: "Grid Sensor" },
                  ].map((ch) => (
                    <button
                      key={ch.key}
                      onClick={() => setSensorFaults((p) => ({ ...p, [ch.key]: !p[ch.key] }))}
                      className={`px-3 py-2.5 rounded-md text-xs font-medium border transition-colors ${
                        sensorFaults[ch.key]
                          ? "border-[#ef4444] bg-[#ef4444]/15 text-[#ef4444]"
                          : "border-[#1e3338] bg-[#0a1315] text-[#8ba3a7] hover:text-[#e6f0f2]"
                      }`}
                    >
                      {sensorFaults[ch.key] ? "✕ FAULTED: " : "● HEALTHY: "}{ch.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                {[
                  { label: "Kalman Load", val: `${fmtMW(kState?.load_mw)} MW` },
                  { label: "Kalman Renewable", val: `${fmtMW(kState?.renewable_mw)} MW` },
                  { label: "Kalman Deficit", val: `${fmtMW(kState?.deficit_mw)} MW` },
                  { label: "Covariance Trace", val: fmtNum(kState?.state_cov_trace, 2) },
                ].map((k) => (
                  <div key={k.label} className="apex-card p-4">
                    <div className="micro-label">{k.label}</div>
                    <div className="font-mono-num text-[22px] font-bold text-[#2dd4a0] mt-1">{k.val}</div>
                  </div>
                ))}
              </div>

              <div className="apex-card p-5">
                <div className="micro-label">KALMAN STATE ESTIMATION</div>
                <h2 className="text-[16px] font-semibold text-[#e6f0f2] mb-4">Raw vs Kalman-Filtered Deficit</h2>
                <div className="h-[230px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={series}>
                      <CartesianGrid stroke="#152428" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="t" tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip unit="MW" />} />
                      <Line type="monotone" dataKey="deficit" name="Raw Deficit" stroke="#f5a623" strokeWidth={1.5} dot={false} />
                      <Line type="monotone" dataKey="kalmanDeficit" name="Kalman Deficit" stroke="#2dd4a0" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              TAB: ESG ANALYTICS (Pareto Frontier)
          ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "esg" && (
            <div className="space-y-4">
              <div className="apex-card p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="flex justify-between text-xs mb-2">
                    <span className="micro-label">SIMULATED SHORTFALL</span>
                    <span className="font-mono-num text-[#2dd4a0]">{paretoDeficit} MW</span>
                  </div>
                  <input type="range" min={10} max={180} step={5} value={paretoDeficit} onChange={(e) => setParetoDeficit(Number(e.target.value))} className="carbon-slider" />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-2">
                    <span className="micro-label">ELAPSED RAMP TIME</span>
                    <span className="font-mono-num text-[#f5a623]">{paretoElapsed} min</span>
                  </div>
                  <input type="range" min={0} max={10} step={1} value={paretoElapsed} onChange={(e) => setParetoElapsed(Number(e.target.value))} className="carbon-slider" />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="apex-card p-5">
                  <div className="micro-label">PARETO FRONTIER</div>
                  <h2 className="text-[16px] font-semibold text-[#e6f0f2] mb-4">Total Cost ($/hr) vs CO₂ (t/hr) across β</h2>
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart>
                        <CartesianGrid stroke="#152428" strokeDasharray="3 3" />
                        <XAxis dataKey="co2_tonnes_hr" name="CO₂" unit=" t" tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                        <YAxis dataKey="total_cost_hr" name="Cost" unit=" $" tick={{ fill: "#4d666b", fontSize: 10, fontFamily: "JetBrains Mono" }} />
                        <Tooltip content={<ChartTooltip unit="" />} />
                        <Scatter data={paretoData} fill="#2dd4a0">
                          {paretoData.map((_, i) => (
                            <Cell key={i} fill={i === 0 ? "#f5a623" : "#2dd4a0"} />
                          ))}
                        </Scatter>
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="apex-card p-5">
                  <div className="micro-label">SELECT β WEIGHT</div>
                  <h2 className="text-[16px] font-semibold text-[#e6f0f2] mb-4">Click any row to apply to live dispatch</h2>
                  <div className="overflow-x-auto -mx-1 px-1">
                    <table className="w-full min-w-[360px] text-left text-xs font-mono-num">
                      <thead>
                        <tr className="border-b border-[#162529] text-[#4d666b]">
                          <th className="py-2">β</th>
                          <th>COST/HR</th>
                          <th>CO₂ t/HR</th>
                          <th>DIESEL MW</th>
                          <th>SAVINGS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#162529]">
                        {paretoData.map((row) => (
                          <tr key={row.beta} onClick={() => setBeta(row.beta)} className="cursor-pointer hover:bg-[#2dd4a0]/10">
                            <td className="py-2.5 text-[#2dd4a0] font-semibold">{row.beta}</td>
                            <td>{fmtMoney(row.total_cost_hr)}</td>
                            <td>{fmtNum(row.co2_tonnes_hr, 2)}</td>
                            <td>{fmtMW(row.diesel_mw)}</td>
                            <td className="text-[#2dd4a0]">{fmtNum(row.savings_pct, 1)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              TAB: INCIDENT HISTORY & CALIBRATION
          ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "history" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="apex-card p-5">
                <div className="micro-label">AUDIT TRAIL</div>
                <h2 className="text-[16px] font-semibold text-[#e6f0f2] mb-4">Recent MILP Decisions</h2>
                <div className="max-h-[340px] overflow-auto">
                  <table className="w-full min-w-[380px] text-left text-xs font-mono-num">
                    <thead>
                      <tr className="border-b border-[#162529] text-[#4d666b]">
                        <th className="py-2">TIME</th>
                        <th>P90 MW</th>
                        <th>DIESEL</th>
                        <th>COST/HR</th>
                        <th>STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#162529]">
                      {auditLog.slice().reverse().map((r, i) => (
                        <tr key={r.event_id || i}>
                          <td className="py-2 text-[#4d666b]">{fmtTime(r.timestamp_utc)}</td>
                          <td>{fmtMW(r.forecast?.p90_cal_mw)}</td>
                          <td>{fmtMW(r.decision?.diesel_mw)}</td>
                          <td>{fmtMoney(r.decision?.total_cost_hr)}</td>
                          <td className="text-[#2dd4a0]">{r.decision?.solver_status ?? r.event_type}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="apex-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="micro-label">P90 CALIBRATION FEEDBACK</div>
                    <h2 className="text-[16px] font-semibold text-[#e6f0f2]">Record Observed Deficit</h2>
                  </div>
                  <span className="font-mono-num text-[11px] text-[#8ba3a7]">
                    Buffer: {statusInfo?.calibration_samples ?? 0} / 20 ({health?.calibration_active ? "ACTIVE" : "+3% margin"})
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="micro-label mb-1">Observed Deficit (MW)</div>
                    <input
                      type="number"
                      value={feedbackDeficit}
                      onChange={(e) => setFeedbackDeficit(Number(e.target.value))}
                      className="w-full rounded border border-[#1e3338] bg-[#091113] px-3 py-2 font-mono-num text-sm text-[#e6f0f2]"
                    />
                  </div>
                  <div>
                    <div className="micro-label mb-1">Predicted P90 (MW)</div>
                    <input
                      type="text"
                      readOnly
                      value={fmtMW(dispatch?.forecast?.p90_mw)}
                      className="w-full rounded border border-[#162529] bg-[#091113] px-3 py-2 font-mono-num text-sm text-[#4d666b]"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={feedbackContext}
                  onChange={(e) => setFeedbackContext(e.target.value)}
                  placeholder="Operator context note..."
                  className="w-full rounded border border-[#1e3338] bg-[#091113] px-3 py-2 text-xs text-[#e6f0f2]"
                />
                <button
                  onClick={async () => {
                    try {
                      const r = await apexApi.postFeedback({
                        actual_deficit_mw: Number(feedbackDeficit),
                        pred_p90_mw: Number(dispatch?.forecast?.p90_mw ?? feedbackDeficit),
                        context: feedbackContext || "operator_calibration",
                      });
                      setFeedbackMsg(`Recorded (residual=${r.residual} MW, buffer=${r.buffer_size})`);
                    } catch (e) {
                      setFeedbackMsg(`Error: ${e.message}`);
                    }
                  }}
                  className="w-full rounded-md bg-[#2dd4a0] py-2.5 text-xs font-semibold text-[#080f11]"
                >
                  Submit Calibration Feedback
                </button>
                {feedbackMsg && <div className="text-xs font-mono-num text-[#2dd4a0]">{feedbackMsg}</div>}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════
              TAB: SYSTEM SETTINGS (Ramp Timer & Scenario Control)
          ═══════════════════════════════════════════════════════════════ */}
          {activeTab === "settings" && (
            <div className="space-y-4">
              <div className="apex-card p-5 space-y-4">
                <div>
                  <div className="micro-label">SIMULATION &amp; PLANT CONTROLS</div>
                  <h2 className="text-[16px] font-semibold text-[#e6f0f2]">Diesel Ramp Window &amp; Scenario Profile</h2>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-2">
                    <span className="text-[#8ba3a7]">Elapsed Incident Time (Diesel starts ramping at 3.0 min)</span>
                    <span className="font-mono-num text-[#f5a623]">{elapsedMin.toFixed(1)} min</span>
                  </div>
                  <input type="range" min={0} max={6} step={0.5} value={elapsedMin} onChange={(e) => setElapsedMin(parseFloat(e.target.value))} className="carbon-slider" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      onClick={() => switchScenario(sc.id)}
                      className={`rounded-md border p-3 text-left transition-colors ${
                        sc.id === scenarioId ? "border-[#2dd4a0] bg-[#2dd4a0]/10" : "border-[#162529] bg-[#091113]"
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#e6f0f2]">{sc.label}</div>
                      <div className="text-[11px] text-[#8ba3a7] mt-0.5">{sc.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="apex-card p-5 space-y-3">
                <div>
                  <div className="micro-label">BACKEND API ENDPOINT (MOBILE / LAN)</div>
                  <h2 className="text-[16px] font-semibold text-[#e6f0f2]">FastAPI Server Connection</h2>
                  <p className="text-[11px] text-[#8ba3a7] mt-1">
                    Android Emulator uses <span className="font-mono-num text-[#2dd4a0]">http://10.0.2.2:8000</span>. Physical Android devices on Wi-Fi should use your PC LAN IP (e.g., <span className="font-mono-num text-[#e6f0f2]">http://192.168.1.10:8000</span>) or hosted HTTPS URL.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={apiBaseInput}
                    onChange={(e) => setApiBaseInput(e.target.value)}
                    placeholder="http://10.0.2.2:8000 or /api"
                    className="flex-1 rounded border border-[#1e3338] bg-[#091113] px-3 py-2 font-mono-num text-xs text-[#e6f0f2]"
                  />
                  <button
                    onClick={() => {
                      setApiBase(apiBaseInput);
                      setApiSavedMsg(`Saved: ${getApiBase()}`);
                      poll(false);
                    }}
                    className="rounded-md bg-[#2dd4a0] px-4 py-2 text-xs font-semibold text-[#080f11]"
                  >
                    Save &amp; Reconnect
                  </button>
                  <button
                    onClick={() => {
                      setApiBase("");
                      const def = getApiBase();
                      setApiBaseInput(def);
                      setApiSavedMsg(`Reset to default: ${def}`);
                      poll(false);
                    }}
                    className="rounded-md border border-[#1e3338] bg-[#091113] px-3 py-2 text-xs text-[#8ba3a7] hover:text-[#e6f0f2]"
                  >
                    Reset
                  </button>
                </div>
                {apiSavedMsg && <div className="text-xs font-mono-num text-[#2dd4a0]">{apiSavedMsg}</div>}
              </div>
            </div>
          )}
        </main>

        {/* Bottom Status Footer (Desktop / Tablet) */}
        <footer className="hidden sm:flex items-center justify-between border-t border-[#162529] bg-[#091113] px-6 py-2 text-[10px] font-mono-num text-[#4d666b] shrink-0">
          <span>APEX Decision Engine • Simulated SCADA (live plant data not yet commissioned)</span>
          <span>
            Last model sync {now.toLocaleTimeString("en-GB", { hour12: false })} • Latency {dispatch?.latency_ms ? `${Math.round(dispatch.latency_ms)} ms` : "—"}
          </span>
        </footer>

        {/* Mobile Bottom Navigation Bar (< lg) */}
        <nav className="lg:hidden flex items-center justify-around border-t border-[#162529] bg-[#0a1214] px-1 pt-1.5 pb-1.5 safe-bottom shrink-0">
          {TABS.map((t) => {
            const isActive = activeTab === t.id;
            const shortLabel = t.id === "control" ? "Control" : t.id === "load" ? "Load" : t.id === "sensors" ? "Sensors" : t.id === "esg" ? "ESG" : "History";
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1 rounded-md transition-colors ${
                  isActive ? "text-[#2dd4a0]" : "text-[#8ba3a7]"
                }`}
              >
                <NavIcon name={t.icon} className="w-4 h-4" />
                <span className="text-[10px] font-medium leading-tight">{shortLabel}</span>
                {t.id === "sensors" && faultedCount > 0 && (
                  <span className="absolute top-0.5 right-3 h-2 w-2 rounded-full bg-[#ef4444]" />
                )}
              </button>
            );
          })}
          <button
            onClick={() => setActiveTab("settings")}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 rounded-md transition-colors ${
              activeTab === "settings" ? "text-[#2dd4a0]" : "text-[#8ba3a7]"
            }`}
          >
            <NavIcon name="settings" className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-tight">Settings</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
