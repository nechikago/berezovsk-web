import {physics} from '../physics.js';
import {strict as assert} from 'node:assert';
const p=physics(), s=p.state, dt=1/120;
const keys = (...codes)=>new Set(codes);
const go=keys('KeyW'),brake=keys('KeyS');
s.driving=true;let elapsed=0;
while(s.speed<100/3.6 && elapsed<6){p.tick(dt,go,0);elapsed+=dt}
assert(elapsed<3.8&&elapsed>3.1)
assert(s.gear===2)
assert(s.quat.x>.005)
console.log('0-100',elapsed.toFixed(3),'s',s.gear,s.rpm)
let zStart=s.car.z;elapsed=0
while(s.speed>.15 && elapsed<4){p.tick(dt,brake,0);elapsed+=dt}
const distance=zStart-s.car.z;
console.log('100-0',elapsed.toFixed(3),'s',distance.toFixed(2),'m')
assert(distance>28 && distance<39)
for(const name of ['KeyA','KeyD']){
 const turn=keys('KeyW',name)
 p.reset()
 for(let i=0;i<120;i++)p.tick(dt,go,0)
 let maxRoll=0,totalSlip=0;
 for(let i=0;i<180;i++) {
   p.tick(dt,turn,0);maxRoll=Math.max(maxRoll,Math.abs(s.quat.z));totalSlip+=s.skid
 }
 console.log(name,s.car.toArray(),maxRoll,totalSlip/180)
 assert(maxRoll>.012 && maxRoll<.08)
 assert((s.car.x-4)*(name==='KeyA'?-1:1)>5)
}
p.reset();
for(let i=0;i<6;i++)p.solid(4,.4,-20-i*10,10,.8,.1);
let maxImpact=0;
for(let i=0;i<450;i++){p.tick(dt,go,0);maxImpact=Math.max(maxImpact,s.impact)}
assert(s.car.z > -20 && maxImpact>.75)
console.log('Thin barrier',s.car.toArray(),maxImpact)
