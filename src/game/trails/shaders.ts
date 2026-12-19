// GLSL for Explore mode's map layer: ink ribbons (pistes, bike trails, cables, beacons), solid markers (lift
// station signs, windsocks, checkpoint flags) and the checkpoint beacons' diamonds. Same two targets as every scene
// material (journey/shaders.ts header): plates (sage, pine, slate, ink) and geo. Ribbons and beacons blend with MAX
// and write geo depth -60000 so they get no outline; the solid markers write real geo so the print outlines them.

const OUT = /* glsl */ `
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
void writeGeo(vec3 viewN, float viewDepth){ oGeo = vec4(normalize(viewN) * 0.5 + 0.5, clamp(viewDepth, -60000.0, 59000.0)); }
`;

// A ribbon is one quad per segment, widened in screen space: about uWidth metres wide near the eye, clamped to a
// pixel range so it reads as a pen line at any distance. Endpoints behind the eye are pulled onto the near plane
// before projecting, so a segment passing under a chase camera does not flip.
export const RIBBON_VERT = /* glsl */ `
in vec3 aOther; in float aSide; in float aDash; in float aStyle;
uniform vec2 uRes; uniform float uPx;
out float vDash; out float vDepth; flat out float vStyle;
const float NEARZ = -0.3;
void main(){
  vec4 va = viewMatrix * modelMatrix * vec4(position, 1.0);
  vec4 vb = viewMatrix * modelMatrix * vec4(aOther, 1.0);
  if (va.z > NEARZ && vb.z > NEARZ) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (va.z > NEARZ) va = mix(va, vb, (va.z - NEARZ) / (va.z - vb.z));
  if (vb.z > NEARZ) vb = mix(vb, va, (vb.z - NEARZ) / (vb.z - va.z));
  // pulled toward the eye along the view ray (the line stays put on screen) by a little more with distance, so the
  // coarser LOD meshes of the play terrain, which sit above the 4 m data in hollows, never bury it
  float da = length(va.xyz), db = length(vb.xyz);
  va.xyz *= 1.0 - min(0.5, (0.4 + 0.006 * da) / max(da, 1e-3));
  vb.xyz *= 1.0 - min(0.5, (0.4 + 0.006 * db) / max(db, 1e-3));
  vec4 ca = projectionMatrix * va, cb = projectionMatrix * vb;
  vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5;
  vec2 d = sb - sa; float L = length(d); d = L > 1e-4 ? d / L : vec2(1.0, 0.0);
  vDepth = -va.z; vDash = aDash; vStyle = aStyle;
  int st = int(aStyle + 0.5);
  // pistes are the boldest; bike trails a little finer; cables and beacon threads hairlines
  float wM = st <= 3 ? 3.0 : (st <= 5 ? 1.6 : 0.6);
  float lo = st <= 3 ? 1.1 : (st <= 5 ? 0.9 : 0.6), hi = st <= 3 ? 2.6 : (st <= 5 ? 2.0 : 0.9);
  float focal = projectionMatrix[1][1] * uRes.y * 0.5;
  float hw = clamp(0.5 * wM * focal / max(vDepth, 1.0), lo * uPx, hi * uPx);
  ca.xy += vec2(-d.y, d.x) * aSide * hw * 2.0 / uRes * ca.w;
  ca.z -= 0.0002 * ca.w;
  gl_Position = ca;
}`;

// styles: 0 easy (slate solid), 1 intermediate (slate dashed), 2 advanced (ink solid), 3 freeride (ink dotted),
// 4 easy bike trail (slate dashed), 5 hard bike trail S2+ (ink dashed), 6 cable / beacon thread (ink hairline)
export const RIBBON_FRAG = /* glsl */ `
precision highp float;
in float vDash; in float vDepth; flat in float vStyle;
uniform float uFade;
${OUT}
void main(){
  int st = int(vStyle + 0.5);
  float k = uFade * (1.0 - smoothstep(st == 6 ? 5000.0 : 3000.0, st == 6 ? 9000.0 : 6500.0, vDepth));
  // dash lengths in metres, doubling in octaves with distance so far dashes neither shimmer nor turn solid
  float oct = exp2(floor(log2(max(1.0, vDepth / 300.0))));
  if (st == 1) k *= step(fract(vDash / (18.0 * oct)), 0.6);
  else if (st == 3) k *= step(fract(vDash / (8.0 * oct)), 0.38);
  else if (st == 4 || st == 5) k *= step(fract(vDash / (11.0 * oct)), 0.55);
  if (k < 0.02) discard;
  bool slate = st == 0 || st == 1 || st == 4;
  // slate lines carry a little ink so they still read across the slate of shaded snow
  oPlates = slate ? vec4(0.0, 0.0, k, k * 0.28) : vec4(0.0, 0.0, k * 0.3, k);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;

// Solid markers, instanced. aPart picks the paint; aState per instance: (open in summer, open in winter) for lift
// signs, (discovered, -) for checkpoint flags. Windsocks flutter a little (their parts 2 and 3).
export const MARK_VERT = /* glsl */ `
in float aPart; in vec2 aState;
uniform float uTime;
out vec3 vN; out vec3 vViewN; out float vDepth; flat out float vPart; flat out vec2 vState;
void main(){
  vec3 p = position;
  if (aPart > 1.5 && aPart < 3.5) {
    float t = max(0.0, p.z);
    p.x += sin(uTime * 5.0 + t * 1.7 + instanceMatrix[3].x) * 0.05 * t;
    p.y += sin(uTime * 3.1 + t * 1.3) * 0.03 * t;
  }
  if (aPart > 3.5 && aPart < 4.5) p.x += sin(uTime * 3.0 + p.z * 2.0) * 0.08 * max(0.0, -p.z);   // the flag ripples
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vViewN = mat3(viewMatrix) * vN;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  vPart = aPart; vState = aState;
  gl_Position = projectionMatrix * v;
}`;

export const MARK_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in vec3 vViewN; in float vDepth; flat in float vPart; flat in vec2 vState;
uniform vec3 uSun; uniform float uWinter;
${OUT}
void main(){
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  bool lit = dot(n, uSun) > 0.1;
  int part = int(vPart + 0.5);
  float open = uWinter > 0.5 ? vState.y : vState.x;
  vec4 P;
  if (part == 0) P = lit ? vec4(0.0, 0.0, 0.3, 0.55) : vec4(0.0, 0.0, 0.7, 0.8);                 // posts
  else if (part == 1) P = open > 0.5 ? (lit ? vec4(0.0, 0.0, 0.2, 0.95) : vec4(0.0, 0.0, 0.5, 1.0))  // sign: running
                                     : (lit ? vec4(0.0, 0.0, 0.45, 0.08) : vec4(0.0, 0.0, 0.8, 0.2));// closed this season
  else if (part == 2) P = lit ? vec4(0.0, 0.0, 0.2, 0.9) : vec4(0.0, 0.0, 0.5, 1.0);             // sock: ink band
  else if (part == 6) P = uWinter > .5 ? vec4(0., 0., lit ? .05 : .32, .04) : vec4(0., 0., .32, lit ? .17 : .42);
  else if (part == 5) P = vec4(0.0); // painted takeoff arrows and bands
  else if (part == 3) P = lit ? vec4(0.0) : vec4(0.0, 0.0, 0.35, 0.0);                           // sock: paper band
  else P = vState.x > 0.5 ? (lit ? vec4(0.0, 0.0, 0.6, 0.1) : vec4(0.0, 0.0, 0.85, 0.25))        // flag: found
                          : (lit ? vec4(0.0, 0.0, 0.2, 0.95) : vec4(0.0, 0.0, 0.5, 1.0));        // flag: still to find
  oPlates = P;
  writeGeo(vViewN, vDepth);
}`;

// The checkpoints' beacons: a diamond high over each, a few pixels across however far (findable from anywhere),
// solid while undiscovered, an outline once found; it fades out as you arrive.
export const BEACON_VERT = /* glsl */ `
in float aFound;
uniform vec2 uRes; uniform float uPx;
out float vDepth; flat out float vFound;
void main(){
  vec4 v = viewMatrix * modelMatrix * vec4(position, 1.0);
  vDepth = -v.z; vFound = aFound;
  gl_Position = projectionMatrix * v;
  gl_Position.z -= 0.001 * gl_Position.w;
  float focal = projectionMatrix[1][1] * uRes.y * 0.5;
  gl_PointSize = clamp(14.0 * focal / max(vDepth, 1.0), 9.0 * uPx, 16.0 * uPx);
}`;

export const BEACON_FRAG = /* glsl */ `
precision highp float;
in float vDepth; flat in float vFound;
uniform float uFade;
${OUT}
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = abs(c.x) + abs(c.y);
  if (d > 0.48) discard;
  if (vFound > 0.5 && d < 0.3) discard;
  float k = uFade * smoothstep(70.0, 160.0, vDepth);
  if (k < 0.02) discard;
  oPlates = vec4(0.0, 0.0, k * 0.4, k);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;
