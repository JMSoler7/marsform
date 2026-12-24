extends SceneTree
## Junta cuatro capturas en una rejilla de 2×2, a mitad de tamaño (ver tira.sh).
## Argumentos, detrás de `--`: la salida y las cuatro capturas, en orden de lectura.

const HUECO := 6


func _init() -> void:
	var rutas := OS.get_cmdline_user_args()
	var tira: Image
	for i in 4:
		var foto := Image.load_from_file(rutas[i + 1])
		foto.convert(Image.FORMAT_RGB8)
		foto.resize(foto.get_width() / 2, foto.get_height() / 2, Image.INTERPOLATE_LANCZOS)
		var medida := foto.get_size()
		if tira == null:
			tira = Image.create(medida.x * 2 + HUECO, medida.y * 2 + HUECO, false, Image.FORMAT_RGB8)
			tira.fill(Color("1C1410"))
		var sitio := Vector2i(i % 2, i / 2) * (medida + Vector2i(HUECO, HUECO))
		tira.blit_rect(foto, Rect2i(Vector2i.ZERO, medida), sitio)
	quit(0 if tira.save_png(rutas[0]) == OK else 1)
