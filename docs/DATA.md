# Збереження і читання історії (DATA)

## Схема таблиці
Використано **одну таблицю** `sensor_measurements` із полем `sensor_type`:
```sql
CREATE TABLE sensor_measurements (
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

CREATE INDEX idx_sensor_measured_at
  ON sensor_measurements (sensor_id, measured_at DESC);
```

### Обґрунтування вибору однієї таблиці
Спільні поля (координати, час, ідентифікатор, значення, ознака аномалії) однакові для всіх типів датчиків. Одна таблиця спрощує SQL-запити, індексацію та міграції, а індекс `(sensor_id, measured_at DESC)` забезпечує швидку вибірку історії по конкретному датчику в зворотному хронологічному порядку.

## Приклад запиту історії та відповіді
```bash
curl "https://<api-id>.execute-api.eu-north-1.amazonaws.com/sensors/temp-01/history?from=2026-12-19T16:00:00Z&to=2026-12-19T18:00:00Z&limit=2"
```

```json
{
  "sensor_id": "temp-01",
  "count": 2,
  "items": [
    {
      "message_id": "abc-123",
      "sensor_id": "temp-01",
      "sensor_type": "temperature",
      "value": 24.15,
      "unit": "C",
      "normalized_value": 297.3,
      "is_anomaly": false,
      "anomaly_reason": null,
      "lat": 49.8397,
      "lon": 24.0297,
      "measured_at": "2026-12-19T16:51:02.120Z",
      "processed_at": "2026-12-19T16:51:02.450Z"
    }
  ]
}
```

## Підключення до БД та обмеження з'єднань
Lambda-функції використовують бібліотеку `pg` із глобальним `Pool` (`max: 2`), який створюється поза `handler`, щоб перевикористовувати з'єднання між теплими викликами. У serverless-архітектурі кількість одночасних з'єднань є критичним обмеженням, оскільки при різкому масштабуванні сотні екземплярів Lambda можуть відкрити більше з'єднань, ніж дозволяє `max_connections` у PostgreSQL (`db.t4g.micro`). Для продакшену це вирішується через **RDS Proxy** або пулер з'єднань (PgBouncer).
