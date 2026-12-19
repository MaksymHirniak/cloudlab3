const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");

const sqs = new SQSClient({});
const QUEUE_URL = process.env.QUEUE_URL;
const API_KEY = process.env.API_KEY;
const ALLOWED_TYPES = new Set(["temperature", "humidity", "light"]);

exports.handler = async (event) => {
  const headers = Object.fromEntries(
    Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
  );

  if (!API_KEY || headers["x-api-key"] !== API_KEY) {
    return {
      statusCode: 401,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Unauthorized: invalid or missing x-api-key" }),
    };
  }

  let data;
  try {
    data = JSON.parse(event.body || "{}");
  } catch {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Invalid JSON body" }),
    };
  }

  const errors = [];
  if (typeof data.sensor_id !== "string" || !data.sensor_id.trim()) errors.push("sensor_id must be a non-empty string");
  if (!ALLOWED_TYPES.has(data.sensor_type)) errors.push("sensor_type must be one of: temperature, humidity, light");
  if (typeof data.value !== "number" || !Number.isFinite(data.value)) errors.push("value must be a finite number");
  if (typeof data.unit !== "string" || !data.unit.trim()) errors.push("unit must be a non-empty string");
  if (!data.location || typeof data.location.lat !== "number" || typeof data.location.lon !== "number") {
    errors.push("location must contain numeric lat and lon");
  }
  if (typeof data.measured_at !== "string" || Number.isNaN(Date.parse(data.measured_at))) {
    errors.push("measured_at must be a valid ISO 8601 UTC timestamp");
  }

  if (errors.length > 0) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Validation failed", details: errors }),
    };
  }

  const command = new SendMessageCommand({
    QueueUrl: QUEUE_URL,
    MessageBody: JSON.stringify(data),
  });

  const result = await sqs.send(command);

  return {
    statusCode: 202,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "accepted", message_id: result.MessageId }),
  };
};
