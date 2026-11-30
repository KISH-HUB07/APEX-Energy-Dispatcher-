export const SCENARIOS = [
  {
    id: "normal",
    label: "NOMINAL BASELINE",
    code: "SC-01",
    desc: "Steady industrial load with diurnal solar & wind profile",
    loadFactor: 1.0,
    resFactor: 1.0,
    noise: 0.03,
  },
  {
    id: "res_drop",
    label: "CLOUD / RES DROP",
    code: "SC-02",
    desc: "Rapid cloud transient & wind lull reducing renewable feed",
    loadFactor: 1.02,
    resFactor: 0.34,
    noise: 0.06,
  },
  {
    id: "demand_spike",
    label: "PEAK LOAD SURGE",
    code: "SC-03",
    desc: "Heavy rolling-mill startup driving load past grid cap",
    loadFactor: 1.24,
    resFactor: 0.85,
    noise: 0.05,
  },
  {
    id: "storm",
    label: "SEVERE WEATHER",
    code: "SC-04",
    desc: "Combined renewable collapse + high plant auxiliary demand",
    loadFactor: 1.12,
    resFactor: 0.22,
    noise: 0.08,
  },
];

const GRID_CAP_MW = 350;

export function generateScadaReading({
  stepIndex,
  timestampDate,
  scenarioId = "normal",
  sensorFaults = { load: false, renewable: false, grid: false },
}) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
  const hourUtc = (timestampDate.getUTCHours() + timestampDate.getUTCMinutes() / 60) % 24;

  // Diurnal industrial load curve (~390 - 495 MW nominal)
  const diurnalLoad = 445 + 36 * Math.sin((2 * Math.PI * (hourUtc - 7)) / 24);
  const jitter = (Math.sin(stepIndex * 1.7) * 0.5 + (Math.random() - 0.5)) * 18 * (1 + sc.noise * 8);
  const trueLoad = Math.max(260, diurnalLoad * sc.loadFactor + jitter);

  // Solar + Wind physical telemetry
  const solarFactor = Math.max(0, Math.sin((Math.PI * (hourUtc - 6)) / 12));
  const irradiance = Math.max(0, 880 * solarFactor * sc.resFactor * (0.85 + Math.random() * 0.2));
  const solarMw = (irradiance / 880) * 96;

  const windSpeed = Math.max(1.2, (7.8 + 2.4 * Math.cos(stepIndex * 0.35) + (Math.random() - 0.5) * 1.8) * Math.sqrt(sc.resFactor));
  const windMw = Math.min(75, Math.max(0, 0.72 * Math.pow(windSpeed, 1.9)));

  const trueRes = Math.max(0, solarMw + windMw);
  const trueGrid = Math.min(GRID_CAP_MW, Math.max(0, trueLoad - trueRes));

  // Sensor fault injection (spikes/dropouts for FaultDetector + Kalman testing)
  const loadReading = sensorFaults.load ? trueLoad * 1.65 + 220 : trueLoad;
  const resReading = sensorFaults.renewable ? 0.0 : trueRes;
  const gridReading = sensorFaults.grid ? trueGrid * 0.42 : trueGrid;

  return {
    timestamp: timestampDate.toISOString(),
    load_mw: Number(loadReading.toFixed(2)),
    res_output_mw: Number(resReading.toFixed(2)),
    grid_supply_mw: Number(gridReading.toFixed(2)),
    irradiance_wm2: Number(irradiance.toFixed(1)),
    wind_speed_ms: Number(windSpeed.toFixed(2)),
    load_sensor_ok: !sensorFaults.load,
    renewable_sensor_ok: !sensorFaults.renewable,
    grid_sensor_ok: !sensorFaults.grid,
    _meta: {
      solar_mw: Number(solarMw.toFixed(2)),
      wind_mw: Number(windMw.toFixed(2)),
      raw_deficit_mw: Number(Math.max(0, loadReading - resReading - gridReading).toFixed(2)),
      freq_hz: Number((50.0 + (Math.random() - 0.5) * 0.14 - Math.max(0, trueLoad - trueRes - trueGrid) * 0.004).toFixed(3)),
    },
  };
}

export function seedInitialHistory(length = 16, scenarioId = "normal") {
  const now = Date.now();
  const readings = [];
  for (let i = 0; i < length; i++) {
    const dt = new Date(now - (length - 1 - i) * 15 * 60 * 1000);
    readings.push(
      generateScadaReading({
        stepIndex: i,
        timestampDate: dt,
        scenarioId,
      })
    );
  }
  return readings;
}

