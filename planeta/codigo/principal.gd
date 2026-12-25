extends Node3D
## El visor: lee la partida, levanta el mundo y pone al autómata a caminar (diseno.md §14).
##
## Argumentos, detrás de `--` y solo fuera del navegador:
##   --datos=ruta.json        la partida, como la contesta la API
##   --vista=dentro|fuera|porton|crater  desde dónde se mira (por defecto, dentro)
##   --parametros=presion:12,agua:8   los parámetros de Marte a la fuerza, para las capturas
##
## En el navegador, los parámetros se fuerzan igual con `/planeta/?parametros=presion:12,agua:8`.

const Datos := preload("res://codigo/datos.gd")
const Mundo := preload("res://codigo/mundo.gd")
const Automata := preload("res://codigo/automata.gd")
const Formas := preload("res://codigo/formas.gd")
const Clima := preload("res://codigo/clima.gd")

var _aviso := Label.new()
var _argumentos := {}
var _forzados := Label.new()


func _ready() -> void:
	for argumento in OS.get_cmdline_user_args():
		var partes := argumento.trim_prefix("--").split("=", true, 1)
		if partes.size() == 2:
			_argumentos[partes[0]] = partes[1]
	_interfaz()

	var datos := Datos.new()
	add_child(datos)
	datos.leida.connect(_levantar)
	datos.fallo.connect(func(mensaje: String) -> void: _aviso.text = mensaje)
	datos.pedir(_argumentos.get("datos", ""))


func _levantar(partida: Dictionary) -> void:
	var parametros := _parametros_forzados()
	if parametros != "":
		partida = Clima.forzar(partida, parametros)
		_forzados.text = "Parámetros forzados · " + parametros
	var clima := Clima.new(partida)
	clima.vestir($Entorno.environment)

	var mundo := Mundo.new()
	mundo.clima = clima
	add_child(mundo)
	mundo.construir(partida)

	var automata := Automata.new()
	automata.mundo = mundo
	add_child(automata)

	var vista: String = _argumentos.get("vista", "dentro")
	if vista == "crater" and not mundo.crateres.is_empty():
		# En el labio de un cráter, mirando a la colonia por encima de él.
		var crater: Dictionary = mundo.crater_a_la_vista()
		var medio: Vector2 = crater["centro"]
		var pie: Vector2 = medio + medio.normalized() * float(crater["radio"]) * 1.15
		automata.colocar(pie.x, pie.y, atan2(medio.x, medio.y), -0.08)
	elif vista == "fuera":
		# Ante el portón, mirando a la muralla.
		var porton: Vector3 = mundo.centro(mundo.porton_celda) + Vector3(0, 0, Mundo.LADO / 2.0)
		automata.colocar(porton.x + 14.0, porton.z + 30.0, 0.42, 0.02)
	elif vista == "porton":
		# Fuera, pegado a la muralla y mirando a lo largo de ella: una loma puede tapar `fuera`.
		var porton: Vector3 = mundo.centro(mundo.porton_celda) + Vector3(0, 0, Mundo.LADO / 2.0)
		var pie := porton + Vector3(9.5, 0, 5.0)
		var ojos: float = mundo.altura(pie.x, pie.z) + Automata.OJOS
		var bajada := atan2(mundo.altura(porton.x, porton.z + 2.0) + 1.0 - ojos, 10.0)
		automata.colocar(pie.x, pie.z, atan2(9.5, 3.0), bajada)
	else:
		# Dentro, mirando hacia el Núcleo.
		var salida: Vector3 = mundo.centro(mundo.celda_de_salida()) + Vector3(0.6, 0, 2.0)
		automata.colocar(salida.x, salida.z, atan2(salida.x, salida.z), 0.02)
	_aviso.text = ""


func _parametros_forzados() -> String:
	if OS.has_feature("web"):
		var valor: Variant = JavaScriptBridge.eval(
			"new URLSearchParams(window.location.search).get('parametros')", true)
		return valor if valor is String else ""
	return _argumentos.get("parametros", "")


func _interfaz() -> void:
	var capa := CanvasLayer.new()
	add_child(capa)
	if OS.has_feature("web"):
		# En pantallas densas, sin esto el botón sale diminuto.
		get_window().content_scale_factor = DisplayServer.screen_get_scale()

	var volver := Button.new()
	volver.text = "Volver a la consola (C)"
	volver.position = Vector2(12, 12)
	volver.focus_mode = Control.FOCUS_NONE
	volver.pressed.connect(_volver)
	var chapa := StyleBoxFlat.new()
	chapa.bg_color = Color("c99a5e")
	chapa.border_color = Formas.TINTA
	chapa.set_border_width_all(2)
	chapa.set_corner_radius_all(5)
	chapa.set_content_margin_all(10)
	for estado in ["normal", "hover", "pressed"]:
		volver.add_theme_stylebox_override(estado, chapa)
	for estado in ["font_color", "font_hover_color", "font_pressed_color"]:
		volver.add_theme_color_override(estado, Formas.TINTA)
	capa.add_child(volver)

	# Para que nadie confunda un Marte forzado con el de su partida.
	_forzados.position = Vector2(12, 64)
	_rotular(_forzados)
	capa.add_child(_forzados)

	_aviso.text = "Conectando con el autómata…"
	_aviso.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_aviso.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aviso.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_aviso.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_aviso.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rotular(_aviso)
	capa.add_child(_aviso)

	if DisplayServer.is_touchscreen_available():
		return
	var ayuda := Label.new()
	ayuda.text = "WASD: andar · Mayús: deprisa · clic: mirar con el ratón · Esc: soltarlo"
	ayuda.set_anchors_and_offsets_preset(
		Control.PRESET_BOTTOM_LEFT, Control.PRESET_MODE_MINSIZE, 12)
	ayuda.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_rotular(ayuda)
	capa.add_child(ayuda)


func _rotular(rotulo: Label) -> void:
	rotulo.add_theme_color_override("font_outline_color", Formas.TINTA)
	rotulo.add_theme_constant_override("outline_size", 5)


func _unhandled_key_input(evento: InputEvent) -> void:
	if evento.pressed and not evento.echo and evento.keycode == KEY_C:
		_volver()


func _volver() -> void:
	if OS.has_feature("web"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		JavaScriptBridge.eval("window.location.assign('/')", true)
	else:
		get_tree().quit()
