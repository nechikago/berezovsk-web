import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Use the mesh foot rather than the centre of the canopy to align each trunk with its collision body.
export function avenue(scene,spots,sun){
 const wind={value:0},trees=[]
 new GLTFLoader().load('./birch.glb',({scene:root})=>{
  root.updateMatrixWorld(true)
  const meshes=[]
  root.traverse(o=>{if(o.isMesh)meshes.push(o)})
  for(let i=0;i<meshes.length;i+=2){
   const parts=meshes.slice(i,i+2),base=new T.Box3().setFromObject(parts[0]),bounds=new T.Box3().setFromObject(parts[0].parent)
   const pos=parts[0].geometry.attributes.position,v=new T.Vector3(),foot=new T.Box3()
   for(let j=0;j<pos.count;j++){
    v.fromBufferAttribute(pos,j).applyMatrix4(parts[0].matrixWorld)
    if(v.y-base.min.y<(base.max.y-base.min.y)*.025)foot.expandByPoint(v)
   }
   const center=foot.getCenter(new T.Vector3())
   const height=bounds.max.y-base.min.y
   const pieces=parts.map((o,k)=>{
    const g=o.geometry.clone().applyMatrix4(o.matrixWorld).translate(-center.x,-base.min.y,-center.z)
    const m=new T.MeshLambertMaterial({map:o.material.map,side:k?T.DoubleSide:T.FrontSide,alphaTest:k?.25:0})
    m.map.anisotropy=4;if(k)m.color.setRGB(1.37,1.16,.83)
    if(k){
     m.onBeforeCompile=shader=>{
      shader.uniforms.uWind=wind
      shader.vertexShader='uniform float uWind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
       transformed.x+=.006*position.y*sin(uWind+position.y*1.25+position.x*.37+modelMatrix[3].z); `)
     }
    }
    return [g,m]
   })
   for(const [j,[x,y,z,h]] of spots.entries()){
    if(j%4!==i/2)continue
    const tree=new T.Group()
    tree.position.set(x,y+.012,z);tree.scale.set(1.16*h/height,h/height,1.16*h/height);tree.rotation.y=j*2.39
    for(const [g,m] of pieces){
     const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;tree.add(o)
    }
    trees.push(tree);scene.add(tree)
   }
  }
  sun.shadow.needsUpdate=true
 })
 // Street drainage, scattered leaves and grates.
 let seed=3391
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const c=document.createElement('canvas');c.width=c.height=256
 const ctx=c.getContext('2d')
 ctx.fillStyle='#414345';ctx.fillRect(0,0,256,256)
 for(let i=0;i<22000;i++){
  ctx.fillStyle=rnd()>.5?'#b9b1a838':'#090e1777';ctx.fillRect(rnd()*256,rnd()*256,rnd()*3,rnd()*3)
 }
 for(const r of [38,62,88,107,124]){
  ctx.beginPath();ctx.arc(128,128,r,0,Math.PI*2);ctx.strokeStyle='#14171a';ctx.lineWidth=r===107?9:4;ctx.stroke()
  ctx.beginPath();ctx.arc(128,126,r,0,Math.PI*2);ctx.strokeStyle='#797a77';ctx.lineWidth=2;ctx.stroke()
 }
 ctx.fillStyle='#a5a096';ctx.font='bold 34px Arial';ctx.textAlign='center';ctx.fillText('К',128,141)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
 const lids=new T.InstancedMesh(new T.CircleGeometry(.37,32),new T.MeshStandardMaterial({map,metalness:.43,roughness:.65}),11)
 const dummy=new T.Object3D()
 for(let j=0;j<11;j++){
  dummy.position.set(j%2?-1.35:2.4,.009,j*17-86);dummy.rotation.set(-Math.PI/2,0,j);dummy.updateMatrix();lids.setMatrixAt(j,dummy.matrix)
 }
 lids.receiveShadow=true;scene.add(lids)
 const geo=new T.CircleGeometry(1,4)
 const fallen=new T.InstancedMesh(geo,new T.MeshLambertMaterial({side:T.DoubleSide}),1250)
 for(let j=0;j<fallen.count;j++){
  const [x,y,z]=spots[Math.floor(rnd()*spots.length)],a=6.28*rnd(),r=4.2*rnd()**1.4
  const road=j%3===0,dx=road?Math.sign(x)*(5.84-rnd()**3*1.1):Math.sign(x)*Math.max(6.2,Math.abs(x+r*Math.sin(a)))
  dummy.position.set(dx,road?.015:Math.abs(dx)<9.99?.052:.043,z+r*Math.cos(a)+(road?rnd()*6:0))
  dummy.rotation.set(-1.5+rnd()*.16,0,a);dummy.scale.set(.026+rnd()*.015,.045+rnd()*.04,1);dummy.updateMatrix()
  fallen.setMatrixAt(j,dummy.matrix);fallen.setColorAt(j,new T.Color().setHSL(.06+rnd()*.13,.47+rnd()*.29,.16+rnd()*.33))
 }
 fallen.receiveShadow=true;scene.add(fallen)
 return (camera,t,q)=>{
  wind.value=t*.0015
  for(const tree of trees){
   const d=tree.position.distanceToSquared(camera.position)
   tree.visible=d<(q===0?8100:19600)
   tree.children[1].castShadow=d<2400
  }
 }
}
