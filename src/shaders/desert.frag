precision highp float;

in vec2 vUv;
in vec3 vPosition;
in float vElevation;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uCameraPosition;
uniform vec3 uMouseWorld;

out vec4 fragColor;

const float PI = 3.14159265359;

// --- 1. MATEMATIKA A ŠUM ---
vec2 hash( vec2 p ) {
    p = vec2( dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3)) );
    return -1.0 + 2.0*fract(sin(p)*43758.5453123);
}

float noise( in vec2 p ) {
    const float K1 = 0.366025404;
    const float K2 = 0.211324865;
    vec2  i = floor( p + (p.x+p.y)*K1 );
    vec2  a = p - i + (i.x+i.y)*K2;
    float m = step( a.y, a.x ); 
    vec2  o = vec2( m, 1.0 - m );
    vec2  b = a - o + K2;
    vec2  c = a - 1.0 + 2.0*K2;
    vec3  h = max( 0.5 - vec3(dot(a,a), dot(b,b), dot(c,c) ), 0.0 );
    vec3  n = h*h*h*h*vec3( dot(a,hash(i+0.0)), dot(b,hash(i+o)), dot(c,hash(i+1.0)));
    return dot( n, vec3(70.0) );
}

float duneFbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float frequency = 1.0;
    vec2 windDir = vec2(0.8, 0.4);
    
    for (int i = 0; i < 3; i++) {
        vec2 warpedP = p * frequency + windDir * value * 0.8;
        float n = noise(warpedP);
        n = 1.0 - abs(n);
        n = pow(n, 2.0); 
        value += n * amplitude;
        frequency *= 2.0;
        amplitude *= 0.5;
    }
    return value;
}

// --- NOVÉ: PROCEDURÁLNÍ MIKRO-DETAILY ---
float getMicroDetails(vec2 p) {
    // Vrstvení rychlého šumu simuluje surovou skálu, štěrk a krátery.
    // abs() tvoří ostré krystalické hrany.
    float rock1 = abs(noise(p * 2.0)) * 0.08;
    float rock2 = abs(noise(p * 8.0)) * 0.02;
    float rock3 = abs(noise(p * 20.0)) * 0.01;
    return rock1 + rock2 + rock3;
}

// Spojení makro dun a mikro kamenů jen pro výpočet světla
float getFragmentElevation(vec2 p) {
    float macro = duneFbm(p * 0.05) * 3.0; 
    float micro = getMicroDetails(p);
    return macro + micro;
}

// Výpočet hrubé normály pokrývající i ten nejmenší kámen
vec3 getNormal(vec2 p) {
    vec2 e = vec2(0.015, 0.0); // Zvětšený epsilon krok vyhlazuje šum, aby nebyl moc "písečný"
    float dx = getFragmentElevation(p - e.xy) - getFragmentElevation(p + e.xy);
    float dz = getFragmentElevation(p - e.yx) - getFragmentElevation(p + e.yx);
    return normalize(vec3(dx, 2.0 * e.x, dz));
}

// --- 2. PBR COOK-TORRANCE FUNKCE ---
vec3 fresnelSchlick(float cosTheta, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

float DistributionGGX(vec3 N, vec3 H, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float NdotH = max(dot(N, H), 0.0);
    float NdotH2 = NdotH * NdotH;
    float num = a2;
    float denom = (NdotH2 * (a2 - 1.0) + 1.0);
    denom = PI * denom * denom;
    return num / max(denom, 0.0000001);
}

float GeometrySchlickGGX(float NdotV, float roughness) {
    float r = (roughness + 1.0);
    float k = (r * r) / 8.0;
    float num = NdotV;
    float denom = NdotV * (1.0 - k) + k;
    return num / denom;
}

float GeometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
    float NdotV = max(dot(N, V), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    float ggx2 = GeometrySchlickGGX(NdotV, roughness);
    float ggx1 = GeometrySchlickGGX(NdotL, roughness);
    return ggx1 * ggx2;
}

vec3 ACESFilm(vec3 x) {
    float a = 2.51; float b = 0.03; float c = 2.43; float d = 0.59; float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
    vec3 N = getNormal(vPosition.xz);
    vec3 V = normalize(uCameraPosition - vPosition);
    
    vec3 L = normalize(vec3(0.4, 0.8, 0.2));
    vec3 H = normalize(V + L);
    vec3 sunColor = vec3(1.0, 0.95, 0.9) * 2.5;

    // Získáme intenzitu mikro-kamenů na aktuálním pixelu
    float micro = getMicroDetails(vPosition.xz);

    // --- DYNAMICKÝ MATERIÁL (Material Masking) ---
    vec3 colorDust = vec3(0.015, 0.015, 0.018); // Pohlcující prach
    vec3 colorOre = vec3(0.20, 0.21, 0.23);     // Surová titanová/železná ruda

    float macroMix = smoothstep(0.0, 1.5, vElevation);
    
    // Vytvoříme ostrou masku tam, kde mikro-šum tvoří kameny
    float rockMask = smoothstep(0.02, 0.08, micro);

    // Hřebeny dun jsou lehce světlejší prach
    vec3 baseAlbedo = mix(colorDust, vec3(0.03), macroMix);
    // Kde jsou kameny, prorazí kovová barva rudy
    vec3 albedo = mix(baseAlbedo, colorOre, rockMask);

    // Fyzikální vlastnosti podle masky (Prach vs. Kov)
    float roughness = mix(0.9, 0.35, rockMask); 
    float metallic = mix(0.0, 0.85, rockMask);  

    vec3 F0 = vec3(0.04);
    F0 = mix(F0, albedo, metallic);

    // --- MAGMA A TEPLO V PRASKLINÁCH ---
    // 1. Extrémně zúžené praskliny, ať to nesvítí na každém kamínku
    float baseCrack = smoothstep(0.01, 0.0, micro) * smoothstep(0.15, 0.0, macroMix);

    // 2. Zóna statických podzemních žil - FAKT MINIMÁLNÍ (ztlumeno na 15%)
    // Zvednutý práh (0.04 až 0.09) zajistí, že šum lávy probublá jen zřídka
    float lavaZone = smoothstep(0.04, 0.09, noise(vPosition.xz * 0.15)) * 0.15; 

    // 3. Interaktivní zóna pod kurzorem myši
    float mouseDist = distance(vPosition.xz, uMouseWorld.xz);
    // Jemnější deformace pod myší, aby oheň netancoval moc agresivně
    float warpedMouseDist = mouseDist + noise(vPosition.xz * 2.0 - uTime * 0.5) * 1.0;
    // Plynulejší a širší gradient (z 10.0 na 12.0), který zabrání přeblikávání na okrajích
    float mouseHover = smoothstep(12.0, 0.0, warpedMouseDist);

    // Smíchání - myš lávu lokálně a plynule vytáhne na maximum
    float activeLavaZone = lavaZone + mouseHover * 0.85;

    float crackMask = baseCrack * activeLavaZone;

    // Ztlumená základní barva pro klidný idle stav
    vec3 magmaColor = vec3(6.0, 1.2, 0.05); 
    // Pomalejší a nenápadnější pulzování v neaktivním stavu
    float heatPulse = sin(uTime * 1.0 + vPosition.x * 3.0) * 0.5 + 0.5;

    // Myš barvu nejen zviditelní, ale i rozpálí do agresivní bílo-žluté (násobič 2.0)
    magmaColor *= mix(0.5 + 0.5 * heatPulse, 2.0, mouseHover);

    vec3 emission = magmaColor * crackMask;

    // --- SVĚTELNÁ ROVNICE ---
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    float NDF = DistributionGGX(N, H, roughness);
    float G = GeometrySmith(N, V, L, roughness);

    vec3 numerator = NDF * G * F;
    float denominator = 4.0 * max(dot(N, V), 0.0) * max(dot(N, L), 0.0) + 0.0001;
    vec3 specular = numerator / denominator;

    vec3 kS = F;
    vec3 kD = vec3(1.0) - kS;
    kD *= 1.0 - metallic;

    float wrap = 0.3;
    float NdotL = max((dot(N, L) + wrap) / (1.0 + wrap), 0.0);

    vec3 Lo = (kD * albedo / PI + specular) * sunColor * NdotL;

    // --- HEMISFÉRICKÉ AMBIENTNÍ SVĚTLO ---
    vec3 skyAmbient = vec3(0.03, 0.035, 0.04);
    vec3 groundAmbient = vec3(0.01, 0.005, 0.002);
    vec3 ambientLight = mix(groundAmbient, skyAmbient, N.y * 0.5 + 0.5);

    // --- FAKE AMBIENT OCCLUSION ---
    float ao = clamp(1.0 - micro * 12.0, 0.0, 1.0); 
    ao *= smoothstep(-1.0, 2.0, vElevation);

    // Nový ambientní výpočet (starý smazán)
    vec3 ambient = ambientLight * albedo * kD * ao;

    // K osvětlení z hlavní rovnice (Lo) přičteme emisi magmatu a ztlumíme ho pomocí AO
    vec3 finalColor = ambient + (Lo * ao) + emission;

    // --- ATMOSFÉRA A VOLUMETRICKÁ MLHA (MIE & RAYLEIGH) ---
    // 1. Vzdálenost pixelu od kamery pro hustotu mlhy
    float dist = length(vPosition - uCameraPosition);
    
    // 2. Exponenciální útlum s DYNAMICKOU (animovanou) hustotou
    // Vytvoříme pomalu se přelévající mraky plynu nad terénem
    float fogNoise = noise(vPosition.xz * 0.03 + vec2(uTime * 0.05, uTime * 0.02));
    
    // Základní hustota (0.02) obohacená o kolísavý šum. 
    // smoothstep zajistí, že mlha bude mít hustší chuchvalce a řidší prázdná místa.
    float dynamicFogDensity = 0.015 + smoothstep(0.0, 1.0, fogNoise) * 0.025;
    
    float fogFactor = 1.0 - exp(-dist * dist * dynamicFogDensity * dynamicFogDensity);
    fogFactor = clamp(fogFactor, 0.0, 1.0);

    // 3. Směr pohledu (od kamery do scény)
    vec3 viewDir = normalize(vPosition - uCameraPosition);
    
    // 4. Mie Scattering (rozptyl slunce na sopečném prachu)
    // Jak moc se díváme přímo do slunce? (dot product)
    float sunScatter = max(dot(viewDir, L), 0.0);
    // Umocněním (pow) určíme, jak ostře ohraničená ta záře bude
    float sunGlow = pow(sunScatter, 12.0) * 2.0; 
    
    // 5. Složení barvy atmosféry
    // Temně modro-šedá báze (Rayleigh) + záře slunce (Mie)
    vec3 baseFogColor = vec3(0.03, 0.04, 0.05);
    vec3 fogColor = baseFogColor + (sunColor * sunGlow);

    // 6. Prolnutí terénu s atmosférou podle vzdálenosti
    finalColor = mix(finalColor, fogColor, fogFactor);

    // Post-processing
    finalColor = ACESFilm(finalColor);
    // Gamma korekce pro monitory
    finalColor = pow(finalColor, vec3(1.0 / 2.2));

    // --- POST-PROCESSING: VIGNETTE & FILM GRAIN ---
    vec2 screenUv = gl_FragCoord.xy / uResolution.xy;
    
    // Vignette (Ztmavení okrajů)
    float vignette = screenUv.x * screenUv.y * (1.0 - screenUv.x) * (1.0 - screenUv.y);
    vignette = clamp(pow(16.0 * vignette, 0.25), 0.0, 1.0);
    finalColor *= vignette;

    // Film Grain (Organický šum pro zamezení bandingu a AAA look)
    float grain = fract(sin(dot(screenUv, vec2(12.9898, 78.233)) * uTime) * 43758.5453);
    finalColor += grain * 0.035;

    fragColor = vec4(finalColor, 1.0);
}