// El agua de cráteres y charcas: helada o líquida, y verde conforme crecen las algas (clima.gd).
shader_type spatial;

uniform vec3 agua : source_color;
uniform vec3 hielo : source_color;
uniform vec3 hielo_hondo : source_color;
uniform vec3 alga : source_color;
uniform vec3 alga_nueva : source_color;
uniform vec3 reflejo : source_color;
uniform float algas = 0.0;
uniform bool helada = false;

varying vec3 en_el_mundo;

void vertex() {
	en_el_mundo = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

// Manchas suaves entre 0 y 1, sin texturas.
float manchas(vec2 p) {
	float a = sin(p.x * 0.61 + sin(p.y * 0.47) * 2.0);
	float b = sin(p.y * 0.83 + sin(p.x * 0.39) * 2.0);
	float c = sin((p.x + p.y) * 1.57 + a);
	return clamp(0.5 + (a + b + c * 0.5) * 0.2, 0.0, 1.0);
}

void fragment() {
	vec2 p = en_el_mundo.xz;
	if (helada) {
		float grieta = smoothstep(0.02, 0.0, abs(manchas(p * 1.7) - 0.5));
		ALBEDO = mix(hielo, hielo_hondo, max(manchas(p * 0.6) * 0.7, grieta));
		ROUGHNESS = 0.35;
	} else {
		float onda = sin(p.x * 1.3 + TIME * 1.1) * sin(p.y * 1.7 - TIME * 0.8);
		vec3 color = agua * (1.0 + onda * 0.08);
		// Las algas empiezan en manchas sueltas y acaban cubriendo media charca.
		float corte = 0.85 - algas * 0.32;
		float cubre = smoothstep(corte, corte + 0.08, manchas(p * 0.9 + TIME * 0.05))
			* step(0.001, algas);
		color = mix(color, alga, algas * 0.45);
		color = mix(color, alga_nueva, cubre * 0.65);
		float rasante = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 4.0);
		ALBEDO = mix(color, reflejo, rasante * 0.6);
		ROUGHNESS = 0.15;
	}
}
