# IoT Sensor Emulator

Емулює 3 датчики: `temp-01` (temperature, C), `hum-01` (humidity, %), `light-01` (light, lux).

## Змінні середовища
- `TARGET_URL` — адреса HTTP приймача (`POST /ingest`)
- `API_KEY` — ключ доступу для заголовка `x-api-key`
- `RUN_SECONDS` — тривалість роботи в секундах (за замовчуванням `300`)
- `TEMP_INTERVAL_MS`, `HUM_INTERVAL_MS`, `LIGHT_INTERVAL_MS` — інтервали від `20` до `100` мс

## Запуск локально
```powershell
$env:TARGET_URL="https://<api-id>.execute-api.eu-north-1.amazonaws.com/ingest"
$env:API_KEY="your-secret-key"
$env:RUN_SECONDS="60"
node index.js
```

## Запуск у Docker
```powershell
docker build -t iot-emulator .
docker run --rm -e TARGET_URL="https://<api-id>.execute-api.eu-north-1.amazonaws.com/ingest" -e API_KEY="your-secret-key" -e RUN_SECONDS="60" iot-emulator
```
