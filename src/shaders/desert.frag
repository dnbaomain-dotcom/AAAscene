precision highp float;

// ============================================================
// FRAGMENT SHADER – AAA Sopečná Poušť
// PBR osvětlení, Rayleigh + Mie atmosférický rozptyl,
// ACES Filmic Tonemapping, procedurální textury
// ============================================================

in vec2 vUv;
in vec3 vWorldPosition;
in float vElevation;
in vec3 vNormal;
in float vSlope;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uCameraPosition;
uniform vec3 uSunDirection;    // Normalizovaný vektor ke slunci
uniform vec3 uSunColor;        // Barva slunce
uniform float uSunIntensity;   // Intenzita slunce

out vec4 fragColor;

// ============================================================
// HASH & NOISE (kopie z vertex shaderu pro textury)
// ============================================================

vec2 hash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float gradientNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
    float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
    float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
    float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p, int octaves) {
    float value = 0.0;
    float amplitude = 0.5;
    float frequency = 1.0;
    float maxValue = 0.0;
    mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
    for (int i = 0; i < octaves; i++) {
        value += amplitude * gradientNoise(p * frequency);
        maxValue += amplitude;
        amplitude *= 0.48;
        frequency *= 2.1;
        p = rot * p;
    }
    return value / maxValue;
}

// ============================================================
// PBR MATERIÁLOVÉ FUNKCE
// ============================================================

// Fresnel-Schlick aproximace
vec3 fresnelSchlick(float cosTheta, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

// GGX / Trowbridge-Reitz Normal Distribution Function
float distributionGGX(vec3 N, vec3 H, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float NdotH = max(dot(N, H), 0.0);
    float NdotH2 = NdotH * NdotH;
    float denom = NdotH2 * (a2 - 1.0) + 1.0;
    return a2 / (3.14159265 * denom * denom);
}

// Smith's Schlick-GGX Geometry funkce
float geometrySchlickGGX(float NdotV, float roughness) {
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return NdotV / (NdotV * (1.0 - k) + k);
}

float geometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
    float NdotV = max(dot(N, V), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

// Cook-Torrance BRDF
vec3 cookTorranceBRDF(vec3 N, vec3 V, vec3 L, vec3 albedo, float roughness, float metallic) {
    vec3 H = normalize(V + L);
    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);

    vec3 F0 = mix(vec3(0.04), albedo, metallic);
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    float D = distributionGGX(N, H, roughness);
    float G = geometrySmith(N, V, L, roughness);

    vec3 specular = (D * G * F) / (4.0 * NdotV * NdotL + 0.0001);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
    
    return (kD * albedo / 3.14159265 + specular) * NdotL;
}

// ============================================================
// ATMOSFÉRICKÝ ROZPTYL – Rayleigh + Mie Scattering
// ============================================================

// Rayleigh koeficienty (β_R) – rozptyl na molekulách vzduchu
const vec3 RAYLEIGH_BETA = vec3(5.5e-6, 13.0e-6, 22.4e-6); // Kratší vlnové délky rozptyl víc

// Mie koeficient (β_M) – rozptyl na sopečném prachu
const float MIE_BETA = 21.0e-6;
const float MIE_G = 0.76; // Asymetrie Mie fáze (0=isotropní, 1=silně dopředu)

// Henyey-Greenstein phase funkce pro Mie rozptyl
float miePhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(1.0 + g2 - 2.0 * g * cosTheta, 1.5));
}

// Rayleigh phase funkce
float rayleighPhase(float cosTheta) {
    return (3.0 / (16.0 * 3.14159265)) * (1.0 + cosTheta * cosTheta);
}

// Atmosférický rozptyl – výpočet barvy oblohy/mlhy
vec3 atmosphericScattering(vec3 rayDir, vec3 sunDir, float atmosphereHeight) {
    float cosTheta = dot(rayDir, sunDir);
    
    // Phase funkce
    float phaseR = rayleighPhase(cosTheta);
    float phaseM = miePhase(cosTheta, MIE_G);
    
    // Optická hloubka (zjednodušená pro real-time)
    float opticalDepth = exp(-atmosphereHeight * 0.5) * 0.8;
    
    // Rayleigh příspěvek (modro-fialová obloha)
    vec3 rayleigh = RAYLEIGH_BETA * phaseR * opticalDepth;
    
    // Mie příspěvek (halo okolo slunce, sopečný prach)
    float mie = MIE_BETA * phaseM * opticalDepth;
    
    // Barva slunce – západ (červeno-oranžový západ vs bílé poledne)
    float sunSetFactor = 1.0 - clamp(sunDir.y * 2.0, 0.0, 1.0);
    vec3 sunColorRayleigh = mix(vec3(1.0, 0.85, 0.6), vec3(1.0, 0.95, 0.85), 1.0 - sunSetFactor);
    
    vec3 scatter = rayleigh * sunColorRayleigh + vec3(mie) * uSunColor;
    
    return scatter * uSunIntensity * 8.0;
}

// ============================================================
// SOPEČNÝ MATERIÁL – Výška-based mixování textur
// ============================================================

struct VolcanicMaterial {
    vec3 albedo;
    float roughness;
    float metallic;
    float ao; // Ambient occlusion
};

VolcanicMaterial getVolcanicMaterial(vec3 worldPos, float elevation, float slope, vec3 normal) {
    VolcanicMaterial mat;
    
    // Normalizovaná výška pro blending (0 = údolí, 1 = vrchol)
    float normalizedHeight = clamp((elevation + 2.0) / 6.0, 0.0, 1.0);
    
    // === VRSTVA 1: Sopečný prach (nízká nadmořská výška, plochý terén) ===
    vec3 ashColor = vec3(0.18, 0.12, 0.09); // Tmavý sopečný popel
    // Jemná variace přes noise
    float ashNoise = fbm(worldPos.xz * 4.0, 3) * 0.5 + 0.5;
    ashColor += vec3(ashNoise * 0.05, ashNoise * 0.03, 0.0);
    
    // === VRSTVA 2: Čedičový kámen (strmé svahy) ===
    vec3 basaltColor = vec3(0.08, 0.06, 0.05);
    float basaltNoise = fbm(worldPos.xz * 6.0 + vec2(3.1, 7.4), 2) * 0.5 + 0.5;
    basaltColor *= 0.7 + basaltNoise * 0.6;
    
    // === VRSTVA 3: Přepálená láva (praskliny a žhavé linie) ===
    float crackPattern = abs(gradientNoise(worldPos.xz * 5.0 + vec2(1.5, 8.2)));
    float lavaCracks = smoothstep(0.85, 0.95, 1.0 - crackPattern);
    vec3 lavaGlow = vec3(1.2, 0.3, 0.02) * lavaCracks; // HDR hodnoty > 1.0
    
    // === VRSTVA 4: Sopečný písek (vrcholové plošiny) ===
    vec3 sandColor = vec3(0.35, 0.22, 0.12);
    float sandNoise = fbm(worldPos.xz * 2.5 + vec2(5.7, 2.3), 4) * 0.5 + 0.5;
    sandColor *= 0.8 + sandNoise * 0.4;
    
    // === BLENDING na základě svahovosti a výšky ===
    // Svahy = čedič, plošiny = popel/písek
    float slopeFactor = smoothstep(0.2, 0.7, slope);
    vec3 flatColor = mix(ashColor, sandColor, normalizedHeight);
    vec3 baseAlbedo = mix(flatColor, basaltColor, slopeFactor);
    
    // Žhavé linie prasklin
    mat.albedo = baseAlbedo + lavaGlow;
    
    // Roughness: Popel je matný, čedič hladší (odlesk)
    mat.roughness = mix(0.9, 0.55, slopeFactor) - lavaCracks * 0.3;
    
    // Metallic: Čerstvý čedič má mírný kovový lesk
    mat.metallic = slopeFactor * 0.08 + lavaCracks * 0.05;
    
    // Ambient Occlusion: Prohlubně jsou tmavší
    mat.ao = 0.7 + (1.0 - slope) * 0.3;
    
    return mat;
}

// ============================================================
// ACES FILMIC TONEMAPPING
// ============================================================

vec3 acesFilmic(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// ============================================================
// BLOOM PŘÍPRAVA – Jas extrakce pro lava linky
// ============================================================
float luminance(vec3 color) {
    return dot(color, vec3(0.2126, 0.7152, 0.0722));
}

// ============================================================
// VZDÁLENOSTNÍ MLHA s atmosférickým rozptylem
// ============================================================
vec3 applyAtmosphericFog(vec3 color, float depth, vec3 viewDir, vec3 sunDir) {
    // Exponenciální mlha pro volumetrický efekt
    float fogFactor = 1.0 - exp(-depth * depth * 0.003);
    
    // Barva mlhy závisí na úhlu ke slunci (červenooranžová u slunce, modrá/fialová jinak)
    float sunAlignment = max(dot(viewDir, sunDir), 0.0);
    float mieHalo = miePhase(sunAlignment, 0.85);
    
    // Sopečná mlha – tepelné záření a prach
    vec3 fogBaseColor = vec3(0.08, 0.05, 0.04);
    vec3 fogSunColor = mix(vec3(0.6, 0.2, 0.05), vec3(1.0, 0.5, 0.1), pow(sunAlignment, 3.0));
    vec3 fogColor = mix(fogBaseColor, fogSunColor, mieHalo * 0.7);
    
    return mix(color, fogColor, fogFactor);
}

// ============================================================
// HLAVNÍ FUNKCE
// ============================================================

void main() {
    // Základní vektory
    vec3 V = normalize(uCameraPosition - vWorldPosition);
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uSunDirection);

    // Flip normály pokud koukají od kamery
    if (dot(N, V) < 0.0) N = -N;

    // === MATERIÁL ===
    VolcanicMaterial material = getVolcanicMaterial(vWorldPosition, vElevation, vSlope, N);

    // === PBR OSVĚTLENÍ ===
    // Přímé sluneční světlo
    vec3 directLight = cookTorranceBRDF(N, V, L, material.albedo, material.roughness, material.metallic);
    directLight *= uSunColor * uSunIntensity;
    
    // Ambientní světlo – simulace IBL ze sopečné oblohy
    float skyFactor = max(dot(N, vec3(0.0, 1.0, 0.0)), 0.0);
    vec3 skyAmbient = mix(
        vec3(0.12, 0.06, 0.04), // Nazemní odrazy (červeno-hnědá)
        vec3(0.15, 0.08, 0.12), // Nebeský příspěvek (tmavě fialová)
        skyFactor
    );
    vec3 ambientLight = skyAmbient * material.albedo * material.ao;
    
    // Kombinace světelných příspěvků
    vec3 finalColor = directLight + ambientLight;

    // === VZDÁLENOSTNÍ MLHA s atmosférickým rozptylem ===
    float depth = length(uCameraPosition - vWorldPosition);
    vec3 viewDir = normalize(vWorldPosition - uCameraPosition);
    finalColor = applyAtmosphericFog(finalColor, depth, viewDir, L);

    // === SUBSURFACE GLOW na žhavých prasklínách (lávové linie) ===
    float crackPattern = abs(gradientNoise(vWorldPosition.xz * 5.0 + vec2(1.5, 8.2)));
    float lavaCracks = smoothstep(0.85, 0.95, 1.0 - crackPattern);
    // Animovaný pulz žhavé lávy
    float lavaPulse = sin(uTime * 0.8 + vWorldPosition.x * 0.5 + vWorldPosition.z * 0.3) * 0.5 + 0.5;
    float lavaIntensity = lavaCracks * (0.7 + lavaPulse * 0.3);
    vec3 lavaContrib = vec3(1.5, 0.2, 0.02) * lavaIntensity * 0.5;
    finalColor += lavaContrib;

    // === ATMOSPHERE nad horizontem (Sky) ===
    // Pokud pixel je u hrany terénu, přidej atmosféru
    float horizonBlend = smoothstep(0.0, 0.3, 1.0 - dot(N, vec3(0.0, 1.0, 0.0)));
    vec3 atmosphereColor = atmosphericScattering(viewDir, L, 0.5);
    finalColor = mix(finalColor, finalColor + atmosphereColor * 0.15, horizonBlend);

    // === ACES TONEMAPPING ===
    finalColor = acesFilmic(finalColor * 1.4); // Exposure 1.4
    
    // === GAMMA CORRECTION ===
    finalColor = pow(finalColor, vec3(1.0 / 2.2));

    // === VIGNETTE ===
    vec2 uv = vUv;
    vec2 centeredUv = uv * 2.0 - 1.0;
    float vignette = 1.0 - dot(centeredUv * 0.5, centeredUv * 0.5);
    vignette = smoothstep(0.0, 1.0, vignette);
    finalColor *= mix(0.75, 1.0, vignette);

    fragColor = vec4(finalColor, 1.0);
}
