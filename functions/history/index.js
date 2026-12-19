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

exports.handler = async (event) => {
  const sensorId = event.pathParameters?.sensor_id;
  if (!sensorId) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Missing sensor_id path parameter" }),
    };
  }

  const qs = event.queryStringParameters || {};
  const limit = Math.max(1, Math.min(500, Number(qs.limit || 50)));
  const conditions = ["sensor_id = $1"];
  const params = [sensorId];

  if (qs.from) {
    params.push(qs.from);
    conditions.push(`measured_at >= $${params.length}`);
  }
  if (qs.to) {
    params.push(qs.to);
    conditions.push(`measured_at <= $${params.length}`);
  }

  params.push(limit);
  const query = `
    SELECT message_id, sensor_id, sensor_type, value, unit,
           normalized_value, is_anomaly, anomaly_reason,
           lat, lon, measured_at, processed_at
    FROM sensor_measurements
    WHERE ${conditions.join(" AND ")}
    ORDER BY measured_at DESC
    LIMIT $${params.length}
  `;

  const result = await pool.query(query, params);

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sensor_id: sensorId,
      count: result.rows.length,
      items: result.rows,
    }),
  };
};
