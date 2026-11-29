/*
 * One look for every star in the app: a tight core plus a soft seeing-disc halo, sized and
 * brightened from apparent magnitude. Used by the far-away sky (StarField) and by the 3D star
 * neighbourhood in the zoom out (NearbyStars), so a star looks the same in both.
 */

/** GLSL: sets gl_PointSize, vColor and vCore from an apparent magnitude and a tint. */
export const STAR_SPRITE_SIZE = /* glsl */ `
  void starSprite(float mag, vec3 tint, float scale, float pixelRatio, out float size, out vec3 color) {
    // flux relative to a magnitude-6 star; size grows gently, brightness carries the rest
    float flux = pow(10.0, -0.4 * (mag - 6.0));
    size = clamp(1.6 + 1.1 * log2(1.0 + flux), 1.6, 9.0) * scale;
    color = tint * clamp(0.22 * pow(flux, 0.62), 0.0, 6.0);
    gl_PointSize = size * pixelRatio;
  }
`;

export const STAR_SPRITE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r2 = dot(d, d) * 4.0;
    // tight core + soft halo (a seeing disc), so bright stars bloom without looking like balls
    float a = exp(-r2 * 9.0) + 0.18 * exp(-r2 * 2.2);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The eye sees star colours weakly: keep the hue, pull a little toward white. */
export function starTint(rgb: [number, number, number]): [number, number, number] {
  const [r, g, b] = rgb;
  const m = Math.max(r, g, b);
  return [0.35 + 0.65 * (r / m), 0.35 + 0.65 * (g / m), 0.35 + 0.65 * (b / m)];
}
