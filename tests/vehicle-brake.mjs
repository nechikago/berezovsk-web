import {physics} from '../physics.js';
import {city} from '../city.js';
import * as T from '../node_modules/three/build/three.module.js';
import {strict as assert} from 'node:assert';
globalThis.document = {createElement: tag=>({getContext:()=>new Proxy({}, {get:()=>()=>({addColorStop(){}})})})}
const p=physics(), s=p.state;
let count=0;
const material=new T.MeshStandardMaterial();
const solid=(...args)=>{count++;p.solid(...args)}
city(new T.Scene(),solid,{asphalt:material,grass:material,wall:material,paving:material,tree:(x,y,z,h)=>{if(Math.abs(x)<98&&Math.abs(z)<98) solid(x,h*.3,z,.32,h*.6,.32)}},(x,z)=>solid(x,.75,z,1.87,1.5,4.65));
const tick=(sec,...keys)=>{
 const set=new Set(keys);let max=0;
 for(let i=0;i<sec*120;i++){
    p.tick(1/120,set,Math.atan2(3.5,8));max=Math.max(max,s.impact)
 }
 console.log(keys.join('+'),'position',s.player.toArray().map(n=>n.toFixed(2)).join(' '),'car',s.car.toArray().map(n=>n.toFixed(2)).join(' '),'speed',s.speed.toFixed(2),'peak',max.toFixed(2))
 return max;
}
console.log('objects',count)
tick(2.4,'KeyW');assert(p.enter())
assert(tick(2.62,'KeyW')<.15)
tick(2.04,'KeyS');assert(p.exit())
console.log('distance',s.player.distanceTo(new T.Vector3(7.5,0,-49)))
assert(Math.abs(s.car.z+49)<5)
p.reset()
tick(2.4,'KeyW');assert(p.enter()); assert(tick(4.8,'KeyW')<.15)
assert(tick(1,'KeyW')>.9)
console.log('City tests passed')


const idle=new Set(), go=new Set(['KeyW'])
for(const drive of [false,true]){
 for(const warm of [true,false]){
 const start=performance.now();
 for(let j=0;j<20;j++){
    s.driving=drive;p.reset()
    for(let i=0;i<560;i++)p.tick(1/120,drive?go:idle,0)
 }
 if(!warm)console.log(drive?'driving':'on foot', ((performance.now()-start)/(20*560)*120).toFixed(3),'ms per simulated second')
 }
}
const actions=[['KeyW'],['KeyW','KeyA'],['KeyW','KeyD'],['KeyW','KeyA','Space'],['KeyS'],['KeyW','KeyD','Space'],['KeyS','KeyA']].map(a=>new Set(a))
let seed=39,rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),flips=0;
for(let lap=0;lap<20;lap++) {
  p.reset();s.driving=true
  let keys;
  for(let i=0;i<120*15;i++) {
    if(i===0)keys=go;
    if(i>150&&i%60===0)keys=actions[Math.floor(rnd()*actions.length)];
    p.tick(1/120,keys,0);
    assert(Number.isFinite(s.car.y+s.speed+s.player.z+s.steer));
    assert(Math.max(Math.abs(s.car.x), Math.abs(s.car.z))<105.1);
    if(s.quat.x**2+s.quat.z**2>.5){flips++;break}
  }
}
console.log('random laps 20, flips',flips)
