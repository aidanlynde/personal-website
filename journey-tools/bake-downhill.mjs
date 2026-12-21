// Run from the repo root. Smooth the corridor of game.json bike trail 288 into
// a fictional race line. Heights come from the local 4 m swissALTI3D tiles.
import { CatmullRomCurve3, Vector3 } from 'three';
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = 'public/journey/play/';
const { rect, chunk, cell, heights, packing } = JSON.parse(readFileSync(dir+'index.json'));
const tiles = new Map();
function height(x,z) {
  x -= rect.minX; z -= rect.minZ;
  const key = Math.floor(x/chunk)+'_'+Math.floor(z/chunk);
  const k = (Math.round(x%chunk/cell)+1+(Math.round(z%chunk/cell)+1)*heights.n)*3;
  return tiles.get(key).readUInt16BE(k)/packing.scale-packing.offset;
}

const bends = [
  [2060,-7500],[2081,-7479],[2124,-7436],[2180,-7400],[2192,-7362],
  [2184,-7310],[2155,-7235],[2170,-7166],[2150,-7118],[2163,-7055],
  [2132,-7012],[2158,-6970],[2193,-6911],[2173,-6842],[2178,-6801],
  [2152,-6744],[2161,-6702],[2130,-6640],[2103,-6565],[2096,-6506],
  [2110,-6464],[2086,-6402],[2076,-6340],[2091,-6284],[2072,-6231],
  [2024,-6211],[2006,-6190],[2003,-6150],
];
const curve = new CatmullRomCurve3(bends.map(([x,z])=>new Vector3(x,0,z)));
curve.arcLengthDivisions = 4096;
const rows = Math.round(curve.getLength()/2);
const path = curve.getSpacedPoints(rows);
for(const {x,z} of path) {
  for(const dx of [-12,12]) for(const dz of [-12,12]) {
    const key = Math.floor((x+dx-rect.minX)/chunk)+'_'+Math.floor((z+dz-rect.minZ)/chunk);
    if(!tiles.has(key)) tiles.set(key, await sharp(dir+'h_'+key+'.png').removeAlpha().raw().toBuffer());
  }
}
const raw = path.map(({x,z},i)=>{
  const t=curve.getTangentAt(i/rows);
  return Math.max(...[-6,-4,-2,0,2,4,6].map(d=>height(x-t.z*d,z+t.x*d)));
});
// Fill hollows and round crests without burying the deck.
let y=raw.slice();
for(let n=0;n<25;n++) y=y.map((v,i)=>Math.max(raw[i],(y[i-1]??v)*.25+v*.5+(y[i+1]??v)*.25));
const data = path.map(({x,z},i)=>[x,y[i]+.44,z].map(v=>+v.toFixed(2)));
writeFileSync('src/game/downhill/line.json',JSON.stringify(data)+'\n');
console.log('length',2*rows,'drop',data[15][1]-data[rows-25][1]);
for(let i=15;i<rows;i+=25)console.log(i*2-30,...data[i].map(Math.round), 'rise',Math.round(y[i]-y[Math.max(0,i-25)]));
