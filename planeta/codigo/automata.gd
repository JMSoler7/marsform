extends CharacterBody3D
## El autómata en primera persona: WASD o flechas para andar, Mayús para ir más deprisa y el ratón
## para mirar (un clic lo captura, Esc lo suelta). Con el dedo solo se mira alrededor.

const PASO := 6.0
const CARRERA := 12.0
const OJOS := 1.7
const GIRO := 0.0025

var mundo: Node3D
var camara := Camera3D.new()


func _ready() -> void:
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	var forma := CollisionShape3D.new()
	var capsula := CapsuleShape3D.new()
	capsula.radius = 0.5
	capsula.height = 2.0
	forma.shape = capsula
	forma.position.y = 1.0
	add_child(forma)
	camara.position.y = OJOS
	camara.fov = 70.0
	add_child(camara)
	camara.make_current()
	get_viewport().size_changed.connect(_encuadrar)
	_encuadrar()


## En vertical se conserva el ángulo a lo ancho: si no, el móvil ve por una rendija.
func _encuadrar() -> void:
	var medidas := get_viewport().get_visible_rect().size
	camara.keep_aspect = Camera3D.KEEP_WIDTH if medidas.y > medidas.x else Camera3D.KEEP_HEIGHT


## Pone al autómata en un punto del suelo, mirando hacia `rumbo` (radianes; 0 es el norte).
func colocar(x: float, z: float, rumbo: float, inclinacion: float) -> void:
	position = Vector3(x, mundo.altura(x, z), z)
	rotation = Vector3(0, rumbo, 0)
	camara.rotation = Vector3(inclinacion, 0, 0)


func _physics_process(_delta: float) -> void:
	var lado := _tecla(KEY_D, KEY_RIGHT) - _tecla(KEY_A, KEY_LEFT)
	var frente := _tecla(KEY_S, KEY_DOWN) - _tecla(KEY_W, KEY_UP)
	var rapidez := CARRERA if Input.is_physical_key_pressed(KEY_SHIFT) else PASO
	velocity = global_basis * Vector3(lado, 0, frente).normalized() * rapidez
	velocity.y = 0.0
	move_and_slide()
	var borde: float = mundo.borde() - 1.0
	position.x = clampf(position.x, -borde, borde)
	position.z = clampf(position.z, -borde, borde)
	position.y = mundo.altura(position.x, position.z)


func _tecla(una: Key, otra: Key) -> float:
	return 1.0 if Input.is_physical_key_pressed(una) or Input.is_physical_key_pressed(otra) else 0.0


func _unhandled_input(evento: InputEvent) -> void:
	if evento is InputEventMouseButton and evento.pressed:
		# Un toque en la pantalla también llega como clic: ese no captura nada.
		if evento.device != InputEvent.DEVICE_ID_EMULATION:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif evento.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif evento is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		_mirar(evento.relative)
	elif evento is InputEventScreenDrag:
		_mirar(evento.relative)


func _mirar(cuanto: Vector2) -> void:
	rotation.y -= cuanto.x * GIRO
	camara.rotation.x = clampf(camara.rotation.x - cuanto.y * GIRO, -1.4, 1.4)
