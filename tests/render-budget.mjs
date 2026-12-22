import assert from 'node:assert/strict'
import * as T from 'three'
import {configureForwardLighting,shadowRegion} from '../renderBudget.js'

configureForwardLighting()
const code=T.ShaderChunk.lights_fragment_begin
assert.match(code,/pointLight\.distance \* pointLight\.distance/)
assert.match(code,/spotLight\.distance \* spotLight\.distance/)
configureForwardLighting()
assert.equal(code,T.ShaderChunk.lights_fragment_begin)

const light=new T.DirectionalLight()
const shadow=light.shadow
Object.assign(shadow.camera,{left:-47,right:47,top:47,bottom:-47,near:1,far:190})
shadow.camera.updateProjectionMatrix()
light.position.set(32,17,48)
light.updateMatrixWorld()
shadow.updateMatrices(light)
for(const size of [1024,2048,3072,4096]){
 shadow.map=new T.WebGLRenderTarget(size,size)
 const state={car:new T.Vector3(4,0,2),speed:15,impact:0}
 const refresh=shadowRegion(light)
 shadow.needsUpdate=true
 refresh(state,0,1)
 assert.equal(shadow.map.scissorTest,false)
 for(let i=1;i<=12;i++){
  const start=state.car.clone()
  state.car.x+=Math.sin(i)*1.5
  state.car.z-=1.5
  shadow.needsUpdate=false
  refresh(state,100*i,1)
  assert.ok(shadow.map.scissorTest&&shadow.needsUpdate)
  const {x,y,z:w,w:h}=shadow.map.scissor
  assert.ok(w*h<size*size*.05)
  for(const p of [start,state.car])for(const dx of [-1.12,1.12])for(const dy of [-.1,1.5])for(const dz of [-2.4,2.4]){
    const a=p.clone().add(new T.Vector3(dx,dy,dz)).applyMatrix4(shadow.matrix).multiplyScalar(size)
    assert.ok(a.x>=x&&a.x<=x+w&&a.y>=y&&a.y<=y+h)
  }
 }
 shadow.needsUpdate=true
 refresh(state,1500,1)
 assert.equal(shadow.map.scissorTest,false)
 shadow.map.dispose()
}
console.log('Lighting and shadow coverage passed')

