extends Node3D
## La gente de la colonia fuera de la muralla, ante el portón (diseno.md §14). Solo se enseña: no
## hay nada que hacer con ella. Sin casco, que es la gracia de que el aire ya se pueda respirar.

const F := preload("res://codigo/formas.gd")

## Como mucho, aunque la población sea mayor.
const MAXIMO := 12
## Dónde se pone cada una, en metros desde el portón: `x` a lo largo de la muralla y `y` hacia
## fuera. Pegadas a la muralla, que más allá el terreno ya puede subir en una loma, y sin abrirse
## más de media celda a cada lado.
const SITIOS: Array[Vector2] = [
	Vector2(-1.2, 1.8), Vector2(1.0, 2.6), Vector2(2.8, 1.5), Vector2(-3.0, 2.8),
	Vector2(0.0, 4.0), Vector2(4.2, 3.0), Vector2(-4.6, 1.6), Vector2(2.2, 4.4),
	Vector2(-2.0, 4.6), Vector2(5.4, 1.8), Vector2(-5.4, 3.6), Vector2(4.8, 4.8),
]
const ROPAS: Array[Color] = [F.MIO, F.LONA_CLARA, F.VERDE, F.AMBAR]
const PIELES: Array[Color] = [F.DUNA, F.MADERA, F.SENDA]
const PELOS: Array[Color] = [F.TINTA, F.OXIDO_OSCURO, F.BASALTO]
## Grosor del contorno de tinta (dirección artística, ley IV).
const CONTORNO := 0.035

var mundo: Node3D
var cuantas := 0
## El centro del hueco del portón, en la línea de la muralla.
var porton := Vector3.ZERO

var _figuras: Array[Node3D] = []
var _rumbos: Array[float] = []
var _tinta := StandardMaterial3D.new()
var _tiempo := 0.0


func _ready() -> void:
	_tinta.albedo_color = F.TINTA
	_tinta.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_tinta.cull_mode = BaseMaterial3D.CULL_FRONT
	_tinta.grow = true
	_tinta.grow_amount = CONTORNO

	var fuera: Vector2i = mundo.porton_lado
	var hacia := Vector3(fuera.x, 0, fuera.y)
	var largo := Vector3(fuera.y, 0, -fuera.x)
	for i in clampi(cuantas, 0, MAXIMO):
		var sitio := porton + largo * SITIOS[i].x + hacia * SITIOS[i].y
		sitio.y = mundo.altura(sitio.x, sitio.z)
		var figura := _figura(i)
		figura.position = sitio
		# De cara afuera, cada una mirando un poco a su aire.
		_rumbos.append(atan2(hacia.x, hacia.z) + sin(i * 2.3) * 0.9)
		figura.rotation.y = _rumbos[i]
		add_child(figura)
		_figuras.append(figura)


## Un movimiento mínimo: giran un poco a un lado y a otro, cada una a su compás.
func _process(delta: float) -> void:
	_tiempo += delta
	for i in _figuras.size():
		_figuras[i].rotation.y = _rumbos[i] + sin(_tiempo * 0.6 + i * 1.7) * 0.18


## Una persona de pie, mirando a su +Z.
func _figura(i: int) -> Node3D:
	var figura := Node3D.new()
	var ropa := ROPAS[i % ROPAS.size()]
	var piel := PIELES[i % PIELES.size()]
	for lado in [-1.0, 1.0]:
		_perfilar(F.caja(figura, Vector3(lado * 0.13, 0, 0), Vector3(0.18, 0.8, 0.22), F.BASALTO))
		_perfilar(F.caja(figura, Vector3(lado * 0.37, 0.77, 0), Vector3(0.13, 0.66, 0.16), ropa))
	_perfilar(F.cilindro(figura, Vector3(0, 0.78, 0), 0.27, 0.68, ropa, 0.3))
	_perfilar(F.caja(figura, Vector3(0, 1.49, 0), Vector3(0.3, 0.32, 0.3), piel))
	_perfilar(F.caja(
		figura, Vector3(0, 1.75, -0.03), Vector3(0.34, 0.12, 0.36), PELOS[i % PELOS.size()]))
	# No todas miden lo mismo.
	figura.scale = Vector3.ONE * (0.94 + 0.04 * (i % 4))
	return figura


func _perfilar(pieza: MeshInstance3D) -> void:
	pieza.material_overlay = _tinta
