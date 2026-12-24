extends RefCounted
## Primitivas low poly y materiales. Los colores son los de docs/direccion-artistica.md §4 (los
## mismos que frontend/src/render/palette.js).

const TINTA := Color("1C1410")
const REGOLITO := Color("C97A4A")
const OXIDO := Color("A65C38")
const OXIDO_OSCURO := Color("8E4A2C")
const BASALTO := Color("5E4038")
const BASALTO_CLARO := Color("7A5748")
const DUNA := Color("D5A874")
const HIELO := Color("8FB8C4")
const HIELO_CLARO := Color("C4DEE6")
const VERDE := Color("4E9E52")
const VERDE_NUEVO := Color("7FC96B")
const AGUA := Color("2E6B7A")
const SENDA := Color("C7B394")
const MADERA := Color("8A6242")
const METAL := Color("8E8F98")
const METAL_CLARO := Color("C3C4CC")
const LONA := Color("93A9C0")
const LONA_CLARA := Color("B9CBDD")
const MIO := Color("3F7FBF")
const AMBAR := Color("E0A33A")

static var _materiales := {}


static func material(color: Color, brilla := false) -> StandardMaterial3D:
	var clave := "%s-%s" % [color.to_html(), brilla]
	if not _materiales.has(clave):
		var m := StandardMaterial3D.new()
		m.albedo_color = color
		m.roughness = 0.9
		if color.a < 1.0:
			m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		if brilla:
			m.emission_enabled = true
			m.emission = color
			m.emission_energy_multiplier = 0.8
		_materiales[clave] = m
	return _materiales[clave]


static func pieza(
		padre: Node3D, malla: Mesh, posicion: Vector3, color: Color, brilla := false
) -> MeshInstance3D:
	var nodo := MeshInstance3D.new()
	nodo.mesh = malla
	nodo.material_override = material(color, brilla)
	nodo.position = posicion
	padre.add_child(nodo)
	return nodo


## Una caja apoyada en `base` (el centro de su cara de abajo).
static func caja(padre: Node3D, base: Vector3, medidas: Vector3, color: Color) -> MeshInstance3D:
	var malla := BoxMesh.new()
	malla.size = medidas
	return pieza(padre, malla, base + Vector3(0, medidas.y / 2.0, 0), color)


## Un cilindro (o un cono, con `arriba` a cero) apoyado en `base`.
static func cilindro(
		padre: Node3D, base: Vector3, radio: float, alto: float, color: Color,
		arriba := -1.0, lados := 8
) -> MeshInstance3D:
	var malla := CylinderMesh.new()
	malla.bottom_radius = radio
	malla.top_radius = radio if arriba < 0.0 else arriba
	malla.height = alto
	malla.radial_segments = lados
	malla.rings = 0
	return pieza(padre, malla, base + Vector3(0, alto / 2.0, 0), color)


static func cupula(padre: Node3D, base: Vector3, radio: float, color: Color) -> MeshInstance3D:
	var malla := SphereMesh.new()
	malla.radius = radio
	malla.height = radio
	malla.is_hemisphere = true
	malla.radial_segments = 10
	malla.rings = 4
	return pieza(padre, malla, base, color)


## Un pedrusco: un octaedro de caras planas y vértices movidos. Mide una unidad de radio.
static func pedrusco(semilla: int) -> ArrayMesh:
	var azar := RandomNumberGenerator.new()
	azar.seed = semilla
	var v: Array[Vector3] = [
		Vector3.RIGHT, Vector3.LEFT, Vector3.UP, Vector3.DOWN, Vector3.BACK, Vector3.FORWARD]
	for i in v.size():
		v[i] = v[i] * azar.randf_range(0.7, 1.3) + Vector3(
			azar.randf_range(-0.25, 0.25), azar.randf_range(-0.25, 0.25),
			azar.randf_range(-0.25, 0.25))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(-1)
	for x in [0, 1]:
		for y in [2, 3]:
			for z in [4, 5]:
				var cara := [v[x], v[y], v[z]]
				# Godot mira de frente las caras en el sentido del reloj.
				var normal: Vector3 = (cara[2] - cara[0]).cross(cara[1] - cara[0])
				if normal.dot(cara[0] + cara[1] + cara[2]) < 0.0:
					cara = [v[x], v[z], v[y]]
				for punto in cara:
					st.add_vertex(punto)
	st.generate_normals()
	return st.commit()


## Muchas copias de una malla de una sola vez.
static func sembrar(
		padre: Node3D, malla: Mesh, sitios: Array[Transform3D], color: Color, brilla := false
) -> void:
	if sitios.is_empty():
		return
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = malla
	multi.instance_count = sitios.size()
	for i in sitios.size():
		multi.set_instance_transform(i, sitios[i])
	var nodo := MultiMeshInstance3D.new()
	nodo.multimesh = multi
	nodo.material_override = material(color, brilla)
	padre.add_child(nodo)


## Un bloque contra el que el autómata choca.
static func solido(padre: Node3D, base: Vector3, medidas: Vector3) -> void:
	var cuerpo := StaticBody3D.new()
	var forma := CollisionShape3D.new()
	var bloque := BoxShape3D.new()
	bloque.size = medidas
	forma.shape = bloque
	cuerpo.position = base + Vector3(0, medidas.y / 2.0, 0)
	cuerpo.add_child(forma)
	padre.add_child(cuerpo)
