// Odstraněna deklarace verze, Three.js si ji dodá samo

in vec3 position;
in vec2 uv;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uTime;

out vec2 vUv;
out vec3 vPosition;
out float vElevation; // Pošleme výšku do fragment shaderu pro obarvení

// Klasický kompaktní hash pro pseudonáhodná čísla
// Klasický kompaktní hash pro pseudonáhodná čísla
vec2 hash( vec2 p ) {
    p = vec2( dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3)) );
    return -1.0 + 2.0*fract(sin(p)*43758.5453123);
}

// 2D Simplex Noise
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
    
    // SNÍŽENO NA 3 OKTÁVY: Zabije to ten šumivý "alobalový" efekt
    for (int i = 0; i < 3; i++) {
        // Zmenšený vliv warpu (z 1.5 na 0.8) pro plynulejší tvary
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

void main() {
    vUv = uv;
    vec3 pos = position;
    
    // MASIVNÍ DUNY: Násobíme 0.05 (místo 0.15). Tím uděláme obří měřítko.
    float elevation = duneFbm(pos.xz * 0.05);
    
    // Abychom zachovali výšku při takovém roztažení, zvedneme násobič na 3.0
    pos.y += elevation * 3.0;
    
    vElevation = elevation;
    vPosition = pos;

    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(pos, 1.0);
}