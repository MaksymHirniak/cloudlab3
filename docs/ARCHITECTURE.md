# Архітектура конвеєра

Конвеєр складається з serverless-компонентів AWS (регіон `eu-north-1`) і емулятора датчиків, який працює як звичайний процес. Усі хмарні ресурси описані в Terraform (`terraform/`).

## Схема

```mermaid
flowchart LR
    E[Емулятор датчиків<br/>temp-01 / hum-01 / light-01] -->|POST /ingest<br/>x-api-key| G[API Gateway<br/>HTTP API]
    G --> I[Lambda ingest]
    I -->|SendMessage| Q[(SQS<br/>iot-lab3-ingest)]
    Q -->|event source mapping| P[Lambda processor<br/>диспетчер за sensor_type]
    Q -.->|після 3 невдалих спроб| D[(SQS DLQ<br/>iot-lab3-dlq)]
    P -->|INSERT ... ON CONFLICT DO NOTHING| DB[(PostgreSQL<br/>Amazon RDS)]
    C[Клієнт] -->|GET /sensors/id/history| G
    G --> H[Lambda history]
    H -->|SELECT| DB
```

Те саме текстом:

```text
Емулятор датчиків
   -> POST /ingest (API Gateway HTTP API)
   -> Lambda ingest (перевірка x-api-key + валідація JSON)
   -> Amazon SQS (iot-lab3-ingest)   [DLQ: iot-lab3-dlq]
   -> Lambda processor (розгалуження за sensor_type)
   -> PostgreSQL (Amazon RDS, таблиця sensor_measurements)
   <- Lambda history <- GET /sensors/{sensor_id}/history (API Gateway HTTP API)
```

## Призначення компонентів

| Компонент | Сервіс | Призначення |
|---|---|---|
| Емулятор датчиків (`emulator/`) | Node.js, Docker | Емулює три датчики з частотами 50, 70 і 100 мс, надсилає кожне вимірювання окремим POST-запитом, веде журнал `sent` / `errors`. Єдиний компонент поза serverless |
| HTTP API | Amazon API Gateway | Публічна точка входу: маршрути `POST /ingest` і `GET /sensors/{sensor_id}/history`, передача запитів у функції |
| `ingest` | AWS Lambda | Перевіряє `x-api-key`, валідує поля JSON, кладе повідомлення в чергу без обробки. Відповіді: 202 з `message_id`, 400 з описом помилок, 401 без ключа |
| `iot-lab3-ingest` | Amazon SQS | Буфер між приймачем і обробником: згладжує піки, зберігає повідомлення при недоступності обробника чи бази. Доставка «щонайменше один раз» |
| `iot-lab3-dlq` | Amazon SQS | Черга недоставлених повідомлень: після `maxReceiveCount = 3` невдалих спроб повідомлення переходить сюди замість втрати чи нескінченного повтору |
| `processor` | AWS Lambda | Тригер — надходження повідомлень у чергу (event source mapping). Розгалужує обробку за `sensor_type`, виставляє `normalized_value` та `is_anomaly`, записує результат у базу ідемпотентно |
| `history` | AWS Lambda | Обслуговує `GET /sensors/{sensor_id}/history` з параметрами `from`, `to`, `limit`; повертає вимірювання від новіших до старіших |
| База даних | Amazon RDS (PostgreSQL, `db.t4g.micro`) | Таблиця `sensor_measurements` з `UNIQUE (message_id)` та індексом `(sensor_id, measured_at DESC)` |
| Інфраструктура (`terraform/`) | Terraform (`aws`, `archive`) | Опис усіх ресурсів: API, функції, ролі, черги, база. Секрети передаються змінними під час `apply` |

## Потік даних

1. Емулятор формує повідомлення (ідентифікатор і тип датчика, значення з одиницею виміру, координати, час вимірювання) і надсилає його запитом `POST /ingest` із заголовком `x-api-key`.
2. API Gateway передає запит функції `ingest`. Вона перевіряє ключ і структуру JSON: при помилці повертає 401 або 400, інакше кладе повідомлення в `iot-lab3-ingest` і повертає `202 Accepted` з `message_id`.
3. SQS зберігає повідомлення. Event source mapping викликає `processor` пакетами повідомлень.
4. `processor` розгалужує обробку за `sensor_type`:
   - `temperature`: `normalized_value = value + 273.15` (кельвіни), аномалія поза межами −40…35 °C;
   - `humidity`: перевірка діапазону 0…100 %, аномалія при виході за нього;
   - `light`: аномалія при значенні понад 1000 lux.
5. Оброблене вимірювання записується командою `INSERT ... ON CONFLICT (message_id) DO NOTHING`. Повторна доставка того самого повідомлення не створює дубля.
6. `GET /sensors/{sensor_id}/history` викликає `history`, яка читає базу за індексом `(sensor_id, measured_at DESC)` і повертає масив у зворотному хронологічному порядку.

## Обробка збоїв

- Невдале повідомлення лишається в черзі й повторно доставляється після завершення `visibility_timeout` (60 с).
- Після `maxReceiveCount = 3` невдалих спроб SQS переносить його в `iot-lab3-dlq`, а обробка решти повідомлень триває.
- Після усунення причини повідомлення з DLQ повертають у вихідну чергу (redrive). Ідемпотентність гарантує, що вже збережені записи не продублюються.
- У промисловій системі для DLQ слід налаштувати аларм CloudWatch на появу повідомлень.

## Захист і секрети

- Приймач вимагає ключ у заголовку `x-api-key`; без нього повертається `401 Unauthorized`.
- Ключ доступу `api_key` і пароль бази `db_password` передаються змінними Terraform під час `apply` і не зберігаються в репозиторії.
- Файли стану Terraform (`*.tfstate`), каталог `.terraform/`, архіви функцій (`*.zip`) та `*.tfvars` не комітяться: див. `.gitignore`.

## Обмеження serverless-підходу в цій системі

- **Холодні старти.** На початку різкого навантаження функціям потрібен час, щоб підняти перші екземпляри; частина перших запитів емулятора може завершитись помилкою.
- **З'єднання з базою.** Кожен паралельний екземпляр `processor` і `history` відкриває власні з'єднання (глобальний `Pool`, `max: 2`, створюється поза обробником для повторного використання), а `max_connections` у PostgreSQL обмежений. Для промислового навантаження потрібен RDS Proxy або пулер, наприклад PgBouncer.
- **Вартість.** Черги і функції в межах безкоштовного рівня майже не коштують, база RDS — коштує, тому після завершення роботи ресурси видаляються командою `terraform destroy`.
