extends Node3D
## El terreno y la colonia, generados a partir de las celdas de la partida.
##
## La celda (x, y) tiene su centro en (x * LADO, z = y * LADO): el norte es -Z y el este +X. El
## relieve es decorativo (el servidor no lo tiene) y sale siempre igual de las mismas coordenadas.
## Dentro de la colonia el suelo está explanado; fuera crece hasta alcanzar su altura en una celda.

const F := preload("res://codigo/formas.gd")
const Edificios := preload("res://codigo/edificios.gd")
const Personas := preload("res://codigo/personas.gd")

const LADO := 12.0
## Cuántos tramos de malla tiene el lado de una celda.
const TRAMOS := 4
const PASO := LADO / TRAMOS
const ALTO_MURO := 2.8
const GRUESO_MURO := 0.8
const HUECO_PORTON := 4.4
## Los cráteres: como mucho uno por cada bloque de tantas celdas de lado.
const CELDAS_POR_CRATER := 6
const HONDO := 2.2
const LABIO := 1.2
## Cuánto del cráter cubre el agua con los cráteres llenos. Por debajo de los ojos del autómata.
const HASTA_DONDE_LLENA := 0.7

var radio := 20
var celdas := {}
var colonia := {}
## El portón: la celda de dentro y hacia dónde sale.
var porton_celda := Vector2i.ZERO
var porton_lado := Vector2i(0, 1)
## Cómo está el planeta (clima.gd); hay que darlo antes de `construir`.
var clima: RefCounted
## Cada cráter: `centro` (Vector2 en x, z), `radio` y `base`, la altura del terreno que lo rodea.
var crateres: Array[Dictionary] = []

var _puntos := 0
var _alturas := PackedFloat32Array()
var _relieve := FastNoiseLite.new()
var _manchas := FastNoiseLite.new()


func construir(partida: Dictionary) -> void:
	radio = int(partida["radio"])
	for celda in partida["celdas"]:
		var donde := Vector2i(int(celda["x"]), int(celda["y"]))
		celdas[donde] = celda
		# El Núcleo solo trae etapa cuando la muralla lo encierra.
		if celda["estado"] == "conquistada" or (celda["estado"] == "nucleo" and celda.has("etapa")):
			colonia[donde] = true

	_relieve.seed = 1976
	_relieve.frequency = 0.022
	_relieve.fractal_octaves = 3
	_manchas.seed = 2004
	_manchas.frequency = 0.05

	_elegir_porton()
	_abrir_crateres()
	_suelo()
	_muralla()
	_colonia_por_dentro()
	_nucleo()
	_piedras_y_yacimientos()
	_llenar_crateres()
	_sacar_a_la_gente(partida)


func centro(celda: Vector2i) -> Vector3:
	return Vector3(celda.x * LADO, 0, celda.y * LADO)


## La mitad del lado del sector, en metros.
func borde() -> float:
	return (radio + 0.5) * LADO


## La altura del suelo en un punto, sobre los mismos triángulos que se dibujan.
func altura(x: float, z: float) -> float:
	var u := clampf((x + borde()) / PASO, 0.0, _puntos - 1.001)
	var v := clampf((z + borde()) / PASO, 0.0, _puntos - 1.001)
	var i := int(u)
	var j := int(v)
	u -= i
	v -= j
	if u + v <= 1.0:
		var h := _en(i, j)
		return h + (_en(i + 1, j) - h) * u + (_en(i, j + 1) - h) * v
	var opuesta := _en(i + 1, j + 1)
	return opuesta + (_en(i, j + 1) - opuesta) * (1.0 - u) + (_en(i + 1, j) - opuesta) * (1.0 - v)


func _en(i: int, j: int) -> float:
	return _alturas[j * _puntos + i]


func _celda_en(x: float, z: float) -> Vector2i:
	return Vector2i(
		clampi(roundi(x / LADO), -radio, radio), clampi(roundi(z / LADO), -radio, radio))


func _altura_en_bruto(x: float, z: float) -> float:
	# Distancia a la celda de la colonia más cercana: ahí el suelo está a cero.
	var aqui := _celda_en(x, z)
	var lejos := LADO
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var vecina := aqui + Vector2i(dx, dy)
			if colonia.has(vecina):
				var fuera := Vector2(
					maxf(absf(x - vecina.x * LADO) - LADO / 2.0, 0.0),
					maxf(absf(z - vecina.y * LADO) - LADO / 2.0, 0.0))
				lejos = minf(lejos, fuera.length())
	var cuanto := smoothstep(0.0, LADO, lejos)
	# De la niebla no se sabe ni el relieve.
	if celdas[aqui]["estado"] == "niebla":
		return 0.0
	var alto := _relieve_en(x, z)
	for crater in crateres:
		var t: float = Vector2(x, z).distance_to(crater["centro"]) / crater["radio"]
		if t < 1.7:
			var cuenco := -HONDO * maxf(1.0 - t * t, 0.0) + LABIO * exp(-pow((t - 1.1) / 0.2, 2.0))
			alto = lerpf(crater["base"] + cuenco, alto, smoothstep(1.2, 1.7, t))
	return cuanto * alto


func _relieve_en(x: float, z: float) -> float:
	var ruido := _relieve.get_noise_2d(x, z)
	return ruido * 5.0 + maxf(ruido - 0.2, 0.0) * 14.0


## Salen de las coordenadas, como el relieve. Ninguno llega a la colonia ni a la niebla.
func _abrir_crateres() -> void:
	var bloque := CELDAS_POR_CRATER * LADO
	var cuantos := ceili(borde() / bloque)
	var azar := RandomNumberGenerator.new()
	for j in range(-cuantos, cuantos):
		for i in range(-cuantos, cuantos):
			azar.seed = hash(Vector2i(i, j)) + 7
			var medio := Vector2(i + 0.5, j + 0.5) * bloque + Vector2(
				azar.randf_range(-10.0, 10.0), azar.randf_range(-10.0, 10.0))
			var radio_crater := azar.randf_range(10.0, 15.0)
			if _cabe_un_crater(medio, radio_crater * 1.7):
				crateres.append(
					{"centro": medio, "radio": radio_crater, "base": _relieve_en(medio.x, medio.y)})


func _cabe_un_crater(medio: Vector2, alcance: float) -> bool:
	if maxf(absf(medio.x), absf(medio.y)) + alcance > borde():
		return false
	for donde: Vector2i in celdas:
		if colonia.has(donde) or celdas[donde]["estado"] == "niebla":
			# Un lado de más: es lo que tarda el suelo en dejar de estar explanado.
			if (Vector2(donde) * LADO).distance_to(medio) < alcance + LADO * 1.7:
				return false
	return true


## El agua de cada cráter: un disco que el propio cuenco recorta. Helada si no puede ser líquida.
func _llenar_crateres() -> void:
	if clima.llenado <= 0.0:
		return
	for crater in crateres:
		var disco := CylinderMesh.new()
		disco.top_radius = crater["radio"]
		disco.bottom_radius = crater["radio"]
		disco.height = 0.02
		disco.radial_segments = 32
		disco.rings = 0
		var nivel: float = crater["base"] - HONDO + HONDO * HASTA_DONDE_LLENA * clima.llenado
		var nodo := MeshInstance3D.new()
		nodo.mesh = disco
		nodo.material_override = clima.material_del_agua()
		nodo.position = Vector3(crater["centro"].x, nivel, crater["centro"].y)
		add_child(nodo)


func _suelo() -> void:
	var tramos := (2 * radio + 1) * TRAMOS
	_puntos = tramos + 1
	_alturas.resize(_puntos * _puntos)
	for j in _puntos:
		for i in _puntos:
			_alturas[j * _puntos + i] = _altura_en_bruto(i * PASO - borde(), j * PASO - borde())

	var vertices := PackedVector3Array()
	var normales := PackedVector3Array()
	var colores := PackedColorArray()
	for j in tramos:
		for i in tramos:
			var a := _vertice(i, j)
			var b := _vertice(i + 1, j)
			var c := _vertice(i, j + 1)
			var d := _vertice(i + 1, j + 1)
			for triangulo in [[a, b, c], [b, d, c]]:
				var p: Vector3 = triangulo[0]
				var q: Vector3 = triangulo[1]
				var r: Vector3 = triangulo[2]
				var normal := (r - p).cross(q - p).normalized()
				var color := _color_del_suelo((p + q + r) / 3.0)
				for punto in triangulo:
					vertices.append(punto)
					normales.append(normal)
					colores.append(color)

	var datos := []
	datos.resize(Mesh.ARRAY_MAX)
	datos[Mesh.ARRAY_VERTEX] = vertices
	datos[Mesh.ARRAY_NORMAL] = normales
	datos[Mesh.ARRAY_COLOR] = colores
	var malla := ArrayMesh.new()
	malla.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, datos)

	var tierra := StandardMaterial3D.new()
	tierra.vertex_color_use_as_albedo = true
	tierra.vertex_color_is_srgb = true
	tierra.roughness = 1.0
	var nodo := MeshInstance3D.new()
	nodo.mesh = malla
	nodo.material_override = tierra
	add_child(nodo)


func _vertice(i: int, j: int) -> Vector3:
	return Vector3(i * PASO - borde(), _en(i, j), j * PASO - borde())


func _color_del_suelo(punto: Vector3) -> Color:
	var donde := _celda_en(punto.x, punto.z)
	var celda: Dictionary = celdas[donde]
	var mancha := _manchas.get_noise_2d(punto.x, punto.z)
	var color := F.REGOLITO
	if colonia.has(donde):
		# Las cinco etapas: regolito, explanada, suelo húmedo, líquenes y verde.
		color = [F.REGOLITO, F.SENDA, F.MADERA, Color("8C8A4E"), F.VERDE][int(celda.get("etapa", 1))]
	elif celda["estado"] == "niebla":
		color = F.DUNA
	else:
		if punto.y > 2.6:
			color = F.BASALTO_CLARO
		elif mancha > 0.25:
			color = F.DUNA
		elif mancha < -0.25:
			color = F.OXIDO
		# El fondo y el labio de los cráteres, para que se lean también secos.
		for crater in crateres:
			var t: float = Vector2(punto.x, punto.z).distance_to(crater["centro"]) / crater["radio"]
			if t < 0.85:
				color = F.OXIDO_OSCURO
			elif t < 1.3:
				color = F.DUNA
		if celda.get("yacimiento", "") == "hielo":
			color = clima.suelo_helado(mancha, color)
	# Un grano distinto en cada cara, que es lo que hace que se lean las facetas.
	var grano := fposmod(sin(punto.x * 12.9898 + punto.z * 78.233) * 43758.5453, 1.0)
	return color.darkened(grano * 0.08)


## El portón va en un lado sur de la colonia: mejor en una celda sin edificio (que no tape la
## entrada), con muchas vecinas propias y, a igualdad, la más al sur y centrada.
func _elegir_porton() -> void:
	var mejor := -INF
	for donde: Vector2i in colonia:
		if colonia.has(donde + Vector2i(0, 1)):
			continue
		var vecinas := 0
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				if colonia.has(donde + Vector2i(dx, dy)):
					vecinas += 1
		var nota := vecinas * 1000.0 + donde.y * 10.0 - absf(donde.x)
		if celdas[donde].has("edificio"):
			nota -= 100000.0
		if nota > mejor:
			mejor = nota
			porton_celda = donde


## El cráter que mejor se enseña: cerca de la colonia y de un yacimiento de hielo de fuera.
func crater_a_la_vista() -> Dictionary:
	var mejor := {}
	var nota_mejor := INF
	for crater in crateres:
		var medio: Vector2 = crater["centro"]
		var hielo := borde()
		for donde: Vector2i in celdas:
			if not colonia.has(donde) and celdas[donde].get("yacimiento", "") == "hielo":
				hielo = minf(hielo, (Vector2(donde) * LADO).distance_to(medio))
		var nota := medio.length() + hielo * 2.0
		if nota < nota_mejor:
			nota_mejor = nota
			mejor = crater
	return mejor


## Dónde empieza el autómata: la celda libre de la colonia más cercana al Núcleo, con sitio
## alrededor. Si no hay ninguna libre, la del portón.
func celda_de_salida() -> Vector2i:
	var mejor := porton_celda
	var nota_mejor := -INF
	for donde: Vector2i in colonia:
		var celda: Dictionary = celdas[donde]
		if celda["estado"] == "nucleo" or celda.has("edificio") or celda.has("patio_de"):
			continue
		var vecinas := 0
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				if colonia.has(donde + Vector2i(dx, dy)):
					vecinas += 1
		var nota := vecinas - Vector2(donde).length() * 2.0
		if nota > nota_mejor:
			nota_mejor = nota
			mejor = donde
	return mejor


func _muralla() -> void:
	var torres := {}
	for donde: Vector2i in colonia:
		for lado: Vector2i in [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]:
			if colonia.has(donde + lado):
				continue
			var medio := centro(donde) + Vector3(lado.x, 0, lado.y) * LADO / 2.0
			var largo := Vector3(absf(lado.y), 0, absf(lado.x))
			if donde == porton_celda and lado == porton_lado:
				_porton(medio, largo)
			else:
				_lienzo(medio, largo, LADO)
			for punta in [-0.5, 0.5]:
				var esquina: Vector3 = medio + largo * LADO * punta
				torres[Vector2i(roundi(esquina.x), roundi(esquina.z))] = esquina

	for esquina: Vector3 in torres.values():
		F.caja(self, esquina, Vector3(1.6, ALTO_MURO + 1.0, 1.6), F.METAL)
		F.caja(self, esquina + Vector3(0, ALTO_MURO + 1.0, 0), Vector3(2.0, 0.35, 2.0), F.MIO)
		F.solido(self, esquina, Vector3(1.6, ALTO_MURO + 1.0, 1.6))


## Un tramo recto de muralla, con su remate y sus almenas. `largo` dice hacia dónde corre.
func _lienzo(medio: Vector3, largo: Vector3, mide: float) -> void:
	var ancho := Vector3(largo.z, 0, largo.x)
	var cuerpo := largo * mide + ancho * GRUESO_MURO + Vector3(0, ALTO_MURO, 0)
	F.caja(self, medio, cuerpo, F.METAL_CLARO)
	F.solido(self, medio, cuerpo)
	F.caja(self, medio + Vector3(0, ALTO_MURO, 0),
		largo * mide + ancho * (GRUESO_MURO + 0.25) + Vector3(0, 0.22, 0), F.MIO)
	var almenas := int(mide / 1.8)
	for i in almenas:
		var corrido := (i + 0.5) / almenas - 0.5
		F.caja(self, medio + largo * mide * corrido + Vector3(0, ALTO_MURO + 0.22, 0),
			largo * 0.8 + ancho * GRUESO_MURO + Vector3(0, 0.55, 0), F.METAL)


func _porton(medio: Vector3, largo: Vector3) -> void:
	var trozo := (LADO - HUECO_PORTON) / 2.0
	for signo in [-1.0, 1.0]:
		_lienzo(medio + largo * signo * (LADO - trozo) / 2.0, largo, trozo)
		var jamba: Vector3 = medio + largo * signo * (HUECO_PORTON / 2.0 + 0.4)
		F.caja(self, jamba, Vector3(1.0, 4.4, 1.3), F.METAL)
		F.solido(self, jamba, Vector3(1.0, 4.4, 1.3))
	var ancho := Vector3(largo.z, 0, largo.x)
	F.caja(self, medio + Vector3(0, 4.0, 0),
		largo * (HUECO_PORTON + 1.8) + ancho * 1.2 + Vector3(0, 0.7, 0), F.AMBAR)


func _colonia_por_dentro() -> void:
	var matas: Array[Transform3D] = []
	var azar := RandomNumberGenerator.new()
	for donde: Vector2i in celdas:
		var celda: Dictionary = celdas[donde]
		var sitio := centro(donde)
		if celda["estado"] == "en_conquista":
			_estacas(sitio)
		if not colonia.has(donde):
			continue
		if celda.has("edificio"):
			var edificio: Dictionary = celda["edificio"]
			var lado := int(edificio["lado"])
			var nodo := Node3D.new()
			# Un edificio grande se levanta en el centro de su huella, hacia el este y el sur.
			nodo.position = sitio + Vector3(lado - 1, 0, lado - 1) * LADO / 2.0
			add_child(nodo)
			var ocupa := Edificios.levantar(
				nodo, edificio["clave"], int(edificio["nivel"]), edificio["en_obra"])
			nodo.scale = Vector3.ONE * lado
			F.solido(self, nodo.position, ocupa * lado)

		# Matas: más cuanto más avanzada la terraformación, por los bordes de la celda.
		var etapa := int(celda.get("etapa", 0))
		azar.seed = hash(donde)
		for i in maxi(etapa - 1, 0) * 9:
			var donde_cae := Vector2(azar.randf_range(-5.4, 5.4), azar.randf_range(-5.4, 5.4))
			if maxf(absf(donde_cae.x), absf(donde_cae.y)) < 4.2:
				continue
			var talla := azar.randf_range(0.2, 0.45)
			matas.append(Transform3D(
				Basis.from_scale(Vector3(talla, talla * 1.4, talla)),
				sitio + Vector3(donde_cae.x, talla * 0.5, donde_cae.y)))
		if etapa >= 4 and not celda.has("edificio") and not celda.has("patio_de") \
				and celda["estado"] != "nucleo":
			var charca := F.cilindro(self, sitio, 2.6, 0.06, F.AGUA, -1.0, 9)
			charca.material_override = clima.material_del_agua()
	F.sembrar(self, F.pedrusco(7), matas, F.VERDE_NUEVO)


## Las estacas de una obra de conquista abierta.
func _estacas(sitio: Vector3) -> void:
	for x in [-5.0, 0.0, 5.0]:
		for z in [-5.0, 0.0, 5.0]:
			if x == 0.0 and z == 0.0:
				continue
			var pie := sitio + Vector3(x, 0, z)
			pie.y = altura(pie.x, pie.z)
			F.caja(self, pie, Vector3(0.18, 1.4, 0.18), F.MADERA)
			F.caja(self, pie + Vector3(0, 1.4, 0), Vector3(0.35, 0.35, 0.35), F.AMBAR)


## El gran hito (diseno.md §14): con el aire respirable, las personas salen ante el portón.
func _sacar_a_la_gente(partida: Dictionary) -> void:
	if colonia.is_empty() or not "aire_respirable" in partida["umbrales"]:
		return
	var gente := Personas.new()
	gente.mundo = self
	gente.cuantas = int(partida.get("personas", 0))
	gente.porton = centro(porton_celda) + Vector3(porton_lado.x, 0, porton_lado.y) * LADO / 2.0
	add_child(gente)


## El módulo de aterrizaje.
func _nucleo() -> void:
	var modulo := Node3D.new()
	modulo.position = Vector3(0, altura(0, 0), 0)
	add_child(modulo)
	for i in 4:
		var giro := TAU * i / 4.0 + PI / 4.0
		var fuera := Vector3(cos(giro), 0, sin(giro))
		F.cilindro(modulo, fuera * 3.0, 0.7, 0.25, F.TINTA)
		var pata := F.cilindro(modulo, Vector3.ZERO, 0.2, 3.0, F.METAL)
		pata.position = fuera * 2.4 + Vector3(0, 1.3, 0)
		pata.rotation = Vector3(-fuera.z, 0, fuera.x) * 0.45
	F.cilindro(modulo, Vector3(0, 1.8, 0), 2.4, 2.8, F.LONA_CLARA)
	F.cilindro(modulo, Vector3(0, 4.6, 0), 2.4, 1.6, F.MIO, 1.0)
	F.cilindro(modulo, Vector3(0, 6.2, 0), 0.12, 2.4, F.TINTA)
	F.pieza(modulo, F.pedrusco(3), Vector3(0, 8.7, 0), F.AMBAR, true).scale = Vector3.ONE * 0.3
	F.solido(self, modulo.position, Vector3(5.0, 6.0, 5.0))


func _piedras_y_yacimientos() -> void:
	var rocas: Array[Transform3D] = []
	var hielo: Array[Transform3D] = []
	var metales: Array[Transform3D] = []
	var minerales: Array[Transform3D] = []
	var azar := RandomNumberGenerator.new()
	for donde: Vector2i in celdas:
		var celda: Dictionary = celdas[donde]
		if celda["estado"] in ["niebla", "nucleo"]:
			continue
		var dentro := colonia.has(donde)
		azar.seed = hash(donde) + 1
		if not dentro:
			# Cuanto más duro el terreno, más piedra.
			var cuantas := clampi(int(log(float(celda.get("dureza", "1"))) * 0.8), 1, 7)
			for i in cuantas:
				var talla := azar.randf_range(0.3, 1.1)
				if azar.randf() < 0.07:
					talla *= 2.6
				rocas.append(_posado(donde, azar, Vector3(talla, talla * 0.75, talla), 5.6))
		var clase: String = celda.get("yacimiento", "")
		if clase == "":
			continue
		# Dentro de la muralla el yacimiento asoma en una esquina, sin estorbar.
		var esquina := Vector2(-4.4, 4.4) if dentro else Vector2.ZERO
		var reparto := 0.9 if dentro else 3.5
		for i in (4 if dentro else 9):
			var talla := azar.randf_range(0.3, 0.8) * (0.7 if dentro else 1.0)
			match clase:
				"hielo" when clima.deshielo < 0.95:
					talla *= 1.0 - clima.deshielo
					hielo.append(_posado(
						donde, azar, Vector3(talla * 0.6, talla * 2.4, talla * 0.6), reparto, esquina))
				"metales":
					metales.append(_posado(
						donde, azar, Vector3(talla * 1.3, talla * 0.8, talla), reparto, esquina))
				"minerales":
					minerales.append(_posado(
						donde, azar, Vector3(talla * 0.5, talla * 1.6, talla * 0.5), reparto, esquina))
	F.sembrar(self, F.pedrusco(11), rocas, F.BASALTO)
	F.sembrar(self, F.pedrusco(23), hielo, F.HIELO_CLARO)
	F.sembrar(self, F.pedrusco(31), metales, Color("6E7482"))
	F.sembrar(self, F.pedrusco(47), minerales, Color("9A5A86"))


## Un sitio al azar de la celda, apoyado en el suelo y girado.
func _posado(
		celda: Vector2i, azar: RandomNumberGenerator, talla: Vector3, reparto: float,
		desvio := Vector2.ZERO
) -> Transform3D:
	var x := celda.x * LADO + desvio.x + azar.randf_range(-reparto, reparto)
	var z := celda.y * LADO + desvio.y + azar.randf_range(-reparto, reparto)
	var giro := Basis(Vector3.UP, azar.randf_range(0.0, TAU))
	giro = giro * Basis(Vector3.RIGHT, azar.randf_range(-0.3, 0.3))
	return Transform3D(
		giro * Basis.from_scale(talla), Vector3(x, altura(x, z) + talla.y * 0.3, z))
