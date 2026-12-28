# Lista de diseño visual (28/12/2026)

Qué queda por rediseñar para que MarsForm tire a *Starship Troopers*. El dueño va diciendo qué se
diseña; cada tema se prototipa con varias variantes en una página y, elegida una, se pasa al juego.

## Dónde está cada cosa

| qué | dónde |
|---|---|
| Prototipos y esta lista | rama `bichos-siluetas`, carpeta `~/projects/marsform-bichos` |
| Los bichos nuevos, listos para el juego | rama `bichos-guerrero`, carpeta `~/projects/marsform-guerrero` |
| La página de los bichos | `npm --prefix frontend run bichos` (`/bichos-prototipo.html?variante=D`) |
| La página del tirador y la muralla | `npm --prefix frontend run tirador` (`/muralla-prototipo.html?variante=A`) |

`marsform-guerrero` usa las dependencias de `marsform-bichos` por un enlace (`frontend/node_modules`,
que no se sube).

## Decidido

- **Bichos:** la variante D, «Guerrero» (28/12/2026).
- **Tirador:** la línea del **Infante** (variante A), pero **mucho más trabajado** que el prototipo
  (el dueño, 28/12/2026).

## Por decidir

- La muralla: la de la variante A, u otra mezcla (las torres de celosía de la B encajan bien).
- La cámara: la de arriba, por detrás del tirador o las dos con una tecla.

## Lo siguiente

1. Al fusionarse la #582 en `nit`: poner `bichos-guerrero` encima de `nit`, abrir el PR, fusionarlo y
   desplegar. Falta medirlo en un navegador con tarjeta gráfica y en un móvil.
2. Rehacer el Infante con más detalle, con dos o tres propuestas dentro de esa línea.
3. Pasar lo elegido a la #587, que es la que pone las reglas del tirador.

## La muralla (3D)
- [x] Bichos: guerrero, guerrero alfa y tanque (variante D).
- [ ] 1. El tirador (#587): elegida la línea del Infante; falta trabajarlo a fondo.
- [ ] 2. La muralla de la colonia: tres propuestas hechas; falta elegir.
- [ ] 3. Los tramos que se construyen: a medias, cerrado, roído y roto; postes.
- [ ] 4. Los seis autómatas: Trípode, Nevera, Oruga, Zumbador, Rodillo, Remachadora.
- [ ] 5. Los autómatas por nivel, y averiados.
- [ ] 6. Efectos: disparos, explosiones, hielo, sangre, restos en el suelo.
- [ ] 7. El campo: suelo, rocas, nidos y túneles, según el terreno y el anillo.
- [ ] 8. La colonia del fondo y el momento de cerrar la celda.
- [ ] 9. Luz y ambiente: día, noche, tormenta de polvo.
- [ ] 10. Más bichos: volador, artillero de plasma, excavador, reina. Cambian las reglas.

## El mapa y la consola (2D)
- [ ] 11. Bichos y nidos del mapa, a juego con los nuevos.
- [ ] 12. Autómatas del mapa y sus iconos, a juego con el 3D.
- [ ] 13. Muralla y torres del mapa.
- [ ] 14. Edificios (33 en el catálogo), por familias.
- [ ] 15. Interfaz de la partida: tarjetas, mira, avisos, victoria y derrota.
- [ ] 16. Entrada al juego: acceso, registro y carga.
- [ ] 17. Tipografía propia.

## Más adelante
- [ ] 18. Ceniza: sus siete castas, terreno y luz (la variante C «Mantis» puede servir).
- [ ] 19. Los colonos, para el gran hito.

Aparcado por decisión del dueño (#196): el planeta a pie en Godot.
