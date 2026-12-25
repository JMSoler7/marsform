extends CanvasLayer
## Reconocer a pie (diseno.md §13): junto a una celda en la niebla se ofrece «Reconocer», y después
## se dice cuánto falta.
##
## Qué se puede reconocer lo dice la partida (`reconocible`, `explorando`) y quien decide es el
## servidor: aquí solo se pide y se cuenta atrás. Al acabar la cuenta se avisa con `vencido` para
## que se vuelva a leer la partida.

signal vencido

const Mundo := preload("res://codigo/mundo.gd")
const Formas := preload("res://codigo/formas.gd")

## A cuántos metros del borde de una celda en la niebla se ofrece reconocerla.
const ALCANCE := 3.0
## Cuánto se queda un mensaje, y cuánto se espera para releer si la vez anterior falló o no llega.
const MENSAJE_MS := 6000
const REINTENTO_MS := 10000
const ESPERA_MS := 40000

var automata: Node3D
## El identificador del autómata conectado.
var maquina := 0
var datos: Node

var _reconocibles := {}
## Celda -> `{"fin": msec, "automata": id}` de cada exploración en camino.
var _en_camino := {}
var _celda := Vector2i.ZERO
var _pidiendo := false
var _releer_desde := 0
var _mensaje := ""
var _mensaje_hasta := 0

var _caja := VBoxContainer.new()
var _texto := Label.new()
var _boton := Button.new()


func _ready() -> void:
	add_child(_caja)
	_caja.set_anchors_and_offsets_preset(
		Control.PRESET_CENTER_BOTTOM, Control.PRESET_MODE_MINSIZE, 56)
	_caja.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_caja.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_caja.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_texto.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_texto.add_theme_color_override("font_outline_color", Formas.TINTA)
	_texto.add_theme_constant_override("outline_size", 5)
	_caja.add_child(_texto)

	_boton.text = "Reconocer (R)"
	_boton.focus_mode = Control.FOCUS_NONE
	_boton.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_boton.pressed.connect(_pedir)
	var chapa := StyleBoxFlat.new()
	chapa.bg_color = Color("c99a5e")
	chapa.border_color = Formas.TINTA
	chapa.set_border_width_all(2)
	chapa.set_corner_radius_all(5)
	# Alto de sobra para el dedo.
	chapa.set_content_margin_all(14)
	for estado in ["normal", "hover", "pressed", "disabled"]:
		_boton.add_theme_stylebox_override(estado, chapa)
	for estado in ["font_color", "font_hover_color", "font_pressed_color", "font_disabled_color"]:
		_boton.add_theme_color_override(estado, Formas.TINTA)
	_boton.visible = false
	_caja.add_child(_boton)


## Lo que la partida recién leída dice de la niebla.
func cargar(partida: Dictionary) -> void:
	var antes := _en_camino
	_reconocibles = {}
	_en_camino = {}
	for celda: Dictionary in partida["celdas"]:
		var donde := Vector2i(int(celda["x"]), int(celda["y"]))
		if celda.get("reconocible", false):
			_reconocibles[donde] = true
		elif celda.has("explorando"):
			var viaje: Dictionary = celda["explorando"]
			var quien: Variant = viaje.get("automata")
			_apuntar(donde, int(viaje["segundos"]), 0 if quien == null else int(quien))
		if celda["estado"] != "niebla" and antes.has(donde):
			_avisar("Celda (%d, %d) reconocida" % [donde.x, donde.y])
	_releer_desde = 0


func no_se_ha_leido(mensaje: String) -> void:
	_avisar(mensaje)
	_releer_desde = Time.get_ticks_msec() + REINTENTO_MS


func _apuntar(donde: Vector2i, segundos: int, quien: int) -> void:
	# Un segundo de margen, para no leer justo antes de que el servidor la dé por hecha.
	_en_camino[donde] = {"fin": Time.get_ticks_msec() + (segundos + 1) * 1000, "automata": quien}


func _avisar(mensaje: String) -> void:
	_mensaje = mensaje
	_mensaje_hasta = Time.get_ticks_msec() + MENSAJE_MS


func _process(_delta: float) -> void:
	var ahora := Time.get_ticks_msec()
	if ahora >= _releer_desde:
		for viaje: Dictionary in _en_camino.values():
			if ahora >= viaje["fin"]:
				_releer_desde = ahora + ESPERA_MS
				vencido.emit()
				break

	var junto: Variant = _celda_al_borde()
	var lineas := PackedStringArray()
	if ahora < _mensaje_hasta:
		lineas.append(_mensaje)
	var contada: Variant = junto if junto != null and _en_camino.has(junto) else _la_mia()
	if contada != null:
		var quedan := maxi(int((_en_camino[contada]["fin"] - ahora) / 1000), 0)
		lineas.append("Reconociendo la celda (%d, %d) · faltan %s" % [
			contada.x, contada.y, _reloj(quedan)])

	var se_ofrece: bool = junto != null and _reconocibles.has(junto)
	if se_ofrece:
		_celda = junto
		lineas.append("Celda (%d, %d), en la niebla" % [_celda.x, _celda.y])
	_boton.visible = se_ofrece
	_boton.disabled = _pidiendo
	_texto.text = "\n".join(lineas)


## La celda en la niebla, por reconocer o en camino, a cuyo borde ha llegado el autómata; o nada.
## En una esquina, la que tiene delante.
func _celda_al_borde() -> Variant:
	var aqui := Vector2(automata.position.x, automata.position.z)
	var rumbo := Vector2(0, -1).rotated(-automata.rotation.y)
	var delante := aqui + rumbo * Mundo.LADO / 2.0
	var cerca := Vector2i((aqui / Mundo.LADO).round())
	var mejor: Variant = null
	var nota_mejor := INF
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var donde := cerca + Vector2i(dx, dy)
			if not (_reconocibles.has(donde) or _en_camino.has(donde)):
				continue
			var medio := Vector2(donde) * Mundo.LADO
			var fuera := (aqui - medio).abs() - Vector2.ONE * Mundo.LADO / 2.0
			var lejos := fuera.max(Vector2.ZERO).length()
			if lejos > ALCANCE:
				continue
			var nota := lejos * 1000.0 + delante.distance_to(medio)
			if nota < nota_mejor:
				nota_mejor = nota
				mejor = donde
	return mejor


## La exploración del autómata conectado que antes acaba, o nada.
func _la_mia() -> Variant:
	var mejor: Variant = null
	for donde: Vector2i in _en_camino:
		if _en_camino[donde]["automata"] != maquina:
			continue
		if mejor == null or _en_camino[donde]["fin"] < _en_camino[mejor]["fin"]:
			mejor = donde
	return mejor


func _reloj(segundos: int) -> String:
	if segundos >= 3600:
		return "%d h %02d min" % [segundos / 3600, segundos % 3600 / 60]
	return "%d:%02d" % [segundos / 60, segundos % 60]


func _pedir() -> void:
	if _pidiendo or not _boton.visible:
		return
	_pidiendo = true
	var donde := _celda
	var respuesta: Dictionary = await datos.reconocer(donde, maquina)
	_pidiendo = false
	if respuesta.has("error"):
		_avisar(respuesta["error"])
		return
	_reconocibles.erase(donde)
	_apuntar(donde, int(respuesta["segundos"]), maquina)


func _unhandled_key_input(evento: InputEvent) -> void:
	if evento.pressed and not evento.echo and evento.keycode == KEY_R:
		_pedir()
