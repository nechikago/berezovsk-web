// Distances in metres, simulation step in seconds. All samples live next to the game.
export function sound() {
  const clamp=x=>Math.max(0,Math.min(1,x));
  const bank={},voices={};
  const motors=['e0','e1','e2','e3','e4','e5'];
  const sustained=[...motors,'city','road','slide'];
  let ctx,main,pan,cabin,carBus,street;
  let wasDriving=false,wasGrounded=true,step=0,stepNo=0;
  let speed=0,rpm=850,load=0,gear=1,shift=0,lastImpact=0,cooldown=0,keyTime=-5;

  function play(name,level,pitch=1,dest=main,repeat=false,delay=0) {
    if(!ctx||!bank[name])return;
    const src=ctx.createBufferSource(), gain=ctx.createGain();
    src.buffer=bank[name]; src.loop=repeat;
    src.playbackRate.value=pitch; gain.gain.value=level;
    src.connect(gain);gain.connect(dest);
    src.onended=()=>{src.disconnect();gain.disconnect()};
    src.start(ctx.currentTime+delay);
    if(repeat)voices[name]={level:gain.gain,pitch:src.playbackRate};
  }
  async function loadSample(name){
    try {
      const url='./audio/'+name+'.wav';const request=await fetch(window.berezovskAsset?.(url)??url);
      if(!request.ok)throw Error(request.statusText);
      bank[name]=await ctx.decodeAudioData(await request.arrayBuffer());
      if(sustained.includes(name))play(name,0,1,name==='city'?street:carBus,true);
    }catch(err){console.warn('Пропущен звук '+name,err)}
  }
  function start(){
    if(ctx){if(ctx.state==='suspended')ctx.resume();return}
    if(!window.AudioContext)return;
    ctx=new AudioContext();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-10;limiter.ratio.value=5;limiter.knee.value=9;
    limiter.connect(ctx.destination);
    main=ctx.createGain();main.gain.value=0;main.connect(limiter);
    pan=ctx.createStereoPanner();pan.connect(main);
    cabin=ctx.createBiquadFilter();cabin.type='lowpass';cabin.connect(pan);
    carBus=ctx.createGain();carBus.connect(cabin);
    street=ctx.createBiquadFilter();street.type='lowpass';street.connect(main);
    ['door','start','step0','step1',...sustained,'shift','smash','step2','step3'].forEach(loadSample);
    ctx.resume();
  }
  function door(){play('door',.65,.96+Math.random()*.08)}

  const targets=new WeakMap()
  function update(s,dt,cockpit,volume,yaw=0) {
    if(!ctx)return;
    const t=ctx.currentTime, driving=s.driving, inside=driving&&cockpit;
    const smooth=(param,val,tau=.035)=>{
      if(targets.get(param)===val)return
      targets.set(param,val);param.setTargetAtTime(val,t,tau)
    };
    smooth(main.gain,clamp(volume),.016);
    if(!volume||dt<=0)return;
    const loop=(name,level,pitch)=>{
      const v=voices[name];if(!v)return;
      smooth(v.level,level);smooth(v.pitch,pitch,.024);
    };
    const dx=s.car.x-s.player.x,dz=s.car.z-s.player.z;
    const dist=driving?0:Math.hypot(dx,dz);
    smooth(pan.pan,driving?0:.88*(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(dist,.25));
    smooth(carBus.gain,driving?1:1/(1+(dist*.24)**1.68));
    smooth(cabin.frequency,inside?1750:15000/(1+.08*dist),.085);
    smooth(street.frequency,inside?1050:4450,.16);
    loop('city',inside?.042:.135,.91);
    const v=Math.abs(s.speed);
    if(driving&&!wasDriving){
      play('start',.51,.99,carBus,false,.26);
      keyTime=t;gear=s.gear;
    }
    if(driving&&s.gear!==gear){
      play('shift',.32,1+Math.random()*.08,carBus);
      shift=.19;
    }
    shift=Math.max(0,shift-dt);
    const acceleration=(v-speed)/dt;
    const target=clamp(.17+acceleration*.17+(s.rpm-rpm)/dt*.00012);
    load+=(target-load)*(1-Math.exp(-dt*9));
    // Keep fundamental frequencies aligned across adjacent layers.
    const rev=clamp((s.rpm-900)/8100),blend=5*Math.pow(rev,.68);
    const freq=40+147*rev;
    const power=driving?clamp((t-keyTime-.72)*2.1):0;
    const gain=power*(.18+.13*load+.086*rev)*(shift>0?.58:1);
    motors.forEach((name,i)=>{
      const weight=Math.cos(Math.min(1,Math.abs(i-blend))*Math.PI*.5);
      loop(name,gain*weight,Math.max(.5,freq/[43,59,64,70,73,76][i]));
    });
    loop('road',clamp(v/27)**.7*(inside?.14:.24),.68+clamp(v/44)*.85);
    loop('slide',clamp(s.skid)*clamp(v/4)*.36,.79+.31*clamp(v/20)+s.skid*.08);
    if(s.impact>lastImpact+.04&&t>=cooldown) {
      play('smash',.14+.7*s.impact,.84+Math.random()*.24,carBus);
      cooldown=t+.29;
    }
    if(!driving&&s.grounded){
      const moving=s.walkSpeed>.3;
      if(moving)step-=dt*Math.min(3.28,1+s.walkSpeed*.37);
      else step=0;
      if(!wasGrounded||(moving&&step<=0)){
        const x=Math.abs(s.player.x),z=s.player.z
        const grassy=x>14.5&&Math.abs(x-68)>8.5&&Math.abs(z-24)>4.5&&Math.abs(Math.abs(z)-77)>4.5&&s.player.y<.01
        const paved=s.player.y>.015
        play('step'+stepNo,(wasGrounded?.21+.017*s.walkSpeed:.47)*(grassy?.68:1),(.89+Math.random()*.18)*(grassy?.69:paved?1.18:.91));
        stepNo=(stepNo+1+Math.floor(Math.random()*3))%4;step=1;
      }
    }
    speed=v;rpm=s.rpm;gear=s.gear;lastImpact=s.impact;
    wasDriving=driving;wasGrounded=s.grounded;
  }
  return {start,update,door};
}
