import { Vector3, Quaternion } from 'three';
import { World, NaiveBroadphase, ObjectCollisionMatrix, Body, Vec3, Box, Plane, RaycastVehicle } from 'cannon-es';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const approach = (a, b, delta) => a + clamp(b - a, -delta, delta);
const radius = 0.305;

// Only the chassis can move. Avoid testing pairs of stationary buildings.
class StreetBroadphase extends NaiveBroadphase {
  collisionPairs(world, pairs1, pairs2) {
    for (const a of world.bodies) {
      if (a.type !== Body.DYNAMIC) continue;
      for (const b of world.bodies) {
        if (b === a || (b.type === Body.DYNAMIC && b.id < a.id)) continue;
        if (this.needBroadphaseCollision(a,b)) this.intersectionTest(a,b,pairs1,pairs2);
      }
    }
  }
}

export function physics() {
  const player = new Vector3(), velocity = new Vector3(), car = new Vector3();
  const quat = new Quaternion(), front = new Vector3(), right = new Vector3();
  const wheels = Array.from({length: 4}, () => ({position: new Vector3(), quaternion: new Quaternion()}));
  const state = {
    player, car, quat, wheels, driving: false, eye: 1.64, grounded: true, walkSpeed: 0,
    steer: 0, speed: 0, rpm: 900, gear: 1, impact: 0, skid: 0
  };
  const world = new World({ gravity: new Vec3(0, -9.81, 0) });
  world.broadphase = new StreetBroadphase();
  world.broadphase.useBoundingBoxes = true;
  world.collisionMatrix = new ObjectCollisionMatrix();
  world.collisionMatrixPrevious = new ObjectCollisionMatrix();
  world.defaultContactMaterial.friction = 0.26;
  const plane = new Body({ shape: new Plane() });
  plane.quaternion.setFromAxisAngle(new Vec3(1, 0, 0), -Math.PI / 2);
  plane.updateAABB();
  world.addBody(plane);

  // A sector includes the entire car even when its centre lies on the edge.
  // Load a new set of collision shapes only when the centre changes sector.
  const sectors = new Map(), empty = [];
  const sector = (x,z) => sectors.get(Math.floor(x/10)*1024+Math.floor(z/10)) || empty;
  let activeSector = empty, parkedTime = 0;
  function loadSector(x,z) {
    const next = sector(x,z);
    if (activeSector === next) return;
    for (const b of activeSector) if (!next.includes(b)) world.removeBody(b.collider);
    for (const b of next) if (!b.collider.world) world.addBody(b.collider);
    activeSector = next;
  }
  function solid(x, y, z, w, h, d) {
    const collider = new Body({
      shape: new Box(new Vec3(w/2, h/2, d/2)), position: new Vec3(x, y, z)
    });
    const b = {x0:x-w/2, x1:x+w/2, z0:z-d/2, z1:z+d/2, bottom:y-h/2, top:y+h/2, collider};
    for (let i=Math.floor((b.x0-4)/10); i<=Math.floor((b.x1+4)/10); i++)
      for (let j=Math.floor((b.z0-4)/10); j<=Math.floor((b.z1+4)/10); j++) {
        const key = i*1024+j;
        if (!sectors.has(key)) sectors.set(key,[]);
        const cell = sectors.get(key);
        cell.push(b);
        if (cell === activeSector) world.addBody(collider);
      }
    parkedTime = 0;
    if (b.top > player.y && b.top <= .29 && overlaps(b,player.x,player.z)) player.y = b.top;
  }
  for (const sign of [-1, 1]) {
    solid(sign * 106, 5, 0, 2, 12, 215);
    solid(0, 5, sign * 106, 215, 12, 2);
  }

  // Vertical cylinder against the town's boxes and the car's oriented footprint.
  function overlaps(b, x, z) {
    return (x - clamp(x,b.x0,b.x1))**2 + (z - clamp(z,b.z0,b.z1))**2 < radius**2;
  }
  const footprint = {x0:-.935, x1:.935, z0:-2.325, z1:2.325};
  function hitsCar(x, z) {
    const dx = x - car.x, dz = z - car.z;
    return overlaps(footprint, dx * right.x + dz * right.z, dx * right.z - dz * right.x);
  }
  function fits(x, y, z, height) {
    for (const b of sector(x,z)) {
      if (y + height > b.bottom && y < b.top && overlaps(b, x, z)) return false;
    }
    return y >= car.y + 1.48 || y + height <= car.y || !hitsCar(x,z);
  }
  let jumpHeld, grace, jumpBuffer, stance, stepOffset;
  function walk(dt, keys, yaw) {
    const walls = sector(player.x,player.z);
    const duck = keys.has('ControlLeft') || keys.has('ControlRight');
    const eye = approach(stance, duck ? 1.01 : 1.64, 3.8 * dt);
    if (eye <= stance || fits(player.x,player.y,player.z,eye+.14)) stance = eye;
    const height = stance + .14;
    const strafe = +keys.has('KeyD') - keys.has('KeyA');
    const forward = +keys.has('KeyW') - keys.has('KeyS');
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = (stance < 1.6 ? 1.55 : run ? 5.85 : 3.05) / Math.max(1, Math.hypot(strafe,forward));
    const accel = dt * (state.grounded ? (strafe || forward ? 17 : 23) : 2.45);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const dx = speed*(c*strafe-s*forward) - velocity.x;
    const dz = speed*(-s*strafe-c*forward) - velocity.z;
    const change = accel / Math.max(accel,Math.hypot(dx,dz));
    velocity.x += dx*change;
    velocity.z += dz*change;
    const jump = keys.has('Space');
    jumpBuffer = jump && !jumpHeld ? .11 : jumpBuffer - dt;
    jumpHeld = jump;
    grace = state.grounded ? .085 : grace - dt;
    if (grace > 0 && jumpBuffer > 0) {
      velocity.y = stance < 1.6 ? 2.95 : 4.65;
      state.grounded = false;
      grace = jumpBuffer = 0;
    }

    for (const axis of ['x','z']) {
      const start = player[axis];
      player[axis] += velocity[axis] * dt;
      if (!fits(player.x,player.y,player.z,height)) {
        let step = player.y;
        if (state.grounded) {
          for (const b of walls) {
            if (b.top > step && b.top <= player.y+.29 && overlaps(b,player.x,player.z)) step = b.top;
          }
        }
        if (step > player.y && fits(player.x,step,player.z,height)) {
          stepOffset += player.y-step;
          player.y = step;
        }
        else {
          player[axis] = start;
          velocity[axis] = 0;
        }
      }
    }
    let floor = 0, ceiling = Infinity;
    for (const b of walls) {
      if (!overlaps(b,player.x,player.z)) continue;
      if (b.top <= player.y) floor = Math.max(floor,b.top);
      if (b.bottom >= player.y + height) ceiling = Math.min(ceiling,b.bottom);
    }
    if (hitsCar(player.x,player.z)) floor = Math.max(floor,car.y + 1.48);
    velocity.y -= 12 * dt;
    player.y += velocity.y * dt;
    if (player.y + height > ceiling) {
      player.y = ceiling - height;
      velocity.y = 0;
    }
    state.grounded = player.y <= floor;
    if (state.grounded) {
      if (velocity.y < -2.2) stepOffset -= Math.min(.09,-velocity.y*.013);
      player.y = floor;
      velocity.y = 0;
    }
    stepOffset *= Math.exp(-17*dt);
    state.eye = stance + stepOffset;
    state.walkSpeed = Math.hypot(velocity.x, velocity.z);
  }

  // Rearward centre of mass gives a static 43/57 axle load split.
  const body = new Body({ mass: 1480, angularDamping: .2, linearDamping: .003 });
  body.addShape(new Box(new Vec3(.915,.29,2.31)), new Vec3(0,.05,-.2));
  body.addShape(new Box(new Vec3(.755,.28,1.27)), new Vec3(0,.60,-.07));
  body.addEventListener('collide', ({contact}) => {
    const intensity = (Math.abs(contact.getImpactVelocityAlongNormal()) - 1) / 12;
    state.impact = Math.max(state.impact, Math.min(1, intensity));
  });
  const normal = new Vec3(), axle = new Vec3(), heading = new Vec3(), patchSpeed = new Vec3();
  class Coupe extends RaycastVehicle {
    updateSuspension(dt) {
      super.updateSuspension(dt);
      for (let i=0; i<4; i+=2) {
        const left = this.wheelInfos[i], right = this.wheelInfos[i+1];
        if (!left.isInContact || !right.isInContact) continue;
        const bar = (right.suspensionLength-left.suspensionLength)*(i===0?10500:7900);
        const transfer = clamp(bar,-left.suspensionForce,right.suspensionForce);
        left.suspensionForce += transfer;
        right.suspensionForce -= transfer;
      }
    }

    // Resolve each contact in the wheel's road plane. All four forces are
    // computed before any impulse is applied so left/right order cannot bias yaw.
    updateFriction(dt) {
      for (let i=0; i<4; i++) {
        const w = this.wheelInfos[i], hit = w.raycastResult;
        const load = Math.min(w.maxSuspensionForce,w.suspensionForce);
        w.skidInfo = 1;
        w.tyreImpulse.setZero();
        if (!w.isInContact || load<1) continue;
        normal.copy(hit.hitNormalWorld);
        axle.set(Math.cos(w.steering),0,-Math.sin(w.steering));
        body.vectorToWorldFrame(axle,axle);
        normal.cross(axle,heading);
        heading.normalize();
        heading.cross(normal,axle);
        body.getVelocityAtWorldPoint(hit.hitPointWorld,patchSpeed);
        const vx = heading.dot(patchSpeed), vy = axle.dot(patchSpeed);
        const rear = i>=2;
        const angle = Math.atan2(vy,Math.max(3.2,Math.abs(vx)));
        const mu = (rear?1.26:1.21) * clamp(1.075-load*.000018,.83,1.06);
        const limit = load*mu;
        // Slip angle builds side force smoothly, then grip falls off in a slide.
        const slide = clamp((Math.abs(angle)-.14)*2.25,0,1);
        let fy = -limit*Math.tanh(angle*(rear?13:10.5))*(1-.18*slide);
        const braking = clamp(vx*body.mass*.21/dt,-w.brake,w.brake);
        let fx = w.engineForce-braking;
        if (w.locked) {
          const scale = Math.min(limit*.72/Math.max(.05,Math.hypot(vx,vy)),body.mass*.20/dt);
          fx = -vx*scale;
          fy = -vy*scale;
          w.skidInfo = 1-clamp(Math.hypot(vx,vy)/5,0,1);
        } else {
          // Leave lateral authority for braking and traction control. Respect
          // the friction circle even if the driver brakes at full steering lock.
          const reserve = Math.sqrt(Math.max(0,limit*limit-fy*fy*(w.engineForce ? .94 : .75)));
          fx = clamp(fx,-reserve,reserve);
          const lateral = Math.sqrt(Math.max(0,limit*limit-fx*fx));
          fy = clamp(fy,-lateral,lateral);
          w.skidInfo = 1-clamp((Math.abs(angle)-.105)*3.2,0,1)*clamp(Math.abs(vy)/2,0,1);
        }
        hit.hitPointWorld.vsub(body.position,w.arm);
        heading.scale(fx*dt,w.tyreImpulse);
        w.tyreImpulse.addScaledVector(fy*dt,axle,w.tyreImpulse);
      }
      for (const w of this.wheelInfos) if (w.isInContact) body.applyImpulse(w.tyreImpulse,w.arm);
    }
  }
  const vehicle = new Coupe({
    chassisBody:body, indexRightAxis:0, indexUpAxis:1, indexForwardAxis:2
  });
  for (const z of [-1.4,1.4]) for (const x of [-.8,.8]) {
    vehicle.addWheel({
      chassisConnectionPointLocal: new Vec3(x,.14,z-.2),
      directionLocal: new Vec3(0,-1,0), axleLocal: new Vec3(-1,0,0),
      radius: .34, suspensionRestLength: .36, suspensionStiffness: (z<0?3:4)*9.81/(14*.06),
      dampingCompression: z<0?3.15:3.85, dampingRelaxation: z<0?4.5:5.1,
      maxSuspensionTravel: .20, maxSuspensionForce: 22000
    });
  }
  vehicle.addToWorld(world);
  const info = vehicle.wheelInfos;
  for (const w of info) { w.tyreImpulse=new Vec3(); w.arm=new Vec3(); }
  const gearbox = [0,3.08,2.19,1.63,1.29,1.03,.84,.69];
  const finalDrive = 4.78;
  let shiftTime, throttle, directionDelay;
  function drive(dt,keys) {
    const v = state.speed, abs = Math.abs(v);
    const active = state.driving;
    const gas = active && keys.has('KeyW'), reverse = active && keys.has('KeyS');
    const hold = active && keys.has('Space');
    const request = +gas - reverse;
    // Holding the opposite pedal first brakes, then selects the other direction.
    if (!request || request * v > .45) directionDelay = 0;
    else if (request * v < -.45) directionDelay = .45;
    else directionDelay = Math.max(0,directionDelay-dt);
    const stop = !active || (gas && reverse) || directionDelay > 0;
    const dir = stop ? 0 : request;
    state.braking = active && (stop || hold);
    throttle = approach(throttle, Math.abs(dir), dt * (dir ? 6 : 14));
    const input = active ? +keys.has('KeyA') - keys.has('KeyD') : 0;
    const max = .57 / (1 + .0105*v*v);
    const rate = (input ? 1.7 : 2.65)/(1+.0028*v*v);
    state.steer = approach(state.steer, input * max, dt*rate);
    // Ackermann geometry for a 2.8 m wheelbase and 1.6 m track.
    const tangent = Math.tan(state.steer);
    vehicle.setSteeringValue(Math.atan(tangent/(1-.8/2.8*tangent)),0);
    vehicle.setSteeringValue(Math.atan(tangent/(1+.8/2.8*tangent)),1);

    shiftTime -= dt;
    if (dir < 0) state.gear = -1;
    if (dir > 0 && state.gear < 0) state.gear = 1;
    if (state.gear > 0 && abs < 3) state.gear = 1;
    const axleRpm = abs * (30 / (Math.PI * .34)) * finalDrive;
    const gear = state.gear;
    if (gear > 0 && shiftTime <= 0) {
      if (gear < 7 && axleRpm * gearbox[gear] > 8580) state.gear++;
      if (gear > 1 && axleRpm * gearbox[gear] < 3850) state.gear--;
      if (state.gear !== gear) shiftTime = .14;
    }
    const ratio = state.gear < 0 ? 3.15 : gearbox[state.gear];
    state.rpm = approach(state.rpm, Math.max(900 + throttle*1900, Math.min(9000,axleRpm*ratio)), dt*17400);
    const torque = 535 - 125 * ((state.rpm-5900)/4250)**2;
    const limiter = dir < 0 ? clamp((10-abs)*.55,0,.29) : clamp((9000-state.rpm)/300,0,1);
    const force = dir * throttle * torque * ratio * finalDrive * .88/.34 * limiter * (shiftTime > .065 ? .22 : 1);
    const drag = .39*v*v + 182 + (dir ? 0 : 285 + state.rpm*.07);
    for (let i=0; i<4; i++) {
      const rear = i >= 2, locked = rear && hold;
      vehicle.applyEngineForce(rear && !locked ? force*.5 : 0, i);
      const brake = stop ? (rear ? 3790 : 6310) : drag * .25;
      info[i].locked = locked;
      vehicle.setBrake(brake, i);
    }
  }

  const wheelVelocity = new Vec3();
  function sync(dt) {
    const q = body.quaternion;
    quat.set(q.x,q.y,q.z,q.w);
    front.set(0,0,-1).applyQuaternion(quat);
    right.set(1,0,0).applyQuaternion(quat);
    car.set(0,-.5,-.2).applyQuaternion(quat).add(body.position);
    state.speed = front.dot(body.velocity);
    let slip = 0;
    for (let i=0; i<4; i++) {
      const w = info[i], out = wheels[i];
      out.contact = w.isInContact;
      if (w.isInContact) {
        body.getVelocityAtWorldPoint(w.chassisConnectionPointWorld,wheelVelocity);
        const fwd = front.dot(wheelVelocity), lateral = right.dot(wheelVelocity);
        const locked = w.locked;
        out.spin = (out.spin || 0) + (locked ? 0 : fwd*Math.cos(w.steering)-lateral*Math.sin(w.steering))*dt/.34;
        slip = Math.max(slip, locked ? Math.abs(fwd)/5 : 1-w.skidInfo);
      }
      w.rotation = out.spin || 0;
      vehicle.updateWheelTransform(i);
      const t = w.worldTransform;
      out.position.copy(t.position);
      out.quaternion.set(t.quaternion.x,t.quaternion.y,t.quaternion.z,t.quaternion.w);
    }
    state.skid = approach(state.skid,clamp(slip,0,1),dt*8);
  }
  function reset() {
    body.position.set(4,.5,2.2);
    body.quaternion.set(0,0,0,1);
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.aabbNeedsUpdate = true;
    body.updateInertiaWorld(true);
    world.broadphase.dirty = true;
    for (let i=0; i<4; i++) {
      const w = info[i];
      w.suspensionLength = .30;
      w.rotation = w.deltaRotation = w.steering = wheels[i].spin = 0;
      w.isInContact = false;
    }
    Object.assign(state,{steer:0,gear:1,rpm:900,impact:0,skid:0,eye:1.64,grounded:true,walkSpeed:0,braking:false});
    player.set(7.5,0,10);
    for (const b of sector(player.x,player.z)) if (b.top > player.y && b.top <= .29 && overlaps(b,player.x,player.z)) player.y = b.top;
    velocity.setScalar(0);
    jumpHeld = false;
    stance = state.eye;
    stepOffset = parkedTime = 0;
    directionDelay = shiftTime = throttle = jumpBuffer = grace = 0;
    sync(0);
  }
  function canEnter() {
    return !state.driving && player.distanceTo(car) < 3.6 && body.velocity.length() < 1.5;
  }
  function enter() {
    if (!canEnter()) return false;
    state.driving = true;
    state.walkSpeed = 0;
    velocity.setScalar(0);
    return true;
  }
  function exit() {
    if (!state.driving || body.velocity.length() > 1.5) return false;
    for (const side of [-1,1]) for (const offset of [.3,-.7,1.7]) {
      const x = car.x + right.x*side*1.65 + front.x*offset;
      const z = car.z + right.z*side*1.65 + front.z*offset;
      let y = 0;
      for (const b of sector(x,z)) if (b.top < car.y+.42 && overlaps(b,x,z)) y = Math.max(y,b.top);
      if (!fits(x,y,z,1.78)) continue;
      player.set(x,y,z);
      state.driving = false;
      state.eye = stance = 1.64;
      stepOffset = 0;
      state.grounded = true;
      jumpHeld = true;
      jumpBuffer = 0;
      return true;
    }
    return false;
  }
  function tick(dt,keys,yaw) {
    state.impact = Math.max(0,state.impact-dt*3);
    if (state.driving || parkedTime < .45) {
      loadSector(body.position.x,body.position.z);
      drive(dt,keys);
      world.step(dt);
      sync(dt);
      if (!state.driving && body.velocity.lengthSquared()<1e-6 && body.angularVelocity.lengthSquared()<1e-6) parkedTime+=dt;
      else parkedTime=0;
    }
    if (!state.driving) walk(dt,keys,yaw);
  }
  reset();
  return {state,solid,tick,canEnter,enter,exit,reset};
}
