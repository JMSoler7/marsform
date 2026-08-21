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
# Gentle on purpose. The old exponential curve was built for an instant resolution where
# army size answered difficulty one-for-one; a tower defence bounds what a player can bring
# by the board's geometry - how many safe cells there are and how much route they watch -
# so difficulty that compounds at 45% a ring hits a wall no army can pass. Growing ways in
# and board size carry most of the escalation now, and this number carries the rest.
GAME_DEFENCE_GROWTH = Decimal(os.environ.get('GAME_DEFENCE_GROWTH', '1.25'))
GAME_DEFENCE_SPREAD = Decimal(os.environ.get('GAME_DEFENCE_SPREAD', '0.3'))
# A failed assault leaves its damage behind and the cell heals back over this long.
# Without the healing, one soldier at a time would eventually break anything.
GAME_DEFENCE_RECOVERY = Decimal(os.environ.get('GAME_DEFENCE_RECOVERY', '300'))

# The siege. Taking a cell means landing a foothold in it and holding the ground through
# three waves of the local garrison, on a board derived from the cell's coordinates.
#
# Nobody dies and nothing explodes. Attackers that reach the foothold grind down your
# control of the cell, every wave always plays out, and what you end up holding decides
# whether the cell is yours. Below the threshold, the damage you dealt stays on the cell.
#
# PRESSURE turns the cell's defence into hit points you can actually shoot at, so the
# number on the map remains the single measure of how hard a cell is.
GAME_SIEGE_PRESSURE = Decimal(os.environ.get('GAME_SIEGE_PRESSURE', '14'))
GAME_SIEGE_CONTROL = Decimal(os.environ.get('GAME_SIEGE_CONTROL', '100'))
GAME_SIEGE_HOLD = Decimal(os.environ.get('GAME_SIEGE_HOLD', '50'))
# What one attacker standing on the foothold costs per tick. Flat on purpose: tie it to the
# attacker's own damage and a leak goes from an expensive mistake to instant defeat as soon
# as attackers hit harder, which makes the far rings unwinnable rather than hard. Here a
# leak always costs the same, and difficulty comes from how many of them get through.
GAME_SIEGE_DRAIN = Decimal(os.environ.get('GAME_SIEGE_DRAIN', '1.5'))


# Coins taken off a cell for every point of defence it had, when a siege wins it.
#
# The opening was gated on money and nothing else: after a solar, a pozo and a huerto the
# landing wallet is down to ~150 coins, and a banco costs 400. Every route to the rest -
# the stipend's trickle, selling the harvest at a deliberately poor rate - took the better
# part of an hour, which is a long time to spend not playing the part of the game that is
# about taking ground.
#
# Paying for conquest fixes that with the loop instead of with a bigger wallet: the money
# comes from the thing the player is already doing, and it scales with the cell's defence,
# so pushing into harder ground is what pays for the buildings that let you push further.
GAME_CONQUEST_LOOT = Decimal(os.environ.get('GAME_CONQUEST_LOOT', '40'))


# El nivel del jugador. La curva y el porqué están en levels.py.
#
# La experiencia sale de las dos cosas que el jugador hace: tomar terreno y levantar la colonia.
# Tomar terreno paga por punto de defensa, así que empujar hacia la frontera dura sube más que
# repetir una celda blanda - la misma lógica que el botín.
GAME_XP_STEP = int(os.environ.get('GAME_XP_STEP', '120'))
GAME_XP_MAX_LEVEL = int(os.environ.get('GAME_XP_MAX_LEVEL', '50'))
GAME_XP_PER_DEFENCE = Decimal(os.environ.get('GAME_XP_PER_DEFENCE', '4'))
GAME_XP_BUILD = int(os.environ.get('GAME_XP_BUILD', '15'))
# Por nivel *nuevo*: subir un puesto a 5 da más que subirlo a 2, que es lo que cuesta.
GAME_XP_UPGRADE = int(os.environ.get('GAME_XP_UPGRADE', '8'))

# El presupuesto del asedio.
#
# Un asedio se juega con **dinero propio**, que empieza en función del nivel y muere con el
# asedio. No es el dinero de la colonia a propósito: si lo fuera, cada intento competiría con
# los edificios y dos derrotas seguidas dejarían al jugador sin nada que hacer. Así una derrota
# sigue costando lo que costaba - tiempo - y el tablero deja de ser «pon todo lo que tengas».
GAME_SIEGE_FUNDS_BASE = Decimal(os.environ.get('GAME_SIEGE_FUNDS_BASE', '120'))
GAME_SIEGE_FUNDS_PER_LEVEL = Decimal(os.environ.get('GAME_SIEGE_FUNDS_PER_LEVEL', '45'))
# Prima por cerrar una oleada, multiplicada por el número de oleada: aguantar la tercera paga
# más que aguantar la primera, así que el dinero llega cuando el tablero se pone difícil.
GAME_SIEGE_WAVE_BONUS = Decimal(os.environ.get('GAME_SIEGE_WAVE_BONUS', '20'))

# Milisegundos que dura un tick de la grabación de una oleada.
#
# El cliente lo necesita para reproducir y el servidor para saber por dónde va el cabezal de
# lectura cuando llega un despliegue en caliente, así que lo decide un solo sitio y viaja en
# /config/. Si los dos lo tuvieran cableado, el bicho sería que las unidades aparecen en un tick
# distinto del que el jugador vio, y no habría forma de notarlo mirando el código.
GAME_SIEGE_TICK_MS = int(os.environ.get('GAME_SIEGE_TICK_MS', '110'))
# Ticks de gracia antes de dar una grabación por vista. Cubre la latencia y una pestaña que se
# quedó atrás; pasado eso, la oleada se liquida sola y el asedio no se puede quedar colgado.
GAME_SIEGE_REPLAY_SLACK = int(os.environ.get('GAME_SIEGE_REPLAY_SLACK', '40'))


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
# Un autómata no se compra: se encuentra. Hay **una** máquina perdida por chasis, y está en un
# sitio distinto para cada colonia — son piezas de tu propio convoy, las que se desviaron en la
# entrada. Ver `terrain.cache_cell`.
#
# La banda de anillos en la que cae cada chasis es la curva de progresión del juego escrita en una
# lista: el Trípode se tiene desde el principio, y para llegar a la Remachadora hay que haber
# empujado diecinueve anillos, que solo se puede con una economía detrás. Cambiar estos números es
# cambiar el ritmo de la partida entera.
# Bandas **estrechas**, de tres anillos. Con una sola máquina por chasis, el ancho de la banda es
# literalmente cuánto terreno hay que barrer para encontrarla: tres anillos son entre cien y
# quinientas celdas, que se recorren con la cámara buscando el destello. La primera versión daba a
# la Remachadora los anillos 19 a 60 y su máquina podía caer en el anillo 50 — defensa cuatrocientas
# mil, inalcanzable — así que el chasis existía y no se podía conseguir.
GAME_CACHE_BANDS = (
    (3, 5, 'cryo'),
    (6, 8, 'mortero'),
    (10, 12, 'zumbador'),
    (14, 16, 'rodillo'),
    (19, 21, 'remachadora'),
)
# El chasis con el que se aterriza, ya montado y dentro de la muralla. Es lo único con lo que se
# puede empezar a tomar terreno, así que no puede estar detrás de un desbloqueo.
GAME_STARTING_CHASSIS = os.environ.get('GAME_STARTING_CHASSIS', 'raso')

# La energía que produce el módulo de aterrizaje, por segundo. Cuarenta y cinco a la hora.
#
# Es el suelo de la economía: con los recursos convertidos en caudal, una colonia sin producción no
# puede sostener ni el taller con el que aterriza, así que no podría construir nada. Esto le da un
# presupuesto de arranque que gastar en los primeros edificios.
GAME_ORIGIN_POWER = Decimal(os.environ.get('GAME_ORIGIN_POWER', '0.0125'))

# ── Las herramientas de depuración ───────────────────────────────────────────
#
# Con esto encendido, el juego acepta que el cliente pida **construir al momento**: sin obra y sin
# cuadrilla. Es para desarrollar — probar una batería o un búnker de verdad cuesta seis horas de
# reloj — y por eso el interruptor está aquí y no en el cliente: el cliente puede pedirlo, pero lo
# concede el servidor. Apagado esto, la petición se ignora y no hay forma de saltarse el reloj.
#
# Se enciende solo en desarrollo. `settings/development.py` lo pone a `True`; en producción, donde
# este módulo se importa sin sobreescribirlo, se queda en `False`.
GAME_DEBUG_TOOLS = os.environ.get('GAME_DEBUG_TOOLS', '') == '1'

# ── La obra ──────────────────────────────────────────────────────────────────
#
# **Los edificios tardan.** Y la decisión de fondo no es cuánto tardan: es cuántas cosas se pueden
# construir a la vez. Con obras en paralelo los tiempos son un impuesto — lanzas las doce y esperas
# — y no cambian ninguna decisión. Con **una sola cuadrilla**, cada temporizador es una elección, y
# en concreto ésta:
#
#     ¿Subo el taller del Trípode, o pongo el banco que lo va a pagar?
#
# Eso es lo que compra la cuadrilla única: que el ejército y la economía compitan por el mismo
# reloj. Y es lo que convierte la Grúa en un edificio de verdad — una celda, para siempre, a cambio
# de que esa competencia se relaje — en vez de una comodidad.
GAME_CREWS = int(os.environ.get('GAME_CREWS', '1'))

# Cuánto crece el tiempo de obra por nivel de taller. Más suave que el coste (1,35) a propósito, y
# eso reparte la partida sin que las dos curvas se pisen: al principio manda el reloj — el dinero
# del nivel 3 lo tienes antes de que la cuadrilla se libere — y al final manda el dinero, porque
# 1,35 se despega de cualquier ingreso que se pueda montar. El tiempo cubre el tramo que el dinero
# no frenaba.
GAME_BUILD_GROWTH = Decimal(os.environ.get('GAME_BUILD_GROWTH', '1.22'))

# Terminar una obra pagando. El precio es lo que queda de obra, en proporción de su coste en
# monedas, multiplicado por esto: **a mal precio a propósito**. Es una salida de emergencia y un
# sumidero de dinero para el juego tardío, no una costumbre. Y escala solo, porque se mide contra
# el coste del propio edificio: apurar el nivel 19 de un taller cuesta una fortuna sin que haya que
# ajustar nada.
GAME_RUSH_FACTOR = Decimal(os.environ.get('GAME_RUSH_FACTOR', '3'))

# Lo que cuesta mudar un edificio, en proporción a lo que costó su obra. Sin esto la ciudad se
# reordena gratis, y entonces la geometría — que es de lo que van la depuradora, la batería y la
# vigía — deja de ser una decisión.
GAME_RELOCATE_SHARE = Decimal(os.environ.get('GAME_RELOCATE_SHARE', '0.25'))

# ── El sector ────────────────────────────────────────────────────────────────
#
# **El mundo se acaba.** Radio 50 en distancia de Chebyshev: 101 × 101, 10.201 celdas, 10.200
# conquistables. No es una cifra elegida por gusto, es donde el juego de verdad termina — medido
# con los seis chasis al nivel 20 y el presupuesto de un jugador veterano:
#
# ```
#   anillo 45   las cuatro celdas de la muestra, ganadas sin perder control
#   anillo 50   ganadas, pero dos de cuatro con el terreno mordido
#   anillo 55   dos de cuatro perdidas
#   anillo 60   las cuatro perdidas
# ```
#
# Poner el borde más lejos sería poner en el mapa celdas que **nadie podrá tomar nunca**, que es
# exactamente la sensación que un mundo finito viene a quitar. Y ponerlo más cerca sería regalar el
# final. Así que el último anillo es el último anillo: cae con todo maximizado y con los edificios
# de conquista puestos, y no antes.
#
# Como beneficio lateral, la simulación deja de mentir. Más allá del anillo 60 la vida de una
# oleada es tan grande que la pelea la decide `MAX_WAVE_TICKS` y no el combate: los bichos no se
# pueden matar pero tampoco llegan, así que el asedio «se gana» por agotamiento del reloj. Con el
# sector cerrado en 50, ese régimen sin sentido no existe.
GAME_WORLD_RADIUS = int(os.environ.get('GAME_WORLD_RADIUS', '50'))

GAME_ORIGIN = (0, 0)
GAME_ORIGIN_NAME = 'Núcleo de la Colonia'

# The origin is also the colony's economic bootstrap, because banks are the only
# source of coins and they cost coins. Without these two the game can dead-end.
#
# The stipend is a capped trickle - insurance against ruin, never a real income.
GAME_STIPEND_RATE = Decimal(os.environ.get('GAME_STIPEND_RATE', '0.1'))
GAME_STIPEND_CAP = Decimal(os.environ.get('GAME_STIPEND_CAP', '200'))
# The market turns a food surplus into coins at a deliberately poor rate: per parcel
# a bank plus the huerto feeding it still beats selling that huerto's food outright.
# That only holds while the price stays under ~0.30; above it, selling food wins and
# banks become pointless. It also assumes both buildings share one level_growth.
GAME_FOOD_PRICE = Decimal(os.environ.get('GAME_FOOD_PRICE', '0.25'))
