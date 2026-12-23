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
# Medido con `manage.py runway` —una partida entera de un jugador racional en un cuarto de segundo—:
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
# empujado catorce anillos, que solo se puede con una economía detrás. Cambiar estos números es
# cambiar el ritmo de la partida entera.
# Bandas **estrechas**, de tres anillos. Con una sola máquina por chasis, el ancho de la banda es
# literalmente cuánto terreno hay que barrer para encontrarla: tres anillos son entre cien y
# quinientas celdas, que se recorren con la cámara buscando el destello. La primera versión daba a
# la Remachadora los anillos 19 a 60 y su máquina podía caer en el anillo 50 — defensa cuatrocientas
# mil, inalcanzable — así que el chasis existía y no se podía conseguir.
#
# ── Lo que hay enterrado, y no son solo autómatas ────────────────────────────
#
# Cada entrada es `(anillo desde, anillo hasta, clave, cuántos)`. Las bandas **pueden solaparse**:
# `terrain.cache_map` reparte todo de una vez y empuja un hallazgo a la celda de al lado si la suya
# está ocupada, así que la lista describe la progresión que se quiere y no un rompecabezas de
# anillos libres.
#
# Los seis chasis van de uno, porque encontrar *la* máquina es el juego. Los edificios van de
# varios, y ahí el número es la palanca.
#
# El ancho de la banda es **cuántas celdas hay que barrer por hallazgo**, y de eso hay presupuesto:
# unas quinientas, que es lo que se recorre con la cámara buscando el destello. Por eso las bandas
# de lejos son estrechas aunque den lo mismo de ancho que las de cerca — el anillo 20 tiene ocho
# veces más celdas que el 3. La prueba `test_no_band_is_out_of_reach` lo comprueba en celdas y no en
# anillos, que es lo que de verdad se busca.
#
# * **Grúa, tres.** Cada una es una cuadrilla, o sea el reloj de la colonia — con las tres se pasa
#   de una obra a la vez a cuatro. Por eso no están juntas: una cerca (anillos 2-9, dos de ellas) y
#   una lejos (13-17). Así el ritmo se afloja por escalones y no de golpe, y el escalón se paga
#   siempre con la misma moneda: un asedio en una celda concreta. Se dejaron de poder construir el
#   día que se pudieron encontrar — comprar cuadrillas con dinero era comprar el ritmo del juego.
# * **Vigía, tres.** Ve siete celdas y no pelea, así que no mueve la frontera: lo que da es mapa. Y
#   el mapa solo vale mientras haya mapa por ver, de ahí que la última esté en el 16-19 y no más
#   lejos. Que sean tres y colocadas por el sorteo hace además que **mudarlas** signifique algo.
# * **Recolector, uno.** «Al nivel del segundo autómata», así que 4-6, solapando con el cryo. Es
#   comodidad pura — cobrar todos los bancos de una vez — y por eso tiene que ser un premio y no
#   un edificio de catálogo: el juego enseña primero que cobrar es ir al banco, y luego te deja
#   comprar la excepción con un asedio.
#
# ── La escalera se ha acortado, y por qué ────────────────────────────────────
#
# Los cuatro chasis de combate estaban en el 6-8, el 10-12, el 14-16 y el 19-21, y esa es la lista
# que hacía que el juego se acabara pronto sin acabarse nunca: medido con `manage.py balance`, un
# taller de Trípodes de nivel 5 ya llega al anillo 12 y uno de nivel 10 al 19, así que el Rodillo y
# la Remachadora aparecían mucho después de que su terreno estuviera conquistado — y como no había
# ni una celda que pidiera algo que no fuera un Trípode, tampoco hacían falta. Seis chasis, uno en
# uso.
#
# Ahora las dos mitades de esa pinza se han movido a la vez:
#
# * **Las cerraduras.** Tres guarniciones piden herramienta y no nivel: El Velo en el anillo 10, La
#   Coraza en el 12, La Prole en el 14 (ver `bichos.ROSTERS`).
# * **Las llaves, antes.** El Mortero al 5-7, el Zumbador al 7-9, el Rodillo al 10-12 y la
#   Remachadora al 14-16. Cada llave queda enterrada **antes** de que aparezca la cerradura que
#   abre, que es la diferencia entre una decisión y un peaje; lo comprueba
#   `TraitTests.test_every_locked_roster_arrives_after_its_key`.
#
# Y de paso las bandas de lejos se estrechan solas: el anillo 20 tiene ocho veces más celdas que el
# 3, así que traer un hallazgo del 19-21 al 14-16 no es solo tenerlo antes, es tener que barrer la
# mitad de campo para encontrarlo.
GAME_CACHE_BANDS = (
    (3, 5, 'cryo', 1),
    (4, 6, 'recolector', 1),
    (2, 6, 'grua', 2),
    (5, 7, 'mortero', 1),
    (7, 9, 'zumbador', 1),
    (6, 10, 'vigia', 2),
    (10, 12, 'rodillo', 1),
    (13, 17, 'grua', 1),
    (14, 16, 'remachadora', 1),
    (16, 19, 'vigia', 1),
)
# ── la escalera de los componentes ──────────────────────────────────────────
#
# **Cada chasis se sostiene con un componente, y su fábrica se desbloquea con él.**
#
# Ésta es la economía del juego, y sustituye a la cadena de agua y comida — que existía para que un
# pozo regara un huerto que alimentaba un banco: tres eslabones cuyo único final era dinero, sin una
# sola decisión dentro (el orden estaba forzado y siempre se construían los tres).
#
# La regla nueva: **un taller consume el componente de su chasis y los de todos los anteriores**, y
# el consumo sube con la serie (1,35 por nivel, como el resto del consumo). Así que subir un Trípode
# obliga a ampliar la fábrica de piezas, y montar una Remachadora pide la cadena entera en pie.
# Elegir qué edificio toca ahora —otro banco, o la fábrica que deja subir el taller— es el juego.
#
# Y la fábrica del tramo N **solo se puede construir si su chasis ya está desenterrado**: el
# desbloqueo sigue siendo del mapa, ver `Player.knows`. El orden de la tupla es el orden de la
# escalera, y coincide con el de los hallazgos en `GAME_CACHE_BANDS`.
#
#     (chasis, recurso, fábrica)
GAME_COMPONENT_LADDER = (
    ('raso', 'parts', 'piezas'),
    ('cryo', 'coolant', 'refrigerante'),
    ('mortero', 'blast', 'explosivos'),
    ('zumbador', 'optics', 'opticas'),
    ('rodillo', 'fluid', 'hidraulica'),
    ('remachadora', 'rivets', 'remaches'),
)

# Las piezas que trae el módulo de aterrizaje, por segundo. **Cero, y es una decisión.**
#
# Esto empezó en veinte a la hora, copiando lo que `GAME_ORIGIN_POWER` hace con la electricidad: se
# aterriza con un Trípode montado y el Trípode consume piezas, así que sin pañol la colonia nace en
# rojo. Con el pañol, el Trípode subía dos o tres series **gratis** antes de que la fábrica de
# piezas
# hiciera falta para nada — y eso es justo lo contrario de lo que la escalera de los componentes
# viene a hacer: el primer taller de piezas era un edificio que se construía cuando ya no importaba.
#
# Así que la colonia **nace en rojo de piezas**, a propósito. Lo que eso significa está contado y no
# es un castigo: el Trípode del aterrizaje funciona porque *ya venía montado* —no lo has fabricado
# tú—, y en el momento en que quieras algo más que ese Trípode de serie 1 hace falta una fábrica. El
# tour del arranque acaba justo ahí: placa, banco, **fábrica de piezas**, y ahora sí, sube el
# taller.
#
# La regla del margen lo permite sin trucos: `can_support` compara **antes contra después**, así que
# desde el rojo se puede construir todo lo que no lo empeore —la placa, el banco, la propia fábrica—
# y lo único que queda cerrado es subir el taller, que es lo que la fábrica viene a abrir. Se queda
# como ajuste en vez de borrarse porque las pruebas lo suben para no tener que montar una fábrica.
GAME_ORIGIN_PARTS = Decimal(os.environ.get('GAME_ORIGIN_PARTS', '0'))

# El chasis con el que se aterriza, ya montado y dentro de la muralla. Es lo único con lo que se
# puede empezar a tomar terreno, así que no puede estar detrás de un desbloqueo.
GAME_STARTING_CHASSIS = os.environ.get('GAME_STARTING_CHASSIS', 'raso')

# La energía que produce el módulo de aterrizaje, por segundo. Cuarenta y cinco a la hora.
#
# Es el suelo de la economía: con los recursos convertidos en caudal, una colonia sin producción no
# puede sostener ni el taller con el que aterriza, así que no podría construir nada. Esto le da un
# presupuesto de arranque que gastar en los primeros edificios.
GAME_ORIGIN_POWER = Decimal(os.environ.get('GAME_ORIGIN_POWER', '0.0125'))

# ── Cómo se conquista: la obra o el asedio ───────────────────────────────────
#
# **Dos modelos de conquista, y solo uno encendido.**
#
# `operations` — el que se juega. Tomar una celda es una obra en el mapa: una brigada de máquinas
# plantada en el sitio, cuatro fases, contratiempos, y el reloj corriendo. Ver `operations.py`.
#
# `siege` — el tower defence: la celda se toma en un tablero aparte, aguantando tres oleadas. Está
# **entero y probado**, no se ha borrado ni una línea, y este interruptor lo devuelve. La razón de
# que no sea el modo por omisión no es que estuviera mal: es que sacaba al jugador del mapa justo en
# el momento de decidir, y el mapa es lo mejor que tiene el juego.
#
# Lo que el interruptor decide es **por qué puerta se entra**: `sieges/start/` contesta 409 en modo
# obra y `operations/start/` contesta 409 en modo asedio. Todo lo demás de cada modelo sigue en pie,
# así que cambiar la variable y recargar basta — no hay migración, ni datos que convertir, y una
# partida a medias conserva lo que tenga abierto (una obra o un asedio) hasta que lo cierre.
GAME_CONQUEST_MODE = os.environ.get('GAME_CONQUEST_MODE', 'operations')

# ── La obra de conquista ─────────────────────────────────────────────────────
#
# Máquina-segundos de trabajo por punto de defensa de la celda. Es **el reloj de la conquista**, y
# la cifra sale de ponerla al lado de los otros dos relojes que el juego ya tiene: una placa solar
# tarda un minuto y un banco una hora.
#
#   anillo  defensa   una máquina nv1   tres máquinas nv5
#        1      5,0            5 min             40 s
#        5     15,3           15 min            2,6 min
#       12     73,0           73 min             12 min
#       20    435,0            7,2 h            1,2 h
#
# Lo que se busca es que la frontera cercana se tome en lo que dura un recado y la lejana sea una
# tarde de dos o tres frentes. Si hay que moverla, esta es la única palanca: el reparto entre fases
# y el rendimiento por nivel están en `operations.py`.
GAME_OPERATION_WORK = Decimal(os.environ.get('GAME_OPERATION_WORK', '60'))

# ── La prisa de la apertura ──────────────────────────────────────────────────
#
# **Mientras la colonia no se sostenga, las obras van seis veces más rápido.**
#
# La cifra de arriba está bien para una partida en marcha y es un desastre para el primer minuto: la
# celda más blanda del anillo 1 cuesta cinco minutos de una máquina, y cinco minutos es lo que tarda
# en cerrar el juego alguien que acaba de aterrizar. La primera conquista no es contenido, es **el
# tutorial**: hay que poder hacerla, verla terminar, construir lo que da, y volver a por otra — todo
# eso antes de que la paciencia se acabe.
#
# Y la condición no es un contador de celdas, es **la cadena**: placa, pozo, huerto y banco.
# Mientras falte alguno, la colonia no se sostiene y el planeta le hace un descuento; con los cuatro
# en pie, la prisa se acaba. Eso apaga el descuento exactamente cuando el tour del arranque
# termina — el mismo momento, sin dos reglas que puedan discrepar — y de paso que el jugador que se
# salta la cadena para farmear celdas baratas se quede sin economía, que es su problema.
#
#     con la cadena a medias   la celda más blanda del anillo 1 son ~22 s de una máquina, 11 de dos
#     con la cadena montada    los cinco minutos de siempre
#
# Doce y no seis, y la razón es el tour: cuatro conquistas de veinte segundos son un minuto y medio
# de tutorial, y de cincuenta eran tres minutos y medio de barras. La apertura no es contenido — es
# la clase de conducir — y lo que tiene que enseñar es el bucle, no la paciencia.
#
# Es la misma clase de regla que `siege.LEARNING_RINGS`, que da los dos primeros anillos siempre en
# el mismo tablero: la apertura se trata aparte a propósito.
#
# Y tiene tope de celdas, que es el cinturón: sin él, una colonia que nunca construyera nada
# conquistaría a este ritmo para siempre. Ocho es la cadena más el aterrizaje y algo de sitio.
GAME_OPERATION_HASTE = Decimal(os.environ.get('GAME_OPERATION_HASTE', '12'))
GAME_OPERATION_OPENING = int(os.environ.get('GAME_OPERATION_OPENING', '8'))

# **Y la prisa se apaga en rampa, no de golpe.**
#
# Se midió jugando la primera hora con un robot (`tests_hour.py`) y el resultado fue un acantilado:
# el tutorial va a ÷12 y en el instante en que la cadena queda en pie el trabajo se multiplica por
# doce. La cuarta celda de una partida tarda cinco segundos y la quinta setenta, y eso es justo el
# momento en el que el jugador acaba de aprender a jugar y quiere jugar.
#
# La rampa es por celdas conquistadas, que es la medida de «lo lejos que has llegado» que este juego
# usa para todo. Cada tramo dura lo que dura ir a buscar la primera máquina enterrada — unas cinco o
# seis celdas — así que la prisa acompaña el primer viaje y se apaga cuando ya hay colonia:
#
#     celdas     divisor    lo que tarda la celda blanda del anillo 1 con dos Trípodes
#     cadena a medias  12     5 s      (el tour)
#     hasta 6           4     16 s
#     hasta 12          2     33 s
#     más               1     66 s     (el precio de siempre)
GAME_OPERATION_RAMP = (
    (6, Decimal('4')),
    (12, Decimal('2')),
)

# Aquí estaba `GAME_OPENING_BUILD_CAP`, el tope de dos minutos del reloj de una obra de construcción
# mientras la cadena no estuviera en pie. Se ha ido porque dos minutos por edificio siguen siendo
# ocho de reloj mirando una barra en la única parte del juego que hay que aprender: en la apertura,
# **construir es instantáneo**. Ver `operations.opening_build`, que es donde vive ahora la regla — y
# el aviso de que esto solo pasa ahora lo da el tour y la ficha del catálogo.

# Cuántas obras se pueden tener abiertas a la vez.
#
# **Ocho**, y aquí decía tres. El argumento de los tres era bueno cuando se escribió: «con una, la
# brigada entera va siempre al mismo sitio y no hay nada que repartir; con muchas, la pantalla es una
# lista de barras y ninguna decisión». Lo que ha cambiado no es la opinión, es el juego:
#
# * **Abrir una obra dejó de ser gratis.** Cuando el tope se escribió, una obra se abría vacía y el
#   jugador la iba llenando; hoy abrir **manda una máquina de cada oficio que la celda pide** (ver
#   `views._open_operation`), así que el límite de verdad son las plazas de los talleres. Con quince
#   máquinas y celdas de una a cuatro fases, la brigada se agota sola entre la cuarta y la octava
#   obra: el tope ya no elegía nada, solo llegaba antes.
# * **Y hay una forma legítima de jugar que bloqueaba**: marcar celdas con Ctrl y dejar la colonia
#   conquistando mientras no estás (`views.start_operations`). Con tres, esa función abre tres.
#
# Sigue habiendo tope, y por lo que decía la frase original: cuarenta barras en pantalla no son una
# decisión. Ocho es lo que cabe leído de un vistazo en el mapa y por encima de lo que la brigada
# suele poder sostener, así que quien manda es la cuadrilla y no la constante.
GAME_OPERATION_FRONTS = int(os.environ.get('GAME_OPERATION_FRONTS', '8'))

# Lo que suma cada nivel de taller al rendimiento de su máquina, y lo que multiplica hacer su
# oficio. Con 0,4 una máquina de nivel 10 rinde 4,6 veces una recién montada.
#
# El factor del oficio ya **no es una ventaja, es la condición**: fuera de su fase una máquina rinde
# cero, así que este dos es la calibración con la que se midió `GAME_OPERATION_WORK` y no un premio
# comparativo. Ver `operations.machine_yield` para por qué la ayuda a medias se fue.
GAME_OPERATION_YIELD_STEP = Decimal(os.environ.get('GAME_OPERATION_YIELD_STEP', '0.4'))
GAME_OPERATION_VERB_FACTOR = Decimal(os.environ.get('GAME_OPERATION_VERB_FACTOR', '2'))

# Lo que cuesta cruzar un contratiempo sin la máquina que pide, en proporción al trabajo de su
# fase. Un cuarto: se nota, se puede pagar, y no convierte una obra en dos.
GAME_OPERATION_SETBACK = Decimal(os.environ.get('GAME_OPERATION_SETBACK', '0.25'))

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
# **El mundo se acaba, y ahora es pequeño.** Radio 20 en distancia de Chebyshev: 41 × 41, 1.681
# celdas, 1.680 conquistables.
#
# Estuvo en 50 —10.201 celdas— y esa cifra se midió cuando la conquista era un asedio: era el anillo
# donde un ejército máximo empezaba a perder. Con la conquista convertida en obra, se volvió a medir
# con `manage.py runway`, que juega una partida entera de un jugador racional, y lo que salió fue esto:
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
# convoy entero y los cinco tramos de arena.
#
# La sensación de terraformar sale de que **cada celda cueste**, no de que haya diez mil.
#
# Como beneficio lateral, la simulación deja de mentir. Más allá del anillo 60 la vida de una
# oleada es tan grande que la pelea la decide `MAX_WAVE_TICKS` y no el combate: los bichos no se
# pueden matar pero tampoco llegan, así que el asedio «se gana» por agotamiento del reloj. Con el
# sector cerrado en 50, ese régimen sin sentido no existe.
GAME_WORLD_RADIUS = int(os.environ.get('GAME_WORLD_RADIUS', '20'))

GAME_ORIGIN = (0, 0)
GAME_ORIGIN_NAME = 'Núcleo de la Colonia'

# ── la arena y el autómata humanoide ────────────────────────────────────────
#
# **Una de cada N celdas esconde un cofre**, y con ella una pelea. Es la densidad de la única parte
# del juego que se juega con las manos, así que es la cifra que decide cuánto hay que andar entre una
# y la siguiente: con 14, un anillo de radio 10 (80 celdas) trae unas seis.
GAME_CHEST_ODDS = int(os.environ.get('GAME_CHEST_ODDS', '14'))
# Lo que paga una arena **además** de lo que paga la celda, y sube con el tramo: el botín de la celda
# por este factor, y esta experiencia para el autómata. Ver `arena.prize`.
GAME_ARENA_LOOT = Decimal(os.environ.get('GAME_ARENA_LOOT', '2'))
GAME_ARENA_XP = int(os.environ.get('GAME_ARENA_XP', '45'))

# ── las ranuras de partida ───────────────────────────────────────────────────
#
# Cuántas colonias puede tener una cuenta a la vez. Tres, y el número no es arbitrario: son las que
# caben en una pantalla de selección sin que haya que desplazarla, y son suficientes para lo que se
# pedía — una partida en marcha, una para probar otra apertura, y una libre.
#
# Cada ranura es un planeta distinto: la semilla del mapa sale de la clave primaria de la partida
# (`Player.map_seed`), así que dos ranuras de la misma cuenta no comparten ni los hallazgos.
GAME_SLOTS = int(os.environ.get('GAME_SLOTS', '3'))

# The origin is also the colony's economic bootstrap, because banks are the only
# source of coins and they cost coins. Without these two the game can dead-end.
#
# The stipend is a capped trickle - insurance against ruin, never a real income.
GAME_STIPEND_RATE = Decimal(os.environ.get('GAME_STIPEND_RATE', '0.1'))
GAME_STIPEND_CAP = Decimal(os.environ.get('GAME_STIPEND_CAP', '200'))
# Aquí estaba `GAME_FOOD_PRICE`, el precio al que el mercado del Núcleo compraba comida. Se fue con
# el mercado —tiene su epitafio al final de `views.py`— y ahora también con la comida: la economía
# es
# la escalera de los componentes y no hay existencias de nada que vender. Ver `Resource`.
