COMPOSE = docker compose --env-file .env -f backend/docker-compose.yml

.PHONY: up down logs

up:
	@$(COMPOSE) up -d --wait

down:
	$(COMPOSE) down --remove-orphans

logs:
	$(COMPOSE) logs -f
