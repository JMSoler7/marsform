const SEGMENTOS = 20

/** La carga de una celda o de un cañón: la imagen de la entrada y una barra por segmentos, sin
 * porcentaje. */
export default function CargaCelda({
  titulo = 'Bajando a la celda…',
  texto = 'Cada bicho que cae levanta un trozo de muro. El último cierra el último hueco.',
}) {
  return (
    <div className="muralla-carga" role="status">
      <h2>{titulo}</h2>
      <div className="muralla-segmentos" aria-hidden="true">
        {Array.from({ length: SEGMENTOS }, (_, i) => (
          <i key={i} style={{ '--ola': `${(i * 1.6) / SEGMENTOS}s` }} />
        ))}
      </div>
      <p>{texto}</p>
    </div>
  )
}
