extends Node3D
## El visor: lee la partida, levanta el mundo y pone al autómata a caminar (diseno.md §14).
##
## Argumentos, detrás de `--` y solo fuera del navegador:
##   --datos=ruta.json        la partida, como la contesta la API
##   --vista=dentro|fuera|porton|crater  desde dónde se mira (por defecto, dentro)
##   --parametros=presion:12,agua:8   los parámetros de Marte a la fuerza, para las capturas
##   --automata=3             conectarse a esa máquina: se empieza en su celda, y manda sobre `vista`
##
## Conectado a un autómata, al llegar al borde de una celda en la niebla se puede reconocer a pie
## (reconocer.gd), y junto a la obra en la que está, ayudar (ayudar.gd). Después se vuelve a leer la
## partida y se levanta el mundo otra vez.
##
## En el navegador van en la dirección: `/planeta/?automata=3&parametros=presion:12,agua:8`.

const Datos := preload("res://codigo/datos.gd")
const Mundo := preload("res://codigo/mundo.gd")
const Automata := preload("res://codigo/automata.gd")
const Formas := preload("res://codigo/formas.gd")
const Clima := preload("res://codigo/clima.gd")
const Reconocer := preload("res://codigo/reconocer.gd")
const Ayudar := preload("res://codigo/ayudar.gd")

var _aviso := Label.new()
var _argumentos := {}
var _forzados := Label.new()
var _conectado := Label.new()
var _datos := Datos.new()
var _mundo: Mundo
var _automata := Automata.new()
## Solo si se está conectado a una máquina.
var _reconocer: Reconocer
var _ayudar: Ayudar


func _ready() -> void:
	for argumento in OS.get_cmdline_user_args():
		var partes := argumento.trim_prefix("--").split("=", true, 1)
		if partes.size() == 2:
			_argumentos[partes[0]] = partes[1]
	_interfaz()

	add_child(_datos)
	_datos.leida.connect(_levantar)
	_datos.fallo.connect(_fallar)
	_datos.pedir(_argumentos.get("datos", ""))


## Con el mundo ya levantado, un fallo al volver a leer no tapa la pantalla.
func _fallar(mensaje: String) -> void:
	if _mundo == null:
		_aviso.text = mensaje
	elif _reconocer != null:
		_reconocer.no_se_ha_leido(mensaje)


func _levantar(partida: Dictionary) -> void:
	var parametros := _pedido("parametros")
	if parametros != "":
		partida = Clima.forzar(partida, parametros)
		_forzados.text = "Parámetros forzados · " + parametros
	var clima := Clima.new(partida)
	clima.vestir($Entorno.environment)

	# Si ya había un mundo, es que se ha vuelto a leer: se cambia y el autómata no se mueve.
	var primera := _mundo == null
	if not primera:
		remove_child(_mundo)
		_mundo.queue_free()
	var mundo := Mundo.new()
	mundo.clima = clima
	add_child(mundo)
	mundo.construir(partida)
	_mundo = mundo

	var automata := _automata
	automata.mundo = mundo
	if not primera:
		if _reconocer != null:
			_reconocer.cargar(partida)
			_ayudar.cargar(partida)
		return
	add_child(automata)

	var maquina := _maquina_pedida(partida)
	var vista: String = _argumentos.get("vista", "dentro")
	if not maquina.is_empty():
		_conectar(automata, mundo, maquina)
		_reconocer = Reconocer.new()
		_reconocer.automata = automata
		_reconocer.maquina = int(maquina["automata"])
		_reconocer.datos = _datos
		add_child(_reconocer)
		_reconocer.vencido.connect(_releer)
		_reconocer.cargar(partida)
		_ayudar = Ayudar.new()
		_ayudar.automata = automata
		_ayudar.maquina = int(maquina["automata"])
		_ayudar.datos = _datos
		add_child(_ayudar)
		_ayudar.pedida.connect(_releer)
		_ayudar.cargar(partida)
	elif vista == "crater" and not mundo.crateres.is_empty():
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


func _releer() -> void:
	_datos.pedir(_argumentos.get("datos", ""))


## Un valor de la dirección de la página o, fuera del navegador, de los argumentos.
func _pedido(nombre: String) -> String:
	if OS.has_feature("web"):
		var valor: Variant = JavaScriptBridge.eval(
			"new URLSearchParams(window.location.search).get(%s)" % JSON.stringify(nombre), true)
		return valor if valor is String else ""
	return _argumentos.get(nombre, "")


## La máquina a la que se pide conectar, o nada. Un taller con varias plazas repite el
## identificador: entonces, la que está en una obra.
func _maquina_pedida(partida: Dictionary) -> Dictionary:
	var pedido := _pedido("automata")
	var elegida := {}
	if not pedido.is_valid_int():
		return elegida
	for maquina: Dictionary in partida["maquinas"]:
		if int(maquina["automata"]) != pedido.to_int():
			continue
		if maquina["en"] == "obra":
			return maquina
		elegida = maquina
	return elegida


## Pone al autómata en la celda de la máquina, mirando a su centro, y dice quién es.
func _conectar(automata: Automata, mundo: Mundo, maquina: Dictionary) -> void:
	var celda := Vector2i(int(maquina["x"]), int(maquina["y"]))
	var medio: Vector3 = mundo.centro(celda)
	var pie := medio
	if mundo.celdas[celda].has("edificio"):
		# En la esquina suroeste, por fuera de lo que ocupa el edificio y viendo su fachada.
		var lado := int(mundo.celdas[celda]["edificio"]["lado"])
		medio += Vector3(lado - 1, 0, lado - 1) * Mundo.LADO / 2.0
		pie = medio + Vector3(-4.6, 0, 5.3) * lado
	else:
		# En el borde más alejado del Núcleo, con la celda delante y la colonia al fondo.
		var fuera := Vector2(celda).normalized() if celda != Vector2i.ZERO else Vector2(0, 1)
		pie += Vector3(fuera.x, 0, fuera.y) * 5.4
	var rumbo := atan2(pie.x - medio.x, pie.z - medio.z)
	var ojos: float = mundo.altura(pie.x, pie.z) + Automata.OJOS
	var lejos := Vector2(pie.x - medio.x, pie.z - medio.z).length()
	var mirada := atan2(mundo.altura(medio.x, medio.z) + 1.0 - ojos, lejos)
	automata.colocar(pie.x, pie.z, rumbo, clampf(mirada, -0.5, 0.3))
	_conectado.text = "Conectado · %s · %s" % [
		maquina.get("nombre", maquina["chasis"]),
		"en una obra" if maquina["en"] == "obra" else "en el taller"]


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

	# A qué máquina se está conectado y, para que nadie confunda un Marte forzado con el de su
	# partida, los parámetros a la fuerza. En columna: el que no dice nada no deja hueco.
	var rotulos := VBoxContainer.new()
	rotulos.position = Vector2(12, 64)
	rotulos.mouse_filter = Control.MOUSE_FILTER_IGNORE
	capa.add_child(rotulos)
	for rotulo: Label in [_conectado, _forzados]:
		_rotular(rotulo)
		rotulos.add_child(rotulo)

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
