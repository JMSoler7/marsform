extends RefCounted
## Cómo se ve Marte según sus parámetros (diseno.md §14): el cielo, el hielo y el agua.
##
## La terraformación se quitó del juego (#830): el servidor ya no manda parámetros ni umbrales, así que
## Marte sale siempre como en `HOY`. Los parámetros solo se mueven a la fuerza, para las capturas.

const F := preload("res://codigo/formas.gd")
const CIELO := preload("res://codigo/cielo.gdshader")
const AGUA := preload("res://codigo/agua.gdshader")

## El Marte de partida.
const HOY := {"temperatura": -60.0, "presion": 0.6, "oxigeno": 0.0, "agua": 0.0}
## Presión (kPa) a la que el cielo es el de hoy y a la que ya es azul del todo.
const PRESION_ROSA := 0.6
const PRESION_AZUL := 20.0
## Temperatura (°C) a la que el hielo empieza a irse y a la que no queda nada.
const HIELO_ENTERO := -30.0
const HIELO_FUNDIDO := 5.0
## Agua (km³) con la que los cráteres están llenos.
const AGUA_DE_SOBRA := 20.0
## Oxígeno (kPa) con el que las algas lo cubren todo.
const OXIGENO_DE_ALGAS := 2.0

## Todos van de 0 a 1.
var aire := 0.0
var deshielo := 0.0
var llenado := 0.0
var algas := 0.0
var liquida := false

var _agua_material: ShaderMaterial


func _init(partida: Dictionary) -> void:
	var marte: Dictionary = partida.get("marte", HOY)
	aire = smoothstep(PRESION_ROSA, PRESION_AZUL, float(marte["presion"]))
	deshielo = smoothstep(HIELO_ENTERO, HIELO_FUNDIDO, float(marte["temperatura"]))
	# La raíz hace que las primeras gotas ya se vean.
	llenado = sqrt(clampf(float(marte["agua"]) / AGUA_DE_SOBRA, 0.0, 1.0))
	liquida = "agua_liquida" in partida.get("umbrales", [])
	# Sin agua líquida no hay dónde crezcan.
	algas = clampf(float(marte["oxigeno"]) / OXIGENO_DE_ALGAS, 0.0, 1.0) if liquida else 0.0


## La partida con los parámetros que diga `texto` (`presion:12,agua:8`) en lugar de los suyos, y los
## umbrales que con ellos se cruzan. Lo que no se nombra se queda como está. Es para las capturas:
## no toca la partida del servidor.
static func forzar(partida: Dictionary, texto: String) -> Dictionary:
	var forzada := partida.duplicate()
	var marte: Dictionary = partida.get("marte", HOY).duplicate()
	for trozo in texto.split(",", false):
		var par := trozo.split(":")
		if par.size() == 2 and marte.has(par[0].strip_edges()) and par[1].strip_edges().is_valid_float():
			marte[par[0].strip_edges()] = par[1].strip_edges()
		else:
			push_warning("Parámetro que no entiendo: %s" % trozo)
	forzada["marte"] = marte

	var cruzados := []
	var minimos: Dictionary = partida.get("minimos", {})
	for umbral: String in minimos:
		var llega := true
		for parametro: String in minimos[umbral]:
			llega = llega and float(marte[parametro]) >= float(minimos[umbral][parametro])
		if llega:
			cruzados.append(umbral)
	forzada["umbrales"] = cruzados
	return forzada


func color_del_horizonte() -> Color:
	return Color("D8A28B").lerp(Color("C4DEE6"), aire)


## El cielo, la calima (del color del horizonte, para que el borde del sector se funda) y la luz
## que rebota de él.
func vestir(entorno: Environment) -> void:
	var material := ShaderMaterial.new()
	material.shader = CIELO
	material.set_shader_parameter("horizonte", color_del_horizonte())
	material.set_shader_parameter("cenit", Color("B47C70").lerp(Color("4F86C0"), aire))
	var cielo := Sky.new()
	cielo.sky_material = material
	entorno.sky = cielo
	entorno.background_mode = Environment.BG_SKY
	entorno.fog_light_color = color_del_horizonte()
	entorno.fog_sky_affect = 0.0
	entorno.ambient_light_color = Color("E8C08A").lerp(Color("C9D8E8"), aire)
	# La luz sale de ese color y del sol: el cielo no suma la suya, que lavaría el suelo.
	entorno.ambient_light_sky_contribution = 0.0
	entorno.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED


## El material de toda el agua: líquida (con sus algas) o helada.
func material_del_agua() -> ShaderMaterial:
	if _agua_material == null:
		_agua_material = ShaderMaterial.new()
		_agua_material.shader = AGUA
		_agua_material.set_shader_parameter("agua", F.AGUA)
		_agua_material.set_shader_parameter("hielo", F.HIELO_CLARO)
		_agua_material.set_shader_parameter("hielo_hondo", F.HIELO)
		_agua_material.set_shader_parameter("alga", F.VERDE)
		_agua_material.set_shader_parameter("alga_nueva", F.VERDE_NUEVO)
		_agua_material.set_shader_parameter("reflejo", color_del_horizonte())
		_agua_material.set_shader_parameter("algas", algas)
		_agua_material.set_shader_parameter("helada", not liquida)
	return _agua_material


## El color del suelo de un yacimiento de hielo, según el grano `mancha` (de -1 a 1). Conforme sube
## la temperatura las placas menguan y dejan suelo mojado y, si el agua aguanta líquida, charcos.
func suelo_helado(mancha: float, debajo: Color) -> Color:
	if mancha <= -0.1:
		return debajo
	var queda := lerpf(-0.1, 0.8, deshielo)
	if mancha > queda and deshielo < 1.0:
		return F.HIELO_CLARO if mancha > queda + 0.3 else F.HIELO
	if liquida and mancha > 0.15:
		return F.AGUA.lerp(F.VERDE, algas)
	return F.OXIDO_OSCURO
