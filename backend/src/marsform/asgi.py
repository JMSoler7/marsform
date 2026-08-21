"""ASGI config for the marsform project.

https://docs.djangoproject.com/en/4.2/howto/deployment/asgi/

Aquí vivía un enrutador de dos protocolos: HTTP y un websocket que difundía los cambios del mapa a
todos los jugadores conectados. Se ha ido con el multijugador — **este juego es de un jugador**, así
que no hay a quién avisar: los cambios de tu mapa te los devuelve la propia petición que los hizo.
Con el websocket se fueron `broadcast.py`, `consumers.py`, `routing.py` y la capa de canales.
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'marsform.settings.development')

application = get_asgi_application()
