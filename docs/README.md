# Лабораторна робота 3. Опрацювання даних з IoT-сенсорів за допомогою serverless-технологій

Serverless-конвеєр на AWS (регіон `eu-north-1`): емулятор датчиків надсилає вимірювання через REST, функція-приймач кладе їх у чергу, функція-обробник зберігає результат у PostgreSQL, окрема функція повертає історію вимірювань.

Постійно запущених контейнерів немає: приймання, обробка і читання даних виконуються лише serverless-сервісами AWS. Єдиний компонент, який працює як звичайний процес, — емулятор датчиків.

## Публічна адреса приймача

```
https://fpnm5hqw88.execute-api.eu-north-1.amazonaws.com
```

| Метод і шлях | Призначення | Ключ `x-api-key` |
|---|---|---|
| `POST /ingest` | приймання вимірювання | потрібен |
| `GET /sensors/{sensor_id}/history` | історія вимірювань датчика | не потрібен |

Після захисту й оцінювання ресурси видаляються (`terraform destroy`), тож адреса перестане працювати.

## Архітектура

```
Емулятор датчиків
   -> POST /ingest (API Gateway HTTP API)
   -> Lambda ingest (перевірка x-api-key + валідація JSON)
   -> Amazon SQS (iot-lab3-ingest)   [DLQ: iot-lab3-dlq]
   -> Lambda processor (розгалуження за sensor_type)
   -> PostgreSQL (Amazon RDS, таблиця sensor_measurements)
   <- Lambda history <- GET /sensors/{sensor_id}/history (API Gateway HTTP API)
```

Детальний опис компонентів: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Ключові рішення:

- **Приймач лише складає дані в чергу** і не обробляє їх: це швидка відповідь клієнту, згладжування піків і відсутність втрат при збої обробника чи бази.
- **Одна функція-диспетчер `processor`** розгалужує обробку за `sensor_type` (температура, вологість, освітленість).
- **Ідемпотентність:** `UNIQUE (message_id)` і `INSERT ... ON CONFLICT DO NOTHING`.
- **Черга недоставлених повідомлень (DLQ):** після 3 невдалих спроб повідомлення переходить в `iot-lab3-dlq`.
- **Одна таблиця** `sensor_measurements` з індексом `(sensor_id, measured_at DESC)`.

## Структура проєкту

```
lab-3/
├── README.md
├── emulator/               # емулятор датчиків (Node.js)
│   ├── index.js
│   ├── package.json
│   ├── Dockerfile
│   └── README.md           # інструкція із запуску
├── functions/              # код Lambda-функцій
│   ├── ingest/             # приймач: ключ, валідація, запис у SQS
│   ├── processor/          # обробка повідомлень із SQS, запис у БД
│   └── history/            # GET /sensors/{sensor_id}/history
├── terraform/              # уся інфраструктура
│   ├── main.tf             # провайдери (aws, archive)
│   ├── api.tf              # API Gateway
│   ├── lambdas.tf          # Lambda-функції, ролі, тригер SQS
│   ├── messaging.tf        # черга SQS і DLQ
│   ├── database.tf         # RDS PostgreSQL
│   ├── variables.tf
│   └── outputs.tf          # api_url, rds_endpoint, sqs_queue_url
└── docs/
    ├── ARCHITECTURE.md     # схема конвеєра і призначення компонентів
    ├── INGEST.md           # приймання даних
    ├── PROCESSING.md       # обробка функціями
    └── DATA.md             # збереження і читання історії
```

## Розгортання

Потрібні Terraform ≥ 1.5, AWS CLI з налаштованими обліковими даними та Node.js. Секрети (`api_key`, `db_password`) у репозиторії не зберігаються, їх передають під час розгортання.

```bash
# 1. Залежності функцій (приклад для processor; повторити для ingest і history)
cd functions/processor && npm install --omit=dev && cd ../..

# 2. Інфраструктура
cd terraform
terraform init
terraform apply -var="api_key=<ВАШ_КЛЮЧ>" -var="db_password=<ВАШ_ПАРОЛЬ>"
```

Після `apply` Terraform виводить `api_url`, `rds_endpoint` і `sqs_queue_url`.

## Запуск емулятора

Налаштування — змінні середовища `TARGET_URL`, `API_KEY` і `RUN_SECONDS`. Датчики: `temp-01` (температура, кожні 50 мс), `hum-01` (вологість, 70 мс), `light-01` (освітленість, 100 мс).

```powershell
cd emulator
$env:TARGET_URL="<api_url>/ingest"
$env:API_KEY="<ВАШ_КЛЮЧ>"
$env:RUN_SECONDS="60"
node index.js
```

У контейнері: `docker build -t iot-emulator .`, далі `docker run -e TARGET_URL=... -e API_KEY=... -e RUN_SECONDS=60 iot-emulator`. Докладніше — у [emulator/README.md](emulator/README.md).

## Перевірка роботи

```bash
# Приймання (очікується 202 Accepted)
curl -X POST "<api_url>/ingest" \
  -H "Content-Type: application/json" \
  -H "x-api-key: <ВАШ_КЛЮЧ>" \
  -d '{"sensor_id":"temp-01","sensor_type":"temperature","value":23.45,"unit":"C","location":{"lat":49.8397,"lon":24.0297},"measured_at":"2026-12-19T16:50:00.000Z"}'

# Історія (від новіших до старіших)
curl "<api_url>/sensors/temp-01/history?from=2026-12-19T16:00:00Z&to=2026-12-19T18:00:00Z&limit=5"
```

Без ключа приймач повертає `401 Unauthorized`, при некоректних полях — `400 Bad Request` з описом помилок.

## Видалення ресурсів

База даних RDS платна, тож після завершення роботи:

```bash
cd terraform
terraform destroy -var="api_key=<ВАШ_КЛЮЧ>" -var="db_password=<ВАШ_ПАРОЛЬ>"
```

## Документація

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архітектура
- [docs/INGEST.md](docs/INGEST.md) — приймання даних у чергу
- [docs/PROCESSING.md](docs/PROCESSING.md) — обробка даних функціями
- [docs/DATA.md](docs/DATA.md) — збереження і читання історії
