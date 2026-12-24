extends Node
## De dónde sale la partida: la API de docs/planeta-api.md.
##
## En el navegador se pide al mismo servidor que sirve el juego, con el token que la consola guarda
## en `localStorage` (frontend/src/api/client.js). Fuera del navegador no hay sesión: se lee de un
## fichero con `-- --datos=ruta` (ver `manage.py volcar_planeta`), para las capturas.

signal leida(partida: Dictionary)
signal fallo(mensaje: String)

const CLAVE_ACCESO := "marsform_access"
const CLAVE_REFRESCO := "marsform_refresh"
const SIN_SESION := "No has entrado en la colonia.\nVuelve a la consola e identifícate."


func pedir(fichero: String) -> void:
	if fichero != "":
		_entregar(FileAccess.get_file_as_string(fichero))
	elif OS.has_feature("web"):
		_pedir_a_la_api(true)
	else:
		fallo.emit("Sin partida: fuera del navegador hace falta --datos=fichero.json")


func _pedir_a_la_api(se_puede_refrescar: bool) -> void:
	var token := _guardado(CLAVE_ACCESO)
	if token == "":
		fallo.emit(SIN_SESION)
		return
	var respuesta: Array = await _peticion(
		"/api/marsform/planeta/", ["Authorization: Bearer " + token], HTTPClient.METHOD_GET, "")
	var codigo: int = respuesta[0]
	if codigo == 200:
		_entregar(respuesta[1])
	elif codigo == 401 and se_puede_refrescar:
		if await _refrescar():
			_pedir_a_la_api(false)
		else:
			fallo.emit(SIN_SESION)
	elif codigo == 401:
		fallo.emit(SIN_SESION)
	else:
		fallo.emit("No se ha podido leer la partida (error %d)." % codigo)


## Un token de acceso nuevo, que queda guardado donde la consola lo busca.
func _refrescar() -> bool:
	var refresco := _guardado(CLAVE_REFRESCO)
	if refresco == "":
		return false
	var respuesta: Array = await _peticion(
		"/api/auth/token/refresh/", ["Content-Type: application/json"], HTTPClient.METHOD_POST,
		JSON.stringify({"refresh": refresco}))
	if respuesta[0] != 200:
		return false
	var datos: Variant = JSON.parse_string(respuesta[1])
	if not (datos is Dictionary and datos.has("access")):
		return false
	JavaScriptBridge.eval("window.localStorage.setItem(%s, %s)" % [
		JSON.stringify(CLAVE_ACCESO), JSON.stringify(datos["access"])], true)
	return true


## Devuelve `[código, cuerpo]`; el código es 0 si la petición no ha llegado a salir.
func _peticion(ruta: String, cabeceras: PackedStringArray, metodo: int, cuerpo: String) -> Array:
	var http := HTTPRequest.new()
	# El navegador ya descomprime: si Godot lo intenta otra vez, falla.
	http.accept_gzip = false
	http.timeout = 30.0
	add_child(http)
	var origen := str(JavaScriptBridge.eval("window.location.origin", true))
	if http.request(origen + ruta, cabeceras, metodo, cuerpo) != OK:
		http.queue_free()
		return [0, ""]
	var fin: Array = await http.request_completed
	http.queue_free()
	return [fin[1], (fin[3] as PackedByteArray).get_string_from_utf8()]


func _guardado(clave: String) -> String:
	var valor: Variant = JavaScriptBridge.eval(
		"window.localStorage.getItem(%s)" % JSON.stringify(clave), true)
	return valor if valor is String else ""


func _entregar(texto: String) -> void:
	var partida: Variant = JSON.parse_string(texto)
	if partida is Dictionary and partida.has("celdas"):
		leida.emit(partida)
	else:
		fallo.emit("La partida ha llegado en un formato que no entiendo.")
