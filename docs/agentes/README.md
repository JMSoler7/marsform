# Los agentes que aportan ideas

Las instrucciones de los agentes del torno que **miran el juego y proponen mejoras**. El torno las lee
de aquí (`master`) en cada vuelta: para cambiar en qué se fijan, basta con editar estos ficheros.

| fichero | agente |
| --- | --- |
| [ux-mapa.md](ux-mapa.md) | UX del mapa |
| [jugabilidad.md](jugabilidad.md) | Jugabilidad de los cinco modos |

## Cómo funciona

1. Con la cola de tareas vacía, a uno de los dos le toca jugar.
2. Deja **una sola issue**, con la etiqueta `ideas` y **tres ideas como mucho**. Mientras esté
   abierta, ese agente no propone nada más.
3. El dueño la contesta en el plano de casa: cada idea, sí o no.
4. Solo las aceptadas se convierten en tareas (`ready-for-agent`), y las hace el constructor.

Entre dos rondas del mismo agente pasan al menos 12 horas. El de equilibrio está pendiente: se
encenderá cuando los modos dejen de cambiar cada día.
