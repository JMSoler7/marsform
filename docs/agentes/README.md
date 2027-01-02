# Los agentes que aportan ideas

Las instrucciones de los agentes del torno que **miran el juego y proponen mejoras**. El torno las lee
de aquí (`master`) en cada vuelta: para cambiar en qué se fijan, basta con editar estos ficheros.

| fichero | agente |
| --- | --- |
| [combates.md](combates.md) | Combates: que los cinco modos sean divertidos y distintos |
| [numeros.md](numeros.md) | Números: la dificultad y la economía, con las partidas jugadas |
| [contenido.md](contenido.md) | Contenido: qué hay nuevo por descubrir según avanzas |

Son estos tres desde el 2/1/2027 (el dueño). Antes eran UX del mapa, Jugabilidad y Dificultad.

## Primero, preguntar

El dueño, 2/1/2027: **antes de hacer nada, la pregunta va al plano de casa y la contesta él.** Vale para los
tres y para cualquier cambio, también los pequeños, los que parecen evidentes y los que ya están escritos en
una issue abierta.

- Una ronda acaba en una pregunta con opciones, nunca en un cambio, una tarea ni una rama.
- Sin respuesta no hay permiso: se espera, y no se pregunta lo mismo de otra manera.
- Se hace lo que ha contestado y nada más. Si al hacerlo sale otra duda, es otra pregunta.

## Cómo funciona

1. Con la cola de tareas vacía, a uno de ellos le toca.
2. Deja **una sola issue**, con la etiqueta `ideas` y **tres ideas como mucho**. Mientras esté
   abierta, ese agente no propone nada más.
3. El dueño la contesta en el plano de casa: cada idea, sí o no.
4. Solo las aceptadas se convierten en tareas (`ready-for-agent`), y las hace el constructor.

Entre dos rondas del mismo agente pasan al menos 12 horas. El de números
no juega: lee las partidas de verdad con `python backend/manage.py partidas`.
