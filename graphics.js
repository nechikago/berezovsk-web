import * as T from 'three'
import {avenue} from './street'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
export function graphics(scene,renderer,solid){
 const birches=[];let updateAvenue=()=>{}
 const loader=new T.TextureLoader()
 function surface(name,brightness,strength){
  function tex(type){
   const t=loader.load('./'+name+type+'.webp')
   t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
   if(type==='Diffuse') t.colorSpace=T.SRGBColorSpace
   return t
  }
  const arm=tex('arm')
  return new T.MeshStandardMaterial({map:tex('Diffuse'),aoMap:arm,roughnessMap:arm,normalMap:tex('nor_gl'),normalScale:new T.Vector2(strength,strength),color:new T.Color().setScalar(brightness)})
 }
 const asphalt=surface('asphalt',.84,.55),wall=surface('wall',2.4,.42),grass=surface('grass',.85,.85),paving=surface('paving',1.25,.25)
 grass.color.setRGB(.54,1.08,.72)
 paving.onBeforeCompile=s=>{
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  vec2 paver=vMapUv*vec2(8.,12.);
  paver.x+=mod(floor(paver.y),2.)*.5;
  vec2 edge=min(fract(paver),1.-fract(paver));
  vec2 aa=fwidth(vMapUv)*vec2(8.,12.);
  vec2 joint=smoothstep(vec2(.002),vec2(.014)+aa*.65,edge);
  float mask=1.-smoothstep(.06,.3,max(aa.x,aa.y));
  float tint=fract(sin(dot(mod(floor(paver),113.),vec2(13.13,71.73)))*573.1);
  diffuseColor.rgb*=mix(1.,(.88+tint*.16)*(.59+.41*joint.x*joint.y),mask);
  `)
 }
 asphalt.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 streetCoord;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  streetCoord=(modelMatrix*vec4(position,1.)).xyz;`)
  s.fragmentShader='varying vec3 streetCoord;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
  vec2 st=vMapUv;
  float pond=texture2D(roughnessMap,st*.347).r*.52+texture2D(roughnessMap,st*.093).r*.48;
  pond=smoothstep(.79,.825,pond+.055*sin(st.x*3.2+sin(st.y*2.7))+.04*cos(st.y*4.));
  roughnessFactor=mix(roughnessFactor*.84,.085,pond);
  float x=abs(streetCoord.x),z=streetCoord.z;
  float edge=smoothstep(5.42,6.06,x)*(1.-step(6.1,x));
  float wheel=abs(abs(x-3.)-.81);
  float tracks=(1.-smoothstep(.07,.41,wheel))*.14;
  float grainMix=texture2D(roughnessMap,st*.28).r-.71;
  diffuseColor.rgb*=1.-pond*.58-edge*.42-tracks+grainMix*.47;
  diffuseColor.rgb+=edge*vec3(.024,.014,.006);`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
  normal=normalize(mix(normal,nonPerturbedNormal,pond*.96));`)
 }
 const sun=new T.DirectionalLight(),hemi=new T.HemisphereLight(0xdcecff,0xecc6a8,.68)
 scene.add(sun,sun.target,hemi)
 sun.castShadow=true;sun.shadow.autoUpdate=false
 Object.assign(sun.shadow.camera,{left:-47,right:47,top:47,bottom:-47,near:1,far:190})
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.035;sun.shadow.bias=-.00015
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
 renderer.toneMapping=T.ACESFilmicToneMapping
 scene.fog=new T.FogExp2(0xc9d7de,.006)
 const probes={},cache={},sky=new HDRLoader(),lights=Array.from({length:4},()=>{const l=new T.PointLight(0xffc583,0,15,2);scene.add(l);return l})
 let evening=false,nearest=Infinity
 function updateLamps(z){
  if(z===nearest)return
  nearest=z
  const zs=[-62,-42,-23,-4,12,34,53,71,91].sort((a,b)=>Math.abs(a-z)-Math.abs(b-z))
  lights.forEach((l,i)=>l.position.set(i%2?-4:4,7.85,zs[i>>1]))
 }
 // Decode and filter both panoramas once. The same renderer keeps the normal
 // Three.js PMREM/cubemap caches for the actual scene. A tiny offscreen pass
 // warms up the second sky before the player switches time for the first time.
 function fetchLighting(key){
  if(!probes[key])probes[key]=loader.loadAsync('./probe-'+key+'.webp').then(tex=>{
   tex.mapping=T.EquirectangularReflectionMapping;tex.colorSpace=T.SRGBColorSpace
   return tex
  })
  if(!cache[key])cache[key]=sky.loadAsync('./'+key+'.hdr').then(t=>{t.mapping=T.EquirectangularReflectionMapping;return t})
  return Promise.all([cache[key],probes[key]])
 }
 async function warmSky(){
  const [panorama,probe]=await fetchLighting(evening?'day':'eve')
  const temp=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,10)
  const target=new T.WebGLRenderTarget(2,2),previous=renderer.getRenderTarget()
  temp.background=temp.environment=panorama
  const mesh=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial())
  mesh.position.z=-2;temp.add(mesh)
  try {
   renderer.setRenderTarget(target);renderer.render(temp,camera)
   mesh.material.envMap=probe;mesh.material.needsUpdate=true
   renderer.render(temp,camera)
  } finally {
   renderer.setRenderTarget(previous);target.dispose();mesh.geometry.dispose();mesh.material.dispose()
  }
 }
 function time(e,vehicle){
  const key=e?'eve':'day'
  fetchLighting(key)
  probes[key].then(tex=>{
   if(e!==evening)return
   for(const mat of [vehicle.paint,vehicle.glass,asphalt]){
    if(!mat.envMap)mat.needsUpdate=true;mat.envMap=tex;mat.envMapIntensity=e?.85:1.04
   }
  })
  evening=e;sun.shadow.needsUpdate=true
  if(!scene.background)scene.background=new T.Color(0x9ac4e5)
  const name=e?'eve':'day'

  cache[name].then(t=>{if(e===evening){scene.background=scene.environment=t;sun.shadow.needsUpdate=true}})
  scene.backgroundIntensity=e?.47:.77;scene.environmentIntensity=e?.32:.56
  scene.fog.color.setHex(e?0x796c83:0xc2d6e5)
  sun.color.setHex(e?0xff9556:0xffe6be);sun.intensity=e?.71:3.02
  hemi.color.setHex(e?0x8097fc:0xd9eeff);hemi.intensity=e?.68:.89
  renderer.toneMappingExposure=e?.95:1.01
  lights.forEach(l=>l.intensity=e?110:0)
 }
 function track(p){
  const x=Math.round(p.x/6)*6,z=Math.round(p.z/6)*6
  if(x!==sun.target.position.x||z!==sun.target.position.z)sun.shadow.needsUpdate=true;sun.target.position.set(x,0,z);sun.position.set(x+32,evening?17:64,z+48)
  if(evening)updateLamps(z)
 }
 let seed=1273
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const canvas=document.createElement('canvas');canvas.width=canvas.height=512
 const ctx=canvas.getContext('2d')
 for(let j=0;j<90;j++){
  const a=rand()*6.28,r=Math.sqrt(rand())*206,cx=256+r*Math.cos(a),cy=256+r*Math.sin(a)
  for(let i=0;i<100;i++){
   const k=rand()*6.28,d=rand()*55
   ctx.fillStyle='hsl('+(64+rand()*22)+' 48% '+(23+rand()*32+(256-cy)*.055)+'%)'
   ctx.beginPath();ctx.ellipse(cx+d*Math.cos(k),cy+d*Math.sin(k),3+rand()*5,2+rand()*2,k,0,6.29);ctx.fill()
  }
 }
 const leaves=new T.CanvasTexture(canvas);leaves.colorSpace=T.SRGBColorSpace
 const crowns=[],branches=[],shadows=[],obj=new T.Object3D()
 function push(list,x,y,z,w,h,d,color,rx=0,ry=0,rz=0){
  obj.position.set(x,y,z);obj.scale.set(w,h,d);obj.rotation.set(rx,ry,rz,'YXZ');obj.updateMatrix()
  list.push([obj.matrix.clone(),new T.Color(color)])
 }
 function tree(x,y,z,h){
  const birch=rand()<.55
  if(Math.abs(x)<98&&Math.abs(z)<98) solid(x,h*.3,z,.32,h*.6,.32)
  if(Math.abs(x)<12){
   birches.push([x,y,z,h*1.16]);push(shadows,x,.052,z,h*.68,h*.68,1,0xffffff,-Math.PI/2);return
  }
  push(branches,x,y+h*.38,z,h*.045,h*.76,h*.045,birch?0xc7c3ad:0x594638)
  push(shadows,x,.052,z,h*.7,h*.7,1,0xffffff,-Math.PI/2)
  const tint=[0xd6c688,0xffbb60,0xd4dfb8,0xefd397,0xc3ca84][Math.floor(rand()*5)]
  const count=Math.max(Math.abs(x),Math.abs(z))>92?6:11;for(let i=0;i<count;i++){
   const a=i*2.4,b=i/count,r=h*(.08+rand()*.16)*(1-b*.56),dx=Math.cos(a)*r,dz=Math.sin(a)*r,cy=y+h*(.4+b*.5),w=h*(.26+rand()*.18)*(1-b*.34)
   push(branches,x+dx/2,cy-h*.09,z+dz/2,h*.011,Math.hypot(r,h*.18),h*.011,0x574832,0,-a,-Math.atan2(r,h*.18))
   for(let j=0;j<2;j++)push(crowns,x+dx,cy,z+dz,w,w*(birch?1.32:1),1,tint,rand()-.5,a+j*1.57,rand()-.5)
  }
 }
 function finish(){
  updateAvenue=avenue(scene,birches,sun)
  const oc=document.createElement('canvas');oc.width=oc.height=64
  const c=oc.getContext('2d'),g=c.createRadialGradient(32,32,0,32,32,32)
  g.addColorStop(0,'#0009');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,64,64)
  for(const [list,geo,mat] of [[branches,new T.CylinderGeometry(.19,.5,1,4),new T.MeshStandardMaterial()],[crowns,new T.PlaneGeometry(),new T.MeshLambertMaterial({map:leaves,side:T.DoubleSide,alphaTest:.47})],[shadows,new T.PlaneGeometry(),new T.MeshBasicMaterial({map:new T.CanvasTexture(oc),transparent:true,depthWrite:false})]]){
   const cells=new Map()
   for(const a of list){
    const e=a[0].elements,key=Math.floor((e[12]+30)/60)+','+Math.floor((e[14]+30)/60)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(a)
   }
   for(const chunk of cells.values()){
   const m=new T.InstancedMesh(geo,mat,chunk.length)
   chunk.forEach(([mx,col],i)=>{m.setMatrixAt(i,mx);m.setColorAt(i,col)})
   m.castShadow=m.receiveShadow=list!==shadows;scene.add(m)}
  }
 }
 return {materials:{tree,asphalt,wall,paving,grass},finish,time,track,sun,warmSky,update:(...args)=>updateAvenue(...args)}
}
