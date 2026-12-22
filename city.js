import * as T from 'three';

export function city(scene,solid,materials,park){
  const {asphalt,grass,paving,wall,tree}=materials;
  const pi=Math.PI, iron=0x465052, cream=0xe7e1ce, concrete=0xa9a89f, red=0xb55236, blue=0x337886;
  const paint=new T.MeshStandardMaterial({roughness:.82});
  const windows=new T.MeshStandardMaterial({color:0x546878,roughness:.24,metalness:.4});
  const lamps=new T.MeshStandardMaterial({color:0xfff0cc});
  const batches=new Map(), dummy=new T.Object3D();
  const lod=[],smallSigns=[],signCache=new Map();
  const walls=[];
  let patternSeed=72349;
  const noise=()=>((patternSeed=Math.imul(patternSeed,1664525)+1013904223>>>0)/4294967296);
  const pick=list=>list[Math.floor(noise()*list.length)];
  function texture(w,h,draw){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    draw(c.getContext('2d'));
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    return map;
  }
  const glass=Array.from({length:10},(_,i)=>{
    const map=texture(256,256,c=>{
      const shade=c.createLinearGradient(0,0,0,256);
      shade.addColorStop(0,'#1b2832');shade.addColorStop(1,pick(['#475768','#33444a','#242e36']));
      c.fillStyle=shade;c.fillRect(0,0,256,256);
      c.fillStyle='#14212b';c.fillRect(45,105,95,151);c.fillRect(165,153,80,96);
      if(i%4===0){
        const n=7+noise()*19;
        for(let j=0;j<n;j++){
          c.fillStyle='#646e71';c.fillRect(0,j*9,256,7);
          c.fillStyle='#b7bcb5';c.fillRect(0,j*9,256,1);
        }
      }else{
        const fabric=pick(['#b2aaa1','#86909b','#a89b97','#c1c5c6','#a49882']);
        for(const k of [-1,1]){
          const w=14+noise()*96;
          c.fillStyle=fabric;
          for(let j=0;j<w;j++){
            c.globalAlpha=.46+.27*Math.sin(j*.33)+noise()*.08;
            c.fillRect(k===1?j:255-j,0,1.08,256);
          }
          c.globalAlpha=1;
        }
      }
      if(i%3===2){
        const x=35+noise()*148;
        c.fillStyle='#893f32';c.fillRect(x-13,226,26,29);
        for(let j=0;j<20;j++){
          c.fillStyle=pick(['#294129','#536642','#304e32']);
          c.beginPath();c.ellipse(x+noise()*37-18,225-noise()*31,6,13,noise()*3,0,2*pi);c.fill();
        }
      }
      c.fillStyle='#8eb4d52a';c.fillRect(0,0,256,256);
      c.fillStyle='#0f19266e';c.fillRect(0,0,256,11);c.fillRect(0,0,6,256);
    });
    return new T.MeshStandardMaterial({map,metalness:.33,roughness:.16,emissiveMap:map});
  });
  const weather=texture(1024,512,c=>{
    c.fillStyle='#ffffff';c.fillRect(0,0,1024,512);
    const g=c.createLinearGradient(0,0,0,512);
    g.addColorStop(0,'#3f2a1898');g.addColorStop(.12,'#48351a00');g.addColorStop(.81,'#65483000');g.addColorStop(1,'#30271686');
    c.fillStyle=g;c.fillRect(0,0,1024,512);
    for(let i=0;i<4700;i++){
      const x=noise()*1024,y=noise()>.6?0:noise()*512,h=noise()**3*105+5;
      c.fillStyle=pick(['#502a130c','#2529280a','#4d433b0c','#414a3510']);
      c.fillRect(x,y,noise()*7+.6,h);
    }
  });
  function stain(shader,height){
    shader.uniforms.grime={value:weather};
    shader.uniforms.grimeHeight={value:height/4};
    shader.fragmentShader='uniform sampler2D grime; uniform float grimeHeight;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      diffuseColor.rgb *= mix(vec3(1.),texture2D(grime, vMapUv / vec2(9., grimeHeight)).rgb,.64);`);
  }
  let seed=29809;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const cube=new T.BoxGeometry(), pole=new T.CylinderGeometry(.5,.5,1,8), plane=new T.PlaneGeometry();
  function box(x,y,z,w,h,d,m,a=0,geo=cube,tint=0xffffff,tilt=0){
    if(typeof m==='number'){tint=m;m=paint}
    if(!batches.has(m)) batches.set(m,new Map());
    const b=batches.get(m);
    if(!b.has(geo)) b.set(geo,[]);
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);
    dummy.rotation.set(0,a,tilt,'YXZ');
    dummy.updateMatrix();
    b.get(geo).push([dummy.matrix.clone(),tint]);
  }
  function tile(x,y,z,w,h,d,m,tint=0xffffff){
    const g=cube.clone(),uv=g.attributes.uv;
    for(let i=0;i<24;i++)uv.setXY(i,uv.getX(i)*(i<8?d:w)/4,uv.getY(i)*(i>=8&&i<16?d:h)/4);
    const o=new T.Mesh(g,tint===0xffffff?m:m.clone());
    if(tint!==0xffffff){
      o.material.color.multiply(new T.Color(tint));
      if(m===wall){
        const mat=o.material;
        mat.onBeforeCompile=shader=>stain(shader,h);
      }
    }
    o.position.set(x,y,z);o.scale.set(w,h,d);
    o.receiveShadow=true;o.castShadow=h>1;scene.add(o);
  }
  function sign(x,y,z,a,w,h,text,color,bg){
    const key=text+color+bg;
    if(!signCache.has(key)){
    const canvas=document.createElement('canvas');
    canvas.width=768;canvas.height=192;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle=bg;ctx.fillRect(0,0,768,192);
    ctx.fillStyle=color;ctx.font='bold 142px Arial';ctx.textAlign='center';
    if(text==='▲'){
      ctx.scale(4,1);ctx.fillStyle='white';ctx.beginPath();ctx.moveTo(96,5);ctx.lineTo(185,180);ctx.lineTo(7,180);ctx.fill()
      ctx.fillStyle=ctx.strokeStyle='#131c27';ctx.lineWidth=9;ctx.lineCap='round'
      ctx.beginPath();ctx.arc(103,67,10,0,Math.PI*2);ctx.fill()
      ctx.beginPath();ctx.moveTo(99,85);ctx.lineTo(89,115);ctx.lineTo(66,142);ctx.moveTo(89,115);ctx.lineTo(116,142);ctx.moveTo(75,106);ctx.lineTo(97,85);ctx.lineTo(117,107);ctx.stroke()
      for(let j=0;j<5;j++)ctx.fillRect(40+j*24,151,16,8)
    }else ctx.fillText(text,384,145,708);
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    signCache.set(key,new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0x666666}));
    }
    const o=new T.Mesh(new T.PlaneGeometry(w,h),signCache.get(key));
    o.position.set(x,y,z);o.rotation.y=a;scene.add(o);
    smallSigns.push(o);
  }
  tile(0,-.165,0,440,.2,440,grass);
  const rows=[-77,24,77];
  for(const z of rows){
    tile(0,-.116,z,210,.22,9,asphalt);
    for(let x=-101;x<103;x+=7) if(Math.abs(x)>8&&Math.abs(Math.abs(x)-68)>6)
      box(x,.002,z,3,.009,.11,cream);
  }
  for(let i=-1;i<=1;i++){
    const x=i*68,r=i?4.5:6;
    tile(x,-.1,0,2*r,.2,210,asphalt);
    for(let z=-102;z<=102;z+=7)if(rows.every(k=>Math.abs(k-z)>6))
      box(x,.006,z,.125,.01,3,cream);
    for(const s of [-1,1]) for(const [z,len] of [[-93.25,23.5],[-26.5,92],[50.5,44],[93.25,23.5]]){
      tile(x+s*(r+2),-.056,z,4,.2,len,paving);
      box(x+s*r,.055,z,.16,.135,len,concrete);
      solid(x+s*(r+2),-.056,z,4,.2,len);
      solid(x+s*r,.055,z,.16,.135,len);
      for(let j=z-len/2+1.5;j<z+len/2;j+=2.5)box(x+s*r,.064,j,.17,.138,.021,iron);
      if(!i)box(s*5.58,.006,z,.095,.01,len-.1,cream);
    }
  }
  for(const z of [-19,15,68,-68]){
    for(let x=-5.4;x<6;x+=1.08)box(x,.009,z,.54,.009,3.8,cream);
    for(const s of [-1,1]){
      box(6.32*s,1.58,z,.056,3.2,.056,iron,0,pole);
      solid(6.32*s,1.58,z,.09,3.2,.09);
      box(6.32*s,2.77,z,.72,.72,.05,0xd7e748);
      box(6.32*s,2.77,z,.59,.59,.065,0x125db8);
      for(const k of [-1,1])sign(6.32*s,2.77,z+k*.04,k===1?0:pi,.49,.5,'▲','#fff','#125db8');
    }
  }
  for(const s of [-1,1]){
    for(let z=-67;z<76;z+=17){
      const x=5.81*s;
      box(x,.008,z,.316,.012,.67,0x353934);
      for(let j=0;j<10;j++)box(x,.017,z-.29+.064*j,.292,.012,.027,0x71706a);
    }
    for(const z of [-56,-12,39,65]){
      const x=1.6*s;
      box(x,.006,z,.84,.014,.84,0x383a39,0,pole);
      box(x,.014,z,.76,.01,.76,0x626057,0,pole);
      for(let j=-4;j<=4;j++)box(x,.022,z+j*.063,.61-.017*j*j,.006,.02,0x474843);
    }
  }
  // Local facade axis points along each block, with positive depth toward the street.
  function block(x,z,side,n,store,hue){
    const h=3*n+1;
    walls.push({x,z,h:h-.12});
    const accent=pick([0x974f40,0x697f82,0xa08561,0x577675,0x9d6a53]);
    tile(x,h/2-.08,z,13,h,36,wall,hue);
    solid(x,h/2,z,13,h,36);
    box(x,.32,z,13.18,.72,36.16,0x77756c);
    box(x,h,z,13.55,.37,36.52,iron);
    box(x,h+.23,z,13.31,.24,36.35,concrete);
    for(const dir of [-1,1]){
      const end=z+dir*18;
      box(x-3.5*dir,h*.51,end+dir*.014,3.04,h-.5,.04,accent);
      box(x-3.5*dir,h*.51,end+dir*.044,2.77,h-.5,.036,0xe0d5c1);
      for(let j=0;j<n;j++){
        const y=2.15+j*3;
        for(const offset of [-3.5,2.9]){
          box(x+offset*dir,y,end+dir*.08,1.53,1.72,.13,cream);
          box(x+offset*dir,y,end+dir*.163,1.37,1.58,1,pick(glass),dir===1?0:pi,plane);
          box(x+offset*dir,y,end+dir*.17,.062,1.64,.077,cream);
          box(x+offset*dir,y-.84,end+dir*.2,1.68,.083,.32,concrete);
        }
        box(x,y+1.3,end+dir*.016,13,.042,.044,0x817e75);
      }
      box(x+5.33*dir,h*.48,end+dir*.135,.128,h*.97,.128,iron,0,pole);
      for(let k=0;k<4;k++)box(x+(k-1.5)*.8,.51,end+dir*.11,.71,.24,.085,0x394244);
    }
    for(let u=-14;u<18;u+=10){
      box(x,h+.68,z+u,2.6,1.25,3,concrete);
      box(x,h+1.33,z+u,2.9,.18,3.25,iron);
      box(x,h+2.7,z+u,.065,4,.065,iron);
      for(let j=0;j<3;j++)box(x,h+4.4-j*.42,z+u,.03,.044,1.3,iron);
    }
    for(const s of [side,-side]){
      const front=x-6.5*s;
      const b=(u,y,v,w,ht,d,m)=>box(front-s*v,y,z+s*u,d,ht,w,m);
      const label=(u,y,v,w,ht,t,c,bg)=>sign(front-s*v,y,z+s*u,-pi*s/2,w,ht,t,c,bg);
      for(const u of [-13.5,13.5]){
        b(u,h*.5+1.66,.015,2.83,h-3.6,.038,accent);
      }
      for(let u=-17;u<18;u+=2.95){
        if(store&&s===side&&u<7)continue;
        b(u,.44,.112,.62,.22,.07,0x394244);
        for(let j=-1;j<=1;j++)b(u,.44+j*.048,.152,.59,.019,.016,0x777878);
      }
      for(let u=-15;u<=15;u+=3)b(u,h/2,0,.033,h,.035,0x827d72);
      for(let l=0;l<n;l++){
        const y=2.15+l*3;
        b(0,y+1.29,.005,36,.052,.044,0x797367);
        for(let i=0;i<12;i++){
          if(!l&&store&&side===s&&i<8)continue;
          const u=(i-5.5)*3;
          if(!l&&(i===2||i===9)){
            b(u,1.48,.13,1.68,2.57,.32,iron);
            b(u,1.42,.3,1.31,2.35,.04,blue);
            b(u-.48,1.2,.36,.065,.51,.08,cream);
            b(u+.46,1.4,.341,.23,.47,.063,0x272d32);
            b(u+.46,1.52,.38,.16,.07,.012,0x85aa78);
            for(let row=0;row<4;row++)for(let col=-1;col<=1;col++)b(u+.46+.053*col,1.4-.047*row,.38,.035,.03,.017,concrete);
            b(u,2.52,.332,.78,.13,.073,lamps);
            b(u+1.15,1.57,.097,.63,.94,.13,0x435059);
            for(let j=0;j<7;j++)b(u+.96+noise()*.36,1.32+noise()*.51,.17+j*.005,.16+noise()*.14,.25,.006,pick([cream,0xe5ca84,0xabb9c5]));
            for(const k of [-1,1]){
              b(u+k*1.17,.77,1.32,.055,.94,.055,iron);
              b(u+k*1.17,1.23,.73,.067,.067,1.26,iron);
            }
            b(u,2.93,1,3,.19,2.25,concrete);
            b(u,.13,.8,2.6,.33,1.55,concrete);
            b(u,.07,1.73,2.72,.18,.4,concrete);
            solid(front-s*.8,.13,z+s*u,1.55,.33,2.6);
            solid(front-s*1.73,.07,z+s*u,.4,.18,2.72);
            solid(front-s*.13,1.48,z+s*u,.32,2.57,1.68);
            solid(front-s,2.93,z+s*u,2.25,.19,3);
            continue;
          }
          const rim=rand()<.16?0x89745f:cream;
          b(u,y,.041,1.83,1.66,.102,0x3f4543);
          b(u,y,.094,1.69,1.55,.06,rim);
          box(front-s*.147,y,z+s*u,1.55,1.42,1,pick(glass),-pi*s/2,plane);
          b(u+.2,y,.16,.075,1.45,.05,rim);
          b(u,y-.8,.17,1.83,.078,.36,concrete);
          if(rand()<.4)b(u,y+.51,.16,1.6,.055,.04,rim);
          if(l&&[1,4,7,10].includes(i)){
            const col=[0x697f83,0x948b76,cream,0x905848,0x657864][Math.floor(rand()*5)];
            b(u,y-.99,.62,2.82,.16,1.37,concrete);
            b(u,y-.44,1.22,2.74,.94,.13,col);
            b(u,y-.91,1.29,2.72,.067,.051,iron);
            b(u,y+.09,1.22,2.79,.075,.16,iron);
            for(let k of [-1,1])b(u+1.32*k,y-.43,.64,.105,1.02,1.15,col);
            if(rand()<.42){
              box(front-1.261*s,y+1.05,z+s*u,2.67,1.85,1,pick(glass),-pi*s/2,plane);
              b(u,y+1.61,1.28,2.66,.063,.071,cream);
              for(let k=-2;k<=2;k++)b(u+.65*k,y+1.04,1.27,.066,1.89,.093,cream);
            }else {
              for(let k=-4;k<=4;k++)b(u+.28*k,y-.43,1.3,.026,1.04,.04,iron);
              if(noise()<.27){
                b(u-.54,y+.08,1.42,1.11,.22,.33,0x894834);
                for(let k=0;k<9;k++)b(u-1+noise()*.92,y+.24+noise()*.09,1.39,.175,.2,.26,pick([0x455b24,0x697d3d,0xc62f2b]));
              }
            }
          }else if(rand()<.082){
            b(u+.8,y-1.09,.24,.8,.44,.47,cream);
            b(u+.7,y-1.09,.49,.37,.31,.05,iron);
            for(let j=-3;j<=3;j++)b(u+.7,y-1.09+j*.043,.522,.34,.012,.014,cream);
          }
        }
      }
      for(const u of [-17.79,17.79])b(u,h/2,.152,.135,h,.135,iron);
      if(store&&s===side){
        b(-6,1.87,.31,23.77,3.48,.7,0x383e41);
        b(-6,2.95,1.03,23.97,.19,2,store[2]);
        b(-6,3.42,.67,23.81,.93,.12,store[2]);
        for(let k=0;k<12;k++){
          const u=-16.95+k*1.98;
          if(k%3)box(front-s*.767,1.55,z+s*u,1.85,2.26,1,display[shops.indexOf(store)],-pi*s/2,plane);
          b(u,2.28,.78,1.85,.055,.08,cream);
          b(u,1.42,.78,.045,2.22,.08,cream);
          b(u,2.82,1.69,1.11,.048,.29,lamps);
          b(u,3.98,.49,.038,.038,.93,iron);
          b(u,3.95,.96,.43,.089,.2,iron);
          b(u,3.89,.96,.37,.036,.16,lamps);
          if(k%3===0){
            b(u,1.36,.812,1.73,2.44,.09,iron)
            b(u,1.44,.875,1.54,2.19,.04,0x314453)
            b(u,1.44,.91,.057,2.24,.03,cream)
            b(u+.14,1.27,.97,.05,.51,.08,cream)
            b(u,2.11,.94,.46,.32,.045,0xeee7d7)
            label(u,2.11,.965,.425,.17,store===shops[2]?'7 – 21':'24 ч','#30303a','#eee7d7');
            b(u,.067,1.39,1.85,.074,.9,0x373f42);
            for(let j=0;j<12;j++)b(u,.108,1+j*.071,1.8,.008,.024,0x262731);
          }
          if(k%3)b(u,.74,.8,1.81,.37,.04,store[2]);
        }
        label(-9,3.42,.75,9,.83,store[0],'#fffce7',store[1]);
        label(2,3.42,.75,4.1,.83,store[3],'#fffce7',store[1]);
        solid(front-s*.34,1.25,z-6*s,.7,2.5,24);
      }
      if(side===s) label(16.3,3.03,.22,2.16,.65,'ул. Мира   '+(z< -25?2+s:z<25?6+s:10+s),'white','#19528c');
    }
  }
  const display=[0,1,2].map(type=>{
    const pane=texture(512,640,c=>{
      c.fillStyle=['#392f2a','#48595a','#412920'][type];c.fillRect(0,0,512,640);
      for(let j=0;j<4;j++){
        c.fillStyle='#fffade';c.fillRect(18+j*38,50+j*26,476-j*76,9-j*1.6);
      }
      for(let i=0;i<5;i++){
        const y=222+i*76;
        c.fillStyle='#1f1c19';c.fillRect(0,y,512,12);
        c.fillStyle='#ada69b';c.fillRect(0,y,512,5);
        for(let x=1;x<502;){
          const w=type===2?54:14+noise()*14,h=29+noise()*32;
          if(type===2){
            c.fillStyle=pick(['#c78238','#e2ac68','#a26230']);
            c.beginPath();c.ellipse(x+25,y-17,25,15,-.13,0,2*pi);c.fill();
            c.fillStyle='#f4c985';
            for(let k=0;k<4;k++)c.fillRect(x+10+k*9,y-27,3,14);
          }else{
            c.fillStyle=type===1?pick(['#d0e0e1','#d6d3ba','#8cb5be']):pick(['#9b3931','#6f9257','#b19352','#8d755f','#957849']);
            c.fillRect(x,y-h,w,h);c.fillStyle='#ffffffaa';c.fillRect(x+2,y-h+5,w-4,9);
            c.fillStyle='#292c37';c.fillRect(x+4,y-h+8,w-8,2);
            c.fillStyle='#30272177';c.fillRect(x+w-4,y-h,4,h);
          }
          c.fillStyle='#ffecac';c.fillRect(x,y+3,12,6);x+=w+3;
        }
      }
      const tint=c.createLinearGradient(0,0,0,640);
      tint.addColorStop(0,'#91bacb8c');tint.addColorStop(.63,'#7fadc547');tint.addColorStop(1,'#0e1a239c');
      c.fillStyle=tint;c.fillRect(0,0,512,640);
    });
    return new T.MeshStandardMaterial({map:pane,roughness:.13,metalness:.27,emissiveMap:pane,emissive:0x494949});
  });
  const shops=[['ПРОДУКТЫ','#9d372b',0x9d372b,'24 ЧАСА'],['АПТЕКА','#137355',0x137355,'✚  24'],['ПЕКАРНЯ','#985526',0x985526,'КОФЕ']];
  for(const s of [-1,1]){
    for(const [i,z] of [-49,-5,50].entries()){
      block(21*s,z,s,i===2?8:5,i===2?null:shops[i+(s>0?1:0)],i===0?0xcacabf:i===1?0xffe6ce:0xe9eff5);
      tile(12*s,-.067,z,5,.2,37,paving);
      solid(12*s,-.067,z,5,.2,37);
      tile(43*s,-.12,z,31,.18,38,paving);
      block(87*s,z,-s,i===1?9:5,null,s===1?0xf5cba7:0xd9d3be);
      for(let j=-15;j<=15;j+=6){
        const x=s*54;
        box(x,1.27,z+j,7,2.7,5.9,0xa19784);
        solid(x,1.27,z+j,7,2.7,5.9);
        box(x,2.69,z+j,7.37,.17,6,iron);
        for(const k of [-1,1]){
          box(x+s*3.55,1.16,z+j+k*1.09,.19,2.35,2.14,k*j%3?0x625e52:0x6d4740);
          box(x+s*3.69,1.24,z+j+k*.23,.11,.21,.08,iron);
        }
        tree(31*s,0,z+j,6+rand()*5);
        tree(76*s,0,z+j,7+rand()*5);
      }
      box(s*39,.017,z,5.91,.083,5.14,0xc3a77c);
      for(let k=-2;k<=2;k++){
        const x=s*39;
        if(Math.abs(k)===2)box(x,.22,z+k*1.3,6,.37,.13,k%2?red:blue);
        if(Math.abs(k)===2)box(x+s*5.4,1.27,z+k*.6,.1,2.7,.1,blue);
      }
      for(const q of [-1,1]){
        const swing=39*s+q*.82;
        box(swing,.52,z-7,1.04,.1,.48,red);
        for(const k of [-1,1])box(swing+k*.45,1.65,z-7,.027,2.27,.027,iron);
        for(const k of [-1,1])box(39*s+q*1.74,1.37,z-7+k*.46,.083,2.97,.083,blue,pi/2,pole,0xffffff,k*-.31);
      }
      box(39*s,2.78,z-7,3.7,.141,.15,red);
      solid(39*s,1.33,z-7,3.6,2.66,.47);
      for(const k of [-1,1]){
        box(s*39+k*3,.22,z,.12,.38,5.36,blue);
        box(s*44.4,1.27,z+1.2*k,.14,2.6,.14,red);
      }
      for(let j=0;j<8;j++)box(s*44.4,.28+j*.32,z,.11,.09,2.55,0xd3a13a);
      solid(s*44.4,1.31,z,.14,2.7,2.6);
      for(const k of [-1,1]) tree(44*s,0,z+12*k,10+rand()*4);
    }
    for(let j=-96;j<=96;j+=7){
      tree(s*100,0,j,11+rand()*6);
      tree(j,0,s*99,9+rand()*8);
    }
    for(const z of [-63,-54,-35,-24,-13,1,12,34,48,62,85]){
      if(s>0&&z===1)continue;
      tree(10.47*s,0,z,6+rand()*5);
    }
    for(const z of [-62,-42,-23,-4,12,34,53,71,91]){
      const x=s*6.37;
      solid(x,3.85,z,.23,7.8,.23);
      box(x,3.85,z,.135,7.8,.135,iron,0,pole);
      box(x,.44,z,.28,.96,.28,concrete,0,pole);
      box(x-s*1.03,7.82,z,.097,2.34,.097,iron,0,pole,0xffffff,1.28*s);
      box(x-s*2.35,8.15,z,1.17,.23,.39,iron);
      box(x-s*2.35,8.02,z,1.06,.08,.33,lamps);
      if(z!==91)for(let k=0;k<6;k++){
        const off=k/6, end=off+1/6,L=({[-62]:20,[-42]:19,[-23]:19,[-4]:16,12:22,34:19,53:18,71:20})[z];
        const a=7.6-Math.sin(pi*off)*.72,b=7.6-Math.sin(pi*end)*.72;
        box(x,(a+b)/2,z+L*(off+end)/2,.023,Math.hypot(L/6,b-a),.023,0x292d2c,pi/2,pole,0xffffff,Math.atan2(L/6,b-a));
      }
    }
    for(const z of [-60,-39,-9,41,57]){
      if(s===1&&z===-9)continue;
      const x=s>0&&z<0?71.05:4.44*s;
      park(x,z,s>0?0:pi);
    }
  }
  for(const s of [-1,1]){
    for(const z of [-60,-44,-16,5.5,38,53]){
      const x=10.6*s
      for(const k of [-1,1]){
        box(x,.26,z+.83*k,.62,.48,.085,iron)
        box(x+s*.29,.61,z+.83*k,.055,.83,.07,iron)
      }
      for(let j=0;j<5;j++)box(x+(j-2)*.126,.52,z,.112,.065,2.12,0x945634)
      for(let j=0;j<3;j++)box(x+s*.29,.68+j*.136,z,.078,.115,2.12,0xac6941)
      solid(x,.5,z,.65,1,2.12)
      box(x,.41,z+1.53,.39,.78,.39,iron)
      box(x,.82,z+1.53,.45,.06,.45,0x232e32)
      solid(x,.4,z+1.53,.41,.8,.41)
    }
    for(const z of [-54,-35,-24,-13,12,34,48,62,85]){
      box(s*10.47,.062,z,1.44,.06,1.44,0x594b39)
      for(const k of [-1,1]){
        box(s*10.47+k*.76,.123,z,.1,.19,1.62,concrete)
        box(s*10.47,.123,z+k*.76,1.44,.19,.1,concrete)
      }
    }
    for(const z of [-78,76]){
     for(let j=0;j<5;j++){
      const x=s*(23+j*16)
      const h=21+(j%3)*5
      tile(x,h/2,z<0?-127:127,15,h,13,wall)
      for(let l=0;l<h/3;l++)for(let m=-2;m<3;m++)box(x+m*2.7,l*3+1.6,z<0?-120.42:120.42,1.68,1.45,.2,0x56606a)
     }
    }
  }
  // Bus shelter
  for(const z of [-34,-28]){
    for(const x of [-9.2,-7.2])box(x,1.33,z,.095,2.6,.094,blue);
    box(-8.2,1.14,z,2,1.78,.09,0x607a85);
    solid(-8.2,1.14,z,2,1.78,.09);
  }
  box(-9.18,1.23,-31,.16,2.35,6,0x607a85);
  solid(-9.18,1.23,-31,.16,2.35,6);
  box(-8.22,2.65,-31,2.57,.24,6.45,blue);
  sign(-6.91,2.56,-31,pi/2,3.69,.55,'ул. Мира','white','#165c93');
  for(let k=-2;k<=2;k++)box(-9.02,1.35,-31+k*1.14,.095,2.48,.076,blue);
  box(-8.98,1.58,-32.72,.079,1.11,.86,0xe7e2d1);
  sign(-8.927,1.97,-32.72,pi/2,.84,.24,'АВТОБУС','white','#19528c');
  for(const [i,t] of ['3   Вокзал','6   Рынок','12   Завод'].entries()){
    sign(-8.927,1.71-i*.23,-32.72,pi/2,.76,.169,t,'#24364a','#f7f2e7');
    for(let k=0;k<8;k++)box(-8.926,1.603-i*.23,-33.06+k*.095,.014,.024,.065,iron);
  }
  for(let k=0;k<4;k++)box(-8.96+k*.14,.55,-31,.122,.11,5,0xa06538);
  solid(-8.75,.55,-31,.54,.11,5);
  for(const z of [-33,-29])box(-8.74,.28,z,.48,.54,.12,iron);
  // Post box
  box(7.5,.4,-49,.14,.8,.14,iron);
  box(7.5,1.18,-49,.75,.98,.46,0x045cf1);
  box(7.5,1.7,-49,.81,.1,.54,0x0349c5);
  box(7.5,1.47,-48.757,.56,.091,.044,0x161f2b);
  sign(7.5,1.2,-48.755,0,.65,.19,'ПОЧТА','white','#0754d3');
  box(7.5,.94,-48.758,.44,.18,.029,cream);
  solid(7.5,.9,-49,.79,1.8,.53);
  for(const [m,group] of batches)for(const [geo,items] of group){
    const cells=new Map()
    for(const entry of items){
      const pos=entry[0].elements
      const key=items.length>1200?Math.floor((pos[12]+12)/24)+','+Math.floor((pos[14]+18)/40):'all'
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(entry)
    }
    for(const items of cells.values()){
    // Keep broad silhouettes. Cull smaller pieces, sorted by size, with a single instance count change per cell.
    for(const entry of items){
      const e=entry[0].elements;
      const a=[Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10])].sort((a,b)=>a-b);
      entry[2]=a[1]>.33||a[2]>3.3?2:a[1]>.062||a[2]>1.71?1:0;
    }
    items.sort((a,b)=>b[2]-a[2]);
    const mesh=new T.InstancedMesh(geo,m,items.length);
    items.forEach(([matrix,c],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(c))});
    mesh.receiveShadow=true;mesh.castShadow=m===paint;
    scene.add(mesh);
    if(cells.size>1){
      mesh.computeBoundingSphere();
      lod.push({mesh,near:items.length,mid:items.filter(i=>i[2]>0).length,far:items.filter(i=>i[2]>1).length});
    }
    }
  }
  // Keep the original cells and their distance thresholds. Pack immutable
  // slices into a single draw for each view, and another for the shadow pass.
  const chunks=[], matrix=new T.Matrix4(), frustum=new T.Frustum();
  let capacity=0;
  for(const cell of lod){
    const m=cell.mesh;
    if(m.material!==paint||m.geometry!==cube)continue;
    scene.remove(m);
    capacity+=cell.near;
    const groups=new Map();
    for(let i=0;i<cell.near;i++){
      m.getMatrixAt(i,matrix);
      const e=matrix.elements;
      const key=Math.floor(e[12]/6)+','+Math.floor(e[14]/7);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(i);
    }
    for(const indices of groups.values()){
      const a=new Float32Array(indices.length*16),b=new Float32Array(indices.length*3);
      const bounds=new T.Box3(),part=new T.Box3();
      indices.forEach((i,j)=>{
        m.getMatrixAt(i,matrix);
        matrix.toArray(a,j*16);
        b.set(m.instanceColor.array.subarray(i*3,i*3+3),j*3);
        part.min.setScalar(-.5);part.max.setScalar(.5);
        bounds.union(part.applyMatrix4(matrix));
      });
      chunks.push({m,a,b,bounds,indices,main:0,depth:0});
    }
  }
  function hidden({min,max},p){
    for(const {x,z,h} of walls){
      const face=x+Math.sign(p.x-x)*6.45;
      if(p.x<face?min.x<=face:max.x>=face)continue;
      if(Math.abs(p.x-x)<6.55)continue;
      const a=(face-p.x)/(min.x-p.x), b=(face-p.x)/(max.x-p.x);
      if(a<=0||b<=0||a>=1||b>=1)continue;
      const dz=p.z-z;
      if(Math.abs(dz+a*(min.z-p.z))>=17.95||Math.abs(dz+a*(max.z-p.z))>=17.95||
         Math.abs(dz+b*(min.z-p.z))>=17.95||Math.abs(dz+b*(max.z-p.z))>=17.95)continue;
      if(p.y+Math.max(a*(max.y-p.y),b*(max.y-p.y))<h&&
         p.y+Math.min(a*(min.y-p.y),b*(min.y-p.y))>-.06)return true;
    }
    return false;
  }
  function makeBatch(depth){
    const batch=new T.InstancedMesh(cube,paint,capacity);
    batch.setColorAt(0,new T.Color());
    batch.frustumCulled=false;batch.castShadow=depth;batch.receiveShadow=!depth;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.instanceColor.setUsage(T.DynamicDrawUsage);
    if(depth){
      batch.onBeforeRender=()=>{batch.count=0};
      batch.onAfterRender=()=>{batch.count=batch.userData.total};
    }
    batch.boundingSphere=new T.Sphere(new T.Vector3(),180);
    scene.add(batch);
    const key=depth?'depth':'main';
    const lastMatrix=new T.Matrix4()
    let lastLod=-1
    const lightCrop=new T.Matrix4()
    return camera=>{
      if(camera){
        matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
        if(depth&&sun.shadow.map?.scissorTest){
          const {width,height,scissor:r}=sun.shadow.map
          lightCrop.set(width/r.z,0,0,(width-r.x*2-r.z)/r.z,
                        0,height/r.w,0,(height-r.y*2-r.w)/r.w,
                        0,0,1,0,0,0,0,1)
          matrix.premultiply(lightCrop)
        }
        if(lastLod===lodVersion && matrix.equals(lastMatrix))return
        lastLod=lodVersion;lastMatrix.copy(matrix)
        frustum.setFromProjectionMatrix(matrix)
      }
      let dirty=false,total=0;
      for(const c of chunks){
        const {m,bounds,indices}=c;
        let count=0;
        if(m.visible&&(depth?m.castShadow&&(!camera||frustum.intersectsBox(bounds)):frustum.intersectsBox(bounds)&&!hidden(bounds,camera.position))){
          count=indices.length;
          if(indices[count-1]>=m.count){
            let lo=0;
            while(lo<count){const k=(lo+count)>>1;if(indices[k]<m.count)lo=k+1;else count=k}
          }
        }
        if(c[key]!==count){dirty=true;c[key]=count}
        total+=count;
      }
      batch.visible=total>0;
      if(!dirty)return;
      let offset=0;
      for(const c of chunks)if(c[key]){
        batch.instanceMatrix.array.set(c.a.subarray(0,c[key]*16),offset*16);
        batch.instanceColor.array.set(c.b.subarray(0,c[key]*3),offset*3);
        offset+=c[key];
      }
      for(const attr of [batch.instanceMatrix,batch.instanceColor]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,total*attr.itemSize);attr.needsUpdate=true;
      }
      batch.count=batch.userData.total=total;
    };
  }
  const draw=makeBatch(false),shadow=makeBatch(true);
  const sun=scene.children.find(o=>o.isDirectionalLight&&o.castShadow);
  scene.userData.cityOccludes=hidden;
  const previous=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,scene,camera,target){
    previous.call(this,renderer,scene,camera,target);
    if(!sun)shadow(null);
    else if(sun.shadow.needsUpdate||sun.shadow.autoUpdate){
      sun.shadow.updateMatrices(sun);
      shadow(sun.shadow.camera);
    }
    draw(camera);
  };
  const lighting=evening=>{
    display.forEach(m=>m.emissive.setHex(evening?0xffd69f:0x343434));
    glass.forEach((m,i)=>{
      m.emissive.setHex(evening&&i%3===0?(i===6?0xffdfae:0xffae63):0x000000);
      m.emissiveIntensity=i===3?4:2.6;
    });
    lamps.emissive.setHex(evening?0xffcd72:0x080604);
    lamps.emissiveIntensity=evening?3:1;
  }
  let lodVersion=0,previousQuality=-1
  const lodPosition=new T.Vector3(Infinity,Infinity,Infinity)
  lighting.update=(camera,q=1)=>{
    const p=camera.position;
    if(previousQuality===q&&lodPosition.equals(p))return
    previousQuality=q;lodPosition.copy(p)
    for(const {mesh,near,mid,far} of lod){
      const d=mesh.boundingSphere.center.distanceTo(p)-mesh.boundingSphere.radius;
      const scale=[.58,1,1.35,1.8][q];
      const count=d<12*scale?near:d<32*scale?mid:far
      if(count!==mesh.count||mesh.visible!==(d<86*scale+22)||mesh.castShadow!==(mesh.material===paint&&d<44))lodVersion++
      mesh.count=count;
      mesh.visible=d<86*scale+22;
      mesh.castShadow=mesh.material===paint&&d<44;
    }
    for(const o of smallSigns)o.visible=o.position.distanceToSquared(p)<(o.scale.x*o.geometry.parameters.width>2?15800:4600);
  };
  return lighting;
}
