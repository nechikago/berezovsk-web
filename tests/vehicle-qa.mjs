import {physics} from '../physics.js';
import {strict as assert} from 'node:assert';
const p=physics(), s=p.state;
function tick(seconds,keys=[],yaw=0){
  let peak=0,skid=0,jump=0;
  const set=new Set(keys);
  for(let i=0;i<Math.round(120*seconds);i++){
    p.tick(1/120,set,yaw);
    peak=Math.max(peak,s.impact);skid=Math.max(skid,s.skid);jump=Math.max(jump,s.player.y)
    assert.ok(Number.isFinite(s.speed+s.car.y+s.player.x))
    assert.ok(Math.max(Math.abs(s.car.x),Math.abs(s.car.z))<105.1)
  }
  return {peak,skid,jump}
}
p.solid(8,-.056,-26.5,4,.2,92); p.solid(6,.055,-26.5,.16,.135,92);
p.reset(); assert(s.player.y>.043 && s.player.y<.045);assert(!p.enter())
tick(3);assert(Math.abs(s.speed)<.001);assert(Math.abs(s.car.z-2)<.001)
tick(.4,['ControlLeft']);assert(s.eye < 1.1);tick(.4);assert(s.eye>1.6)
assert(tick(.95,['Space']).jump>.8);assert(s.grounded)
tick(2.4,['KeyW'],Math.atan2(3.5,8));console.log('near',s.player.toArray())
assert(p.enter()); assert(!p.enter()); tick(2,['KeyW']); assert(s.speed>10 && s.car.z<0); assert(!p.exit())
assert(tick(1,['KeyW','KeyA','Space']).skid>.65);assert(s.car.x<3)
tick(3,['KeyW','KeyS']);assert(Math.abs(s.speed)<.1);assert(p.exit());assert(!s.driving);assert(!p.exit())
p.reset();s.driving=true;assert(tick(7,['KeyW']).peak>.9);assert(s.car.z < -98)
tick(2,['KeyS']);assert(s.gear===-1 && s.speed < -2)
p.reset();tick(1.5,['KeyW','KeyD']);console.log('across curb',s.car.toArray());assert(s.car.x>7 && s.car.y>.03)
p.reset();s.driving=false; p.solid(7.5,1.48,7.5,2,.4,1);tick(1.3,['KeyW']);assert(s.player.z>8.3)
tick(.95,['KeyW','ControlLeft']);tick(.25);console.log('under',s.player.toArray(),s.eye);assert(s.eye<1.2 && s.player.z<8.3)
tick(1,['KeyW']);assert(s.eye>1.6)
p.reset();s.driving=true;p.solid(2.35,1,2,.5,2,6); assert(p.exit() && s.player.x>5)
console.log('All tests passed')

