# MarsForm

Conquistar Marte, celda a celda, con autómatas. El diseño manda en [`docs/diseno.md`](docs/diseno.md); cómo se trabaja,
en [`CLAUDE.md`](CLAUDE.md).

## Instalarlo en Android

> El móvil está aparcado: abre, pero ya no se desarrolla ni se prueba. Se juega en el ordenador.

El juego es una app web instalable (PWA): no hay APK ni tienda.

1. Con Tailscale conectado, abre <https://zion-nas.taile94680.ts.net/> en **Chrome** del móvil.
2. Menú **⋮** → **«Instalar aplicación»** (en algunas versiones, «Añadir a pantalla de inicio» →
   «Instalar»).
3. Ábrela desde su icono: a pantalla completa y en horizontal.

No hay que reinstalarla: cada despliegue entra solo, con el aviso «Hay una versión nueva». Sin
conexión abre, pero para jugar hace falta llegar al servidor.

Comprobar que sigue siendo instalable: `npm --prefix frontend run pwa`.
