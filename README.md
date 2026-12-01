# Visit Pass (КР №3)

Spring Boot 3.5.5 backend системы заявок на посещение + статичный web UI. PostgreSQL 17 через Docker Compose, миграции Flyway, Swagger.

## Запуск

```sh
export JAVA_HOME=$(brew --prefix openjdk@21)
cp .env.example .env   # заполнить секреты, не коммитить
cd backend && ./start-compose.sh
```

Адреса:

- API: `http://localhost:8080`
- Health: `http://localhost:8080/actuator/health`
- Swagger UI: `http://localhost:8080/swagger-ui.html`
- API docs: `http://localhost:8080/api-docs`

Остановка с сохранением данных: `docker compose -f backend/docker-compose.yml down --remove-orphans` (volume `pgdata` остаётся).

## Тестовый админ (bootstrap)

Создаётся при старте из `.env` (`BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_PASSWORD`), если таблица `users` пуста.

Вход: `POST /api/auth/login` с email и паролем тестового админа.

## Теги

В карточке заявки теги разделяются запятой или точкой с запятой (`[,;]`), в CSV-импорте — только точкой с запятой (`;`).

## Миграции

`V1__kr1_schema.sql` содержит `DROP TABLE IF EXISTS ...` для `visit_requests`, `visitors` и `employees`: эти дропы выполняются один раз через Flyway при первом старте на пустой базе и больше не повторяются.

## Тесты

```sh
export JAVA_HOME=$(brew --prefix openjdk@21)
cd backend && mvn -q test
```
