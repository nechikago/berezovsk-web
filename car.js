import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js'
import {MeshoptSimplifier as simplify} from 'meshoptimizer/simplifier'

// Pack the solid finishes on a rigid assembly into one indexed draw. Each
// triangle retains its original normals, colour, roughness and metalness.
function packAssembly(parent,material){
  const parts=parent.children.filter(o=>o.isMesh&&o.material.isMeshStandardMaterial&&
    !o.material.isMeshPhysicalMaterial&&!o.material.transparent&&!o.material.map)
  if(parts.length<2)return
  const xyz=[],normals=[],rgb=[],finish=[],faces=[]
  for(const part of parts){
    part.updateMatrix()
    const g=part.geometry.clone().applyMatrix4(part.matrix),m=part.material
    const p=g.attributes.position,n=g.attributes.normal
    const remap=new Uint32Array(p.count)
    for(const source of g.index.array){
      if(!remap[source]){
        remap[source]=xyz.length/3+1
        xyz.push(p.getX(source),p.getY(source),p.getZ(source))
        normals.push(n.getX(source),n.getY(source),n.getZ(source))
        rgb.push(m.color.r,m.color.g,m.color.b)
        finish.push(m.roughness,m.metalness)
      }
      faces.push(remap[source]-1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setAttribute('surfaceParams',new T.Float32BufferAttribute(finish,2))
  g.setIndex(faces)
  const mesh=new T.Mesh(g,material)
  mesh.castShadow=mesh.receiveShadow=true
  parent.remove(...parts);parent.add(mesh)
}

// Dimensions are in metres. The suspension owns each wheel's world transform.
export function car(scene) {
  const pi = Math.PI, sides=[-1,1]
  function group(parent, x=0,y=0,z=0){
    const t=new T.Group(); parent.add(t); t.position.set(x,y,z); return t
  }
  const body=group(scene), fallback=group(body),cabin=group(fallback), outside=group(fallback), parked=group(scene)
  const seat=new T.Vector3(-.368,1.12,.154)
  const mirror=new T.Mesh(new T.PlaneGeometry(.225,.053),new T.MeshBasicMaterial({toneMapped:false}))
  mirror.position.set(-.007,1.0735,-.282)
  mirror.rotation.set(.03,-.135,-.034,'YXZ')
  mirror.visible=false
  body.add(mirror)
  // Soft occlusion at tyre contact patches. This plane remains level even
  // when the sprung mass pitches and rolls under acceleration.
  const mask=new Uint8Array(96*192*4)
  for(let j=0;j<192;j++)for(let i=0;i<96;i++){
    const x=(i-47.5)/32,z=(j-95.5)/32
    const patch=Math.exp(-((Math.abs(x)-.828)**2/.067+Math.min((z+1.16)**2,(z-1.50)**2)/.115))
    const under=Math.exp(-((x/.985)**4+(z/2.21)**6))
    mask[(j*96+i)*4+3]=Math.min(222,170*under+118*patch)
  }
  const ao=new T.DataTexture(mask,96,192);ao.magFilter=T.LinearFilter;ao.minFilter=T.LinearFilter;ao.needsUpdate=true
  const contact=new T.Mesh(new T.PlaneGeometry(3,6),new T.MeshBasicMaterial({map:ao,transparent:true,depthWrite:false,toneMapped:false}))
  scene.add(contact);contact.rotation.order='YXZ';contact.rotation.x=-pi/2
  const std=(color,metalness=0,roughness=.65)=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide})
  const lit=color=>new T.MeshBasicMaterial({color,toneMapped:false,side:T.DoubleSide})
  const paint=new T.MeshPhysicalMaterial({color:0x075ad3,metalness:.61,roughness:.17,clearcoat:1,clearcoatRoughness:.072,side:T.DoubleSide})
  const black=std(0x10141b), rubber=std(0x141519,0,.91),trim=std(0x20232b,.32,.31),metal=std(0xa9afb4,.75,.22)
  const glass=std(0x273b4b,.42,.085); glass.transparent=true; glass.opacity=.53; glass.depthWrite=false
  const tinted=std(0x1d2b38,.38,.14),led=lit(0xe4f6ff),red=lit(0xd00c19),ember=lit(0xffaf40)
  const stop=lit(0x611119), white=lit(0xf1f6fc),mirrorFinish=std(0xc8d7e5,.94,.055)
  const mesh=(p,g,m,x=0,y=0,z=0)=>{
    const o=new T.Mesh(g,m); o.position.set(x,y,z); p.add(o); o.castShadow=!m.transparent&&!m.isMeshBasicMaterial; o.receiveShadow=!m.isMeshBasicMaterial;return o
  }
  const box=(p,m,x,y,z,w,h,d)=>mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z)
  const cyl=(p,m,x,y,z,r,h,n=24)=>mesh(p,new T.CylinderGeometry(r,r,h,n),m,x,y,z)
  function ribbon(p,m,rows){
    const a=rows.flat(2), n=rows[0].length, ix=[]
    for(let i=0;i<rows.length-1;i++)for(let j=0;j<n-1;j++){
      const k=i*n+j;ix.push(k,k+n,k+1,k+n,k+n+1,k+1)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.setIndex(ix);g.computeVertexNormals()
    return mesh(p,g,m)
  }
  function line(p,m,r,...v){
    const path=new T.CatmullRomCurve3(v.map(a=>new T.Vector3(...a)))
    return mesh(p,new T.TubeGeometry(path,v.length*2,r,6,false),m)
  }
  // Bake static parts together in local space, with one geometry per finish.
  function batch(p) {
    const bins=new Map()
    p.updateWorldMatrix(true,true)
    const inv=p.matrixWorld.clone().invert()
    p.traverse(o=>{
      if(!o.isMesh)return
      const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
      g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
      if(!bins.has(o.material))bins.set(o.material,[])
      bins.get(o.material).push(g)
    })
    p.clear()
    bins.forEach((gs,m)=>{
      const g=new T.BufferGeometry()
      for(const attr of ['position','normal']) {
        const a=new Float32Array(gs.reduce((s,b)=>s+b.attributes[attr].array.length,0))
        let offset=0
        for(const b of gs){a.set(b.attributes[attr].array,offset); offset+=b.attributes[attr].array.length}
        g.setAttribute(attr,new T.BufferAttribute(a,3))
      }
      mesh(p,g,m); gs.forEach(g=>g.dispose())
    })
  }
  // z, half width, shoulder, centre panel
  const shape=[[-2.31,.758,.615,.663],[-2.18,.88,.698,.707],[-1.85,.927,.822,.755],[-1.4,.936,.865,.803],[-.96,.901,.834,.836],[-.55,.89,.825,.858],[.2,.898,.84,.859],[.8,.922,.87,.9],[1.4,.94,.927,.93],[1.83,.922,.903,.921],[2.18,.885,.856,.868],[2.31,.802,.81,.82]]
  const roof=[[-1.02,.823,.787,.81],[-.77,.777,.959,.994],[-.26,.674,1.253,1.294],[-.15,.66,1.289,1.329],[.16,.65,1.322,1.371],[.54,.665,1.306,1.345],[.81,.69,1.25,1.285],[1.44,.782,.971,1.013],[1.69,.815,.9,.918]]
  function profile(z){
    const i=shape.slice(1).findIndex(a=>a[0]>=z), k=i<0?shape.length-2:i
    const a=shape[k],b=shape[k+1]
    return a.map((v,j)=>T.MathUtils.lerp(v,b[j],(z-a[0])/(b[0]-a[0])))
  }
  function shell(p,coat,windows,detail){
    let zz=shape.map(a=>a[0]).concat([-.96,1.625])
    for(const c of [-1.4,1.4]) {
      zz.push(c-.409,c+.409)
      for(let j=0;j<=12;j++)zz.push(c-.398*Math.cos(pi*j/12))
    }
    const rows=[...new Set(zz)].sort((a,b)=>a-b).map(profile)
    for(const s of sides) {
      const panels=rows.map(([z,w,y,h])=>{
        const d=Math.abs(Math.abs(z)-1.4)
        const a=d>.39801?.169:.346+Math.sqrt(Math.max(0,.398**2-d*d))
        const b=Math.max(a+.027,.32), c=Math.max(b+.012,y-.14)
        return [[s*(w-.036),a,z],[s*w,b,z],[s*(w-.012),c,z],[s*w,y-.055,z],[s*(w-.036),y,z],[s*(w-.073),y+.003,z],[s*w*.755,y+.012,z],[s*w*.626,h-.012,z],[s*.38,h+.006,z],[0,h,z]]
      })
      ribbon(p,coat,panels.map(a=>a.slice(0,6)))
      for (const deck of [panels.filter(a=>a[0][2]<=-.96),panels.filter(a=>a[0][2]>=1.625)]){
        ribbon(p,coat,deck.map(a=>a.slice(5)))
      }
      ribbon(p,black,rows.map(([z,w])=>{
        const d=Math.abs(Math.abs(z)-1.4), y=d>.39801?.17:.346+Math.sqrt(Math.max(0,.398**2-d*d))
        return [[s*(w-.036),y,z],[s*.59,y,z],[s*.59,.159,z],[0,.159,z]]
      }))
      const side=roof.map(([z,w,y,h])=>[[s*w,y,z],[s*(profile(z)[1]-.061),profile(z)[2]-.015,z]])
      ribbon(p,windows,side)
      ribbon(p,trim,side.slice(4,6).map((a,i)=>a.map(v=>[v[0]+s*.005,v[1],v[2]+(i?-.18:.104)])))
      const up=roof.map(([z,w,y,h])=>[[s*w,y,z],[s*w*.92,y+.021,z],[s*w*.64,h-.005,z],[0,h,z]])
      ribbon(p,windows,up.slice(0,3).map(a=>a.slice(1)));ribbon(p,coat,up.slice(2,7));ribbon(p,windows,up.slice(6).map(a=>a.slice(1)))
      for (const pillar of [up.slice(0,3),up.slice(6)])ribbon(p,coat,pillar.map(row=>row.slice(0,2)))
      ribbon(p,coat,side.slice(5).map(([v,u],i)=>[v,i===0?v:[v[0]+.007*s,v[1]-(i===1?.06:.127),v[2]-(i===1?.024:.214)]]))
      box(p,trim,s*.875,.182,0,.085,.072,1.98)
      if(!detail)continue
      line(p,coat,.032,...up.slice(0,7).map(a=>a[0]))
      line(p,trim,.014,...side.map(a=>[a[1][0],a[1][1]+.018,a[1][2]]))
      line(p,metal,.005,...side.map(a=>[a[1][0]+s*.011,a[1][1]+.023,a[1][2]]))
      line(p,trim,.034,[s*.821,.85,-.705],[s*.947,.887,-.667])
      const mirror=mesh(p,new T.SphereGeometry(1,12,8),coat,s*.968,.915,-.683)
      mirror.scale.set(.124,.064,.083)
      const bezel=mesh(p,new T.SphereGeometry(1,16,10),black,s*.968,.916,-.628)
      bezel.scale.set(.112,.059,.038)
      const face=mesh(p,new T.SphereGeometry(1,16,10),mirrorFinish,s*.968,.917,-.597)
      face.scale.set(.095,.045,.009)
      line(p,trim,.004,...[[-.815,.8,-.009],[-.798,.552,-.004],[-.74,.328,.001],[-.68,.243,-.017],[-.418,.236,-.017],[.59,.236,-.017],[.728,.242,-.017],[.794,.338,.001],[.826,.641,-.007],[.856,.836,-.005]].map(([z,y,o])=>[s*(profile(z)[1]+o),y,z]))
      box(p,trim,s*.919,.774,.62,.023,.032,.169)
      box(p,metal,s*.936,.776,.62,.009,.018,.137)
    }
    for(const s of sides){
      const [z,w,y,h]=s<0?shape[0]:shape.at(-1)
      ribbon(p,coat,[-1,-.755,-.626,-.38,0,.38,.626,.755,1].map(f=>{
        const a=Math.abs(f)
        return [[f*w*.95,.169,z],[f*w,.32,z],[f*w,y-.055,z],[f*(a===1?w-.036:w),a===1?y:a===.755?y+.012:a===.626?h-.012:h+.006,z]]
      }))
    }
  }
  shell(outside,paint,glass,true)
  const nose=(m,x,y,w,h,d=.025,z=-2.319)=>box(outside,m,x,y,z,w,h,d)
  const tail=(m,x,y,w,h,d=.025,z=2.319)=>box(outside,m,x,y,z,w,h,d)
  nose(black,0,.345,.875,.264)
  for(let i=0;i<6;i++)nose(trim,0,.24+i*.04,.84,.013,.024,-2.337)
  nose(trim,0,.168,1.562,.04,.166,-2.263)
  tail(trim,0,.265,1.524,.182,.128,2.273)
  tail(black,0,.669,1.54,.118)
  tail(red,0,.691,1.533,.016,.009,2.338)
  tail(trim,0,.823,1.59,.033,.098,2.282)
  // Raised high-mounted brake strip below the back glass.
  box(outside,black,0,.975,1.558,.591,.049,.048)
  box(outside,stop,0,.978,1.584,.559,.019,.008)
  for(let i=0;i<9;i++){
    const z=.92+.067*i
    const y=1.285-(z-.81)*.432
    line(outside,trim,.0017,[-.592,y-.012,z],[0,y,z],[.592,y-.012,z])
  }
  for(const s of sides){
    const x=s*.602
    nose(black,x,.337,.218,.204)
    nose(trim,s*.535,.575,.431,.102)
    nose(led,s*.53,.601,.424,.018,.013,-2.337)
    nose(led,s*.713,.565,.044,.061,.013,-2.337)
    tail(red,s*.59,.647,.334,.021,.015,2.336)
    for(let j=0;j<3;j++){
      nose(led,s*(.42+.097*j),.566,.078,.026,.015,-2.336)
      tail(red,s*(.53+.085*j),.665,.027,.059,.013,2.337)
    }
    line(outside,red,.015,[s*.754,.69,2.337],[s*.806,.697,2.31],[s*.908,.746,2.083])
    line(outside,led,.011,[s*.737,.601,-2.337],[s*.765,.593,-2.305],[s*.884,.615,-2.18],[s*.899,.633,-2.108])
    for(let i=0;i<3;i++)nose(trim,x,.27+i*.061,.218,.019,.022,-2.339)
    line(outside,trim,.004,[s*.338,.673,-2.31],[s*.438,.754,-1.89],[s*.53,.805,-1.4],[s*.58,.825,-.963])
    line(outside,trim,.004,[s*.627,.82,2.31],[s*.681,.873,2.18],[s*.71,.917,1.83],[s*.731,.926,1.65])
    line(outside,trim,.014,[s*.063,.855,-.916],[s*.38,.86,-.903],[s*.681,.87,-.89])
    for(const m of [metal,black]){
      cyl(outside,m,x,.248,m===black?2.36:2.328,m===black?.046:.055,m===black?.008:.06).rotation.x=pi/2
    }
    for(let i=0;i<3;i++)tail(black,s*(.125+i*.118),.208,.024,.153,.144,2.301)
  }
  nose(metal,0,.57,.093,.033)
  tail(metal,0,.573,.094,.035)
  tail(black,0,.448,.582,.153)
  nose(black,0,.373,.56,.127,.03,-2.354)
  batch(outside)
  function wheel(p,detail){
    const drum=(m,r,d,x=0)=>{cyl(p,m,x,0,0,r,d,detail?32:12).rotation.z=pi/2}
    drum(rubber,.34,.224);drum(trim,.254,.231)
    if(!detail){drum(metal,.204,.235);return}
    drum(black,.232,.234);drum(metal,.059,.256);drum(trim,.031,.262)
    for(const s of sides){
      mesh(p,new T.TorusGeometry(.242,.009,6,36),metal,.117*s).rotation.y=pi/2
      mesh(p,new T.TorusGeometry(.28,.005,5,36),rubber,.112*s).rotation.y=pi/2
      mesh(p,new T.TorusGeometry(.305,.031,7,36),rubber,.088*s).rotation.y=pi/2
      for(let i=0;i<5;i++){
        const hub=group(p,.122*s);hub.rotation.x=i*pi*.4
        cyl(hub,trim,s*.01,.044,0,.008,.01,6).rotation.z=pi/2
        for(const k of sides)box(hub,metal,0,.141,k*.041,.016,.212,.026).rotation.x=k*.272
      }
    }
  }
  const base=group(scene);wheel(base,true);batch(base)
  let wheels=[base,...[1,2,3].map(()=>{const t=base.clone();scene.add(t);return t})]
  const lamps=sides.map(s=>{
    const a=new T.SpotLight(0xfff3e1,86,59,.36,.63,1.34)
    body.add(a,a.target);a.position.set(s*.628,.605,-2.37);a.target.position.set(s*1.1,.19,-11);return a
  })
  // Recessed dash, sport seats, centre console.
  const chair=std(0x28303c), blue=std(0x195796)
  // Black headliner and inner pillar covers.
  ribbon(cabin,black,roof.slice(2,7).map(([z,w,y,h])=>[[-w,y-.008,z],[-.57,y-.004,z],[0,h-.031,z],[.57,y-.004,z],[w,y-.008,z]]))
  box(cabin,black,0,1.277,-.247,1.277,.026,.037)
  for(const s of sides){
    line(cabin,black,.038,[s*.786,.833,-.969],[s*.73,.958,-.751],[s*.632,1.255,-.245])
    box(cabin,trim,s*.778,.816,.026,.13,.042,1.632)
    box(cabin,metal,s*.736,.781,-.179,.042,.022,.187)
    box(cabin,black,s*.692,1.026,.321,.054,.406,.122).rotation.z=s*.283
  }
  for(const s of sides) {
    const x=s*.368
    box(cabin,chair,x,.429,.113,.52,.163,.548)
    box(cabin,chair,x,.773,.387,.463,.699,.125).rotation.x=.19
    box(cabin,black,x,1.136,.473,.272,.21,.168)
    for(const k of sides)box(cabin,black,x+k*.211,.756,.352,.102,.599,.187).rotation.x=.19
    box(cabin,black,s*.795,.599,.033,.101,.455,1.483)
    box(cabin,blue,s*.736,.724,.025,.018,.024,1.435)
  }
  box(cabin,black,0,.661,-.753,1.611,.298,.492)
  box(cabin,black,0,.416,-.865,1.52,.493,.213)
  box(cabin,black,0,.54,1.218,1.543,.709,.814)
  box(cabin,trim,0,.776,-.551,1.468,.072,.126)
  box(cabin,black,0,.438,-.04,.201,.314,1.185)
  box(cabin,black,-.366,.78,-.525,.439,.192,.123)
  box(cabin,black,.023,.742,-.471,.285,.184,.051)
  box(cabin,tinted,.023,.742,-.438,.258,.158,.021)
  for(let i=0;i<8;i++)box(cabin,metal,.427+i*.032,.703,-.49,.008,.055,.047)
  for(let i=0;i<3;i++)cyl(cabin,trim,.023+(i-1)*.077,.559,-.442,.031,.052).rotation.x=pi/2
  const needles=[]
  for(const s of sides){
    const x=-.368+s*.09
    cyl(cabin,black,x,.785,-.459,.085,.04,32).rotation.x=pi/2
    for(let i=0;i<=24;i++){
      const a=i/24*4.65-2.325
      box(cabin,i>20?red:white,x+.071*Math.sin(a),.785+.071*Math.cos(a),-.436,.003,i%3?.006:.014,.002).rotation.z=-a
    }
    const needle=group(fallback,x,.785,-.433)
    box(needle,ember,0,.028,0,.004,.061,.004); needles.push(needle)
  }
  batch(cabin)
  const steering=group(fallback,-.368,.74,-.294)
  mesh(steering,new T.TorusGeometry(.187,.017,9,48),black)
  box(steering,trim,0,-.021,0,.332,.05,.024)
  box(steering,metal,0,-.107,0,.035,.125,.02)
  cyl(steering,chair,0,0,0,.067,.059).rotation.x=pi/2
  box(steering,metal,0,0,.031,.049,.015,.006)
  box(steering,blue,0,.187,0,.022,.038,.034)
  for(const s of sides){
    box(steering,metal,s*.123,-.042,0,.121,.008,.022)
    box(steering,black,s*.164,.041,0,.044,.066,.029).rotation.z=s*.317
    for (let j=0;j<3;j++) box(steering,white,s*(.092+.015*j),-.014,.015,.008,.003,.004)
  }
  batch(steering)
  let marker, rearPlate, consoleScreen, detailed
  const heading=new T.Euler()
  if(typeof document!=='undefined'){
    function decal(width,height,draw){
      const el=document.createElement('canvas')
      el.width=width;el.height=height
      draw(el.getContext('2d'))
      const t=new T.CanvasTexture(el)
      t.anisotropy=4;t.colorSpace=T.SRGBColorSpace
      return t
    }
    const plate=decal(768,158,c=>{
      c.fillStyle='#e7e9e9';c.fillRect(0,0,768,158)
      c.strokeStyle='#101518';c.lineWidth=7;c.strokeRect(8,8,752,142)
      c.font='bold 112px Arial';c.fillStyle='#15212c';c.textAlign='center'
      c.fillText('БЕРЁЗОВСК',384,118,653)
      for (const x of [37,731]){
        c.beginPath();c.arc(x,78,9,0,pi*2);c.fill()
      }
    })
    const plateMat=new T.MeshStandardMaterial({map:plate,roughness:.43})
    for (const s of sides){
      const label=mesh(fallback,new T.PlaneGeometry(.526,.108),plateMat,0,s>0?.448:.373,s>0?2.335:-2.371)
      if(s>0)rearPlate=label
      if(s<0)label.rotation.y=pi
    }
    // The street plan and vehicle marker share a single scale in metres.
    const chart=decal(768,480,c=>{
      c.fillStyle='#162e3e';c.fillRect(0,0,768,480)
      c.translate(384,240);c.scale(2,2)
      for(let x=-100;x<100;x+=34) for(let y=-105;y<=100;y+=18){
        c.fillStyle='#254352';c.fillRect(x,y,25,14)
      }
      for(const ink of ['#0c1820','#95b6c8']){
        c.fillStyle=ink
        const w=ink==='#0c1820'?10:6
        for(const x of [-68,0,68])c.fillRect(x-w/2,-105,w,210)
        for(const y of [-77,24,77])c.fillRect(-105,y-w/2,210,w)
      }
      c.fillStyle='#65d9fb';c.fillRect(-2,-105,4,210)
      c.fillStyle='#101820';c.fillRect(-192,-120,54,240)
      c.fillStyle='#ebf5f8';c.font='bold 22px Arial';c.fillText('N',-173,-83)
      c.fillStyle='#5dfff2'
      for(let i=0;i<3;i++)c.fillRect(-173,64+7*i,17,3)
      c.fillStyle='#a5d6e0';c.fillRect(125,86,40,2);c.font='14px Arial';c.fillText('20 м',128,80)
    })
    const mapMat=new T.MeshBasicMaterial({map:chart,toneMapped:false})
    consoleScreen=group(body)
    mesh(consoleScreen,new T.PlaneGeometry(.2496,.156),mapMat,.023,.742,-.425)
    const arrow=new T.Shape()
    arrow.moveTo(0,.012);arrow.lineTo(-.009,-.01);arrow.lineTo(0,-.006);arrow.lineTo(.009,-.01);arrow.closePath()
    marker=mesh(consoleScreen,new T.ShapeGeometry(arrow),ember,.023,.742,-.422)
  }
  const colors=[0xc9d2d6,0x423e43,0xe5e6e2,0x962418,0xbbb5b0,0x222937].map(c=>std(c,.38,.34))
  const dim=std(0x741311);let serial=0

  function park(x,z,yaw){

    const p=group(parked,x,.009,z); p.rotation.y=yaw;p.scale.z=.91+(serial%3)*.06;p.scale.y=1+(serial%4)*.042
    shell(p,colors[serial++%colors.length],tinted,false)
    box(p,trim,0,.348,-2.32,1.06,.222,.035)
    box(p,trim,0,.231,2.31,1.501,.106,.059)
    for(const s of sides){
      box(p,metal,s*.552,.557,-2.322,.372,.099,.032)
      box(p,dim,s*.57,.687,2.322,.377,.115,.029)
      for(const j of sides)wheel(group(p,.804*s,.34,j*1.4),false)
    }
  }
  // Ferrari 458 Italia by vicent091036, supplied as a Draco-compressed glTF.
  // Keep the procedural car in place until the complete model can be mounted.
  function install(root){
    const node=n=>root.getObjectByName(n)
    const steeringWheel=node('steering_wheel'),rest=steeringWheel.quaternion.clone()
    const tires=['fl','fr','rl','rr'].map(k=>node('wheel_'+k))
    const pieces={
      body:paint,glass,lights:led,leds:led,brakes:stop,lights_red:red,
      leather:std(0x28272a,.04,.62),trim:std(0x823323,.05,.56),plastic_gray:std(0x2d3034,.17,.48),
      interior_light:std(0x212228,.07,.53),interior_dark:std(0x383940,.11,.48),
      steering_leather:std(0x191a1c,.06,.55),steering_trim:std(0xbe3928,.1,.44),
      steering_carbon:std(0x212226,.45,.24),steering_column:black,steering_red_lights:stop,
      carbon_fibre_trim:std(0x34363c,.53,.27),carbon_fibre:trim,
      chrome:mirrorFinish,metal,grills:rubber,carpet:rubber,wipers:black
    }
    const alloy=std(0xbcc4d0,.84,.21),disc=std(0x666970,.65,.38)
    root.traverse(o=>{
      if(!o.isMesh)return
      const n=o.name
      o.material=pieces[n]||(n.startsWith('rim_')||n.startsWith('wheel')?alloy:n.startsWith('tire')?rubber:n.startsWith('brake')?disc:o.material)
      o.castShadow=!o.material.transparent&&!o.material.isMeshBasicMaterial
      o.receiveShadow=!o.material.isMeshBasicMaterial
    })

    root.traverse(o=>{
      if(!o.isMesh||!simplify.supported)return
      // The export contains coincident front and reverse faces. Retain one
      // triangle at each position and render both sides with the same finish.
      const g=o.geometry,idx=g.index.array
      const remap=simplify.generatePositionRemap(g.attributes.position.array,3)
      const unique=new Set(),faces=[],stride=g.attributes.position.count
      for(let i=0;i<idx.length;i+=3){
        const a=remap[idx[i]],b=remap[idx[i+1]],c=remap[idx[i+2]]
        const lo=Math.min(a,b,c),hi=Math.max(a,b,c)
        const key=(lo*stride+a+b+c-lo-hi)*stride+hi
        if(unique.has(key))continue
        unique.add(key);faces.push(idx[i],idx[i+1],idx[i+2])
      }
      o.material.side=T.DoubleSide
      o.material.forceSinglePass=true
      const count=faces.length/3,ratio=o.name==='body'?.83:/steering|leather|glass|rim|tire/.test(o.name)?.74:.375
      let indices=new Uint32Array(faces)
      if(count>530)[indices]=simplify.simplifyWithAttributes(indices,g.attributes.position.array,3,
        g.attributes.normal.array,3,[.048,.048,.048],null,3*Math.floor(count*ratio),.012,['Permissive','PreserveFolds'])
      const [remapIdx,used]=simplify.compactMesh(indices)
      for(const field of ['position','normal']){
        const src=g.attributes[field],array=new Float32Array(used*3)
        for(let i=0;i<remapIdx.length;i++){
          if(remapIdx[i]>=used)continue
          const j=remapIdx[i]*3
          array[j]=src.getX(i);array[j+1]=src.getY(i);array[j+2]=src.getZ(i)
        }
        g.setAttribute(field,new T.BufferAttribute(array,3))
      }
      g.setIndex(new T.BufferAttribute(used<65535?new Uint16Array(indices):indices,1))
    })
    const finishes=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
    finishes.onBeforeCompile=shader=>{
      shader.vertexShader='attribute vec2 surfaceParams; varying vec2 vSurfaceParams;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nvSurfaceParams = surfaceParams;')
      shader.fragmentShader='varying vec2 vSurfaceParams;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>','float roughnessFactor = vSurfaceParams.x;')
        .replace('#include <metalnessmap_fragment>','float metalnessFactor = vSurfaceParams.y;')
    }
    for(const assembly of [node('main'),steeringWheel,...tires])packAssembly(assembly,finishes)
    const rims=[],offsets=[]
    tires.forEach((t,i)=>{
      const holder=new T.Group()
      offsets.push(new T.Vector3(t.position.x-(i%2?.8:-.8),0,t.position.z-(i<2?-1.4:1.4)))
      t.position.set(0,0,0);holder.add(t);holder.scale.setScalar(.34/.358)
      rims.push(holder)
    })
    steeringWheel.position.y-=.041
    root.position.y=-.018
    // Tachometer, digital speed and gear sit between the column and instrument hood.
    const dial=group(root,-.346,.819,-.531)
    dial.rotation.x=-.25
    const c=document.createElement('canvas');c.width=768;c.height=272
    const ctx=c.getContext('2d'),map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
    const panel=mesh(dial,new T.PlaneGeometry(.31,.11),new T.MeshBasicMaterial({map,toneMapped:false}))
    panel.castShadow=false
    const hand=group(dial,0,0,.002)
    box(hand,lit(0xff270c),0,.017,0,.0029,.045,.001)
    const hub=cyl(dial,black,0,0,.003,.006,.003)
    hub.rotation.x=pi/2
    {
      ctx.fillStyle='#0c1016';ctx.fillRect(0,0,768,272)
      ctx.fillStyle='#f8b917';ctx.beginPath();ctx.arc(384,136,127,0,pi*2);ctx.fill()
      ctx.textAlign='center';ctx.textBaseline='middle'
      for(let j=0;j<=45;j++){
        const a=j/45*4.98-2.49,b=Math.sin(a),d=-Math.cos(a),r=j%5?111:100
        ctx.strokeStyle=j>=36?'#b32e19':'#151719';ctx.lineWidth=j%5?2.4:5
        ctx.beginPath();ctx.moveTo(384+b*r,136+d*r);ctx.lineTo(384+b*121,136+d*121);ctx.stroke()
        if(j%5===0){
          ctx.fillStyle='#11151c';ctx.font='bold 25px Arial'
          ctx.fillText(String(j/5),384+b*83,136+d*83)
        }
      }
      ctx.font='bold 18px Arial';ctx.fillText('× 1000',384,185)
      ctx.font='bold 32px Arial';ctx.fillStyle='#b5d8f6';ctx.fillText('км/ч',145,221)
    }
    let lastSpeed,lastGear,lastHead,lastRPM
    function instruments(s,head){
      if(lastRPM!==s.rpm){
        lastRPM=s.rpm
        hand.rotation.z=2.49-4.98*Math.min(1,s.rpm/9000)
      }
      const speed=Math.round(Math.abs(s.speed)*3.6)
      if(lastSpeed===speed&&lastGear===s.gear&&lastHead===head)return
      if(lastSpeed!==speed){
        ctx.fillStyle='#0c1016';ctx.fillRect(0,84,252,116)
        ctx.fillStyle='#fcfcf8';ctx.font='bold 93px Arial';ctx.fillText(speed,145,151)
        lastSpeed=speed
      }
      if(lastGear!==s.gear||lastHead!==head){
        ctx.fillStyle='#0c1016';ctx.fillRect(515,83,253,172)
        ctx.fillStyle='#ffffff';ctx.font='bold 104px Arial';ctx.fillText(s.gear<0?'R':s.gear,626,151)
        ctx.fillStyle=head?'#6ef5dc':'#a7afbf';ctx.font='bold 25px Arial';ctx.fillText(head?'ФАРЫ':'SPORT',636,222)
        lastGear=s.gear;lastHead=head
      }
      map.needsUpdate=true
    }
    if(consoleScreen){
      consoleScreen.scale.setScalar(.77)
      consoleScreen.rotation.x=-.26
      // Recenter before the screen tilt so its touch surface faces the seats.
      consoleScreen.position.set(0,.68,-.425).sub(new T.Vector3(.023,.742,-.425).multiplyScalar(.77).applyQuaternion(consoleScreen.quaternion))
      box(consoleScreen,black,.023,.742,-.437,.265,.171,.021)
    }
    if(rearPlate){
      root.add(rearPlate);rearPlate.scale.setScalar(.90)
      rearPlate.position.set(0,.586,2.231);rearPlate.rotation.x=-.34
    }
    const axis=new T.Vector3(0,1,0),spin=new T.Quaternion(),shift=new T.Vector3()
    // Draw opaque cockpit parts before the neighbourhood. Early depth rejection
    // skips lighting and texture reads where the dashboard blocks the view.
    body.renderOrder=-5
    for(const rim of rims)rim.renderOrder=-4
    body.traverse(o=>{if(o.isGroup)o.renderOrder=-5})
    const windows=node('glass')
    let lastSteer,wasInside
    root.traverse(o=>{
      if(o!==steeringWheel&&o!==hand){o.updateMatrix();o.matrixAutoUpdate=false}
    })
    detailed=(s,head,inside)=>{
      if(lastSteer!==s.steer){
        steeringWheel.quaternion.copy(rest).multiply(spin.setFromAxisAngle(axis,-s.steer*6))
        lastSteer=s.steer
      }
      instruments(s,head)
      if(wasInside!==inside){
        windows.visible=!inside
        for(const wheel of rims)wheel.visible=!inside
        wasInside=inside
      }
      if(inside)return
      for(let i=0;i<4;i++){
        const wheel=rims[i],pose=s.wheels[i]
        shift.copy(offsets[i]).applyQuaternion(s.quat)
        wheel.position.copy(pose.position).add(shift)
        wheel.quaternion.copy(pose.quaternion)
      }
    }
    seat.set(-.346,1.02,.083)
    scene.remove(...wheels);wheels=rims;scene.add(...wheels)
    body.remove(fallback);body.add(root)

    scene.traverse(o=>{if(o.isDirectionalLight)o.shadow.needsUpdate=true})
  }
  function finish(){
    batch(parked)
    if(typeof document==='undefined')return
    const decoder=new DRACOLoader().setDecoderPath('./draco/').setWorkerLimit(2)
    Promise.all([new GLTFLoader().setDRACOLoader(decoder).loadAsync('./ferrari.glb'),simplify.ready])
      .then(([asset])=>install(asset.scene))
      .catch(error=>console.warn('Используется резервная модель автомобиля',error))
      .finally(()=>decoder.dispose())
  }
  return {paint,glass,seat,mirror,park,parked,finish,update(state,headlights,cockpit,brake){
    body.position.copy(state.car);body.quaternion.copy(state.quat)
    contact.position.set(state.car.x,.017,state.car.z)
    contact.rotation.y=heading.setFromQuaternion(state.quat,'YXZ').y
    contact.material.opacity=T.MathUtils.clamp(1-state.car.y*1.1,0,1)
    contact.visible=!cockpit
    if(marker){
      marker.position.set(.023+state.car.x*.00065,.742-state.car.z*.00065,-.422)
      marker.rotation.z=heading.y
    }
    if(detailed)detailed(state,headlights,cockpit)
    else {
      wheels.forEach((a,i)=>{a.position.copy(state.wheels[i].position);a.quaternion.copy(state.wheels[i].quaternion)})
      steering.rotation.set(-.328,0,state.steer*6)
      needles[0].rotation.z=2.325-4.65*Math.min(1,Math.abs(state.speed)*3.6/240)
      needles[1].rotation.z=2.325-4.65*Math.min(1,state.rpm/8000)
    }
    lamps.forEach(a=>{a.visible=true;a.intensity=headlights?92:0})
    red.color.setHex(brake?0xff4432:headlights?0xff2236:0xb20810)
    stop.color.setHex(brake?0xff3020:0x611119)
    led.color.setHex(headlights?0xffffff:0xc2def0)
    glass.opacity=cockpit?.085:.65
  }}
}

