// ============================================================
// SKY VERTEX SHADER
// Předává směr pohledu do fragment shaderu pro atmosféru
// ============================================================

in vec3 position;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;

out vec3 vWorldDirection; // Směr od středu sphere (= direction of sky ray)

void main() {
    // Světová pozice vertexu sphere (sky direction)
    vWorldDirection = normalize((modelMatrix * vec4(position, 0.0)).xyz);
    
    vec4 pos = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
    gl_Position = pos.xyww;
}
