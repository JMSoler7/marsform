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
		_pedir_a_la_api()
	else:
		fallo.emit("Sin partida: fuera del navegador hace falta --datos=fichero.json")


func _pedir_a_la_api() -> void:
	var respuesta: Array = await _con_sesion("/api/marsform/planeta/", HTTPClient.METHOD_GET, "")
	var codigo: int = respuesta[0]
	if codigo == 200:
		_entregar(respuesta[1])
	elif codigo == 401:
		fallo.emit(SIN_SESION)
	else:
		fallo.emit("No se ha podido leer la partida (error %d)." % codigo)


## Pide al servidor que el autómata reconozca una celda a pie. Devuelve `{"segundos": …}`, lo que
## va a tardar, o `{"error": …}` con el porqué de que no.
func reconocer(celda: Vector2i, automata: int) -> Dictionary:
	return await _ordenar("reconocer", celda, automata, "segundos", "reconocer la celda")


## Pide al servidor que el autómata ayude en la obra de una celda. Devuelve `{"quitado": …}`, el
## tanto por ciento del trabajo que quedaba que se ha quitado, o `{"error": …}`.
func ayudar(celda: Vector2i, automata: int) -> Dictionary:
	return await _ordenar("ayudar", celda, automata, "quitado", "ayudar en la obra")


## Una de las órdenes al autómata: `esperado` es la clave que trae la respuesta si ha ido bien.
func _ordenar(
		orden: String, celda: Vector2i, automata: int, esperado: String, que: String) -> Dictionary:
	if not OS.has_feature("web"):
		return {"error": "Fuera del navegador no hay servidor al que pedirlo."}
	var respuesta: Array = await _con_sesion(
		"/api/marsform/planeta/%s/" % orden, HTTPClient.METHOD_POST,
		JSON.stringify({"x": celda.x, "y": celda.y, "automata": automata}))
	var codigo: int = respuesta[0]
	if codigo == 401:
		return {"error": SIN_SESION}
	var datos: Variant = JSON.parse_string(respuesta[1])
	if datos is Dictionary and (datos.has(esperado) or datos.has("error")):
		return datos
	return {"error": "No se ha podido %s (error %d)." % [que, codigo]}


## Una petición con el token guardado, refrescándolo una vez si ha caducado. 401 si no hay sesión.
func _con_sesion(ruta: String, metodo: int, cuerpo: String) -> Array:
	var respuesta: Array = [401, ""]
	for intento in 2:
		var token := _guardado(CLAVE_ACCESO)
		if token == "":
			break
		respuesta = await _peticion(
			ruta, ["Authorization: Bearer " + token, "Content-Type: application/json"],
			metodo, cuerpo)
		if respuesta[0] != 401 or intento > 0 or not await _refrescar():
			break
	return respuesta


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
