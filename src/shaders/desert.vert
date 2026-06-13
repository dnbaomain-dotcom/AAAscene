// ============================================================
// VERTEX SHADER – Procedurální sopečný terén
// Fractional Brownian Motion pro deformaci výšky terénu
// ============================================================

// Atributy dodané geometrií z Three.js
in vec3 position;
in vec2 uv;
in vec3 normal;

// Uniformy z CPU (main.ts)
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
uniform float uTime;
uniform vec2 uTerrainOffset; // "treadmill" pohyb kamery

// Data pro fragment shader
out vec2 vUv;
out vec3 vWorldPosition;
out float vElevation;
out vec3 vNormal;
out float vSlope;

// ============================================================
// NOISE FUNKCE – Perlin-style hash noise
// ============================================================

// Hash funkce pro pseudo-random gradient
vec2 hash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

// Gradient Noise (kvalitnější než value noise)
float gradientNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    
    // Quintic interpolace pro hladší výsledky
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float a = dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// ============================================================
// fBm – Fractional Brownian Motion
// Vrstvení šumu pro realistický terén
// ============================================================
float fbm(vec2 p, int octaves) {
    float value = 0.0;
    float amplitude = 0.5;
    float frequency = 1.0;
    float maxValue = 0.0;
    
    // Rotační matice pro eliminaci axis-aligned artefaktů
    mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));

    for (int i = 0; i < octaves; i++) {
        value += amplitude * gradientNoise(p * frequency);
        maxValue += amplitude;
        amplitude *= 0.48; // Persistence – útlum amplitudy
        frequency *= 2.1;  // Lacunarity – nárůst frekvence
        p = rot * p;       // Rotace pro přirozenější vzor
    }

    return value / maxValue; // Normalizace do [-1, 1]
}

// Sopečná terénní funkce – kombinuje fBm s ostrými přechody
float volcanicTerrain(vec2 p) {
    // Základní makro terén (velké duny a plošiny)
    float baseTerrain = fbm(p * 0.4, 6);
    
    // Ridge noise – ostré sopečné hřbety (abs() zpřevrátí doliny na vrcholy)
    float ridges = abs(fbm(p * 0.8 + vec2(5.2, 1.3), 4));
    
    // Detailní praskliny na povrchu
    float cracks = abs(gradientNoise(p * 3.5 + vec2(2.3, 4.7)));
    
    // Kratérové prohlubně (invertovaný ridge noise na jiné škále)
    float craters = -abs(fbm(p * 0.15 + vec2(9.1, 6.4), 3)) * 0.4;
    
    // Kombinace vrstev s vahami
    float terrain = baseTerrain * 2.2;
    terrain += ridges * 0.8;
    terrain += craters;
    terrain -= cracks * 0.15;
    
    return terrain;
}

void main() {
    vUv = uv;
    
    // "Treadmill" efekt – posouváme UV souřadnice šumu místo celé geometrie
    vec2 terrainUv = position.xz * 0.3 + uTerrainOffset;
    
    // Výpočet výšky z procedurálního terénu
    float elevation = volcanicTerrain(terrainUv);
    
    // Škálování výšky – absolutní rozsah
    float heightScale = 3.2;
    elevation *= heightScale;
    
    // Jemná animace pro "živý" terén (tekoucí láva, vítr)
    float timeWave = gradientNoise(terrainUv * 0.6 + uTime * 0.05) * 0.04;
    elevation += timeWave;
    
    // Uložení pro fragment shader
    vElevation = elevation;
    
    // ============================================================
    // VÝPOČET NORMÁL – samplování okolních výšek
    // Místo vestavěných normál počítáme z geometrie terénu
    // ============================================================
    float delta = 0.025;
    float hL = volcanicTerrain(terrainUv - vec2(delta, 0.0)) * heightScale;
    float hR = volcanicTerrain(terrainUv + vec2(delta, 0.0)) * heightScale;
    float hD = volcanicTerrain(terrainUv - vec2(0.0, delta)) * heightScale;
    float hU = volcanicTerrain(terrainUv + vec2(0.0, delta)) * heightScale;
    
    // Cross-product pro výpočet hladké normály
    vec3 tangentX = normalize(vec3(2.0 * delta, hR - hL, 0.0));
    vec3 tangentZ = normalize(vec3(0.0, hU - hD, 2.0 * delta));
    vec3 computedNormal = normalize(cross(tangentZ, tangentX));
    
    vNormal = computedNormal;
    
    // Sklon terénu (0 = plochý, 1 = vertikální stěna)
    vSlope = 1.0 - computedNormal.y;
    
    // Finální pozice vertexu s aplikovanou výškou
    vec3 newPosition = position;
    newPosition.y += elevation;
    
    vWorldPosition = (modelMatrix * vec4(newPosition, 1.0)).xyz;
    
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(newPosition, 1.0);
}
