import React from "react";

export function PowerSchematic({ estimatedState, decision, plantConfig }) {
  const loadMw = estimatedState?.load_mw ?? 0;
  const resMw = estimatedState?.renewable_mw ?? 0;
  const gridMw = estimatedState?.grid_mw ?? 0;
  const dieselMw = decision?.diesel_mw ?? 0;

  const hvacMax = plantConfig?.hvac_max_mw ?? 20;
  const pumpMax = plantConfig?.pump_max_mw ?? 30;
  const rollingMax = plantConfig?.rolling_max_mw ?? 40;
  const dieselMax = plantConfig?.diesel_max_mw ?? 90;

  const hvacShedMw = decision?.hvac_shed ? hvacMax : 0;
  const pumpShedMw = decision?.pump_shed ? pumpMax : 0;
  const rollingShedMw = decision?.rolling_full_shed
    ? rollingMax
    : decision?.rolling_partial_mw ?? 0;

  const totalShedMw = hvacShedMw + pumpShedMw + rollingShedMw;
  const criticalProtectedMw = Math.max(0, loadMw - totalShedMw);

  const tiers = [
    {
      name: "TIER 1 · HVAC CHILLERS",
      mw: hvacShedMw,
      max: hvacMax,
      active: Boolean(decision?.hvac_shed),
      cost: "$3,000/hr",
      tag: decision?.hvac_shed ? "SHED ACTIVE" : "ONLINE",
      tone: decision?.hvac_shed ? "bg-amber-500" : "bg-emerald-500/40",
      textTone: decision?.hvac_shed ? "text-amber-400" : "text-emerald-400",
    },
    {
      name: "TIER 2 · COOLANT PUMPS",
      mw: pumpShedMw,
      max: pumpMax,
      active: Boolean(decision?.pump_shed),
      cost: "$5,000/hr",
      tag: decision?.pump_shed ? "SHED ACTIVE" : "ONLINE",
      tone: decision?.pump_shed ? "bg-amber-500" : "bg-emerald-500/40",
      textTone: decision?.pump_shed ? "text-amber-400" : "text-emerald-400",
    },
    {
      name: "TIER 3 · ROLLING MILL",
      mw: rollingShedMw,
      max: rollingMax,
      active: rollingShedMw > 0,
      cost: "$375/MW·hr",
      tag: decision?.rolling_full_shed
        ? "FULL SHED"
        : rollingShedMw > 0
        ? "CURTAILED"
        : "ONLINE",
      tone: rollingShedMw > 0 ? "bg-rose-500" : "bg-emerald-500/40",
      textTone: rollingShedMw > 0 ? "text-rose-400" : "text-emerald-400",
    },
    {
      name: "AUX · DIESEL GENSET",
      mw: dieselMw,
      max: dieselMax,
      active: dieselMw > 0,
      cost: "$150/MWh + CO₂",
      tag: dieselMw > 0 ? "GENERATING" : "STANDBY",
      tone: dieselMw > 0 ? "bg-sky-400" : "bg-slate-700",
      textTone: dieselMw > 0 ? "text-sky-400" : "text-slate-400",
    },
  ];

  return (
    <div className="flex flex-col gap-3 h-full justify-between">
      {/* Busbar flow summary */}
      <div className="lab-well rounded p-2.5 grid grid-cols-3 gap-2 items-center">
        <div className="flex flex-col gap-1 border-r border-slate-800 pr-2">
          <span className="text-[9px] uppercase tracking-wider text-slate-500">
            SUPPLY BUS INFEED
          </span>
          <div className="flex justify-between font-mono-tabular text-[11px]">
            <span className="text-emerald-400">RES</span>
            <span className="text-slate-200">{resMw.toFixed(1)} MW</span>
          </div>
          <div className="flex justify-between font-mono-tabular text-[11px]">
            <span className="text-amber-400">GRID</span>
            <span className="text-slate-200">{gridMw.toFixed(1)} MW</span>
          </div>
          <div className="flex justify-between font-mono-tabular text-[11px]">
            <span className="text-sky-400">DIESEL</span>
            <span className="text-slate-200">{dieselMw.toFixed(1)} MW</span>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center px-2 border-r border-slate-800">
          <span className="text-[9px] uppercase tracking-wider text-slate-500 mb-0.5">
            MAIN PLANT BUS
          </span>
          <span className="font-mono-tabular text-base font-bold text-sky-400">
            {loadMw.toFixed(1)} MW
          </span>
          <span className="font-mono-tabular text-[10px] text-slate-400">
            COVERED: {(decision?.power_covered_mw ?? 0).toFixed(1)} MW
          </span>
        </div>

        <div className="flex flex-col gap-1 pl-2">
          <span className="text-[9px] uppercase tracking-wider text-slate-500">
            LOAD PROTECTION
          </span>
          <div className="flex justify-between font-mono-tabular text-[11px]">
            <span className="text-emerald-400">PROTECTED</span>
            <span className="text-slate-200">{criticalProtectedMw.toFixed(1)} MW</span>
          </div>
          <div className="flex justify-between font-mono-tabular text-[11px]">
            <span className="text-rose-400">SHED TOTAL</span>
            <span className="text-slate-200">{totalShedMw.toFixed(1)} MW</span>
          </div>
          <div className="flex justify-between font-mono-tabular text-[11px]">
            <span className="text-indigo-400">PHASE</span>
            <span className="text-slate-200">{decision?.phase ?? "—"}</span>
          </div>
        </div>
      </div>

      {/* Tiered allocation bars */}
      <div className="flex flex-col gap-2">
        {tiers.map((t) => {
          const pct = t.max > 0 ? Math.min(100, (t.mw / t.max) * 100) : 0;
          return (
            <div key={t.name} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[10px] font-mono-tabular">
                <span className="text-slate-300 font-medium">{t.name}</span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">{t.cost}</span>
                  <span className={`font-semibold ${t.textTone}`}>{t.tag}</span>
                  <span className="text-slate-200 w-24 text-right">
                    {t.mw.toFixed(1)} / {t.max.toFixed(0)} MW
                  </span>
                </div>
              </div>
              <div className="h-1.5 w-full bg-slate-800/90 rounded-sm overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${t.tone}`}
                  style={{ width: `${t.active ? Math.max(4, pct) : 0}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

