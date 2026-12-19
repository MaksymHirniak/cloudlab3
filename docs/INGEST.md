# Приймання даних у чергу (INGEST)

## Схема повідомлення JSON
```json
{
  "sensor_id": "temp-01",
  "sensor_type": "temperature",
  "value": 23.45,
  "unit": "C",
  "location": {
    "lat": 49.8397,
    "lon": 24.0297
  },
  "measured_at": "2026-12-19T16:50:00.000Z"
}
```

## Приклад запиту curl
```bash
curl -X POST "https://<api-id>.execute-api.eu-north-1.amazonaws.com/ingest" \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d '{
    "sensor_id": "temp-01",
    "sensor_type": "temperature",
    "value": 23.45,
    "unit": "C",
    "location": {"lat": 49.8397, "lon": 24.0297},
    "measured_at": "2026-12-19T16:50:00.000Z"
  }'
```

Успішна відповідь: `202 Accepted` з тілом `{"status":"accepted","message_id":"..."}`.
Помилка валідації: `400 Bad Request` з описом помилок.
Невірний або відсутній ключ: `401 Unauthorized`.

## Чому приймач не обробляє дані сам
Приймач виконує лише швидку перевірку `x-api-key`, валідацію структури JSON і запис у чергу Amazon SQS. Таке розділення (decoupling) дозволяє:
- швидко відповідати клієнтам без очікування запису в БД;
- згладжувати пікові навантаження, коли датчики надсилають великий потік даних;
- гарантувати, що дані не загубляться навіть при тимчасовій недоступності функції обробки або бази даних.
