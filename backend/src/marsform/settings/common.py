import json
import os
from datetime import timedelta
from decimal import Decimal

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

INSTALLED_APPS = [
    # Aquí estaban "daphne" y "channels". Los pedía el websocket del mapa compartido, que se ha ido
    # con el multijugador: sin él, `runserver` vuelve a servir WSGI a secas, que es todo lo que una
    # API REST necesita. Los paquetes siguen instalados — sacarlos del Pipfile es rehacer el
    # bloqueo de dependencias, que es otra operación — pero ya no los carga nadie.
    "marsform",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.postgres",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "whitenoise.runserver_nostatic",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework_simplejwt",
    "corsheaders",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

CACHES = {
    "default": {},
}

ROOT_URLCONF = "marsform.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.template.context_processors.i18n",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

WSGI_APPLICATION = "marsform.wsgi.application"
ASGI_APPLICATION = "marsform.asgi.application"

# Aquí estaban `REDIS_URL` y `CHANNEL_LAYERS`. Su único usuario era el websocket que difundía los
# cambios del mapa a todos los jugadores, y con el multijugador fuera no hay nada que difundir. Con
# ellos se va Redis del todo: era la única cosa que lo usaba.

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
}

CORS_ALLOW_ALL_ORIGINS = True

LANGUAGES = [
    ("es", "Español"),
    ("ca", "Català"),
    ("pt", "Português"),
    ("fr", "Français"),
]

# Internationalization
# https://docs.djangoproject.com/en/3.0/topics/i18n/
LANGUAGE_CODE = "es"
LOCALE_PATHS = (os.path.join(BASE_DIR, "locale"),)
TIME_ZONE = "Europe/Madrid"
USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/4.1/howto/static-files/
STORAGES = {
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedStaticFilesStorage",
        # USE THIS AFTER THIS IS FIXED
        # https://github.com/farridav/django-jazzmin/pull/474
        # "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

STATIC_URL = os.getenv("DJANGO_STATIC_URL", default="/static/")
STATIC_ROOT = os.getenv(
    "DJANGO_STATIC_ROOT", default=os.path.join(BASE_DIR, "staticfiles")
)

MEDIA_URL = os.getenv("DJANGO_MEDIA_URL", default="/media/")
MEDIA_ROOT = os.getenv("DJANGO_MEDIA_ROOT", default=os.path.join(BASE_DIR, "media"))

LOGIN_URL = "/login"
LOGOUT_REDIRECT_URL = "/login"
CSRF_USE_SESSIONS = True

EMAIL_HOST = os.getenv("DJANGO_EMAIL_HOST", default="localhost")
EMAIL_HOST_USER = os.getenv("DJANGO_EMAIL_HOST_USER", default="admin@calidae")
EMAIL_HOST_PASSWORD = os.getenv("DJANGO_EMAIL_HOST_PASSWORD", default="pwd")
EMAIL_PORT = os.getenv("DJANGO_EMAIL_PORT", default=587)
EMAIL_USE_TLS = os.getenv("DJANGO_EMAIL_USE_TLS", default=False)

DATA_UPLOAD_MAX_NUMBER_FIELDS = int(
    os.getenv("DJANGO_DATA_UPLOAD_MAX_NUMBER_FIELDS", default=1000)
)

APP_URL = os.getenv("APP_URL", default="localhost:8080")

DATABASES = {
    "default": {
        "ENGINE": os.getenv("DB_ENGINE", "django.db.backends.postgresql"),
        "NAME": os.getenv("DB_NAME"),
        "USER": os.getenv("DB_USER"),
        "PASSWORD": os.getenv("DB_PASSWD"),
        "HOST": os.getenv("DB_HOST"),
        "PORT": os.getenv("DB_PORT", 5432),
    }
}

# Game balance constants.
#
# Land is taken by force, never bought. A cell's defence grows exponentially with its
# ring (Chebyshev distance from the origin), so the eight easy cells around the centre
# run out and the frontier gets harder by itself - no need to tax the player for
# expanding. GAME_DEFENCE_SPREAD gives every cell its own multiplier on its ring, so a
# ring has soft spots worth looking for instead of being a uniform wall.
GAME_DEFENCE_BASE = Decimal(os.environ.get('GAME_DEFENCE_BASE', '5'))
# **×1,45 por anillo, y el sector cerrado en 20.** Las dos cifras se calibraron juntas y por eso están
# comentadas juntas: ver el bloque del sector, más abajo.
#
# Estuvo en 1,25 mientras la conquista era un tower defence, y con razón: lo que un jugador puede
# llevar a un tablero lo limita la geometría del tablero, así que una dificultad que compone al 45 %
# por anillo daba un muro que ningún ejército pasaba. Con la conquista convertida en **obra**, el
# límite dejó de ser geométrico y pasó a ser aritmético: más plazas y más serie son más trabajo por
# segundo, sin tope de tablero. Y entonces 1,25 era demasiado plano.
#
# Medido con `manage.py runway` (retirado con la conquista por espera) —una partida entera de un jugador racional en un cuarto de segundo—:
#
# ```
#   radio 50, ×1,25    12.205 h para el mapa entero, el 71 % en los últimos cinco anillos
#   radio 20, ×1,45         74 h, y la apertura idéntica
# ```
#
# Y el hallazgo que hace posible calibrar las dos a la vez: **la apertura no se mueve**. En el anillo
# 5 la exponencial todavía no ha empezado, así que de 1,15 a 1,45 el arranque pasa de 1,9 h a 1,7 h.
# Se puede encarecer la celda profunda cuanto haga falta sin tocar la primera hora de juego.
GAME_DEFENCE_GROWTH = Decimal(os.environ.get('GAME_DEFENCE_GROWTH', '1.45'))
GAME_DEFENCE_SPREAD = Decimal(os.environ.get('GAME_DEFENCE_SPREAD', '0.3'))

# Coins taken off a cell for every point of defence it had, when it is taken.
#
# El dinero no entra solo: sale de aquí y del saqueo (`docs/diseno.md` §9 y §20).
#
# Paying for conquest fixes that with the loop instead of with a bigger wallet: the money
# comes from the thing the player is already doing, and it scales with the cell's defence,
# so pushing into harder ground is what pays for the buildings that let you push further.
GAME_CONQUEST_LOOT = Decimal(os.environ.get('GAME_CONQUEST_LOOT', '40'))
# Lo más que paga una celda, sin contar el cofre (que se calcula sobre esto). Con las esperas cortas
# se toman tantas celdas lejanas que las monedas sobraban (#445); los anillos 1 y 2 no llegan al
# tope, y el 3 solo en parte. Ver `docs/ritmo.md`.
GAME_CONQUEST_LOOT_CAP = Decimal(os.environ.get('GAME_CONQUEST_LOOT_CAP', '400'))


# El nivel del jugador. La curva y el porqué están en levels.py.
#
# La experiencia sale de las dos cosas que el jugador hace: tomar terreno y levantar la colonia.
# Tomar terreno paga por punto de defensa, así que empujar hacia la frontera dura sube más que
# repetir una celda blanda - la misma lógica que el botín.
GAME_XP_STEP = int(os.environ.get('GAME_XP_STEP', '120'))
GAME_XP_MAX_LEVEL = int(os.environ.get('GAME_XP_MAX_LEVEL', '50'))
GAME_XP_PER_DEFENCE = Decimal(os.environ.get('GAME_XP_PER_DEFENCE', '4'))


# Las celdas de jefe: los nidos de verdad.
#
# Antes cada celda libre tenía su propio nido, y eso empapelaba el mapa: veinte montículos
# repartidos por el desierto se leen como retícula, que es justo lo que la dirección artística
# quita. Ahora el nido es raro y significa algo - «aquí está la colmena» - y el resto del suelo
# libre solo tiene bichos rondando.
#
# Uno por bloque de GAME_BOSS_BLOCK celdas de lado, colocado *dentro* del bloque por el hash de
# la celda: repartidos por todo el mapa, sin formar cuadrícula y sin almacenar una sola fila.
GAME_BOSS_BLOCK = int(os.environ.get('GAME_BOSS_BLOCK', '5'))
# Desde qué anillo aparecen. Los dos primeros quedan limpios, igual que son siempre La
# Serpiente: el arranque no es sitio para un jefe.
GAME_BOSS_MIN_RING = int(os.environ.get('GAME_BOSS_MIN_RING', '2'))

# Lo que un jefe multiplica sobre su celda. **Neutros a propósito.**
#
# La pelea y el premio de un jefe están sin diseñar, y meter aquí un ×3 antes de saber en qué
# consiste la pelea sería poner en el mapa celdas que nadie puede tomar. Así que hoy un jefe es
# solo un nido visible, y estos dos son el interruptor: cuando el diseño exista se sube el
# número y no hay que tocar código - ni aquí, ni en el cliente, que los recibe en /config/.
GAME_BOSS_DEFENCE = Decimal(os.environ.get('GAME_BOSS_DEFENCE', '1'))
GAME_BOSS_LOOT = Decimal(os.environ.get('GAME_BOSS_LOOT', '1'))

# Fixed reference point of the world: neutral ground nobody can own, so the map
# always has a landmark to navigate back to.
# ── las máquinas perdidas ─────────────────────────────────────────────────────
#
# Un autómata no se compra: se encuentra. Están en un sitio distinto para cada colonia. Ver
# `terrain.cache_cell`.
#
# La banda de anillos en la que cae cada uno es la curva de progresión del juego escrita en una
# lista. Bandas **estrechas**: su ancho es cuánto terreno hay que barrer para encontrarlo.
#
# ── Los talleres enterrados ────────────────────────────
#
# Cada entrada es `(anillo desde, anillo hasta, clave, cuántos)`. Las bandas **pueden solaparse**:
# `terrain.cache_map` reparte todo de una vez y empuja un hallazgo a la celda de al lado si la suya
# está ocupada, así que la lista describe la progresión que se quiere y no un rompecabezas de
# anillos libres.
#
# El ancho de la banda es **cuántas celdas hay que barrer por hallazgo**, y de eso hay presupuesto:
# unas quinientas, que es lo que se recorre con la cámara buscando el destello. Por eso las bandas
# de lejos son estrechas aunque den lo mismo de ancho que las de cerca — el anillo 20 tiene ocho
# veces más celdas que el 3. La prueba `test_no_band_is_out_of_reach` lo comprueba en celdas y no en
# anillos, que es lo que de verdad se busca.
GAME_CACHE_BANDS = (
    # Los talleres por encontrar (#831): un taller es una máquina, cuatro por chasis. El primer
    # Trípode es el del aterrizaje, así que aquí hay 23. Cerca, los chasis nuevos; lejos, las copias.
    # Ninguno en el anillo 1: ahí está la celda del aterrizaje, que ya tiene su taller.
    (2, 2, 'raso', 1),
    (3, 4, 'cryo', 1),
    (4, 5, 'mortero', 1),
    (4, 5, 'raso', 1),
    (6, 7, 'zumbador', 1),
    (7, 9, 'rodillo', 1),
    (8, 10, 'remachadora', 1),
    (6, 9, 'cryo', 1),
    (8, 11, 'mortero', 1),
    (9, 12, 'raso', 1),
    (10, 12, 'zumbador', 1),
    (10, 12, 'rodillo', 1),
    (13, 20, 'cryo', 2),
    (13, 20, 'mortero', 2),
    (13, 20, 'zumbador', 2),
    (13, 20, 'rodillo', 2),
    (13, 20, 'remachadora', 3),
)
# ── la escalera de los componentes ──────────────────────────────────────────


# El chasis con el que se aterriza, ya montado y dentro de la muralla. Es lo único con lo que se
# puede empezar a tomar terreno, así que no puede estar detrás de un desbloqueo.
GAME_STARTING_CHASSIS = os.environ.get('GAME_STARTING_CHASSIS', 'raso')


# ── Las herramientas de depuración ───────────────────────────────────────────
#
# Con esto encendido, el juego acepta que el cliente pida **construir al momento** también lo que
# tarda (el Puerto). Es para desarrollar — probarlo de verdad cuesta seis horas de reloj — y por eso el interruptor está aquí y no en el cliente: el cliente puede pedirlo, pero lo
# concede el servidor. Apagado esto, la petición se ignora y no hay forma de saltarse el reloj.
#
# Se enciende solo en desarrollo. `settings/development.py` lo pone a `True`; en producción, donde
# este módulo se importa sin sobreescribirlo, se queda en `False`.
GAME_DEBUG_TOOLS = os.environ.get('GAME_DEBUG_TOOLS', '') == '1'

# Quién puede usar la conquista rápida (ganar sin jugar) donde no están las herramientas de pruebas,
# además de los administradores: nombres de usuario separados por comas.
GAME_TESTERS = [
    one.strip() for one in os.environ.get('GAME_TESTERS', 'admin,admin2').split(',') if one.strip()]


# ── El sector ────────────────────────────────────────────────────────────────
#
# **El mundo se acaba, y ahora es pequeño.** Radio 20 en distancia de Chebyshev: 41 × 41, 1.681
# celdas, 1.680 conquistables.
#
# Estuvo en 50 —10.201 celdas— y esa cifra se midió cuando la conquista era un asedio: era el anillo
# donde un ejército máximo empezaba a perder. Con la conquista convertida en obra, se volvió a medir
# con `manage.py runway` (retirado), que juega una partida entera de un jugador racional, y lo que salió fue esto:
#
# ```
#   radio 50, ×1,25     12.205 h de juego continuo para el mapa entero
#                       de las cuales 8.637 h (71 %) en los cinco últimos anillos
#   radio 20, ×1,45         74 h, apertura idéntica, celdas cuatro veces más caras al final
# ```
#
# Doce mil horas son quinientos ocho días sin dormir. El sector no era grande: **era decorado**. Y la
# causa no es sólo el tamaño — es que la brigada tiene techo y la defensa no lo tenía. Seis talleres ×
# (1 + ocho cocheras × cinco niveles) son 246 plazas como máximo absoluto, así que pasado cierto
# anillo ninguna colonia posible acaba una celda en un rato razonable.
#
# **Y 20 es el suelo, no un gusto.** Por debajo, el mapa se come sus propias mecánicas: las fases
# aparecen por anillo —consolidación en el 13, apuntalado en el 17— y las bandas del convoy llegan al
# 19 (ver `GAME_CACHE_BANDS`). Un sector de radio 15 nunca pediría apuntalado, así que la Remachadora
# que desentierras no serviría para nada. Radio 20 es el mínimo que conserva las seis fases, el
# convoy entero y los cinco tramos de cofre.
#
# La sensación de conquistar el sector sale de que **cada celda cueste**, no de que haya diez mil.
#
# Como beneficio lateral, la simulación deja de mentir. Más allá del anillo 60 la vida de una
# oleada es tan grande que la pelea la decide `MAX_WAVE_TICKS` y no el combate: los bichos no se
# pueden matar pero tampoco llegan, así que el asedio «se gana» por agotamiento del reloj. Con el
# sector cerrado en 50, ese régimen sin sentido no existe.
GAME_WORLD_RADIUS = int(os.environ.get('GAME_WORLD_RADIUS', '20'))

GAME_ORIGIN = (0, 0)
GAME_ORIGIN_NAME = 'Núcleo de la Colonia'

# **La niebla** (`docs/diseno.md` §13). Solo vale para las partidas que se empiecen con ella
# encendida (ver `Player.con_niebla`). `GAME_NIEBLA=0` la apaga.
GAME_NIEBLA = os.environ.get('GAME_NIEBLA', '1') == '1'


# ── los cofres ───────────────────────────────────────────────────────────────
#
# **Una de cada N celdas esconde un cofre**, que se abre al terminar su obra. Con 14, un anillo de
# radio 10 (80 celdas) trae unas seis.
GAME_CHEST_ODDS = int(os.environ.get('GAME_CHEST_ODDS', '14'))
# Lo que paga el cofre **además** del botín de la celda: el botín por este factor y por el tramo,
# que sube un escalón cada `GAME_CHEST_TIER_RING` anillos hasta el tope. Ver `Parcel.chest_value`.
GAME_CHEST_LOOT = Decimal(os.environ.get('GAME_CHEST_LOOT', '2'))
GAME_CHEST_TIER_RING = int(os.environ.get('GAME_CHEST_TIER_RING', '4'))
GAME_CHEST_TIER_CAP = int(os.environ.get('GAME_CHEST_TIER_CAP', '6'))

# Aquí estaba `GAME_FOOD_PRICE`, el precio al que el mercado del Núcleo compraba comida. Se fue con
# el mercado —tiene su epitafio al final de `views.py`— y ahora también con la comida: la economía
# es
# la escalera de los componentes y no hay existencias de nada que vender. Ver `Resource`.
