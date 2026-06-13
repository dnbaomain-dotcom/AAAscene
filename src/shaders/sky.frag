precision highp float;

in vec3 vPosition;
uniform vec3 uCameraPosition;
uniform vec2 uResolution;
uniform float uTime;

out vec4 fragColor;

vec3 ACESFilm(vec3 x) {
    float a = 2.51; float b = 0.03; float c = 2.43; float d = 0.59; float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
    vec3 viewDir = normalize(vPosition - uCameraPosition);
    
    // Slunce na úplně stejné pozici jako pro terén
    vec3 L = normalize(vec3(0.4, 0.8, 0.2));
    vec3 sunColor = vec3(1.0, 0.95, 0.9) * 2.5;

    // Mie Scattering - brutální záře slunce na prachu
    float sunScatter = max(dot(viewDir, L), 0.0);
    float sunGlow = pow(sunScatter, 12.0) * 2.0;

    // Rayleigh - Vesmírná modrá přecházející do světlejšího prachu na horizontu
    vec3 skyColor = vec3(0.015, 0.02, 0.03); 
    float horizonMix = smoothstep(-0.1, 0.3, viewDir.y);
    skyColor = mix(vec3(0.03, 0.04, 0.05), skyColor, horizonMix);

    vec3 finalColor = skyColor + (sunColor * sunGlow);

    finalColor = ACESFilm(finalColor);
    finalColor = pow(finalColor, vec3(1.0 / 2.2));

    // --- POST-PROCESSING: VIGNETTE & FILM GRAIN ---
    vec2 screenUv = gl_FragCoord.xy / uResolution.xy;
    
    float vignette = screenUv.x * screenUv.y * (1.0 - screenUv.x) * (1.0 - screenUv.y);
    vignette = clamp(pow(16.0 * vignette, 0.25), 0.0, 1.0);
    finalColor *= vignette;

    float grain = fract(sin(dot(screenUv, vec2(12.9898, 78.233)) * uTime) * 43758.5453);
    finalColor += grain * 0.035;

    fragColor = vec4(finalColor, 1.0);
}