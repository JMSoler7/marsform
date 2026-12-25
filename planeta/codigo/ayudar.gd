extends CanvasLayer
## Ayudar en una obra (diseno.md §14): junto a la obra en la que está el autómata conectado se
## ofrece «Ayudar».
##
## Qué obra admite ayuda lo dice la partida (`ayuda`) y quien decide es el servidor: aquí solo se
## pide. Con la respuesta, buena o mala, se avisa con `pedida` para que se vuelva a leer la partida.

signal pedida

const Mundo := preload("res://codigo/mundo.gd")
const Formas := preload("res://codigo/formas.gd")

## A cuántos metros del borde de la celda de la obra se ofrece ayudar. Dentro, también.
const ALCANCE := 3.0
const MENSAJE_MS := 6000
## Por encima de lo que ocupa abajo «Reconocer», que puede salir a la vez.
const MARGEN := 190

var automata: Node3D
## El identificador del autómata conectado.
var maquina := 0
var datos: Node

## Las obras en las que está este autómata y que admiten ayuda.
var _obras := {}
var _celda := Vector2i.ZERO
var _pidiendo := false
var _mensaje := ""
var _mensaje_hasta := 0

var _caja := VBoxContainer.new()
var _texto := Label.new()
var _boton := Button.new()


func _ready() -> void:
	add_child(_caja)
	_caja.set_anchors_and_offsets_preset(
		Control.PRESET_CENTER_BOTTOM, Control.PRESET_MODE_MINSIZE, MARGEN)
	_caja.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_caja.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_caja.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_texto.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_texto.add_theme_color_override("font_outline_color", Formas.TINTA)
	_texto.add_theme_constant_override("outline_size", 5)
	_caja.add_child(_texto)

	_boton.text = "Ayudar en la obra (E)"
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


## Lo que la partida recién leída dice de las obras de este autómata.
func cargar(partida: Dictionary) -> void:
	var suyas := {}
	for una: Dictionary in partida["maquinas"]:
		if int(una["automata"]) == maquina and una["en"] == "obra":
			suyas[Vector2i(int(una["x"]), int(una["y"]))] = true
	_obras = {}
	for celda: Dictionary in partida["celdas"]:
		var donde := Vector2i(int(celda["x"]), int(celda["y"]))
		if celda.get("ayuda", false) and suyas.has(donde):
			_obras[donde] = true


func _process(_delta: float) -> void:
	var junto: Variant = _obra_al_lado()
	var lineas := PackedStringArray()
	if Time.get_ticks_msec() < _mensaje_hasta:
		lineas.append(_mensaje)
	if junto != null:
		_celda = junto
		lineas.append("Obra en la celda (%d, %d)" % [_celda.x, _celda.y])
	_boton.visible = junto != null
	_boton.disabled = _pidiendo
	_texto.text = "\n".join(lineas)


## La obra que admite ayuda junto a la que está el autómata, o nada.
func _obra_al_lado() -> Variant:
	var aqui := Vector2(automata.position.x, automata.position.z)
	for donde: Vector2i in _obras:
		var fuera := (aqui - Vector2(donde) * Mundo.LADO).abs() - Vector2.ONE * Mundo.LADO / 2.0
		if fuera.max(Vector2.ZERO).length() <= ALCANCE:
			return donde
	return null


func _pedir() -> void:
	if _pidiendo or not _boton.visible:
		return
	_pidiendo = true
	var donde := _celda
	var respuesta: Dictionary = await datos.ayudar(donde, maquina)
	_pidiendo = false
	if respuesta.has("error"):
		_mensaje = respuesta["error"]
	else:
		_obras.erase(donde)
		_mensaje = "Has quitado un %d %% de lo que quedaba de obra" % int(respuesta["quitado"])
	_mensaje_hasta = Time.get_ticks_msec() + MENSAJE_MS
	pedida.emit()


func _unhandled_key_input(evento: InputEvent) -> void:
	if evento.pressed and not evento.echo and evento.keycode == KEY_E:
		_pedir()
