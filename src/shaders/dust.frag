precision highp float;

in float vType;
out vec4 fragColor;

void main() {
    // Vytvoření kruhu z obyčejného čtvercového bodu
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r = dot(cxy, cxy);
    if (r > 1.0) discard;

    // Měkké okraje
    float alpha = 1.0 - r;
    alpha = pow(alpha, 1.5); // Zaostření středu

    // Barvy: Temný sopečný prach vs. Žhavá magma jiskra
    vec3 colorDust = vec3(0.05, 0.05, 0.06);
    vec3 colorSpark = vec3(5.0, 1.5, 0.2); // Extrémní svítivost pro jiskry

    // Mix barev podle typu částice
    vec3 finalColor = mix(colorDust, colorSpark, vType);

    // Jiskry budou víc neprůhledné než prach
    float finalAlpha = alpha * mix(0.4, 0.9, vType);

    fragColor = vec4(finalColor, finalAlpha);
}