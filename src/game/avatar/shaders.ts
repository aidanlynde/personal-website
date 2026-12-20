// GLSL for the player's figure and gear. Same two targets as every scene material (journey/shaders.ts header):
// plates (sage, pine, slate, ink coverage) and geo (view normal, linear view depth) for the print's ink lines.
//
// Faces carry an ink class (inks.ts); the fragment shader prints the class's lit or shaded plates by the sun, like
// the buildings. Lighting uses the flat face normal (facets read as cut planes of tone), but geo gets a normal that
// is smooth within each part, so the print draws lines around parts and limbs, not along every facet.
// Geo depth is written a little nearer than the truth: the line pass then always finds a silhouette around the
// figure, even where its feet meet the ground at the same depth.

const OUT = /* glsl */ `
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
`;

// rigid skinning through three's chunks (USE_SKINNING is defined for SkinnedMesh only; static gear skips it)
export const AV_VERT = /* glsl */ `
#include <skinning_pars_vertex>
in vec3 aSmooth; in float aInk;
out vec3 vN; out vec3 vViewN; out float vDepth; flat out int vInk;
void main(){
  vec3 objectNormal = normal;
  vec3 sn = aSmooth;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #ifdef USE_SKINNING
  sn = (skinMatrix * vec4(sn, 0.0)).xyz;
  #endif
  vec3 transformed = position;
  #include <skinning_vertex>
  #ifdef USE_INSTANCING
  transformed = (instanceMatrix * vec4(transformed, 1.0)).xyz;
  objectNormal = mat3(instanceMatrix) * objectNormal;
  sn = mat3(instanceMatrix) * sn;
  #endif
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  vN = mat3(modelMatrix) * objectNormal;
  vViewN = normalMatrix * sn;
  vDepth = -mv.z;
  vInk = int(aInk + 0.5);
  gl_Position = projectionMatrix * mv;
}`;

export const INKS_N = 20;

export const AV_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in vec3 vViewN; in float vDepth; flat in int vInk;
uniform vec3 uSun; uniform vec4 uLit[${INKS_N}]; uniform vec4 uShade[${INKS_N}];
${OUT}
void main(){
  float lam = dot(normalize(vN), uSun);
  oPlates = lam > 0.1 ? uLit[vInk] : uShade[vInk];
  oGeo = vec4(normalize(vViewN) * 0.5 + 0.5, vDepth * 0.82);
}`;

// the wing: positions rebuilt on the CPU each frame (it inflates, banks and brakes), so its facet normals come from
// screen derivatives; the creases at the leading and trailing edges then print as lines, the gentle arc does not
export const WING_VERT = /* glsl */ `
in float aInk;
out vec3 vV; flat out int vInk;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = mv.xyz;
  vInk = int(aInk + 0.5);
  gl_Position = projectionMatrix * mv;
}`;

export const WING_FRAG = /* glsl */ `
precision highp float;
in vec3 vV; flat in int vInk;
uniform vec3 uSun; uniform vec4 uLit[${INKS_N}]; uniform vec4 uShade[${INKS_N}];
${OUT}
void main(){
  // view space (precise far from the origin); the world normal for the sun is the view normal turned back
  vec3 vn = normalize(cross(dFdx(vV), dFdy(vV)));
  vec3 n = transpose(mat3(viewMatrix)) * vn;
  // the canopy is cloth: its underside catches the sun through the top (lit from either face)
  float lam = abs(dot(n, uSun));
  oPlates = lam > 0.25 ? uLit[vInk] : uShade[vInk];
  oGeo = vec4(vn * 0.5 + 0.5, -vV.z * 0.82);
}`;

// ink lines (rope, paraglider lines, brake lines): max-blended like the journey's cables, no outline of their own
export const LINE_VERT = /* glsl */ `
in float aInk;
out float vInk;
void main(){
  vInk = aInk;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z -= 0.0002 * gl_Position.w;
}`;

export const LINE_FRAG = /* glsl */ `
precision highp float;
in float vInk;
${OUT}
void main(){
  if (vInk < 0.02) discard;
  oPlates = vec4(0.0, 0.0, vInk * 0.3, vInk);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;

// spokes, rims and hubs, drawn into a disc that turns with each wheel; at speed the spokes blur into a tint
export const SPOKE_VERT = /* glsl */ `
#include <skinning_pars_vertex>
in vec2 aUv;
out vec2 vUv;
void main(){
  vUv = aUv;
  #include <skinbase_vertex>
  vec3 transformed = position;
  #include <skinning_vertex>
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
  gl_Position.z -= 0.0002 * gl_Position.w;
}`;

export const SPOKE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform float uBlur;
${OUT}
void main(){
  float r = length(vUv), a = atan(vUv.y, vUv.x);
  if (r > 1.0) discard;
  // eight spoke pairs crossing like a laced wheel: arc distance to the nearest spoke, held to ~1 px
  float q = a * 8.0 / 6.2831853;
  float s = abs(fract(q + 0.5 - r * 0.35) - 0.5) * r;
  float spoke = 1.0 - smoothstep(0.5, 1.2, s / max(fwidth(s), 1e-5));
  float rim = 1.0 - smoothstep(0.5, 1.5, abs(r - 0.94) / max(fwidth(r), 1e-5) - 1.0);
  float hub = step(r, 0.13);
  float k = max(max(rim * 0.95, hub * 0.9), spoke * 0.8 * (1.0 - uBlur));
  k = max(k, uBlur * 0.22 * step(0.15, r));
  if (k < 0.02) discard;
  oPlates = vec4(0.0, 0.0, k * 0.35, k);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;

// a soft contact shadow under the figure, lying on the ground
export const SHADOW_VERT = /* glsl */ `
in vec2 aUv;
out vec2 vUv;
void main(){
  vUv = aUv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z -= 0.0012 * gl_Position.w;
}`;

export const SHADOW_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform float uK;
${OUT}
void main(){
  float r = length(vUv);
  float k = uK * (1.0 - smoothstep(0.35, 1.0, r));
  if (k < 0.02) discard;
  oPlates = vec4(0.0, 0.0, k * 0.55, k);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;
