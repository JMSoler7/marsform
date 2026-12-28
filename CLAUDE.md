# MarsForm: instrucciones para quien trabaja en el código

Vale para cualquier sesión, y sobre todo para **el torno de noche**: el agente
que trabaja solo en zion, una issue cada vez (ver `docs/diseno.md` §10).

## Antes de tocar nada

1. **Lee `docs/diseno.md` entero.** Manda sobre todos los demás documentos de
   `docs/`, que son historia: valen por los porqués y las medidas, pero si
   contradicen el diseño, gana el diseño. Su sección 1 dice qué sigue vigente
   de cada uno.
2. **Lo que está en la sección 12 de `docs/diseno.md` («Lo que queda abierto»)
   no lo decides tú.** Si la issue te obliga a decidirlo, para y dilo.
3. Todo en **castellano**: código nuevo, comentarios, documentos, commits y
   textos de la interfaz (la interfaz tiene algunos nombres en inglés entre
   paréntesis en `GLOSSARY`/docs; respeta los que ya existen).

## Cómo se trabaja

- **Una issue, una rama, un cambio pequeño.** No arregles de paso lo que la
  issue no pide; si ves algo, menciónalo en el resumen final.
- **Ramas desde `master`**, y los PR contra `master`: es la única rama buena y la
  que se juega en zion (decidido por el dueño el 28/12/2026). `nit` ya no se usa.
- **Commits**: si trabajas en el torno de noche, **no hagas commits**; al
  acabar, el torno guarda tus cambios en un commit con tu resumen. En una
  sesión normal, mensajes en castellano explicando el porqué, como los del
  historial.
- **El equilibrio, más adelante** (el dueño, 28/12/2026): primero se pule el juego. Pon cifras
  razonables a ojo; no midas la curva (`muralla:mide`, `simular`, `calibra_muralla`) ni ajustes
  para cumplir porcentajes, duraciones o plazos, salvo que la issue lo pida. Sus tests llevan
  `@equilibrio` (`equilibrio.py`) y se saltan. Si uno sin marcar falla solo por una cifra de
  equilibrio, márcalo, sin borrarlo ni cambiar lo que comprueba, y dilo en el resumen.
- **Solo escritorio.** El móvil está aparcado (`docs/diseno.md` §17, punto 7): no borres lo que hay,
  pero no lo desarrolles, no lo adaptes a lo nuevo y no lo pruebes ni saques capturas de él.
- **No añadas dependencias** (Pipfile, package.json) salvo que la issue lo pida.
- **No toques `docs/diseno.md`** salvo que la issue lo pida explícitamente.
- Las migraciones: si cambias modelos, crea la migración con
  `python manage.py makemigrations marsform` y comprueba que `migrate` pasa.

## Cómo se comprueba

La batería entera de tests tarda varios minutos. **En el torno de noche, la comprobación final
(tests enteros, migraciones y build) la pasa el torno al acabar**: tú no la repitas.

Mientras trabajas, desde la raíz del repositorio (`PYTHONPATH` ya apunta a `backend/src`):

```bash
python backend/manage.py test marsform.tests_visor            # solo el módulo de tests de lo que tocas
python backend/manage.py test marsform -k reservas            # o los tests cuyo nombre lo contiene
python backend/manage.py makemigrations --check --dry-run marsform   # si has tocado modelos
npm --prefix frontend run build                                # solo si has tocado frontend/, una vez al final
```

- **Tests:** solo los de lo que cambias, y los que escribas nuevos. La batería entera, nunca en
  el torno (la pasa él); fuera del torno, una vez al final, con `--parallel 4`.
- **Simulador:** solo si la issue lo pide.
- **Build del frontend:** solo si has tocado `frontend/`, y una vez.

Si tocas `planeta/` (el 3D en Godot), además:

```bash
bash planeta/scripts/exporta.sh                    # la exportación web sale entera
bash planeta/scripts/captura.sh /tmp/planeta.png   # y MIRA la captura con Read
```

Godot está en el `PATH` como `godot` (4.8). Para renderizar sin monitor, `amb-pantalla
godot --path planeta --rendering-driver opengl3 --write-movie /tmp/x.png --quit-after 5`;
`--headless` no pinta nada. Escribe las órdenes sin variables (`godot`, no `$GODOT`): con una
variable dentro, el torno deniega la orden. Los scripts se lanzan con `bash ruta`, así no hace
falta que tengan permiso de ejecución.

Si un test falla y no es por tu cambio, dilo en el resumen; no lo «arregles»
cambiando lo que comprueba. Un test que fija una regla del juego solo se
cambia si la issue cambia esa regla.

## Al acabar

Tu último mensaje es el resumen que irá en el PR. Termina **siempre** con una
línea que empiece por `NOVEDAD:` y una frase para el jugador, sin jerga de
código, que saldrá en el registro de novedades del juego. Por ejemplo:

```
NOVEDAD: La arena y el robot se han retirado; los cofres ahora aparecen al terminar la obra.
```

Si el cambio no se nota jugando (una limpieza, un movimiento de código),
escribe igualmente una frase breve de qué ha cambiado por dentro, sin jerga,
marcada así:

```
NOVEDAD (interno): Las castas de los bichos se describen ahora en un fichero de datos.
```

Todo lo que se fusiona sale en el historial de versiones del juego: lo interno,
con la marca «Por dentro».
