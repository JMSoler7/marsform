COMPOSE=docker compose
COMPOSE_RUN=$(COMPOSE) run --rm
COMPOSE_EXEC=$(COMPOSE) exec
DJANGO_ADMIN=$(COMPOSE_RUN) backend pipenv run django-admin
install:
	$(COMPOSE_RUN) --no-deps backend pipenv install --system --deploy

lock:
	$(COMPOSE_RUN) --no-deps backend pipenv lock

clean:
	-rm -rf backend/.venv

up:
	$(COMPOSE) up --detach

stop:
	$(COMPOSE) stop

logs:
	$(COMPOSE) logs -f

init: up django-init
	$(COMPOSE) stop

django-migrate:
	$(DJANGO_ADMIN) migrate
django-create-superuser:
	$(DJANGO_ADMIN) createsuperuser --no-input
django-makemessages:
	$(DJANGO_ADMIN) makemessages -l es
django-translations:
	$(DJANGO_ADMIN) compilemessages

django-drop-database:
	# WITH (FORCE) kicks off the backend's open connections, so a reset does not
	# require stopping the stack first.
	$(COMPOSE_EXEC) db psql -U docker -d postgres -c "DROP DATABASE IF EXISTS docker WITH (FORCE);"
django-create-database:
	$(COMPOSE_EXEC) db psql -U docker -d postgres -c "CREATE DATABASE docker;"

django-reset-database: django-drop-database django-create-database

django-init: django-translations django-migrate

django-reset: django-reset-database django-init

# Partidas del jugador simulado, para el agente de dificultad (docs/agentes/dificultad.md). Usa
# todos los núcleos de este equipo y deja el resultado en zion, aparte de las partidas de verdad.
# `make simula N=20000`, `MODO=oruga`, `NUCLEOS=4`, `SUBE=0` (no subir), `ZION=usuario@equipo`.
N ?= 2000
ZION ?= zion-nas
SIMULADAS = /volume1/docker/torn/simulaciones
SIMULA_CASOS ?= $(COMPOSE_RUN) -T --no-deps -e PYTHONPATH=/app/src -e DJANGO_SETTINGS_MODULE=marsform.settings.development \
	backend pipenv run python manage.py casos_simulados
SIMULA_JUEGA ?= $(COMPOSE_RUN) -T --no-deps -e VERSION -e NUCLEOS frontend node scripts/simula.mjs
# Lo que hace falta la primera vez en un equipo: el .env que pide Docker y las dependencias.
SIMULA_PREPARA ?= { test -e backend/.env || touch backend/.env; } && $(COMPOSE_RUN) -T --no-deps backend \
	sh -c 'pipenv run python -c "import django, colorlog" >/dev/null 2>&1 || pipenv install --dev'

simula:
	@mkdir -p simulaciones
	@$(SIMULA_PREPARA)
	@f=simulaciones/$$(date +%Y%m%d-%H%M%S)-$$(hostname).jsonl; \
	$(SIMULA_CASOS) --partidas $(N) $(if $(MODO),--modo $(MODO)) > simulaciones/casos.tmp && \
	VERSION=$$(git rev-parse --short HEAD) NUCLEOS=$(NUCLEOS) $(SIMULA_JUEGA) < simulaciones/casos.tmp > $$f.tmp && \
	mv $$f.tmp $$f && rm simulaciones/casos.tmp && echo "Guardado en $$f" && \
	if [ "$(SUBE)" != 0 ]; then \
		ssh $(ZION) "mkdir -p $(SIMULADAS) && cat > $(SIMULADAS)/$$(basename $$f)" < $$f && echo "Subido a $(ZION)"; \
	fi

tests:
	$(COMPOSE_RUN) backend pipenv run tests

lint:
	$(COMPOSE_RUN) backend pipenv run flake8
