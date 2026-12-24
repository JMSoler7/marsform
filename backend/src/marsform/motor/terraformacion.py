"""En qué etapa de terraformación está una celda (`docs/diseno.md` §3).

0 regolito crudo, 1 explanada, 2 suelo húmedo, 3 líquenes y 4 verde con agua. No se guarda: sale de
si la celda es tuya, del nivel de lo que tiene y de cuántas vecinas tuyas la rodean, sin pasar del
tope que pone el planeta (`planeta.tope_de_etapa`).

Es la gemela de `terraformStage` en `frontend/src/game/terraform.js`: si cambia una, cambia la otra,
o el mapa y el visor 3D enseñarán planetas distintos.
"""

# La etapa del Núcleo cuando queda dentro de la muralla, si el planeta llega.
ETAPA_DEL_NUCLEO = 3


def vecinas_propias(x, y, propias):
    """Cuántas de las ocho vecinas de (x, y) están en `propias`, un conjunto de `(x, y)`."""
    return sum(
        (x + dx, y + dy) in propias
        for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy
    )


def etapa(x, y, nivel, propias, tope):
    """La etapa de la celda (x, y), como mucho `tope`. Una que no está en `propias` es regolito."""
    if (x, y) not in propias:
        return 0
    resultado = 1
    if nivel >= 1:
        resultado = 2
    if nivel >= 3:
        resultado = 3
    if vecinas_propias(x, y, propias) >= 5:
        resultado += 1
    return min(4, tope, resultado)
