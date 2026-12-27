# Capturas

`planeta-cuatro-momentos.png`: el mismo sitio del visor 3D en cuatro momentos (de izquierda a
derecha y de arriba abajo): el Marte de hoy, hielo en el cráter, agua líquida y agua con algas. Se
saca con `bash planeta/scripts/tira.sh partida.json salida.png`.

`construir-antes-*.png` y `construir-despues-*.png`: «Construir» con el catálogo entero (21 fichas),
antes y después de las pestañas por familia (#254), en 1280×800 y 390×844. La de después es la
pestaña más larga, «Máquinas». Se sacan con `npm --prefix frontend run capturas`.

`brigada-*-antes-*.png` y `brigada-*-despues-*.png`: un taller del Trípode con su cochera (#424),
en 1280×800 y 390×844. `brigada` es la pantalla principal con dos obras y un Trípode libre;
`brigada-abrir`, la ficha antes de abrir; `brigada-mover`, la tira desplegada sin ninguno libre. Se
sacan con `npm --prefix frontend run capturas` (las páginas `frentes*`).
