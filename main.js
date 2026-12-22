import * as T from 'three'
import {configureForwardLighting,shadowRegion,orderGround} from './renderBudget'
import {graphics} from './graphics'
import {physics} from './physics'
import {parking} from './parking';import {city} from './city'
import {car} from './car'
import {sound} from './sound'
if(window.berezovskAsset)T.DefaultLoadingManager.setURLModifier(window.berezovskAsset)
const $=id=>document.getElementById(id),keys=new Set(),clamp=T.MathUtils.clamp
configureForwardLighting()
const scene=new T.Scene(),camera=new T.PerspectiveCamera(67,1,.038,360)
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
const canvas=renderer.domElement
document.body.append(canvas)
const sim=physics(),s=sim.state,g=graphics(scene,renderer,sim.solid),vehicle=car(scene),audio=sound()
const spots=[],obstacles=[]
function scenery(x,y,z,w,h,d){
 if(h>1.8&&Math.max(w,d)>1.2)obstacles.push(new T.Box3(new T.Vector3(x-w/2-.23,y-h/2,z-d/2-.23),new T.Vector3(x+w/2+.23,y+h/2+.2,z+d/2+.23)))
 sim.solid(x,y,z,w,h,d)
}
const setLights=city(scene,scenery,g.materials,(x,z,a)=>{spots.push([x,z,a]);sim.solid(x,.74,z,1.87,1.49,4.6)})
scene.traverse(orderGround(g.materials))
const refreshShadow=shadowRegion(g.sun)
vehicle.finish();g.finish();parking(scene,spots)
let renderScale=1,avgFrame=.016,lastAdapt=0;
let evening=false,head=false,paused=true,third=false,quest=0,yaw=.413,pitch=-.083,bob=0,acc=0,last=0,frames=0,stamp=0,started=false
function time(e){evening=e;head=e;setLights(e);g.time(e,vehicle);$('period').textContent=e?'Вечер':'День'}
function resize(){
 const q=$('quality').selectedIndex
 renderScale=Math.min(devicePixelRatio,1.25)*[.62,.88,1,1.18][q];renderer.setPixelRatio(renderScale);renderer.setSize(innerWidth,innerHeight)
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
 const shadow=g.sun.shadow,size=[1024,2048,3072,4096][q]
 if(shadow.mapSize.x!==size){
  shadow.needsUpdate=true;shadow.mapSize.set(size,size);shadow.map?.dispose();shadow.map=null
 }
}
time(false);resize();window.onresize=resize;$('quality').onchange=resize
$('time').onclick=()=>time(!evening)
$('settings').onclick=()=>{$('options').hidden=!$('options').hidden;$('settings').lastChild.textContent=$('options').hidden?'＋':'−'}
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
function pause(){
 paused=true;keys.clear();$('menu').hidden=false;$('hud').hidden=true;$('play').innerHTML='Продолжить';$('district').textContent='ПАУЗА　 /　 УЛИЦА МИРА'
 if(document.pointerLockElement)document.exitPointerLock()
}
function lock(){canvas.requestPointerLock?.()?.catch(()=>{})}
$('play').onclick=()=>{lock();audio.start();paused=false;started=true;$('menu').hidden=true;$('hud').hidden=false}
canvas.onclick=lock
document.onpointerlockchange=()=>{if(!document.pointerLockElement&&started)pause()}
window.onblur=()=>{if(!paused)pause()}
document.onmousemove=e=>{
 if(paused||(!document.pointerLockElement&&!e.buttons))return
 const m=.00004*Number($('sens').value)
 yaw-=e.movementX*m;pitch=clamp(pitch-e.movementY*m,-1.43,1.43)
 if(s.driving&&!third)yaw=clamp(yaw,-1.69,1.69)
}
const mail=new T.Vector3(7.5,1.9,-49),flatDist=(p,t)=>Math.hypot(p.x-t.x,p.z-t.z)
window.onkeyup=e=>keys.delete(e.code)
window.onkeydown=e=>{
 if(paused||e.repeat)return
 keys.add(e.code)
 if(e.code==='Escape'||e.code==='KeyP')pause()
 if(e.code==='KeyT')time(!evening)
 if(e.code==='KeyR'){sim.reset();g.sun.shadow.needsUpdate=true;yaw=s.driving?0:.413;pitch=-.083}
 if(e.code==='KeyH')$('hud').hidden=!$('hud').hidden; if(e.code==='KeyL')head=!head
 if(e.code==='KeyC'&&s.driving){third=!third;lastHeading=euler.setFromQuaternion(s.quat,'YXZ').y;yaw=0;pitch=-.07}
 if(e.code==='KeyE'){
  if(!s.driving&&quest===1&&flatDist(mail,s.player)<2.7){quest=2;return}
  if(s.driving){
   if(sim.exit()){audio.door();yaw=new T.Euler().setFromQuaternion(s.quat,'YXZ').y;pitch=-.09}
  }else if(sim.enter()){audio.door();third=false;yaw=0;pitch=-.07;quest=Math.max(1,quest)}
 }
}
const rear=new T.PerspectiveCamera(18,4.25,.25,118),target=new T.WebGLRenderTarget(408,96)
target.texture.repeat.x=-1;target.texture.offset.x=1
let mirrorTime=-1,mirrorMode=null,previousSpeed=0,lean=0,roll=0,lastHeading=0
const ray=new T.Ray(),hit=new T.Vector3(),aim=new T.Vector3()
function rearview(t,q){
 if(!vehicle.mirror)return
 const active=s.driving&&!third&&q>0
 vehicle.mirror.visible=active
 if(!active)return
 const quiet=Math.abs(s.speed)<.04&&mirrorMode===evening
 if(mirrorMode===evening&&t-mirrorTime<(quiet?1800:[0,142,90,60][q]))return
 mirrorMode=evening
 mirrorTime=t
 rear.position.set(0,1.24,2.38).applyQuaternion(s.quat).add(s.car)
 rear.quaternion.copy(s.quat).multiply(rot.setFromEuler(euler.set(-.03,Math.PI,0,'YXZ')))
 if(vehicle.mirror.material.map!==target.texture){
  vehicle.mirror.material=new T.MeshBasicMaterial({map:target.texture,side:T.DoubleSide,toneMapped:true})
 }
 renderer.setRenderTarget(target);renderer.render(scene,rear);renderer.setRenderTarget(null)
}
const v=new T.Vector3(),rot=new T.Quaternion(),euler=new T.Euler()
const values={}
function markup(id,html){if(values[id]!==html){$(id).innerHTML=html;values[id]=html}}
function view(dt){
 const drive=s.driving,inside=drive&&!third
 vehicle.update(s,head,inside,s.braking)
 const alpha=1-Math.exp(-dt*7)
 lean+=(clamp((s.speed-previousSpeed)/dt,-12,12)*.0026-lean)*alpha
 roll+=(clamp(s.steer*s.speed*s.speed*.0014,-.038,.038)-roll)*alpha
 previousSpeed=s.speed
 const fov=inside?68:drive?62+Math.min(8,Math.abs(s.speed)*.27):started?67:54
 if(Math.abs(camera.fov-fov)>.02){camera.fov+=(fov-camera.fov)*alpha;camera.updateProjectionMatrix()}
 const p=drive?s.car:s.player
 g.track(p)
 if(!started){
  camera.position.set(.66,1.12,7.7);camera.lookAt(2.42,1.08,.14)
 }else if(!drive){
  if(s.grounded)bob+=s.walkSpeed*dt*3.1
  camera.position.copy(s.player);camera.position.y+=s.eye+.019*Math.sin(bob*2)*Math.min(1,s.walkSpeed)
  camera.rotation.set(pitch,yaw,.004*Math.cos(bob)*Math.min(1,s.walkSpeed),'YXZ')
 }else if(inside){
  camera.position.copy(vehicle.seat);camera.position.z+=lean*1.6;camera.position.x+=roll;camera.position.applyQuaternion(s.quat).add(s.car)
  camera.quaternion.copy(s.quat).multiply(rot.setFromEuler(euler.set(pitch+lean*.55,yaw,roll*.44,'YXZ')))
 }else{
  const heading=euler.setFromQuaternion(s.quat,'YXZ').y
  const diff=heading-lastHeading
  lastHeading+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-dt*10))
  const a=lastHeading+yaw
  camera.position.set(0,0,6.6).applyEuler(euler.set(clamp(pitch-.24,-1.2,-.04),a,0,'YXZ')).add(s.car)
  camera.position.y+=1.03;aim.copy(s.car);aim.y+=.92
  ray.origin.copy(aim);ray.direction.subVectors(camera.position,aim).normalize()
  let length=camera.position.distanceTo(aim)
  for(const box of obstacles)if(ray.intersectBox(box,hit))length=Math.min(length,hit.distanceTo(aim)-.09)
  camera.position.copy(aim).addScaledVector(ray.direction,Math.max(.5,length));camera.lookAt(aim)
 }
 audio.update(s,dt,inside,paused?0:$('volume').value/100,euler.setFromQuaternion(camera.quaternion,'YXZ').y)
 if(paused)return
 const d=flatDist(p,mail),near=sim.canEnter(),pin=$('pin')
 $('meter').hidden=!drive;$('dot').hidden=drive
 if(drive)markup('meter','<strong>'+Math.round(Math.abs(s.speed)*3.6)+'</strong> км/ч <em>'+(s.gear<0?'R':s.gear)+'</em>')
 markup('task','<small>ПИСЬМО　 /　 '+['01','02','✓'][quest]+'</small><br>'+['Сядьте в синее купе','Отнесите письмо в синий ящик · '+Math.round(d)+' м','Письмо отправлено'][quest])
 markup('tips',drive?'<kbd>C</kbd>Камера　<kbd>L</kbd>Фары<br><kbd>Space</kbd>Ручник<br><kbd>E</kbd>Выйти после остановки':quest===1&&d<2.7?'<kbd>E</kbd>Отправить письмо':near?'<kbd>E</kbd>Сесть в машину':'<kbd>WASD</kbd>Идти<br><kbd>Shift</kbd>Бежать')
 camera.updateMatrixWorld()
 if(quest===0)v.copy(s.car).y+=1.65;else v.copy(mail)
 const dist=flatDist(v,p)
 v.project(camera);pin.hidden=quest===2||dist<3||v.z>1
 const tx=Math.round(clamp(50+v.x*50,5,95)*innerWidth)/100
 const ty=Math.round(clamp(50-v.y*50,12,94)*innerHeight)/100
 if(values.tx!==tx||values.ty!==ty){
  pin.style.transform='translate3d('+tx+'px,'+ty+'px,0) translate(-50%,-100%)'
  values.tx=tx;values.ty=ty
 }
 const label=(quest?'✉　':'◆　')+Math.round(dist)+' м'
 if(pin.textContent!==label)pin.textContent=label
}
// Compile the mirror pass once, while the initial menu is visible.
let warmed=false
async function prepareMirror(){
 if(warmed||$('quality').selectedIndex===0)return
 warmed=true
 renderer.setRenderTarget(target)
 const ready=renderer.compileAsync(scene,rear)
 renderer.setRenderTarget(null)
 await ready
}
let lastMenu=-100
function loop(t){
 const dt=clamp((t-last)/1000,.0001,.1);last=t
 if(!paused){acc+=dt;while(acc>=1/120){sim.tick(1/120,keys,yaw);acc-=1/120}}
 if(paused&&t-lastMenu<66){requestAnimationFrame(loop);return}
 lastMenu=t
 view(dt)
 const q=$('quality').selectedIndex
 if(!paused&&dt<.095){
  avgFrame+=(dt-avgFrame)*.045
  if(q<2&&t-lastAdapt>2800){
   const ratio=renderer.getPixelRatio()
   const next=clamp(ratio+(avgFrame>.026?-.075:avgFrame<.017?.04:0),renderScale*.78,renderScale)
   if(Math.abs(ratio-next)>.015)renderer.setPixelRatio(next)
   lastAdapt=t
  }
 }
 setLights.update(camera,q);g.update(camera,t,q)
 refreshShadow(s,t,q);rearview(t,q);renderer.render(scene,camera)
 if(t>3500)frames++
 if(paused||t<3500){frames=0;stamp=t}else if(t-stamp>=1000){$('fps').hidden=!$('counter').checked||(!paused&&$('hud').hidden);$('fps').textContent=Math.round(frames*1000/(t-stamp))+' FPS';frames=0;stamp=t}
 requestAnimationFrame(loop)
}
for(let i=0;i<60;i++)sim.tick(1/120,keys,yaw)
// Delay the first render until the final city and vehicle materials exist.
let loading=true
T.DefaultLoadingManager.onProgress=(_,done,count)=>{if(loading&&!started&&$('play').disabled)$('play').textContent='Загрузка квартала · '+Math.floor(100*done/count)+'%'}
T.DefaultLoadingManager.onLoad=async()=>{
 if(!loading)return
 loading=false
 $('play').textContent='Подготовка освещения…'
 await new Promise(resolve=>requestAnimationFrame(resolve))
 view(.016)
 renderer.render(scene,camera)
 try{await Promise.all([prepareMirror(),g.warmSky()])}
 catch(e){console.warn('Предварительная загрузка',e)}
 $('play').textContent='Начать игру';$('play').disabled=false
 last=performance.now();requestAnimationFrame(loop)
}
if(import.meta.env.DEV)window.qa={s,sim,renderer,scene,camera,keys,vehicle}

