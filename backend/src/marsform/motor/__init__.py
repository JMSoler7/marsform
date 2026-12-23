"""El motor: las reglas del juego, sin servidor ni base de datos.

Ver `docs/diseno.md` §10. Nada de aquí importa `django.db` ni `marsform.models` (lo comprueba
`tests_motor.py`): se trabaja con objetos sencillos, y la hora y las cifras de configuración llegan
como argumentos. Los modelos cargan, llaman y guardan.
"""
