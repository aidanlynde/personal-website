// GLSL for the living lithograph.
//
// Every scene material writes two targets:
//   location 0  plates: ink coverage 0..1 for the light (sage), mid (pine), shade (slate blue) and key (ink)
//               plates (x, y, z, w); fractions print as a lighter tone of the same ink
//   location 1  geo:    view-space normal (xyz * 0.5 + 0.5) and linear view depth (w), for the line pass
// The print pass (PRINT_FRAG) turns plates into ink on paper.

export const NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

const OUT = /* glsl */ `
layout(location = 0) out highp vec4 oPlates;
layout(location = 1) out highp vec4 oGeo;
// depth is clamped inside half-float range (the outer terrain reaches ~70 km); its sign marks soft materials
void writeGeo(vec3 viewN, float viewDepth){ oGeo = vec4(normalize(viewN) * 0.5 + 0.5, clamp(viewDepth, -60000.0, 59000.0)); }
`;

// ---------------------------------------------------------------- terrain
export const TERRAIN_VERT = /* glsl */ `
out vec3 vW; out vec3 vN; out vec3 vViewN; out float vDepth;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normal; vViewN = normalMatrix * normal;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const TERRAIN_FRAG = /* glsl */ `
precision highp float;
in vec3 vW; in vec3 vN; in vec3 vViewN; in float vDepth;
uniform sampler2D uMask; uniform vec4 uRect;
uniform sampler2D uTracks; uniform vec4 uTrackRect;
uniform vec3 uSun; uniform float uLakeAbs, uContour, uClip, uMaskKind, uHatch, uSnowLine, uLinePx, uWinter;
${NOISE}
${OUT}

// a line of constant width on screen (px), wherever c crosses an integer
float hairline(float c, float px){ float d = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-5); return 1.0 - smoothstep(px * 0.5, px * 0.5 + 1.0, d); }
float lineAA(float c, float halfWidth){ float d = abs(fract(c - 0.5) - 0.5); float w = fwidth(c); return 1.0 - smoothstep(halfWidth - w, halfWidth + w, d); }

// world-space hatching that keeps its density on screen by blending octaves with distance
float hatch(vec3 p, vec3 n, float dist){
  vec3 a = abs(n);
  vec2 q = a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy);
  float lv = log2(max(dist * 0.03, 0.5)), f = fract(lv), sp = exp2(floor(lv));
  float c1 = dot(q, vec2(0.707, 0.707)) / sp, c2 = c1 * 0.5;
  float h = mix(lineAA(c1, 0.07), lineAA(c2, 0.07), f);
  return h * (1.0 - smoothstep(0.35, 0.5, fwidth(c1)));
}

void main(){
  if (uClip > 0.5 && vW.y < -0.05) discard;
  vec3 n = normalize(vN);
  vec3 m = texture(uMask, (vW.xz - uRect.xy) / uRect.zw).rgb;
  float ao = m.r, sun = m.g, extra = uMaskKind > 1.5 ? m.b : 0.0;       // forest on the far tile
  float dist = length(vW - cameraPosition);
  float alt = vW.y + uLakeAbs, slope = 1.0 - n.y;

  float lam = max(dot(n, uSun), 0.0);
  float light = lam * mix(0.18, 1.0, sun) * mix(0.45, 1.0, ao);
  light += (fbm(vW.xz * 0.015) - 0.5) * 0.10;                           // drawn, not computed, band edges

  float loading = uWinter * (.15 + .11 * vnoise(vW.xz * .033));
  float snow = smoothstep(uSnowLine - 120.0, uSnowLine + 120.0, alt + (fbm(vW.xz * 0.01) - 0.5) * 220.0)
             * (1.0 - smoothstep(0.34, 0.5, slope - loading));
  float forest = step(0.45, extra) * (1.0 - snow);

  // three depth planes, like separate stones: near (full palette), middle, far (blue only)
  float plane = dist < 3200.0 ? 0.0 : (dist < 9000.0 ? 1.0 : 2.0);
  vec4 P;
  if (snow > 0.5) {
    if (light > 0.55) P = vec4(0.0);
    else if (light > 0.36) P = vec4(0.0, 0.0, 0.0, 0.18);
    else if (light > 0.18) P = vec4(0.0, 0.0, 0.5, 0.0);
    else P = vec4(0.0, 0.0, 0.85, 0.0);
  } else if (plane < 0.5) {
    if (forest > 0.5) P = light > 0.4 ? vec4(0.0, 1.0, 0.6, 0.0) : vec4(0.0, 1.0, 1.0, 0.45);
    else if (light > 0.52) P = vec4(1.0, 0.0, 0.0, 0.0);
    else if (light > 0.36) P = vec4(0.0, 0.85, 0.0, 0.0);
    else if (light > 0.2) P = vec4(0.0, 0.45, 1.0, 0.0);
    else P = vec4(0.0, 0.0, 1.0, light < 0.12 && ao < 0.65 ? hatch(vW, n, dist) * uHatch * 0.45 : 0.0);
    // above the grass line, bare rock and scree: lit faces print as pale stone (a slate wash), never as meadow
    float rock = max(smoothstep(2950.0, 3150.0, alt), smoothstep(2650.0, 2850.0, alt) * smoothstep(0.3, 0.45, slope));
    if (rock > 0.5 && forest < 0.5 && light > 0.2) {
      if (light > 0.52) P = vec4(0.0, 0.0, 0.22, 0.06);
      else if (light > 0.36) P = vec4(0.0, 0.0, 0.5, 0.08);
      else P = vec4(0.0, 0.0, 0.78, 0.12);
    }
    // dry August grass: orange tufts in the lit meadow near the camera
    if (light > 0.52 && slope < 0.45 && alt < 2800.0 && uWinter < 0.5) {
      float tuft = step(0.7, fbm(vW.xz * vec2(7.0, 1.6))) * (1.0 - smoothstep(20.0, 90.0, dist));
      P.y = max(P.y, tuft * 0.9);
    }
  } else if (plane < 1.5) {
    if (forest > 0.5) P = vec4(0.0, 0.8, 0.9, 0.0);
    else if (light > 0.55) P = vec4(0.6, 0.0, 0.0, 0.22);
    else if (light > 0.3) P = vec4(0.0, 0.3, 0.6, 0.2);
    else P = vec4(0.0, 0.0, 1.0, 0.15);
  } else {
    float high = smoothstep(3000.0, 3300.0, alt);
    if (light > 0.5) P = vec4(0.0, 0.0, 0.3 * (1.0 - high), 0.3 * (1.0 - high));
    else if (light > 0.28) P = vec4(0.0, 0.0, mix(0.6, 0.45, high), 0.25);
    else P = vec4(0.0, 0.0, 1.0, 0.2);
  }

  // winter: forest shows through the snow as dark stands; groomed pistes and the valley stay clean white
  if (uWinter > 0.5 && snow > 0.5 && extra > 0.45 && plane < 1.5) {
    float stand = smoothstep(.48, .63, fbm(vW.xz * .09));
    P = mix(P, vec4(0.0, .53, .54, .14), stand);
  }

  if (uWinter > .5 && snow > .5) {
    P *= vec4(1., .85, .72, .66);
    if (dist < 110.) {
      // Mirror snowAt in ski.ts. Blue streaks on scoured faces, broken
      // wind lips in the drifts. Anchor the grain in metres on the slope.
      vec2 q = vW.xz;
      float drift = sin(q.x*.043 + q.y*.021) + .6*sin(q.y*.063 - q.x*.02) + .35*sin(q.x*.117 + q.y*.084);
      float packField = drift + .65*n.x - .45*n.z - 1.5*slope;
      float nearSnow = 1. - smoothstep(40.,110.,dist);
      float ice = smoothstep(.18,1.,-packField)*nearSnow;
      float soft = smoothstep(.18,1.,packField)*nearSnow;
      float streak = vnoise(vec2(q.x*.75, (q.y+.4*q.x)*6.));
      float lip = vnoise(vec2(q.x*1.4,(q.y+.4*q.x)*3. + vnoise(q*.6)*3.));
      P.z = mix(P.z, .57, ice*.52);
      P.z += ice*.17*smoothstep(.68,.85,streak) + soft*.14*smoothstep(.58,.78,lip);
      P *= 1. - soft*(.22+.42*smoothstep(.56,.78,1.-lip)) - ice*.5*smoothstep(.73,.84,1.-streak);
    }
  }

  // Swiss-map contours: 100 m thin, 500 m heavy; faded where they would crowd
  float c = alt / 100.0;
  float k = max(hairline(c, 0.8 * uLinePx) * 0.7, hairline(alt / 500.0, 1.8 * uLinePx));
  k *= 1.0 - smoothstep(0.1, 0.3, fwidth(c));                         // fade where lines would crowd
  k *= 1.0 - smoothstep(5000.0, 12000.0, vDepth);                       // and on the distant ranges
  P.w = max(P.w, k * uContour);

  if (uTrackRect.w > .5) {
    vec2 uv = (vW.xz - uTrackRect.xy)*uTrackRect.z;
    float edge = max(abs(uv.x-.5), abs(uv.y-.5));
    if (edge < .5) {
      float cut = texture(uTracks, uv).r * (1.-smoothstep(.41,.5,edge));
      P *= 1. - .92*smoothstep(.01,.19,cut);
      P = mix(P, vec4(0.,0.,.66,.08), smoothstep(.26,.88,cut));
    }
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
uniform mat4 uInvProj; uniform mat4 uCamWorld;
${OUT}
void main(){
  vec4 v = uInvProj * vec4(vNdc, 1.0, 1.0);
  vec3 d = normalize((uCamWorld * vec4(normalize(v.xyz / v.w), 0.0)).xyz);
  float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
  // a soft haze at the horizon and a light slate wash that deepens gently upward; no hard bands, which the
  // perspective would bend into arcs across the top of the frame
  vec4 P = vec4(0.0, 0.0, 0.3 * smoothstep(4.0, 40.0, el), 0.0);
  if (el < 3.0) P = vec4(0.0, 0.0, 0.12, 0.12);
  oPlates = P;
  oGeo = vec4(0.5, 0.5, 1.0, -60000.0);   // within half-float range
}`;

// ---------------------------------------------------------------- billboards: clouds and the figure
export const SPRITE_VERT = /* glsl */ `
uniform vec3 uCtr; uniform vec2 uSize; uniform vec3 uRight; uniform vec3 uUp;
out vec2 vUv; out float vDepth; out vec3 vW;
void main(){
  vUv = position.xy * 0.5 + 0.5;
  vec3 w = uCtr + uRight * position.x * uSize.x * 0.5 + uUp * (position.y * 0.5 + 0.5) * uSize.y;
  vW = w;
  vec4 v = viewMatrix * vec4(w, 1.0); vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const CLOUD_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in float vDepth; in vec3 vW;
uniform sampler2D uTex; uniform float uClip;
${NOISE}
${OUT}
void main(){
  if (uClip > 0.5 && vW.y < 0.0) discard;
  vec4 t = texture(uTex, vec2(vUv.x, 1.0 - vUv.y));
  // the photo crops cut through cloud mass, so the sprite's own border is warped and its corners rounded:
  // a straight fade along the crop line would print as a ruled edge
  vec2 q = vUv + (vec2(vnoise(vUv * 3.0 + 3.1), vnoise(vUv * 3.0 + 7.7)) - 0.5) * 0.22;
  vec2 eb = smoothstep(vec2(0.02), vec2(0.24), q) * smoothstep(vec2(0.02), vec2(0.24), 1.0 - q);
  float round = 1.0 - smoothstep(0.78, 1.02, length((q - 0.5) * 2.0) * 0.82);
  float cov = t.a * eb.x * eb.y * round * 1.35 + (vnoise(vUv * 14.0) - 0.5) * 0.12;   // torn-paper edge
  // Erode the silhouette in cloud space. Screen-space stippling leaves
  // isolated depth samples that the print pass outlines as black crosses.
  float visibility = smoothstep(1800.0, 3200.0, length(vW - cameraPosition));
  float erosion = 0.5 + 0.06 * (1.0 - visibility) * (vnoise(vUv * 27.0) - 0.5);
  if (cov * visibility < erosion) discard;
  // cut paper with a blue underside: the photo's darker cloud base, kept to the lower part of the shape
  float shade = t.r / max(t.a, 1e-3);
  float under = step(shade, 0.55) * step(vUv.y, 0.34 + 0.12 * vnoise(vec2(vUv.x * 7.0, 1.3)));
  oPlates = under > 0.5 ? vec4(0.0, 0.0, 0.42, 0.0) : vec4(0.0);
  writeGeo(vec3(0.0, 0.0, 1.0), -vDepth);
}`;

export const FIGURE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in float vDepth; in vec3 vW;
uniform sampler2D uTex; uniform float uClip;
${OUT}
void main(){
  vec4 t = texture(uTex, vec2(vUv.x, 1.0 - vUv.y));
  if (t.a < 0.5) discard;
  float skin = step(0.5, t.r), board = step(0.5, t.g);
  oPlates = vec4(0.0, 0.0, board, skin * (board > 0.5 ? 0.9 : 0.4));
  writeGeo(vec3(0.0, 0.0, 1.0), vDepth);
}`;

// ---------------------------------------------------------------- trees (instanced cones)
export const TREE_VERT = /* glsl */ `
out vec3 vN; out float vDepth; out vec3 vViewN; out vec3 vW;
void main(){
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vViewN = mat3(viewMatrix) * vN;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const TREE_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in float vDepth; in vec3 vViewN; in vec3 vW;
uniform vec3 uSun; uniform float uClip, uWinter;
${OUT}
void main(){
  if (uClip > 0.5 && vW.y < 0.0) discard;
  float lam = dot(normalize(vN), uSun);
  oPlates = lam > 0.35 ? vec4(0.0, 1.0, 0.5, 0.0) : vec4(0.0, 1.0, 1.0, 0.6);
  // winter: snow lies on the sunlit side of each tree
  if (uWinter > 0.5 && lam > 0.2) oPlates = vec4(0.0, 0.0, 0.18, 0.0);
  writeGeo(vViewN, vDepth);
}`;

// ---------------------------------------------------------------- the village
// Instanced walls, roofs and spires. aSize is each instance's size in metres, so facade patterns (floors,
// windows, balconies, slate courses) keep a real scale whatever the building's proportions.
export const BUILDING_VERT = /* glsl */ `
in vec3 aSize; in float aKind;
out vec3 vN; out float vDepth; out vec3 vViewN; out vec3 vW; out vec3 vM; out vec3 vON; flat out float vKind;
void main(){
  vM = vec3(position.x * aSize.x, position.y * aSize.y, position.z * aSize.z);
  vON = normal; vKind = aKind;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz;
  // inverse-transpose of rotation * scale: rotate (n / scale)
  vN = normalize(mat3(modelMatrix * instanceMatrix) * (normal / (aSize * aSize)));
  vViewN = mat3(viewMatrix) * vN;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const BUILDING_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in float vDepth; in vec3 vViewN; in vec3 vW; in vec3 vM; in vec3 vON; flat in float vKind;
uniform vec3 uSun; uniform float uClip, uRoof, uWinter;
${OUT}
float band(float c, float a, float b){ return step(a, c) * step(c, b); }
float stripes(float c, float w){ float d = abs(fract(c) - 0.5); float f = fwidth(c); return 1.0 - smoothstep(w - f, w + f, 0.5 - d); }
void main(){
  if (uClip > 0.5 && vW.y < 0.0) discard;
  vec3 n = normalize(vN);
  float lam = dot(n, uSun);
  // wrap lighting: walls turned partly away from the sun still read as lit; only the backs go to shade
  bool lit = lam > -0.45;
  bool roof = uRoof > 1.5 || (uRoof > 0.5 && abs(vON.y) > 0.2);
  vec4 P;
  if (roof) {
    // slate (or snow) in courses running along the ridge
    float course = stripes(vM.y / 0.55, 0.1) * (1.0 - smoothstep(60.0, 220.0, vDepth));
    bool roofLit = lam > 0.15;
    if (uWinter > 0.5) P = roofLit ? vec4(0.0) : vec4(0.0, 0.0, 0.35, 0.04);
    else P = roofLit ? vec4(0.0, 0.0, 0.2, 0.16) : vec4(0.0, 0.0, 0.55, 0.34);
    P.w = max(P.w, course * (uWinter > 0.5 ? 0.15 : 0.4));
  } else {
    // facade coordinate along the wall, in metres
    float u = abs(vON.x) > 0.5 ? vM.z : vM.x;
    float y = vM.y;
    bool gable = uRoof > 0.5;                  // the roof prism's end triangles: timber on chalets
    bool timber = vKind < 0.5 && (gable || y > 3.2);
    vec4 plaster = lit ? vec4(0.0) : vec4(0.0, 0.0, 0.26, 0.0);
    vec4 wood = lit ? vec4(0.0, 0.16, 0.16, 0.14) : vec4(0.0, 0.3, 0.45, 0.26);
    P = timber ? wood : plaster;
    float far = smoothstep(90.0, 260.0, vDepth);
    if (vKind < 0.5 && !gable) {
      // windows: one per 3.2 m bay, per floor; balconies on the timber floors
      float fy = y < 3.2 ? y / 3.2 : (y - 3.2) / 2.8;
      float bay = fract(u / 3.2 + 0.5);
      float win = band(bay, 0.36, 0.64) * band(fract(fy), 0.32, 0.78);
      float balcony = y > 3.2 ? band(fract(fy), 0.0, 0.12) : 0.0;
      P.w = max(P.w, win * 0.7 * (1.0 - far));
      P.w = max(P.w, balcony * 0.6 * (1.0 - far * 0.6));
      if (timber) P.w = max(P.w, stripes(y / 0.35, 0.06) * 0.18 * (1.0 - far));   // plank lines
    } else if (vKind < 1.5 && !gable) {
      // plastered stone: tall windows in a regular grid
      float bay = fract(u / 3.6 + 0.5), fl = fract(y / 3.3);
      float win = band(bay, 0.38, 0.62) * band(fl, 0.3, 0.8);
      P.w = max(P.w, win * 0.65 * (1.0 - far));
    } else if (vKind > 1.5) {
      // tower: a clock face and louvres near the top
      float top = band(y, 20.5, 24.5) * band(fract(u / 7.0 + 0.5), 0.3, 0.7);
      P.w = max(P.w, top * 0.85);
    }
  }
  oPlates = P;
  writeGeo(vViewN, vDepth);
}`;

// ---------------------------------------------------------------- seasonal life (life.ts)
// Snow is drawn straight onto the finished print (its own pass, no plates), so flakes never get ink outlines.
export const SNOW_VERT = /* glsl */ `
uniform float uTime, uPx;
out float vSeed; out float vNear;
void main(){
  vec3 box = vec3(150.0, 90.0, 150.0);
  vec3 drift = vec3(uTime * 0.8 + sin(uTime * 0.35 + position.y * 23.0) * 1.8, -uTime * 1.7, uTime * 0.3);
  vec3 p = cameraPosition + mod(position * box + drift - cameraPosition, box) - box * 0.5;
  vec4 v = viewMatrix * vec4(p, 1.0);
  float d = max(-v.z, 0.5);
  vSeed = position.x; vNear = 1.0 - smoothstep(40.0, 75.0, d);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(300.0 / d, 1.2, 7.0) * uPx;
}`;

export const SNOW_FRAG = /* glsl */ `
precision highp float;
in float vSeed; in float vNear;
uniform float uWinter;
out highp vec4 oColor;
void main(){
  if (vSeed > uWinter * 0.999 || vNear <= 0.0) discard;
  vec2 c = gl_PointCoord - 0.5;
  if (dot(c, c) > 0.25) discard;
  oColor = vec4(0.94, 0.93, 0.89, 0.9 * vNear);
}`;

export const TRACK_VERT = /* glsl */ `
in float aT;
out float vT; out float vDepth; out vec3 vViewN; out vec3 vW;
void main(){
  vT = aT; vW = position;
  vViewN = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vec4 v = viewMatrix * vec4(position, 1.0); vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const TRACK_FRAG = /* glsl */ `
precision highp float;
in float vT; in float vDepth; in vec3 vViewN; in vec3 vW;
uniform float uHead, uWinter, uClip;
${OUT}
void main(){
  if (uClip > 0.5 || uWinter < 0.5 || vT > uHead) discard;
  float age = (uHead - vT) / 0.7;
  if (age > 1.0) discard;
  float k = (1.0 - age * age) * (1.0 - smoothstep(600.0, 1600.0, vDepth));
  oPlates = vec4(0.0, 0.0, 0.5 * k, 0.85 * k);
  writeGeo(vViewN, vDepth);
}`;

export const LIFE_VERT = /* glsl */ `
in vec3 aPos; in float aFlip; in float aKind;
uniform vec3 uRight, uUp;
out vec2 vUv; out float vDepth; flat out float vKind; out vec3 vW;
void main(){
  // a touch over life size, to read at distance
  vec2 size = aKind < 0.5 ? vec2(3.0) : aKind < 1.5 ? vec2(11.0, 8.0) : aKind < 2.5 ? vec2(2.6) : aKind < 3.5 ? vec2(2.4)
            : aKind < 4.5 ? vec2(7.0, 3.6) : aKind < 5.5 ? vec2(4.6, 2.8) : aKind < 6.5 ? vec2(2.2, 1.6) : vec2(15.0, 6.0);
  vUv = vec2(aFlip < 0.0 ? 1.0 - uv.x : uv.x, uv.y);
  vKind = aKind;
  vec3 w = aPos + uRight * position.x * size.x + uUp * position.y * size.y;
  vW = w;
  vec4 v = viewMatrix * vec4(w, 1.0); vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const LIFE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in float vDepth; flat in float vKind; in vec3 vW;
uniform float uWinter, uClip;
${OUT}
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
void main(){
  if (uClip > 0.5) discard;
  vec2 p = vUv;
  float ink = 0.0, line = 0.0;
  if (vKind < 0.5) {
    if (uWinter < 0.5) discard;
    // a skier in a low tuck, poles back
    float d = length(p - vec2(0.57, 0.84)) - 0.075;
    d = min(d, seg(p, vec2(0.52, 0.72), vec2(0.40, 0.47)) - 0.075);
    d = min(d, seg(p, vec2(0.40, 0.47), vec2(0.56, 0.32)) - 0.065);
    d = min(d, seg(p, vec2(0.56, 0.32), vec2(0.45, 0.12)) - 0.055);
    d = min(d, seg(p, vec2(0.50, 0.66), vec2(0.66, 0.52)) - 0.045);
    d = min(d, seg(p, vec2(0.10, 0.10), vec2(0.93, 0.06)) - 0.022);
    d = min(d, seg(p, vec2(0.62, 0.53), vec2(0.30, 0.11)) - 0.014);
    ink = step(d, 0.0);
  } else if (vKind > 1.5) {
    if (vKind < 2.5) {
      if (uWinter > 0.5) discard;
      // a hiker with a pack and poles, mid-stride
      float d = length(p - vec2(0.5, 0.88)) - 0.07;
      d = min(d, seg(p, vec2(0.5, 0.78), vec2(0.5, 0.46)) - 0.07);
      d = min(d, length((p - vec2(0.36, 0.66)) / vec2(0.09, 0.13)) - 1.0);
      d = min(d, seg(p, vec2(0.5, 0.46), vec2(0.62, 0.05)) - 0.05);
      d = min(d, seg(p, vec2(0.5, 0.46), vec2(0.38, 0.05)) - 0.05);
      ink = step(d, 0.0);
      line = step(seg(p, vec2(0.58, 0.66), vec2(0.76, 0.02)), 0.014);
    } else if (vKind < 3.5) {
      if (uWinter > 0.5) discard;
      // a climber on the rock, reaching up; the rope trails below
      float d = length(p - vec2(0.48, 0.8)) - 0.08;
      d = min(d, seg(p, vec2(0.48, 0.7), vec2(0.45, 0.42)) - 0.07);
      d = min(d, seg(p, vec2(0.48, 0.66), vec2(0.7, 0.96)) - 0.04);
      d = min(d, seg(p, vec2(0.46, 0.64), vec2(0.24, 0.5)) - 0.04);
      d = min(d, seg(p, vec2(0.45, 0.42), vec2(0.66, 0.24)) - 0.05);
      d = min(d, seg(p, vec2(0.45, 0.42), vec2(0.3, 0.05)) - 0.05);
      ink = step(d, 0.0);
      line = step(seg(p, vec2(0.45, 0.42), vec2(0.15, 0.0)), 0.012);
    } else if (vKind < 4.5) {
      // a horse carriage: the horse in front, the coach with its roof and two wheels
      float d = length((p - vec2(0.2, 0.56)) / vec2(0.14, 0.1)) - 1.0;                 // horse's body
      d = min(d, seg(p, vec2(0.3, 0.6), vec2(0.38, 0.86)) - 0.035);                     // neck
      d = min(d, seg(p, vec2(0.36, 0.86), vec2(0.42, 0.8)) - 0.035);                    // head
      d = min(d, min(seg(p, vec2(0.12, 0.5), vec2(0.1, 0.05)), seg(p, vec2(0.28, 0.5), vec2(0.3, 0.05))) - 0.025);
      d = min(d, max(abs(p.x - 0.7) - 0.24, abs(p.y - 0.62) - 0.22));                    // coach
      ink = step(d, 0.0);
      float wh = min(abs(length((p - vec2(0.56, 0.2)) / vec2(1.0, 1.95)) - 0.08), abs(length((p - vec2(0.86, 0.2)) / vec2(1.0, 1.95)) - 0.08));
      line = step(wh, 0.02);
      // windows stay paper
      if (abs(p.x - 0.7) < 0.17 && abs(p.y - 0.7) < 0.08 && fract(p.x * 6.0) > 0.25) ink = 0.0;
    } else if (vKind < 5.5) {
      // one of Zermatt's little electric taxis: a box on small wheels, a window band
      float d = max(abs(p.x - 0.5) - 0.44, abs(p.y - 0.55) - 0.33);
      ink = step(d, 0.0) * 0.0;
      line = step(abs(d), 0.04);
      line = max(line, step(abs(p.y - 0.68), 0.06) * step(abs(p.x - 0.5), 0.38));
      ink = max(ink, step(length((p - vec2(0.24, 0.16)) / vec2(1.0, 1.6)), 0.09));
      ink = max(ink, step(length((p - vec2(0.76, 0.16)) / vec2(1.0, 1.6)), 0.09));
    } else if (vKind < 6.5) {
      if (uWinter > 0.5) discard;
      // a Valais blacknose sheep: a white fleece outlined, black face and legs
      float body = length((p - vec2(0.45, 0.55)) / vec2(0.34, 0.27)) - 1.0;
      line = step(abs(body), 0.12);
      float d = length((p - vec2(0.84, 0.62)) / vec2(0.11, 0.15)) - 1.0;
      d = min(d, min(seg(p, vec2(0.28, 0.35), vec2(0.28, 0.02)), seg(p, vec2(0.62, 0.35), vec2(0.62, 0.02))) - 0.045);
      ink = step(d, 0.0);
    } else {
      // the Air Zermatt helicopter: cabin, tail boom, rotor
      float d = length((p - vec2(0.36, 0.42)) / vec2(0.2, 0.2)) - 1.0;
      d = min(d, seg(p, vec2(0.5, 0.46), vec2(0.94, 0.52)) - 0.04);
      d = min(d, seg(p, vec2(0.92, 0.48), vec2(0.96, 0.7)) - 0.03);
      d = min(d, seg(p, vec2(0.36, 0.62), vec2(0.36, 0.74)) - 0.02);
      ink = step(d, 0.0);
      line = step(abs(p.y - 0.76), 0.02) * step(abs(p.x - 0.38), 0.36);
      line = max(line, step(abs(p.y - 0.13), 0.02) * step(abs(p.x - 0.36), 0.22));
    }
  } else {
    if (uWinter > 0.5) discard;
    // a paraglider: the canopy's arc, its lines, the pilot
    float e = length((p - vec2(0.5, 0.22)) / vec2(0.47, 0.68));
    ink = step(abs(e - 1.0), 0.075) * step(0.6, p.y);
    line = max(step(seg(p, vec2(0.1, 0.66), vec2(0.5, 0.1)), 0.006), step(seg(p, vec2(0.9, 0.66), vec2(0.5, 0.1)), 0.006));
    line = max(line, max(step(seg(p, vec2(0.3, 0.84), vec2(0.5, 0.1)), 0.005), step(seg(p, vec2(0.7, 0.84), vec2(0.5, 0.1)), 0.005)));
    ink = max(ink, step(length(p - vec2(0.5, 0.08)), 0.04));
  }
  if (ink < 0.5 && line < 0.5) discard;
  oPlates = ink > 0.5 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0, 0.0, 0.0, 0.6);
  writeGeo(vec3(0.0, 0.0, 1.0), vDepth);
}`;

// ---------------------------------------------------------------- the lake
export const WATER_VERT = /* glsl */ `
out vec3 vW; out float vDepth;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const WATER_FRAG = /* glsl */ `
precision highp float;
in vec3 vW; in float vDepth;
uniform sampler2D uMask; uniform vec4 uRect; uniform sampler2D uRefl; uniform mat4 uReflVP;
uniform vec3 uSun; uniform float uTime, uWinter;
${NOISE}
${OUT}
void main(){
  float lake = texture(uMask, (vW.xz - uRect.xy) / uRect.zw).b;
  if (lake < 0.5) discard;
  if (uWinter > 0.5) {
    // frozen and snowed over: paper, a faint slate where wind has scoured the ice, a few long cracks
    float scour = smoothstep(0.55, 0.7, fbm(vW.xz * vec2(0.02, 0.06)));
    float crack = 1.0 - smoothstep(0.0, 0.012, abs(fbm(vW.xz * 0.03 + 4.0) - 0.5));
    float dist = length(cameraPosition - vW);
    oPlates = vec4(0.0, 0.0, 0.63 + 0.28 * scour, max(0.14, crack * 0.75 * (1.0 - smoothstep(60.0, 400.0, dist))));
    writeGeo(vec3(0.0, 1.0, 0.0), vDepth);
    return;
  }
  vec3 V = normalize(cameraPosition - vW);
  float dist = length(cameraPosition - vW);
  // wind ripples: long horizontal swells, finer toward the camera
  vec2 q = vec2(vW.x * 0.035, vW.z * 0.55);
  float sw = fbm(q + vec2(uTime * 0.05, uTime * 0.35));
  float calm = smoothstep(0.42, 0.62, fbm(vW.xz * 0.012 + vec2(3.1, uTime * 0.01)));   // calmer patches mirror the peak
  vec4 rc = uReflVP * vec4(vW, 1.0);
  vec2 ruv = rc.xy / rc.w * 0.5 + 0.5 + vec2(0.0, (sw - 0.5) * mix(0.03, 0.006, calm));
  vec4 R = texture(uRefl, ruv);
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
  vec4 P = R;
  float body = mix(0.85, 0.2, fres * mix(0.7, 1.0, calm));                      // water's own blue
  P.z = max(P.z, body);
  P.x *= 0.5;
  // paper ripple lines and sun glitter (the sun is ahead, so glitter streams toward the camera)
  // near the camera the swell breaks into short wind ripples; farther out only the long swells read
  float chop = fbm(vec2(vW.x * 0.25, vW.z * 2.2) + vec2(uTime * 0.2, uTime * 0.9));
  float nearK = 1.0 - smoothstep(15.0, 140.0, dist);
  float lines = max(smoothstep(0.6, 0.63, sw) * (1.0 - calm * 0.85), smoothstep(0.64, 0.67, chop) * nearK)
              * (1.0 - smoothstep(80.0, 500.0, dist) * 0.5);
  vec3 Rv = reflect(-V, vec3(0.0, 1.0, 0.0));
  float glint = step(0.93, dot(Rv, uSun) + (vnoise(vW.xz * 3.0 + uTime * 0.6) - 0.5) * 0.12) * step(0.6, sw);
  if (max(lines, glint) > 0.5) P = vec4(0.0);
  oPlates = P;
  writeGeo(vec3(0.0, 1.0, 0.0), vDepth);
}`;

// ---------------------------------------------------------------- print pass
export const PRINT_VERT = /* glsl */ `
out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const PRINT_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tPlates; uniform sampler2D tGeo;
uniform vec2 uRes; uniform float uTime, uDrift, uPx;
uniform vec3 uPaper; uniform vec3 uInkY, uInkO, uInkB, uInkK;
uniform vec2 uReg[4];
uniform float uTwoInk;
uniform vec4 uPlates;   // print-run intro: how far each plate has printed, 0..1
uniform float uBlur;    // a sheet is open: the image softens (radius in px) while the paper grain stays sharp
uniform sampler2D tWord; uniform vec3 uInkWord;
uniform vec3 uWord;     // the stop's one big word: ink 0..1, how far it still has to rise, how much of the view its canvas covers
uniform vec3 uMist;     // valley mist behind the reading: density 0..1, its height (fraction of the view), 1 = right across
layout(location = 0) out highp vec4 oColor;
${NOISE}

// how much of this pixel is open air (sky, or cloud with sky behind it), softened over a pixel so the ridge cuts a
// clean edge. Ground never overhangs, so a cloud with ground anywhere above it is drifting in front of a mountain.
float air(vec2 uv){
  vec2 o = 0.5 / uRes;
  float a = 0.25 * (step(texture(tGeo, uv + o).w, 0.0) + step(texture(tGeo, uv - o).w, 0.0)
    + step(texture(tGeo, uv + vec2(o.x, -o.y)).w, 0.0) + step(texture(tGeo, uv + vec2(-o.x, o.y)).w, 0.0));
  float w = texture(tGeo, uv).w;
  if (w < 0.0 && w > -59000.0) for (int k = 1; k < 25; k++) {
    float up = uv.y + float(k * k) * 0.45 * uPx / uRes.y;
    if (up < 1.0 && texture(tGeo, vec2(uv.x, up)).w > 0.0) return 0.0;
  }
  return a;
}

float plate(int i, vec2 uv){
  float vis = i == 0 ? uPlates.x : i == 1 ? uPlates.y : i == 2 ? uPlates.z : uPlates.w;
  if (vis <= 0.0) return 0.0;
  // during the print run each stone slides into register from its own side
  vec2 dir = i == 0 ? vec2(-1.0, 0.2) : i == 1 ? vec2(0.2, 1.0) : i == 2 ? vec2(1.0, -0.2) : vec2(-0.2, -1.0);
  float slide = pow(1.0 - vis, 3.0) * 90.0;
  // each stone sits slightly off register and its ink spreads irregularly at the edges
  vec2 wob = (vec2(vnoise(uv * 9.0 + float(i) * 3.7), vnoise(uv * 9.0 + float(i) * 5.1 + 2.0)) - 0.5) * 2.2 * uPx / uRes;
  vec2 at = uv + (uReg[i] * uDrift + dir * slide) * uPx / uRes + wob;
  vec4 p = texture(tPlates, at);
  if (uBlur > 0.05) {
    // a soft disc: the centre and two rings of taps
    vec2 r = uBlur * uPx / uRes;
    vec4 acc = p;
    for (int k = 0; k < 10; k++) {
      float a = float(k) * 2.39996, d = k < 4 ? 0.45 : 1.0;
      acc += texture(tPlates, at + vec2(cos(a), sin(a)) * r * d);
    }
    p = acc / 11.0;
  }
  return (i == 0 ? p.x : i == 1 ? p.y : i == 2 ? p.z : p.w) * smoothstep(0.0, 0.4, vis);
}

// crayon on stone: tone is ink coverage against a screen-fixed grain, crisp where coverage is solid
// tints print as a flat, lighter density of the same ink, carrying the stone's grain
float crayon(float c, vec2 px, float seed){
  if (c > 0.985) return 1.0;
  if (c < 0.015) return 0.0;
  vec2 q = px / (1.8 * uPx);
  float g = 0.65 * vnoise(q + seed) + 0.35 * vnoise(q * 2.7 + seed * 1.7);
  return clamp(c * (1.0 + (g - 0.5) * 0.55), 0.0, 1.0);
}

// geo.w is view depth; negative for "soft" materials (sky, clouds) that never get a line between each other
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
    float crease = smoothstep(0.18, 0.4, nd) * (1.0 - smoothstep(2500.0, 7000.0, abs(c.w))) * step(0.0, c.w) * step(0.0, s.w);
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
  k = max(k, edges(vUv + uReg[3] * uDrift * uPx / uRes) * 0.92 * smoothstep(0.6, 1.0, uPlates.w) * (1.0 - smoothstep(0.0, 3.0, uBlur)));

  // a fifth stone, printed where the mountains are not: the word stands behind them and in front of the sky
  float word = 0.0;
  if (uWord.x > 0.0) {
    vec2 at = vUv + vec2(0.0, uWord.y);
    at.y = 1.0 - (1.0 - at.y) / uWord.z;
    if (at.y > 0.0 && at.y < 1.0) word = texture(tWord, at).a * uWord.x * air(vUv);
    word *= 0.93 + 0.14 * vnoise(px / (2.2 * uPx));
    word = clamp(word, 0.0, 1.0);
    y *= 1.0 - word; o *= 1.0 - word; b *= 1.0 - word;
  }

  // mist lying in the valley: the plates thin out to bare paper from the bottom up, deepest on the left
  if (uMist.x > 0.0) {
    vec2 q = vec2(vUv.x * uRes.x / uRes.y, vUv.y);
    float drift = fbm(q * vec2(1.7, 3.4) + vec2(uTime * 0.012, 0.0)) - 0.5;
    float top = uMist.y * mix(1.0, 0.36, smoothstep(0.34, 0.8, vUv.x) * smoothstep(1.0, 1.5, uRes.x / uRes.y) * (1.0 - uMist.z)) * (0.75 + 0.25 * uMist.x);
    float m = uMist.x * (1.0 - smoothstep(top * 0.7, top * 1.4, vUv.y + drift * 0.24));
    m *= 0.94;
    y *= 1.0 - m; o *= 1.0 - m; b *= 1.0 - m; k *= 1.0 - m;
  }

  vec3 inkY = uInkY, inkO = uInkO, inkB = uInkB, inkK = uInkK;
  if (uTwoInk > 0.5) { inkY = mix(vec3(1.0), uInkO, 0.45); inkK = uInkB * uInkO; }   // two stones: slate + pine
  vec3 c = uPaper;
  c *= mix(vec3(1.0), inkY, y);
  c *= mix(vec3(1.0), inkO, o);
  c *= mix(vec3(1.0), inkB, b);
  c *= mix(vec3(1.0), uInkWord, word);
  c *= mix(vec3(1.0), inkK, k);

  // the sheet itself: fibre, a little uneven absorption, fine grain
  float fib = fbm(px * vec2(0.012, 0.05) / uPx) * 0.6 + fbm(px * 0.25 / uPx) * 0.4;
  c *= 1.0 - (fib - 0.5) * 0.06;
  c *= 1.0 - (h21(px + fract(uTime * 0.0)) - 0.5) * 0.035;
  oColor = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- real buildings (osm.ts footprints)
// aFac = (metres along the wall, metres above the highest ground under the building); aRoof: 0 wall, 1 roof, 2 gable
// kinds: 0 chalet, 1 plastered stone (hotels, church nave), 2 tower, 3 granary on stilts, 4 station, 5 the hut
export const FOOT_VERT = /* glsl */ `
in vec3 aFac; in float aKind; in float aRoof;
out vec3 vN; out float vDepth; out vec3 vViewN; out vec3 vW; out vec3 vF; flat out float vKind; flat out float vRoof;
void main(){
  vF = aFac; vKind = aKind; vRoof = aRoof; vN = normal;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vViewN = mat3(viewMatrix) * normal;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

export const FOOT_FRAG = /* glsl */ `
precision highp float;
in vec3 vN; in float vDepth; in vec3 vViewN; in vec3 vW; in vec3 vF; flat in float vKind; flat in float vRoof;
uniform vec3 uSun; uniform float uClip, uWinter;
${OUT}
float band(float c, float a, float b){ return step(a, c) * step(c, b); }
float stripes(float c, float w){ float d = abs(fract(c) - 0.5); float f = fwidth(c); return 1.0 - smoothstep(w - f, w + f, 0.5 - d); }
void main(){
  if (uClip > 0.5 && vW.y < 0.0) discard;
  vec3 n = normalize(vN);
  float lam = dot(n, uSun);
  bool lit = lam > -0.45;
  float far = smoothstep(90.0, 300.0, vDepth);
  vec4 P;
  if (vRoof > 0.5 && vRoof < 1.5) {
    bool flatRoof = n.y > 0.97;
    bool roofLit = lam > 0.15;
    if (uWinter > 0.5) P = roofLit ? vec4(0.0) : vec4(0.0, 0.0, 0.35, 0.04);
    else if (vKind > 1.5 && vKind < 2.5) P = vec4(0.0, 0.0, 0.25, 0.75);          // the spire: dark slate
    else P = roofLit ? vec4(0.0, 0.0, 0.2, 0.16) : vec4(0.0, 0.0, 0.55, 0.34);    // Valais gneiss slabs
    if (!flatRoof) {
      // slabs laid in courses up the slope
      float course = stripes(vF.y / 0.6, 0.1) * (1.0 - smoothstep(60.0, 220.0, vDepth));
      P.w = max(P.w, course * (uWinter > 0.5 ? 0.15 : 0.4));
    } else if (uWinter < 0.5) P = vec4(0.0, 0.0, 0.3, 0.1);
  } else {
    float u = vF.x, y = vF.y;
    bool gable = vRoof > 1.5;
    vec4 plaster = lit ? vec4(0.0) : vec4(0.0, 0.0, 0.26, 0.0);
    vec4 wood = lit ? vec4(0.0, 0.42, 0.22, 0.3) : vec4(0.0, 0.5, 0.5, 0.46);     // larch, burnt dark by the sun
    vec4 dark = lit ? vec4(0.0, 0.28, 0.3, 0.42) : vec4(0.0, 0.38, 0.5, 0.55);
    if (vKind < 0.5) {
      // chalet: a whitewashed stone ground floor, larch above, a window per bay, balconies on the timber floors
      bool timber = gable || y > 3.0;
      P = timber ? wood : plaster;
      if (!gable) {
        float fy = y < 3.0 ? y / 3.0 : (y - 3.0) / 2.7;
        float win = band(fract(u / 3.1 + 0.5), 0.36, 0.64) * band(fract(fy), 0.3, 0.76);
        float balcony = y > 3.0 ? band(fract(fy), 0.0, 0.13) : 0.0;
        P.w = max(P.w, win * 0.72 * (1.0 - far));
        P.w = max(P.w, balcony * 0.6 * (1.0 - far * 0.6));
        if (timber) P.w = max(P.w, stripes(y / 0.32, 0.06) * 0.18 * (1.0 - far));
      } else P.w = max(P.w, stripes(u / 0.3, 0.06) * 0.2 * (1.0 - far));
    } else if (vKind < 1.5) {
      // hotels and the nave: plaster, tall windows in a grid, shutters dark at the sides
      P = plaster;
      if (!gable) {
        float bx = fract(u / 3.6 + 0.5), fl = fract(y / 3.3);
        float win = band(bx, 0.38, 0.62) * band(fl, 0.28, 0.8);
        float shut = (band(bx, 0.3, 0.37) + band(bx, 0.63, 0.7)) * band(fl, 0.28, 0.8);
        P.w = max(P.w, win * 0.62 * (1.0 - far));
        P.z = max(P.z, shut * 0.45 * (1.0 - far));
      }
    } else if (vKind < 2.5) {
      // the bell tower: plaster, the clock face and louvres up top
      P = plaster;
      float top = band(y, 22.0, 27.0) * band(fract(u / 6.8 + 0.5), 0.3, 0.7);
      P.w = max(P.w, top * 0.85);
    } else if (vKind < 3.5) {
      // a Mazot: blackened larch on stone stilts (the gap under it is the dark band at the bottom)
      P = gable ? dark : (y < 1.3 ? vec4(0.0, 0.0, 0.7, 0.85) : dark);
      if (y < 1.3 && y > 0.6) P = plaster;                      // the round stone discs
      P.w = max(P.w, stripes(y / 0.28, 0.08) * 0.3 * (1.0 - far));
    } else if (vKind < 4.5) {
      // stations: long glazing bands
      P = plaster;
      P.w = max(P.w, band(fract(y / 4.0), 0.25, 0.75) * 0.5 * (1.0 - far));
    } else {
      // the Hörnli hut: a stone plinth, three storeys of grey timber cladding, small square windows
      P = y < 3.2 ? (lit ? vec4(0.0, 0.0, 0.18, 0.08) : vec4(0.0, 0.0, 0.45, 0.2)) : wood;
      float win = band(fract(u / 2.6 + 0.5), 0.4, 0.62) * band(fract(y / 2.9), 0.35, 0.68) * step(3.2, y);
      P.w = max(P.w, win * 0.8 * (1.0 - far * 0.5));
      P.w = max(P.w, stripes(u / 0.4, 0.05) * 0.15 * (1.0 - far) * step(3.2, y));
    }
  }
  oPlates = P;
  writeGeo(vViewN, vDepth);
}`;

// ---------------------------------------------------------------- ink lines and dots (paths, cables, rail, cabins)
// Drawn with MAX blending: they only ever add key ink to the plates, and their geo output (-60000 depth, zero
// normal) leaves the scene's geometry buffer as it is, so they get no outline of their own.
export const LINE_VERT = /* glsl */ `
in float aInk;
out float vInk; out float vDepth; out float vY;
void main(){
  vInk = aInk;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vY = w.y;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
  gl_Position.z -= 0.0004 * gl_Position.w;     // a hair toward the eye so the ground never swallows them
}`;

export const LINE_FRAG = /* glsl */ `
precision highp float;
in float vInk; in float vDepth; in float vY;
uniform float uClip, uWinter;
${OUT}
void main(){
  if (uClip > 0.5 && vY < 0.0) discard;
  float k = vInk;
  // footpaths fade with distance and go under the snow in winter; cables and rails carry further
  float reach = k < 0.5 ? 1800.0 : 7000.0;
  k *= 1.0 - smoothstep(reach * 0.4, reach, vDepth);
  if (vInk < 0.5) k *= 1.0 - uWinter;
  if (k < 0.02) discard;
  oPlates = vec4(0.0, 0.0, k * 0.3, k);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;

export const DOT_VERT = /* glsl */ `
in float aSize;
uniform float uPx, uFocal;
out float vDepth; out float vY;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vY = w.y;
  vec4 v = viewMatrix * w; vDepth = -v.z;
  gl_Position = projectionMatrix * v;
  gl_Position.z -= 0.0006 * gl_Position.w;
  gl_PointSize = clamp(aSize * uFocal / max(vDepth, 1.0), 1.6 * uPx, 14.0 * uPx);
}`;

export const DOT_FRAG = /* glsl */ `
precision highp float;
in float vDepth; in float vY;
uniform float uClip;
${OUT}
void main(){
  if (uClip > 0.5 && vY < 0.0) discard;
  vec2 c = gl_PointCoord - 0.5;
  // a cabin: a rounded box, a touch wider than tall
  if (abs(c.x) > 0.48 || abs(c.y) > 0.4) discard;
  float k = 1.0 - smoothstep(4000.0, 9000.0, vDepth);
  oPlates = vec4(0.0, 0.0, 0.5, k * 0.95);
  oGeo = vec4(0.0, 0.0, 0.0, -60000.0);
}`;
