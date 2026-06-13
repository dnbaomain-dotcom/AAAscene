in vec3 position;
in float aSize;
in float aType; // 0.0 = popel, 1.0 = žhavá jiskra

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uTime;

out float vType;

void main() {
    vType = aType;
    vec3 pos = position;

    // Vítr a turbulence
    // Popel poletuje pomalu horizontálně, jiskry stoupají rychleji nahoru
    float time = uTime * (0.2 + aType * 0.5);
    
    pos.x += sin(time + pos.y * 0.5) * 2.0;
    pos.z += cos(time + pos.y * 0.5) * 2.0;
    pos.y += time * 3.0; // Neustálý pohyb vzhůru

    // Zacyklení v prostoru, aby částice nikdy nezmizely (box 100x30x100)
    pos.x = mod(pos.x + 50.0, 100.0) - 50.0;
    pos.y = mod(pos.y + 5.0, 30.0) - 5.0;
    pos.z = mod(pos.z + 50.0, 100.0) - 50.0;

    vec4 mvPosition = viewMatrix * modelMatrix * vec4(pos, 1.0);
    
    // Velikost se zmenšuje s dálkou (perspektiva)
    gl_PointSize = aSize * (30.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
}