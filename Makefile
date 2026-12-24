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

# El visor 3D, a planeta/dist/ (se sirve en /planeta/). Necesita GODOT y sus plantillas web.
planeta:
	bash planeta/scripts/exporta.sh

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

tests:
	$(COMPOSE_RUN) backend pipenv run tests

lint:
	$(COMPOSE_RUN) backend pipenv run flake8
