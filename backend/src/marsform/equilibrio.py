"""El interruptor de los tests de equilibrio: ritmo, plazos y dificultad.

Aparcados desde el 28/12/2026 (el dueño): primero se pule el juego y luego se equilibra. Se saltan
siempre, salvo que se pidan:

    EQUILIBRIO=1 python backend/manage.py test marsform
"""

import os
from unittest import skipUnless

equilibrio = skipUnless(
    os.getenv('EQUILIBRIO'), 'Equilibrio aparcado hasta pulir el juego (EQUILIBRIO=1 para pasarlo)')
