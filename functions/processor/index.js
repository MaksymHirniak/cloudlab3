const { Pool } = require("pg");

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: 2,
  ssl: { rejectUnauthorized: false },
});

let schemaReady = false;
async function ensureSchema() {
  if (schemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sensor_measurements (
      id BIGSERIAL PRIMARY KEY,
      message_id VARCHAR(128) UNIQUE NOT NULL,
      sensor_id VARCHAR(64) NOT NULL,
      sensor_type VARCHAR(32) NOT NULL,
      value DOUBLE PRECISION NOT NULL,
      unit VARCHAR(16) NOT NULL,
      normalized_value DOUBLE PRECISION,
      is_anomaly BOOLEAN NOT NULL DEFAULT FALSE,
      anomaly_reason TEXT,
      lat DOUBLE PRECISION NOT NULL,
      lon DOUBLE PRECISION NOT NULL,
      measured_at TIMESTAMPTZ NOT NULL,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_sensor_measured_at
      ON sensor_measurements (sensor_id, measured_at DESC);
  `);
  schemaReady = true;
}

function processByType(msg) {
  let normalizedValue = msg.value;
  let isAnomaly = false;
  let anomalyReason = null;

  switch (msg.sensor_type) {
    case "temperature":
      // Перерахунок у Кельвіни для демонстрації перетворення одиниць
      normalizedValue = Number((msg.value + 273.15).toFixed(2));
      if (msg.value < -40 || msg.value > 35) {
        isAnomaly = true;
        anomalyReason = `Temperature out of normal range (-40..35 C): ${msg.value}`;
      }
      break;
    case "humidity":
      if (msg.value < 0 || msg.value > 100) {
        isAnomaly = true;
        anomalyReason = `Humidity out of valid range (0..100 %): ${msg.value}`;
      }
      break;
    case "light":
      if (msg.value < 0 || msg.value > 1000) {
        isAnomaly = true;
        anomalyReason = `Light intensity anomaly (>1000 lux): ${msg.value}`;
      }
      break;
    default:
      throw new Error(`Unsupported sensor_type: ${msg.sensor_type}`);
  }

  return { normalizedValue, isAnomaly, anomalyReason };
}

exports.handler = async (event) => {
  await ensureSchema();

  for (const record of event.Records || []) {
    const msg = JSON.parse(record.body);
    const { normalizedValue, isAnomaly, anomalyReason } = processByType(msg);

    // Ідемпотентність: повторна доставка того самого message_id не створює дубль
    await pool.query(
      `INSERT INTO sensor_measurements (
        message_id, sensor_id, sensor_type, value, unit,
        normalized_value, is_anomaly, anomaly_reason,
        lat, lon, measured_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (message_id) DO NOTHING`,
      [
        record.messageId,
        msg.sensor_id,
        msg.sensor_type,
        msg.value,
        msg.unit,
        normalizedValue,
        isAnomaly,
        anomalyReason,
        msg.location.lat,
        msg.location.lon,
        msg.measured_at,
      ]
    );
  }

  return { status: "ok", processed: (event.Records || []).length };
};
