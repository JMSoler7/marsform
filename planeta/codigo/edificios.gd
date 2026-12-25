extends RefCounted
## Los edificios de la colonia, con primitivas. Cada uno se levanta alrededor de su propio origen,
## a ras de suelo, y con la fachada al sur (+Z).

const F := preload("res://codigo/formas.gd")

## El color de lo que fabrica cada fábrica.
const FABRICAS := {
	"piezas": Color("8E8F98"),
	"refrigerante": Color("8FB8C4"),
	"explosivos": Color("C4432E"),
	"opticas": Color("6FA8DC"),
	"hidraulica": Color("2E6B7A"),
	"remaches": Color("B08256"),
}
const TALLERES := ["raso", "cryo", "mortero", "zumbador", "rodillo", "remachadora"]


## Levanta el edificio de clave `clave` y devuelve lo que ocupa, para chocar contra ello.
static func levantar(padre: Node3D, clave: String, nivel: int, en_obra: bool) -> Vector3:
	var ocupa := Vector3(6.0, 3.0, 6.0)
	# Con nivel 0 y en obra solo hay andamio: todavía no hay edificio.
	if nivel > 0 or not en_obra:
		ocupa = _cuerpo(padre, clave)
		# Un galón por nivel en un poste junto a la puerta.
		F.cilindro(padre, Vector3(3.9, 0, 3.9), 0.08, 1.0 + 0.3 * nivel, F.TINTA)
		for i in mini(nivel, 10):
			F.caja(padre, Vector3(4.15, 0.7 + 0.3 * i, 3.9), Vector3(0.45, 0.18, 0.06), F.AMBAR)
	if en_obra:
		_andamio(padre)
	return ocupa


static func _andamio(padre: Node3D) -> void:
	for x in [-3.6, 3.6]:
		for z in [-3.6, 3.6]:
			F.caja(padre, Vector3(x, 0, z), Vector3(0.18, 4.2, 0.18), F.MADERA)
	for alto in [1.8, 4.0]:
		for lado in [-3.6, 3.6]:
			F.caja(padre, Vector3(0, alto, lado), Vector3(7.4, 0.14, 0.14), F.AMBAR)
			F.caja(padre, Vector3(lado, alto, 0), Vector3(0.14, 0.14, 7.4), F.AMBAR)


static func _cuerpo(padre: Node3D, clave: String) -> Vector3:
	if clave in FABRICAS:
		F.caja(padre, Vector3.ZERO, Vector3(5.4, 2.6, 4.4), F.LONA)
		F.caja(padre, Vector3(0, 2.6, 0), Vector3(5.8, 0.4, 4.8), FABRICAS[clave])
		F.cilindro(padre, Vector3(1.6, 3.0, -1.0), 0.55, 2.4, F.METAL)
		F.cilindro(padre, Vector3(1.6, 5.4, -1.0), 0.65, 0.3, FABRICAS[clave])
		F.caja(padre, Vector3(-1.2, 0, 2.22), Vector3(1.3, 1.9, 0.1), F.TINTA)
		return Vector3(5.6, 3.0, 4.6)
	if clave in TALLERES:
		# Un hangar: media caña tumbada sobre dos muretes.
		F.caja(padre, Vector3.ZERO, Vector3(6.4, 1.2, 6.0), F.METAL)
		var canon := F.cilindro(padre, Vector3.ZERO, 3.0, 6.0, F.LONA_CLARA, -1.0, 12)
		canon.rotation.x = PI / 2.0
		canon.position = Vector3(0, 1.2, 0)
		canon.scale.z = 0.75
		F.caja(padre, Vector3(0, 0, 3.02), Vector3(3.0, 2.6, 0.12), F.TINTA)
		var marca: Color = [F.VERDE, F.HIELO, F.AMBAR, F.MIO, F.OXIDO_OSCURO,
			F.METAL_CLARO][TALLERES.find(clave)]
		F.caja(padre, Vector3(0, 2.7, 3.1), Vector3(2.2, 0.55, 0.12), marca)
		return Vector3(6.4, 3.4, 6.2)

	match clave:
		"solar":
			for x in [-2.0, 2.0]:
				for z in [-1.8, 1.8]:
					F.cilindro(padre, Vector3(x, 0, z), 0.14, 1.1, F.METAL)
					var placa := F.caja(padre, Vector3(x, 1.1, z), Vector3(3.2, 0.14, 2.4), F.MIO)
					placa.rotation.x = deg_to_rad(30)
			return Vector3(7.2, 1.8, 6.0)
		"banco":
			F.caja(padre, Vector3.ZERO, Vector3(5.6, 3.0, 4.6), F.SENDA)
			for x in [-2.1, -0.7, 0.7, 2.1]:
				F.cilindro(padre, Vector3(x, 0, 2.6), 0.26, 3.0, F.METAL_CLARO)
			F.caja(padre, Vector3(0, 3.0, 0.2), Vector3(6.2, 0.5, 5.6), F.AMBAR)
			F.cupula(padre, Vector3(0, 3.5, 0), 1.6, F.AMBAR)
			return Vector3(6.2, 3.6, 5.6)
		"almacen", "acopio":
			var tapa := F.LONA if clave == "almacen" else F.MADERA
			for x in [-1.8, 1.8]:
				for z in [-1.6, 1.6]:
					F.cilindro(padre, Vector3(x, 0, z), 1.4, 3.0, F.METAL)
					F.cupula(padre, Vector3(x, 3.0, z), 1.4, tapa)
			return Vector3(6.4, 3.6, 6.0)
		"cochera":
			F.caja(padre, Vector3(0, 0, -1.8), Vector3(6.4, 2.4, 0.3), F.METAL)
			for x in [-3.1, 0.0, 3.1]:
				F.caja(padre, Vector3(x, 0, 0.3), Vector3(0.25, 2.4, 4.2), F.METAL)
			F.caja(padre, Vector3(0, 2.4, 0.2), Vector3(6.8, 0.3, 4.8), F.LONA)
			return Vector3(6.6, 2.6, 4.6)
		"grua":
			F.caja(padre, Vector3.ZERO, Vector3(2.6, 0.8, 2.6), F.BASALTO)
			F.caja(padre, Vector3(0, 0.8, 0), Vector3(0.7, 7.4, 0.7), F.AMBAR)
			F.caja(padre, Vector3(1.8, 8.2, 0), Vector3(6.4, 0.45, 0.45), F.AMBAR)
			F.caja(padre, Vector3(4.6, 5.4, 0), Vector3(0.08, 2.8, 0.08), F.TINTA)
			F.caja(padre, Vector3(4.6, 4.6, 0), Vector3(0.9, 0.8, 0.9), F.METAL)
			return Vector3(2.6, 3.0, 2.6)
		"vigia":
			for x in [-1.1, 1.1]:
				for z in [-1.1, 1.1]:
					F.caja(padre, Vector3(x, 0, z), Vector3(0.25, 5.6, 0.25), F.MADERA)
			F.caja(padre, Vector3(0, 5.6, 0), Vector3(3.4, 0.3, 3.4), F.MADERA)
			F.caja(padre, Vector3(0, 5.9, 0), Vector3(2.4, 1.3, 2.4), F.LONA)
			F.cilindro(padre, Vector3(0, 7.2, 0), 2.1, 1.1, F.MIO, 0.0, 4)
			return Vector3(2.8, 3.0, 2.8)
		"recolector":
			F.cilindro(padre, Vector3.ZERO, 2.4, 1.6, F.METAL)
			F.cilindro(padre, Vector3(0, 1.6, 0), 1.0, 1.8, F.LONA_CLARA, 2.6)
			F.cilindro(padre, Vector3(0, 3.4, 0), 0.2, 1.2, F.AMBAR)
			return Vector3(4.8, 3.4, 4.8)
		"bunker", "arsenal", "cargas", "bateria":
			F.cilindro(padre, Vector3.ZERO, 3.2, 1.8, F.BASALTO_CLARO, 2.5, 6)
			F.cupula(padre, Vector3(0, 1.8, 0), 1.7, F.METAL)
			F.caja(padre, Vector3(0, 0, 2.9), Vector3(1.2, 1.3, 0.3), F.TINTA)
			if clave == "bateria":
				var tubo := F.cilindro(padre, Vector3.ZERO, 0.3, 4.0, F.TINTA)
				tubo.position = Vector3(0, 3.6, -1.0)
				tubo.rotation.x = deg_to_rad(-55)
			elif clave == "arsenal":
				for x in [-1.0, 0.0, 1.0]:
					F.cilindro(padre, Vector3(x, 3.0, 0), 0.25, 1.0, F.OXIDO_OSCURO, 0.0)
			elif clave == "cargas":
				F.caja(padre, Vector3(2.6, 0, 2.6), Vector3(1.4, 1.0, 1.4), F.AMBAR)
			return Vector3(5.8, 3.0, 5.8)
		"calefactor":
			F.cilindro(padre, Vector3.ZERO, 2.4, 1.0, F.METAL)
			F.pieza(padre, _barra(1.3, 3.2), Vector3(0, 2.6, 0), F.AMBAR, true)
			F.cilindro(padre, Vector3(0, 4.2, 0), 2.0, 0.5, F.METAL, 0.8)
			return Vector3(4.8, 4.6, 4.8)
		"extractor", "perforadora":
			var color := F.METAL if clave == "extractor" else F.AMBAR
			for x in [-1.6, 1.6]:
				var pata := F.caja(padre, Vector3(x, 0, 0), Vector3(0.35, 5.4, 0.35), color)
				pata.rotation.z = signf(x) * 0.28
			F.caja(padre, Vector3(0, 5.2, 0), Vector3(2.0, 0.6, 1.2), color)
			F.cilindro(padre, Vector3(0, 0.6, 0), 0.25, 4.6, F.TINTA)
			F.cilindro(padre, Vector3.ZERO, 0.8, 0.6, F.OXIDO_OSCURO, 0.3)
			F.caja(padre, Vector3(2.4, 0, -2.0), Vector3(2.0, 1.6, 2.0), F.LONA)
			return Vector3(5.0, 3.0, 4.0)
		"condensador", "depuradora":
			F.caja(padre, Vector3.ZERO, Vector3(5.6, 0.8, 4.6), F.METAL)
			for x in [-1.4, 1.4]:
				F.cilindro(padre, Vector3(x, 0.8, 0), 1.2, 2.8, F.HIELO_CLARO, 0.9, 10)
				F.cilindro(padre, Vector3(x, 3.6, 0), 1.3, 0.25, F.AGUA)
			return Vector3(5.6, 3.8, 4.6)
		"invernadero":
			F.cilindro(padre, Vector3.ZERO, 3.6, 0.6, F.METAL, -1.0, 10)
			F.cilindro(padre, Vector3(0, 0.6, 0), 3.0, 0.3, F.VERDE, -1.0, 10)
			for i in 6:
				var giro := TAU * i / 6.0
				F.cupula(padre, Vector3(cos(giro) * 1.8, 0.9, sin(giro) * 1.8), 0.6, F.VERDE_NUEVO)
			F.cupula(padre, Vector3(0, 0.6, 0), 3.4, Color(F.HIELO_CLARO, 0.35))
			return Vector3(7.0, 3.6, 7.0)
		"puerto":
			# La pista vacía y, a los lados, dos brazos de amarre que se cierran por arriba.
			F.cilindro(padre, Vector3.ZERO, 3.6, 0.5, F.BASALTO_CLARO, -1.0, 12)
			F.cilindro(padre, Vector3(0, 0.5, 0), 2.2, 0.08, F.AMBAR, -1.0, 12)
			F.cilindro(padre, Vector3(0, 0.56, 0), 1.3, 0.08, F.TINTA, -1.0, 12)
			for lado in [-1.0, 1.0]:
				# Tres tramos, cada uno más volcado hacia el centro que el anterior.
				var pie := Vector3(lado * 3.0, 0.4, 0)
				for tramo in [-0.14, 0.2, 0.62]:
					var giro: float = lado * tramo
					var eje := Vector3(-sin(giro), cos(giro), 0)
					var brazo := F.caja(padre, Vector3.ZERO, Vector3(0.55, 2.2, 0.8), F.METAL_CLARO)
					brazo.position = pie + eje * 1.0
					brazo.rotation.z = giro
					pie += eje * 2.0
				var baliza := SphereMesh.new()
				baliza.radius = 0.35
				baliza.height = 0.7
				F.pieza(padre, baliza, pie, F.AMBAR, true)
			return Vector3(7.2, 3.0, 5.0)

	# Un plano que el visor todavía no conoce: un barracón liso.
	F.caja(padre, Vector3.ZERO, Vector3(5.0, 2.6, 4.0), F.LONA)
	return Vector3(5.0, 2.6, 4.0)


static func _barra(radio: float, alto: float) -> CylinderMesh:
	var malla := CylinderMesh.new()
	malla.top_radius = radio
	malla.bottom_radius = radio
	malla.height = alto
	malla.radial_segments = 8
	malla.rings = 0
	return malla
