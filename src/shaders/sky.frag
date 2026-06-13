// ============================================================
// SKY FRAGMENT SHADER – Atmosférický západ slunce
// Procedurální gradient + Rayleigh + Mie scattering pro oblohu
// ============================================================

precision highp float;

in vec3 vWorldDirection;

uniform float uTime;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uSunIntensity;

out vec4 fragColor;

// Henyey-Greenstein phase pro Mie
float miePhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.001), 1.5));
}

float rayleighPhase(float cosTheta) {
    return (3.0 / (16.0 * 3.14159265)) * (1.0 + cosTheta * cosTheta);
}

// Hash pro hvězdy
float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
    vec3 rayDir = normalize(vWorldDirection);
    vec3 sunDir = normalize(uSunDirection);
    
    float cosTheta = dot(rayDir, sunDir);
    float elevation = clamp(rayDir.y, -0.1, 1.0); // Výška paprsku
    float sunElevation = clamp(sunDir.y, -0.5, 1.0); // Výška slunce

    // ============================================================
    // ZÁKLADNÍ BARVA OBLOHY – Procedurální gradient
    // ============================================================
    
    // Zenith – vrchol oblohy (západ = tmavě fialová, poledne = hluboká modrá)
    vec3 zenithColor = mix(
        vec3(0.015, 0.008, 0.03),   // Západ: hluboká fialová
        vec3(0.02, 0.05, 0.12),     // Poledne: tmavě modrá
        smoothstep(-0.3, 0.5, sunElevation)
    );
    
    // Horizont (západ = rudé-oranžové, poledne = světle modré)
    vec3 horizonColor = mix(
        vec3(0.28, 0.06, 0.015),    // Západ: sopečně rudý horizont
        vec3(0.1, 0.14, 0.22),      // Poledne: světle modro-šedý
        smoothstep(-0.3, 0.8, sunElevation)
    );

    // Gradient výšky oblohy (quintic pro plynulejší přechod)
    float t = max(elevation, 0.0);
    float gradT = t * t * (3.0 - 2.0 * t); // Smoothstep
    vec3 skyColor = mix(horizonColor, zenithColor, gradT);

    // ============================================================
    // ATMOSFÉRICKÝ ROZPTYL
    // ============================================================
    
    // Rayleigh phase (modro-fialový rozptyl na molekulách)
    float phaseR = rayleighPhase(cosTheta);
    vec3 rayleighBeta = vec3(5.5e-6, 13.0e-6, 22.4e-6);
    vec3 rayleighContrib = rayleighBeta * phaseR * max(1.0 - elevation * 0.8, 0.1);
    skyColor += rayleighContrib * uSunIntensity * 0.5 * uSunColor;

    // Mie phase (sopečný prach – halo okolo slunce)
    float phaseM = miePhase(cosTheta, 0.82);
    float mieBeta = 35.0e-6; // Zvýšená sopečná prašnost
    float mieContrib = mieBeta * phaseM;
    skyColor += vec3(mieContrib) * uSunColor * uSunIntensity * 1.5;

    // ============================================================
    // SLUNEČNÍ KOTOUČ + GLOW
    // ============================================================
    
    // Vnější glow (velký, měkký)
    float sunGlow1 = pow(max(cosTheta, 0.0), 16.0);
    float sunGlow2 = pow(max(cosTheta, 0.0), 64.0);
    float sunGlow3 = pow(max(cosTheta, 0.0), 256.0);
    
    // Vrstvy glowu pro realistický halo
    skyColor += uSunColor * sunGlow1 * 0.4 * uSunIntensity;
    skyColor += uSunColor * sunGlow2 * 1.2 * uSunIntensity;
    
    // Samotný sluneční kotouč (ostré jádro)
    float sunDisk = smoothstep(0.9988, 0.9998, cosTheta);
    skyColor += uSunColor * sunDisk * 6.0 * uSunIntensity;
    skyColor += vec3(1.0, 0.9, 0.8) * sunGlow3 * 3.0; // Bílé jádro
    
    // ============================================================
    // SOPEČNÝ PRACH – dodatečný červeno-oranžový tón
    // ============================================================
    
    // Sopečný haze u horizontu
    float hazeFactor = smoothstep(0.3, 0.0, elevation) * 0.7;
    vec3 hazeColor = mix(vec3(0.15, 0.04, 0.01), uSunColor * 0.3, pow(max(cosTheta, 0.0), 4.0));
    skyColor += hazeColor * hazeFactor;

    // ============================================================
    // HVĚZDY (viditelné jen při nízkém/západ slunci)
    // ============================================================
    
    float starVisibility = smoothstep(0.2, -0.2, sunElevation) * smoothstep(-0.1, 0.5, elevation);
    if (starVisibility > 0.001) {
        // Hvězdné pole na základě ray direction
        vec3 rd = rayDir * 80.0;
        vec2 starCell = floor(rd.xz + rd.y * 0.5);
        float star = hash(starCell);
        float starBrightness = step(0.97, star);
        float twinkle = sin(uTime * 2.5 + star * 200.0) * 0.3 + 0.7;
        skyColor += vec3(star * starBrightness * twinkle) * starVisibility * 0.8;
    }
    
    // ============================================================
    // POST-PROCESSING OBLOHY
    // ============================================================
    
    // ACES Filmic Tonemapping
    float exposure = 1.0;
    vec3 mapped = skyColor * exposure;
    mapped = clamp(
        (mapped * (2.51 * mapped + 0.03)) / (mapped * (2.43 * mapped + 0.59) + 0.14),
        0.0, 1.0
    );
    
    // Gamma korekce
    mapped = pow(mapped, vec3(1.0 / 2.2));
    
    fragColor = vec4(mapped, 1.0);
}
