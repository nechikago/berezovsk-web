import * as T from 'three'

// The direct BRDF in Three r180 runs even for zero radiance. Skip exactly
// those lights which the stock attenuation already sets to zero. A stable
// light count also avoids compiling another set of materials on L and T.
export function configureForwardLighting(){
 const chunks=T.ShaderChunk
 const code=chunks.lights_fragment_begin
 if(code.includes('BEREZOVSK_PUNCTUAL'))return
 let changed=code
 for(const name of ['point','spot']){
  const light=name+'Light'
  const start=changed.indexOf('get'+name[0].toUpperCase()+name.slice(1)+'LightInfo( '+light+',')
  if(start<0)throw new Error('Unsupported lighting chunk, check Three.js version')
  const end=changed.indexOf(';',changed.indexOf('RE_Direct(',start))+1
  const delta='('+light+'.position - geometryPosition)'
  let condition=light+'.color.r > 0.0 && dot('+delta+','+delta+') < '+light+'.distance * '+light+'.distance && dot(geometryNormal,'+delta+') > 0.0'
  if(name==='spot')condition+=' && dot('+delta+',spotLight.direction) > 0.0'
  changed=changed.slice(0,start)+'if ('+condition+') {\n'+changed.slice(start,end).replace('RE_Direct(', 'if (directLight.visible) RE_Direct(')+'\n}\n'+changed.slice(end)
 }
 chunks.lights_fragment_begin='// BEREZOVSK_PUNCTUAL\n'+changed
}

// Between changes of the sun's snapped transform the only moving caster
// is the coupe. Scissor both the depth clear and the shadow draws to the
// union of its old and new projected bounds. Keep the same texel density.
export function shadowRegion(sun){
 const previous=new T.Vector3(),now=new T.Vector3()
 let valid=false
 const stamp=[140,68,33,0]
 let last=0,wasMoving=false
 return function refresh(s,t,q){
  const shadow=sun.shadow,map=shadow.map
  if(map)map.scissorTest=false
  const moving=Math.abs(s.speed)>.01||s.impact>.02
  if(!map||shadow.needsUpdate||!valid){
   previous.copy(s.car);valid=true;last=t;wasMoving=moving
   shadow.needsUpdate=true
   return
  }
  if(!moving&&!wasMoving)return
  if(moving&&t-last<stamp[q])return
  const radius=3.45*map.width/(shadow.camera.right-shadow.camera.left)+3
  const project=p=>p.applyMatrix4(shadow.matrix).multiplyScalar(map.width)
  project(now.copy(s.car));project(previous)
  const left=Math.max(0,Math.floor(Math.min(now.x,previous.x)-radius))
  const bottom=Math.max(0,Math.floor(Math.min(now.y,previous.y)-radius))
  const right=Math.min(map.width,Math.ceil(Math.max(now.x,previous.x)+radius))
  const top=Math.min(map.height,Math.ceil(Math.max(now.y,previous.y)+radius))
  previous.copy(s.car);wasMoving=moving;last=t
  if(right<=left||top<=bottom)return
  map.scissor.set(left,bottom,right-left,top-bottom)
  map.scissorTest=true;shadow.needsUpdate=true
 }
}

// Avoid shading the full ground under the buildings, road and cockpit.
// Opaque ground layers are depth-tested after opaque geometry and before glass.
export function orderGround(materials){
 const order=new Map([[materials.grass,13],[materials.asphalt,12],[materials.paving,11]])
 return mesh=>{const layer=order.get(mesh.material);if(layer)mesh.renderOrder=layer}
}
