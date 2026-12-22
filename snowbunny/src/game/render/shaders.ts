// GLSL for the daily mountain, in the site's living-lithograph style.
//
// Every scene material writes three targets:
//   location 0  plates: ink coverage 0..1 for the light (sage), mid (pine), shade (slate blue) and key (ink) plates
//   location 1  geo:    view-space normal (xyz * 0.5 + 0.5) and linear view depth (w), for the line pass
//   location 2  spot:   carrot-orange coverage (x)
// The print pass (PRINT_FRAG) turns plates into ink on paper.

export const NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

export const OUT = /* glsl */ `
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
layout(location = 2) out highp vec4 oSpot;
void writeGeo(vec3 viewN, float viewDepth){ oGeo = vec4(normalize(viewN) * 0.5 + 0.5, clamp(viewDepth, -60000.0, 59000.0)); oSpot = vec4(0.0); }
`;

// ---------------------------------------------------------------- terrain (all snow)
export const TERRAIN_VERT = /* glsl */ `
in float aPiste;
out vec3 vW; out vec3 vN; out vec3 vViewN; out float vDepth; out float vPiste;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normal; vViewN = normalMatrix * normal; vPiste = aPiste;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const TERRAIN_FRAG = /* glsl */ `
precision highp float;
in vec3 vW; in vec3 vN; in vec3 vViewN; in float vDepth; in float vPiste;
uniform vec3 uSun; uniform float uLinePx, uFar, uBackdrop;
${NOISE}
${OUT}
float hairline(float c, float px){ float d = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-5); return 1.0 - smoothstep(px * 0.5, px * 0.5 + 1.0, d); }
float lineAA(float c, float halfWidth){ float d = abs(fract(c - 0.5) - 0.5); float w = fwidth(c); return 1.0 - smoothstep(halfWidth - w, halfWidth + w, d); }
float hatch(vec3 p, vec3 n, float dist){
  vec3 a = abs(n);
  vec2 q = a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy);
  float lv = log2(max(dist * 0.03, 0.5)), f = fract(lv), sp = exp2(floor(lv));
  float c1 = dot(q, vec2(0.707, 0.707)) / sp, c2 = c1 * 0.5;
  float h = mix(lineAA(c1, 0.07), lineAA(c2, 0.07), f);
  return h * (1.0 - smoothstep(0.35, 0.5, fwidth(c1)));
}
void main(){
  vec3 n = normalize(vN);
  float dist = length(vW - cameraPosition);
  float slope = 1.0 - n.y;
  float lam = max(dot(n, uSun), 0.0);
  float light = lam + (fbm(vW.xz * 0.015) - 0.5) * 0.12;
  // bare rock shows through on the steepest faces
  float rock = smoothstep(0.42, 0.55, slope + (fbm(vW.xz * 0.02) - 0.5) * 0.25);
  float plane = dist < 900.0 ? 0.0 : (dist < uFar ? 1.0 : 2.0);
  vec4 P;
  if (rock > 0.5) {
    if (light > 0.5) P = vec4(0.0, 0.0, 0.3, 0.1);
    else if (light > 0.25) P = vec4(0.0, 0.0, 0.62, 0.2);
    else P = vec4(0.0, 0.2, 0.9, 0.35 + hatch(vW, n, dist) * 0.35);
  } else if (light > 0.62) P = vec4(0.0);
  else if (light > 0.44) P = vec4(0.0, 0.0, 0.0, 0.16);
  else if (light > 0.24) P = vec4(0.0, 0.0, 0.45, 0.0);
  else P = vec4(0.0, 0.0, 0.82, light < 0.12 ? hatch(vW, n, dist) * 0.4 : 0.0);
  if (plane > 0.5) {
    // the middle and far stones: blue only, lighter with distance
    float k = plane > 1.5 ? 0.55 : 0.8;
    P = vec4(0.0, 0.0, min(1.0, P.z + P.w) * k + 0.04, P.w * 0.3);
  }
  P *= vec4(1.0, 0.85, 0.72, 0.66);
  // wind texture in the near snow: streaks on scoured faces, broken lips in the drifts (mirrors snowAt in ski.ts)
  if (dist < 110.0) {
    vec2 q = vW.xz;
    float drift = sin(q.x*.043 + q.y*.021) + .6*sin(q.y*.063 - q.x*.02) + .35*sin(q.x*.117 + q.y*.084);
    float packField = drift + .65*n.x - .45*n.z - 1.5*slope;
    float nearSnow = 1. - smoothstep(40.,110.,dist);
    float ice = smoothstep(.18,1.,-packField)*nearSnow*(1.0 - vPiste);
    float soft = smoothstep(.18,1.,packField)*nearSnow*(1.0 - vPiste);
    float streak = vnoise(vec2(q.x*.75, (q.y+.4*q.x)*6.));
    float lip = vnoise(vec2(q.x*1.4,(q.y+.4*q.x)*3. + vnoise(q*.6)*3.));
    P.z = mix(P.z, .5, ice*.4);
    P.z += ice*.17*smoothstep(.68,.85,streak) + soft*.14*smoothstep(.58,.78,lip);
  }
  // the groomed piste: corduroy lines down the fall line, and a dashed trail-map edge
  if (uBackdrop < 0.5) {
    float cord = lineAA(vW.x * 3.0 + sin(vW.z * 0.05) * 0.6, 0.08) * vPiste * (1.0 - smoothstep(12.0, 40.0, dist));
    P.z = max(P.z, cord * 0.1);
    float edge = vPiste * (1.0 - vPiste) * 4.0;
    float dash = step(0.5, fract(vW.z * 0.12)) * smoothstep(0.75, 0.95, edge) * (1.0 - smoothstep(150.0, 400.0, dist));
    P.w = max(P.w, dash * 0.4);
  }
  // Swiss-map contours, faint: 20 m on the course, 200 m on the ranges
  if (uBackdrop < 0.5) {
    float c = vW.y / 20.0;
    float k = hairline(c, 0.8 * uLinePx) * (1.0 - smoothstep(0.1, 0.3, fwidth(c))) * (1.0 - smoothstep(600.0, 2000.0, vDepth));
    P.w = max(P.w, k * 0.16);
  }
  oPlates = P;
  writeGeo(vViewN, vDepth);
}`;

// ---------------------------------------------------------------- sky (full-screen, drawn first)
export const SKY_VERT = /* glsl */ `
out vec2 vNdc;
void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }`;

export const SKY_FRAG = /* glsl */ `
precision highp float;
in vec2 vNdc;
uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform float uGrey;
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
layout(location = 2) out highp vec4 oSpot;
void main(){
  vec4 v = uInvProj * vec4(vNdc, 1.0, 1.0);
  vec3 d = normalize((uCamWorld * vec4(normalize(v.xyz / v.w), 0.0)).xyz);
  float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
  vec4 P = vec4(0.0, 0.0, 0.3 * smoothstep(4.0, 40.0, el), 0.0);
  if (el < 3.0) P = vec4(0.0, 0.0, 0.12, 0.12);
  P = mix(P, vec4(0.0, 0.0, 0.1, 0.16), uGrey);
  oPlates = P;
  oGeo = vec4(0.5, 0.5, 1.0, -60000.0);
  oSpot = vec4(0.0);
}`;

// ---------------------------------------------------------------- trees (instanced cones)
export const TREE_VERT = /* glsl */ `
out vec3 vN; out float vDepth; out vec3 vViewN; out float vH; out vec3 vW;
void main(){
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vViewN = mat3(viewMatrix) * vN;
  vH = position.y;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const TREE_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in float vDepth; in vec3 vViewN; in float vH; in vec3 vW;
uniform vec3 uSun;
${NOISE}
${OUT}
void main(){
  float lam = dot(normalize(vN), uSun);
  vec4 P = lam > 0.35 ? vec4(0.0, 1.0, 0.5, 0.0) : vec4(0.0, 1.0, 1.0, 0.6);
  // snow lies in clumps on the upper part of each tier, on the sunny side
  float tier = fract((vH - 0.12) / 0.24);
  float clump = vnoise(vW.xz * 2.5 + vW.y * 1.7);
  if (vH < 0.12) P = vec4(0.0, 0.3, 0.6, 0.85);         // trunk
  else if (lam > 0.15 && tier > 0.45 && clump > 0.35) P = vec4(0.0, 0.0, 0.16, 0.0);
  else if (lam > 0.15 && clump > 0.78) P = vec4(0.0, 0.0, 0.16, 0.0);
  float far = smoothstep(500.0, 1600.0, vDepth);
  P = mix(P, vec4(0.0, 0.0, 0.85, 0.1), far);
  oPlates = P;
  writeGeo(vViewN, vDepth);
}`;

// ---------------------------------------------------------------- props and the bunny: faces carry an ink class
export const INKS_N = 24;

export const AV_VERT = /* glsl */ `
in vec3 aSmooth; in float aInk;
out vec3 vN; out vec3 vViewN; out float vDepth; flat out int vInk;
void main(){
  vec3 objectNormal = normal, sn = aSmooth, transformed = position;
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

export const AV_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in vec3 vViewN; in float vDepth; flat in int vInk;
uniform vec3 uSun; uniform vec4 uLit[${INKS_N}]; uniform vec4 uShade[${INKS_N}]; uniform float uSpot[${INKS_N}];
uniform float uFade;
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
layout(location = 2) out highp vec4 oSpot;
void main(){
  float lam = dot(normalize(vN), uSun);
  bool lit = lam > 0.1;
  oPlates = (lit ? uLit[vInk] : uShade[vInk]) * uFade;
  oSpot = vec4(uSpot[vInk] * (lit ? 1.0 : 1.0) * uFade, 0.0, 0.0, 0.0);
  oGeo = vec4(normalize(vViewN) * 0.5 + 0.5, vDepth * 0.82);
}`;

// the wing: positions rebuilt on the CPU each frame, facet normals from screen derivatives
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
uniform vec3 uSun; uniform vec4 uLit[${INKS_N}]; uniform vec4 uShade[${INKS_N}]; uniform float uSpot[${INKS_N}];
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
layout(location = 2) out highp vec4 oSpot;
void main(){
  vec3 vn = normalize(cross(dFdx(vV), dFdy(vV)));
  vec3 n = transpose(mat3(viewMatrix)) * vn;
  float lam = abs(dot(n, uSun));
  oPlates = lam > 0.25 ? uLit[vInk] : uShade[vInk];
  oSpot = vec4(uSpot[vInk], 0.0, 0.0, 0.0);
  oGeo = vec4(vn * 0.5 + 0.5, -vV.z * 0.82);
}`;

// ink lines (paraglider lines, ski tracks): max-blended, no outline of their own
export const LINE_VERT = /* glsl */ `
in float aInk;
out float vInk; out float vDepth;
void main(){
  vInk = aInk;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_Position.z -= 0.0002 * gl_Position.w;
}`;

export const LINE_FRAG = /* glsl */ `
precision highp float;
in float vInk; in float vDepth;
uniform float uBlue;
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
layout(location = 2) out highp vec4 oSpot;
void main(){
  if (vInk < 0.02) discard;
  oPlates = vec4(0.0, 0.0, vInk * mix(0.3, 0.9, uBlue), vInk * (1.0 - 0.8 * uBlue));
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
  oSpot = vec4(0.0);
}`;

// a soft contact shadow under the bunny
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
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
layout(location = 2) out highp vec4 oSpot;
void main(){
  float r = length(vUv);
  float k = uK * (1.0 - smoothstep(0.35, 1.0, r));
  if (k < 0.02) discard;
  oPlates = vec4(0.0, 0.0, k * 0.55, k * 0.6);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
  oSpot = vec4(0.0);
}`;

// ---------------------------------------------------------------- snowfall, straight onto the finished print
export const SNOW_VERT = /* glsl */ `
uniform float uTime, uPx;
out float vSeed; out float vNear;
void main(){
  vec3 box = vec3(120.0, 70.0, 120.0);
  vec3 drift = vec3(uTime * 0.8 + sin(uTime * 0.35 + position.y * 23.0) * 1.8, -uTime * 1.7, uTime * 0.3);
  vec3 p = cameraPosition + mod(position * box + drift - cameraPosition, box) - box * 0.5;
  vec4 v = viewMatrix * vec4(p, 1.0);
  float d = max(-v.z, 0.5);
  vSeed = position.x; vNear = 1.0 - smoothstep(30.0, 60.0, d);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(260.0 / d, 1.2, 7.0) * uPx;
}`;

export const SNOW_FRAG = /* glsl */ `
precision highp float;
in float vSeed; in float vNear;
uniform float uAmount;
out highp vec4 oColor;
void main(){
  if (vSeed > uAmount * 0.999 || vNear <= 0.0) discard;
  vec2 c = gl_PointCoord - 0.5;
  if (dot(c, c) > 0.25) discard;
  oColor = vec4(0.94, 0.93, 0.89, 0.9 * vNear);
}`;

// ---------------------------------------------------------------- print pass
export const PRINT_VERT = /* glsl */ `
out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const PRINT_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tPlates; uniform sampler2D tGeo; uniform sampler2D tSpot;
uniform vec2 uRes; uniform float uTime, uDrift, uPx;
uniform vec3 uPaper; uniform vec3 uInkY, uInkO, uInkB, uInkK, uInkS;
uniform vec2 uReg[5];
uniform vec4 uPlates;   // intro: how far each plate has printed, 0..1
uniform float uSpotOn;
uniform float uBlur;
layout(location = 0) out highp vec4 oColor;
${NOISE}

float plate(int i, vec2 uv){
  float vis = i == 0 ? uPlates.x : i == 1 ? uPlates.y : i == 2 ? uPlates.z : i == 3 ? uPlates.w : uSpotOn;
  if (vis <= 0.0) return 0.0;
  vec2 dir = i == 0 ? vec2(-1.0, 0.2) : i == 1 ? vec2(0.2, 1.0) : i == 2 ? vec2(1.0, -0.2) : vec2(-0.2, -1.0);
  float slide = pow(1.0 - vis, 3.0) * 90.0;
  vec2 wob = (vec2(vnoise(uv * 9.0 + float(i) * 3.7), vnoise(uv * 9.0 + float(i) * 5.1 + 2.0)) - 0.5) * 2.2 * uPx / uRes;
  vec2 at = uv + (uReg[i] * uDrift + dir * slide) * uPx / uRes + wob;
  vec4 p = i == 4 ? texture(tSpot, at) : texture(tPlates, at);
  if (uBlur > 0.05) {
    vec2 r = uBlur * uPx / uRes;
    vec4 acc = p;
    for (int k = 0; k < 10; k++) {
      float a = float(k) * 2.39996, d = k < 4 ? 0.45 : 1.0;
      acc += i == 4 ? texture(tSpot, at + vec2(cos(a), sin(a)) * r * d) : texture(tPlates, at + vec2(cos(a), sin(a)) * r * d);
    }
    p = acc / 11.0;
  }
  return (i == 0 ? p.x : i == 1 ? p.y : i == 2 ? p.z : i == 3 ? p.w : p.x) * smoothstep(0.0, 0.4, vis);
}

float crayon(float c, vec2 px, float seed){
  if (c > 0.985) return 1.0;
  if (c < 0.015) return 0.0;
  vec2 q = px / (1.8 * uPx);
  float g = 0.65 * vnoise(q + seed) + 0.35 * vnoise(q * 2.7 + seed * 1.7);
  return clamp(c * (1.0 + (g - 0.5) * 0.55), 0.0, 1.0);
}

float edges(vec2 uv){
  vec2 t = uPx * (1.0 + 0.6 * vnoise(uv * 30.0)) / uRes;
  vec4 c = texture(tGeo, uv);
  float e = 0.0;
  for (int k = 0; k < 4; k++){
    vec2 o = k == 0 ? vec2(t.x, 0.0) : k == 1 ? vec2(-t.x, 0.0) : k == 2 ? vec2(0.0, t.y) : vec2(0.0, -t.y);
    vec4 s = texture(tGeo, uv + o);
    if (s.w < 0.0 && c.w < 0.0) continue;
    float dz = abs(log(max(abs(s.w), 0.01)) - log(max(abs(c.w), 0.01)));
    float sil = smoothstep(0.08, 0.16, dz);
    float nd = 1.0 - dot(s.xyz * 2.0 - 1.0, c.xyz * 2.0 - 1.0);
    float crease = smoothstep(0.18, 0.4, nd) * (1.0 - smoothstep(600.0, 2500.0, abs(c.w))) * step(0.0, c.w) * step(0.0, s.w);
    e = max(e, max(sil, crease));
  }
  return e;
}

void main(){
  vec2 px = gl_FragCoord.xy;
  float y = crayon(plate(0, vUv), px, 1.3);
  float o = crayon(plate(1, vUv), px, 7.9);
  float b = crayon(plate(2, vUv), px, 4.2);
  float k = crayon(plate(3, vUv), px, 9.6);
  float s = crayon(plate(4, vUv), px, 3.3);
  k = max(k, edges(vUv + uReg[3] * uDrift * uPx / uRes) * 0.92 * smoothstep(0.6, 1.0, uPlates.w) * (1.0 - smoothstep(0.0, 3.0, uBlur)));
  vec3 c = uPaper;
  c *= mix(vec3(1.0), uInkS, s);
  c *= mix(vec3(1.0), uInkY, y);
  c *= mix(vec3(1.0), uInkO, o);
  c *= mix(vec3(1.0), uInkB, b);
  c *= mix(vec3(1.0), uInkK, k);
  float fib = fbm(px * vec2(0.012, 0.05) / uPx) * 0.6 + fbm(px * 0.25 / uPx) * 0.4;
  c *= 1.0 - (fib - 0.5) * 0.06;
  c *= 1.0 - (h21(px) - 0.5) * 0.035;
  oColor = vec4(c, 1.0);
}`;
