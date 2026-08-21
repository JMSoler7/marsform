import os
import sys
import socket

from colorlog import default_log_colors

from .common import *  # NOQA F401,F403
from .common import CACHES
from .common import INSTALLED_APPS
from .common import MIDDLEWARE
from .common import STORAGES

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "GENERATE")
DEBUG = True
# Las herramientas de depuración del juego: construir al momento, sin obra y sin cuadrilla. Ver
# `GAME_DEBUG_TOOLS` en common.py — el interruptor lo enseña el mapa, pero lo concede el servidor.
GAME_DEBUG_TOOLS = True
ALLOWED_HOSTS = ["*"]

# TO GET CORRECT INTERNAL_IPS IN DOCKER
hostname, _, ips = socket.gethostbyname_ex(socket.gethostname())
INTERNAL_IPS = [ip[:-1] + "1" for ip in ips] + ["127.0.0.1", "10.0.2.2"]


default_log_colors.update(
    {
        "DEBUG": "blue",
        "INFO": "reset",
        "CRITICAL": "purple",
    }
)

EMAIL_HOST = os.getenv("DJANGO_EMAIL_HOST", default="localhost")
EMAIL_PORT = os.getenv("DJANGO_EMAIL_PORT", default="25")
EMAIL_HOST_USER = os.getenv("DJANGO_EMAIL_HOST_USER", default="user")
EMAIL_HOST_PASSWORD = os.getenv("DJANGO_EMAIL_HOST_PASSWORD", default="pswd")

CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL")

CACHES["default"]["BACKEND"] = "django.core.cache.backends.dummy.DummyCache"

STORAGES["default"] = {
    "BACKEND": "django.core.files.storage.FileSystemStorage",
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "color": {
            "class": "colorlog.ColoredFormatter",
            "format": "%(green)s%(bold)s%(asctime)s.%(msecs)03d%(reset)s"
            " %(log_color)s%(bold)s%(levelname)s"
            " [%(name)s:%(module)s:%(funcName)s:%(lineno)s]%(reset)s"
            " %(log_color)s%(message)s",
            "datefmt": "%H:%M:%S",
        },
    },
    "handlers": {
        "stdout": {
            "formatter": "color",
            "class": "logging.StreamHandler",
            "stream": sys.stdout,
        },
        "null": {
            "class": "logging.NullHandler",
        },
    },
    "root": {
        "handlers": ["stdout"],
        "level": os.getenv("DJANGO_LOG_LEVEL", default="WARNING"),
    },
    "loggers": {
        "parso": {
            "handlers": ["null"],
            "level": "INFO",
            "propagate": True,
        },
    },
}
