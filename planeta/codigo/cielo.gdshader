// El cielo de Marte: del rosa del polvo al azul conforme hay presión (ver clima.gd).
shader_type sky;

uniform vec3 horizonte : source_color;
uniform vec3 cenit : source_color;

void sky() {
	float alto = clamp(EYEDIR.y, 0.0, 1.0);
	vec3 color = mix(horizonte, cenit, pow(alto, 0.6));
	if (LIGHT0_ENABLED) {
		float cerca = max(dot(EYEDIR, LIGHT0_DIRECTION), 0.0);
		color = mix(color, vec3(1.0, 0.95, 0.85), smoothstep(0.9993, 0.9996, cerca));
		color += vec3(0.12, 0.1, 0.07) * pow(cerca, 60.0);
	}
	COLOR = color;
}
