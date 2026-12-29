# Lista de diseño visual (28/12/2026)

Qué queda por rediseñar para que MarsForm tire a *Starship Troopers*. El dueño va diciendo qué se
diseña; cada tema se prototipa con varias variantes en una página y, elegida una, se pasa al juego.

## Dónde está cada cosa

Las propuestas de todos los temas están en la rama `propuestas-visuales`, en `frontend/src/propuestas/`.
Esa rama no se fusiona: de ahí se copia lo elegido, y lo demás se tira. Para verlas:
`npm --prefix frontend run dev` y `/propuestas.html?tema=TEMA&v=LETRA&vista=VISTA`. Todo lo elegido de la
batalla, junto: `?tema=elegido&v=A1&vista=partida` (`A2` y `A3`, noche y tormenta; `vista=lejos`, un
anillo lejano). Hace falta un caso de partida: `scripts/propuestas.mjs` lo sirve y saca la captura.

## Decidido por el dueño (28/12/2026)

| tema | elegido | dónde |
|---|---|---|
| Bichos | D, «Guerrero» | ya en el juego (#593) |
| 1 Tirador | A, de línea | `tirador.js` |
| 2 y 3 Muralla y tramos | C, «Presa» | `muralla.js` |
| 4 y 5 Autómatas | B, «Militar» | `automatas.js` |
| 6 Efectos | A, cine bélico, **más gore** | `mundo.js`: `efectos('A')` y `gore` |
| 7 Campo | A, «Cañones»; **los cráteres no tocan el muro** | `mundo.js`: `campo('A')` |
| 8 Colonia y cierre | A, «Invernaderos» | `mundo.js`: `colonia('A')` |
| 9 Luz | A1 día, A2 noche con focos y A3 tormenta de polvo | `mundo.js`: `luz` |
| 10 Bichos nuevos | B, «Coraza» (solo el dibujo) | `bichos.js` |
| 12 Autómatas del mapa e iconos | A, «Tinta» | `mapa.js` |
| 13 Muralla del mapa | C, «Presa» | `mapa.js` |
| 14 Edificios | A, «Blindados» | `edificios.js` |
| 15, 16 y 17 Interfaz, entrada y letra | B, «Visor»: Chakra Petch y Share Tech Mono | `docs/prototipos/visor/` |
| 18 Ceniza | B, «Caparazón» | `bichos.js`: `ceniza` |
| 19 Colonos | A, trajes espaciales | `colonos.js` |

## Por decidir

- La cámara: la de arriba, por detrás del tirador o las dos con una tecla.
- Qué hacen los bichos nuevos (10): cambian las reglas.

## La muralla (3D)
- [x] Bichos: guerrero, guerrero alfa y tanque (variante D).
- [x] 1. El tirador: A, «De línea», en el juego (#650).
- [x] 2. La muralla de la colonia: C, «Presa», en el juego (#650).
- [x] 3. Los tramos que se construyen: a medias, cerrado, roído y roto; postes (#650).
- [x] 4. Los seis autómatas: B, «Militar», en el juego (#651).
- [x] 5. Los autómatas por nivel, y averiados (#651).
- [x] 6. Efectos: disparos, explosiones, hielo, sangre, restos en el suelo.
- [x] 7. El campo: suelo, rocas, nidos y túneles, según el terreno y el anillo: A, «Cañones» (#653).
- [x] 8. La colonia del fondo y el momento de cerrar la celda: A, «Invernaderos» (#653).
- [x] 9. Luz y ambiente: A1 día, A2 noche con focos y A3 tormenta de polvo, una por celda (#654).
- [ ] 10. Más bichos: volador, artillero de plasma, excavador, reina. Cambian las reglas.

## El mapa y la consola (2D)
- [x] 11. Bichos y nidos del mapa, a juego con los nuevos.
- [x] 12. Autómatas del mapa y sus iconos: A, «Tinta», en el juego (#657).
- [x] 13. Muralla y torres del mapa: C, «Presa», y los tramos a medias (#657).
- [x] 14. Edificios (33 en el catálogo): A, «Blindados», en el mapa y en «Construir» (#658).
- [x] 15. Interfaz de la partida: tarjetas, mira, avisos, victoria y derrota: B, «Visor», en el juego (#655).
- [x] 16. Entrada al juego: acceso, registro y carga: B, «Visor», en el juego (#656).
- [x] 17. Tipografía propia: Chakra Petch y Share Tech Mono, dentro del juego (#655).

## Más adelante
- [ ] 18. Ceniza: sus siete castas, terreno y luz (la variante C «Mantis» puede servir).
- [ ] 19. Los colonos, para el gran hito.

Aparcado por decisión del dueño (#196): el planeta a pie en Godot.
