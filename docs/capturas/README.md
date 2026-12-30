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

`obra-reloj-antes-*.png` y `obra-reloj-despues-*.png`: la chapa de obra del mapa sin y con el tiempo
que falta (#427), en 1280×800 y 390×844. En escritorio, con la ficha abierta, para comparar chapa,
«Ahora» y ficha; en móvil, la pantalla principal (`mapcheck.html?frentes&ahora`). En las de antes,
«Ahora» va diez segundos por delante de la obra: era un dato suelto de la página de prueba.

`apaisado-*-antes.png` y `apaisado-*-despues.png`: el móvil en horizontal (#442), a 844×390 con
pantalla táctil, y `apaisado-principal-915-despues.png` a 915×412. `principal` es la pantalla
principal, `ahora-catalogo` «Construir», `ahora-ficha` una celda libre y `frentes-obra` una obra con
la brigada. Se sacan con `npm --prefix frontend run capturas -- apaisado`, que además falla si la
página se desplaza o un botón mide menos de 44 px para el dedo.

`plegar-*-antes.png`, `plegar-*-despues.png` y `plegar-*-desplegada.png`: la escala del móvil y
«Ahora» plegable (#447), a 915×412, 844×390 y 412×915. La de antes es la pantalla principal; la de
después, «Ahora» plegada (`ahora`), y la desplegada, `principal`.

`511-consola-1280.png`, `511-consola-1920.png` y `511-sector.png`: la consola sin la pestaña Parque
(#511), en 1280×800 (Construir) y 1920×1080 (Ayuda), y el mapa del sector con las cuatro máquinas
que faltan. La del sector se sacó quitando la niebla en el navegador y dando por tenida la Nevera: en
una partida recién empezada no sale ninguna.

`538-gigante-*.png` y `538-libre-*.png`: la ficha de una celda libre con gigante y sin él (#538), en
1280×800 y 1920×1080. Las de 1280 salen de `npm --prefix frontend run capturas -- escritorio
celda-gigante celda-libre`.

`704-*-1280.png`: la ficha de la cochera al elegir mejora, la del taller del Trípode con las suyas y
sus Trípodes mejorados en la batalla (#704).

`852-inicio-*.png` y `852-lados-*.png`: el Núcleo fuera de la muralla al empezar y dentro con las celdas
de sus lados ganadas (#852), en 3D y en 2D, a 1280×800. Las celdas de los lados se dieron en la base
de datos de prueba, sin jugar su conquista.

`853-cerca-*.png` y `853-lejos-*.png`: las celdas atacables marcadas con el ratón junto a la muralla, y
sin marcas con el ratón lejos (#853), en 3D y en 2D, a 1280×800. Las celdas propias y las despejadas se
dieron en la base de datos de prueba.
