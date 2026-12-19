const TARGET_URL = process.env.TARGET_URL || "http://localhost:3000/ingest";
const API_KEY = process.env.API_KEY || "dev-secret-key";
const RUN_SECONDS = Number(process.env.RUN_SECONDS || 300);

function clampInterval(val, fallback) {
  const n = Number(val || fallback);
  return Math.max(20, Math.min(100, Number.isFinite(n) ? n : fallback));
}

const SENSORS = [
  {
    sensor_id: "temp-01",
    sensor_type: "temperature",
    unit: "C",
    interval_ms: clampInterval(process.env.TEMP_INTERVAL_MS, 50),
    location: { lat: 49.8397, lon: 24.0297 },
    generate: () => Number((18 + Math.random() * 20).toFixed(2)),
  },
  {
    sensor_id: "hum-01",
    sensor_type: "humidity",
    unit: "%",
    interval_ms: clampInterval(process.env.HUM_INTERVAL_MS, 70),
    location: { lat: 49.8419, lon: 24.0315 },
    generate: () => Number((30 + Math.random() * 75).toFixed(2)),
  },
  {
    sensor_id: "light-01",
    sensor_type: "light",
    unit: "lux",
    interval_ms: clampInterval(process.env.LIGHT_INTERVAL_MS, 100),
    location: { lat: 49.8350, lon: 24.0142 },
    generate: () => Math.round(100 + Math.random() * 1100),
  },
];

let sent = 0;
let errors = 0;
const timers = [];

async function sendReading(sensor) {
  const payload = {
    sensor_id: sensor.sensor_id,
    sensor_type: sensor.sensor_type,
    value: sensor.generate(),
    unit: sensor.unit,
    location: sensor.location,
    measured_at: new Date().toISOString(),
  };

  try {
    const res = await fetch(TARGET_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      errors++;
    } else {
      sent++;
    }
  } catch (err) {
    errors++;
  }
}

console.log(`Starting emulator -> ${TARGET_URL} for ${RUN_SECONDS}s`);
for (const s of SENSORS) {
  console.log(`- ${s.sensor_id} (${s.sensor_type}): every ${s.interval_ms}ms`);
  timers.push(setInterval(() => sendReading(s), s.interval_ms));
}

const logTimer = setInterval(() => {
  console.log(`[${new Date().toISOString()}] sent=${sent} errors=${errors}`);
}, 5000);

setTimeout(() => {
  timers.forEach(clearInterval);
  clearInterval(logTimer);
  console.log(`STOPPED. Total sent=${sent} errors=${errors}`);
  process.exit(0);
}, RUN_SECONDS * 1000);
