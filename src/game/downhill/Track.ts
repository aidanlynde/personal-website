import * as THREE from 'three';
import { GATES, HALF_GATE, JUMPS, LENGTH, point, SPLIT, width } from './course';

// One indexed mesh. UVs are lateral offset and distance in metres, so paint follows
// the same bank, split and takeoff profiles that the bike rides.
export function makeTrack() {
  const xyz: number[] = [], uv: number[] = [], index: number[] = [], paint: number[] = [];
  function vertex(s: number, x: number, h: number, ink: number) {
    xyz.push(...point(s, x, h));
    uv.push(x, s);
    paint.push(ink);
    return paint.length - 1;
  }
  function quad(a: number, b: number, c: number, d: number) {
    index.push(a,b,c,c,b,d);
  }
  function panel(s: number, left: number, right: number, low: number, high: number, ink: number) {
    quad(vertex(s,left,low,ink),vertex(s,right,low,ink),vertex(s,left,high,ink),vertex(s,right,high,ink));
  }
  function stripe(s: number, x: number, width: number, depth: number, ink: number) {
    for (let a=x-width; a<x+width; a+=1) {
      const b = Math.min(a+1,x+width);
      quad(vertex(s,a,0.06,ink),vertex(s,b,0.06,ink),
        vertex(s+depth,a,0.06,ink),vertex(s+depth,b,0.06,ink));
    }
  }
  const lanes = [-11,-6,-5,-4,-3,-2,-1,0,1,2,3,4,5,6,11];
  for (let s=-18; s<=LENGTH+26; s++) {
    lanes.forEach((x,i) => {
      const v = vertex(s,x,Math.abs(x)>6 ? -13 : 0,0);
      if (s>-18 && i) quad(v-lanes.length-1,v-lanes.length,v-1,v);
    });
  }
  // Seeded trailside clusters stay fixed from one attempt to the next.
  let seed = 730;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let d=-8; d<LENGTH+20; d+=.4+random()*.75) {
    if (Math.abs(d)<2 || Math.abs(d-LENGTH)<2) continue;
    const sign = random()<.5 ? -1 : 1;
    const x = sign*Math.min(5.65,width(d)+.45+random()*2.9);
    if (random()<.32) {
      const r = .12 + random()*(Math.abs(x)>4.9 ? .85 : .24);
      const peak = vertex(d,x,r*1.3,5);
      const rim = Array.from({length: 6}, (_,i) =>
        vertex(d+r*Math.sin(i*1.047),x+r*Math.cos(i*1.047),-.09,5));
      rim.forEach((v,i) => index.push(v,rim[(i+1)%6],peak));
    } else {
      for (let i=0; i<5; i++) {
        const z = d + random()*.55, a = x+random()*.45-.22;
        index.push(vertex(z,a-.11,-.08,7),vertex(z,a+.11,-.08,7),
          vertex(z+.08,a+random()*.48-.24,.14+random()*.47,7));
      }
    }
    if (random()<.095 && Math.abs(x)>4) {
      const h = 2 + random()*4, trunk = sign*5.85;
      panel(d,trunk-.1,trunk+.1,-.2,h*.68,1);
      for (let j=0;j<4;j++) {
        const w = h*(.22-j*.035), y = h*(.12+.18*j);
        const tip = vertex(d,trunk,y+h*.4,8);
        const branches = Array.from({length: 7}, (_,n) => vertex(d+w*Math.sin(n*2*Math.PI/7),
          trunk+w*Math.cos(n*2*Math.PI/7),y+random()*.19,8));
        branches.forEach((v,i) => index.push(v,branches[(i+1)%7],tip));
      }
    }
  }
  for (const [s,x] of GATES) {
    for (const side of [-1,1]) {
      const post = x + side * HALF_GATE;
      panel(s,post-.06,post+.06,0,3.1,1);
      panel(s,post,post+side*.69,.62,3.1,3);
      panel(s-.02,post,post+side*.69,2.7,2.92,2);
      index.push(vertex(s-.03,post+side*.55,1.28,2),vertex(s-.03,post+side*.55,2.26,2),vertex(s-.03,post+side*.09,1.77,2));
    }

  }
  for (const lip of JUMPS) {
    const x = lip===990 ? -3.5 : 0, w = lip===990 ? 1.65 : 2.3;

    for (let i=0;i<3;i++) stripe(lip-5+i*2,x,w,.25,2);
  }
  // A continuous faceted ridge with irregular shoulders between the lines.
  let previous: number[] | undefined;
  for (let d=SPLIT[0]; d<=SPLIT[1]; d+=2) {
    const scale = Math.min(1,(d-SPLIT[0])*.1,(SPLIT[1]-d)*.1);
    const row = [
      vertex(d,-1.5*scale,0,5),
      vertex(d,(-.78+.24*Math.sin(d))*scale,(.8+.32*Math.cos(d))*scale,5),
      vertex(d,.36*Math.sin(d*.45)*scale,(1.4+.44*Math.sin(d))*scale,6),
      vertex(d,(.8+.2*Math.cos(d))*scale,(.76+.24*Math.sin(d))*scale,5),
      vertex(d,1.5*scale,0,5),
    ];
    if (previous) for (let i=1; i<row.length; i++) quad(previous[i-1],previous[i],row[i-1],row[i]);
    previous = row;
  }
  for (const s of [0,LENGTH]) {
    for(let i=0;i<10;i++) for(let row=0;row<3;row++) stripe(s+row*.5,-2.25+i*.5,.25,.5,1+(i+row)%2);
    if (!s) continue;
    for(const side of [-1,1]) panel(s,side*5.4,side*5.1,0,5,1);
    for(let i=0;i<22;i++) for(let j=0;j<2;j++) panel(s,-5.5+i*.5,-5+i*.5,4+j*.5,4.5+j*.5,1+(i+j)%2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint,1));
  g.setAttribute('verge', new THREE.Float32BufferAttribute(paint.map((_,i) => width(uv[i*2+1])),1));
  g.setIndex(index);
  const m = new THREE.ShaderMaterial({
    uniforms: { rider: { value: 0 } },
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    vertexShader: `
    in float aPaint; in float verge; out float edge;
    out vec2 road; out vec3 eye; flat out float paint;
    void main(){
      edge=verge; road=uv; paint=aPaint;
      eye=(modelViewMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*vec4(eye,1.);
    }`,
    fragmentShader: `
    precision highp float;
    uniform float rider;
    in float edge; in vec2 road; in vec3 eye; flat in float paint;
    layout(location=0) out vec4 plates;
    layout(location=1) out vec4 geo;
    float noiseAt(vec2 p){return fract(sin(dot(floor(p),vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      float x=abs(road.x),s=road.y;
      // Keep passed flags out of the chase camera, even on a near miss.
      if(paint==8. && s<rider-1. && -eye.z<5.) discard;
      if(paint>0. && paint<4. && s>3. && s<1439. && s<rider-.25) discard;
      float grain=noiseAt(road*vec2(23.,6.))*(1.-smoothstep(8.,48.,-eye.z));
      float grit=noiseAt(road*vec2(5.,4.));
      float worn=abs(road.x-.38*sin(s*.18)-.22*sin(s*.36));
      float shoulder=x-edge+.17*sin(s*1.8)+grit*.27;
      float dirt=.14+.07*sin(s*.54+road.x)+grain*.2+.09*grit;
      if(worn<.44+grain*.2) dirt*=.42;
      if(worn<.065 || grit>.95) dirt+=.18;
      plates=vec4(.06,.02,.015,dirt);
      if(shoulder>0.) plates=vec4(.24,.49,.09,.13+grain*.28+grit*.08);
      if(shoulder>.45) plates=vec4(.26,.63,.13,.09+grit*.29);
      if(paint==1.) plates=vec4(0.,0.,0.,1.);
      if(paint==2.) plates=vec4(0.);
      if(paint==3.) plates=vec4(0.,1.,.68,.08);
      if(paint==4.) plates=vec4(.3,.12,.3,.42);
      vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
      if(paint>=5.) plates=vec4(0.,0.,.55,.18+abs(n.x)*.52);
      if(paint==7.) plates=vec4(.21,.78,.14,.24);
      if(paint==8.) plates=vec4(.14,.86,.48,.26+.28*abs(n.x));
      geo=vec4(n*.5+.5,-eye.z);
    }`,
  });
  return new THREE.Mesh(g,m);
}
