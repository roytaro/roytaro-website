/* Worlding — autonomous sound field. Original procedural synthesis; no audio files or external dependencies. */
(function () {
  'use strict';
  var btn=document.getElementById('w-sound'), stage=document.getElementById('w-stage'), canvas=document.getElementById('w-canvas');
  if(!btn||!stage||!canvas)return;
  var lang=document.documentElement.lang, labels=lang==='ja'?['音：OFF','音：ON','音響を有効にする','音響を無効にする','このブラウザでは音響を利用できません']:lang==='zh-Hant'?['聲音：OFF','聲音：ON','啟用聲音','關閉聲音','此瀏覽器無法使用聲音']:['Sound off','Sound on','Enable sound','Disable sound','Sound unavailable in this browser'];
  // Granular synthesis: short irregular particles, filtered noise, mineral resonance,
  // spatial diffusion and silence. Both playback paths use the same sound material.
  function renderField(kind,st){
    var R=Math.random,range=(a,b)=>a+(b-a)*R(),rate=22050,tau=Math.PI*2;
    var tidal=st&&st.tide&&Number.isFinite(st.tide.normalized)?1+.12*(Math.max(0,Math.min(1,st.tide.normalized))-.5):1;
    var duration=(kind==='silence'?range(10,25):kind==='rare'?range(26,34):range(22,29))*tidal;
    var n=Math.floor(rate*duration),left=new Float32Array(n),right=new Float32Array(n);
    if(kind==='silence')return {rate:rate,duration:n/rate,left:left,right:right};
    var profiles={
      subterranean:{lo:100,hi:650,noise:.80,density:26,min:.035,max:.22,amp:.13,bed:.018,space:.32},
      light:{lo:450,hi:2100,noise:.77,density:23,min:.014,max:.105,amp:.115,bed:.010,space:.48},
      material:{lo:350,hi:3200,noise:.95,density:34,min:.009,max:.085,amp:.16,bed:.012,space:.18},
      rare:{lo:180,hi:1750,noise:.64,density:32,min:.025,max:.17,amp:.105,bed:.014,space:.58}
    },p=profiles[kind]||profiles.light;
    function particle(at,d,f,amp,pan,noise){
      var offset=Math.max(0,Math.floor(at*rate)),len=Math.min(n-offset,Math.max(1,Math.floor(d*rate)));
      if(len<2)return;
      var z=0,z2=0,phase=range(0,tau),phase2=range(0,tau),step=tau*f/rate;
      var a=1-Math.exp(-tau*Math.min(6000,f*1.8)/rate),b=1-Math.exp(-tau*Math.max(35,f*.48)/rate);
      var gl=Math.sqrt((1-pan)*.5),gr=Math.sqrt((1+pan)*.5),detune=range(1.23,1.82),bend=range(-.12,.12);
      var attack=range(.10,.28),release=range(.55,.88);
      for(var k=0;k<len;k++){
        var u=k/(len-1),e=Math.min(1,u/attack,(1-u)/release);e=Math.max(0,e);e=e*e*(3-2*e);
        z+=a*((R()*2-1)-z);z2+=b*(z-z2);
        phase+=step*(1+bend*u);phase2+=step*detune;
        var x=((z-z2)*2.5*noise+(Math.sin(phase)*.72+Math.sin(phase2)*.28)*(1-noise))*amp*e;
        left[offset+k]+=x*gl;right[offset+k]+=x*gr;
      }
    }
    // Diffuse wind/mineral dust, without a continuous pitched oscillator.
    var z=0,z2=0,z3=0,slow=range(.09,.23),phase=range(0,tau);
    for(var i=0;i<n;i++){
      z+=.065*((R()*2-1)-z);z2+=.008*(z-z2);z3+=.12*((R()*2-1)-z3);
      var breath=.2+.8*Math.pow(.5+.5*Math.sin(i/rate*tau*slow+phase),2),v=(z-z2)*p.bed*breath;
      left[i]=v+z3*p.bed*.13;right[i]=v-z3*p.bed*.13;
    }
    // Clusters with irregular gaps and size distributions, not a clocked beat.
    var at=.025,center=range(p.lo,p.hi),clusterEnd=0,clusterScale=1;
    while(at<duration-.25){
      if(at>=clusterEnd){center=range(p.lo,p.hi);clusterScale=range(.45,1.4);clusterEnd=at+range(.4,2.8);}
      var d=range(p.min,p.max)*range(.6,1.5),f=Math.max(80,Math.min(4200,center*Math.exp(range(-.9,.9))));
      var shape=kind==='rare'?Math.pow(Math.sin(Math.PI*at/duration),.8)*.8+.2:1;
      particle(at,d,f,p.amp*range(.25,1.15)*clusterScale*shape,range(-.85,.85),p.noise);
      if(R()<.20)particle(at+range(.012,.045),d*range(.5,1.6),f*range(.7,1.35),p.amp*.42,range(-.9,.9),Math.min(.99,p.noise+.08));
      at+=range(.22,2.15)/p.density/clusterScale;
      if(at>=clusterEnd&&R()<.48)at+=range(.25,1.6);
    }
    // An immediate soft cloud on activation, audible even on a phone speaker.
    if(kind==='light')for(var j=0;j<20;j++)particle(.035+j*range(.009,.022),range(.045,.18),range(650,1700),range(.08,.18),range(-.65,.65),.84);
    // A short, non-periodic stereo diffusion tail; attenuated, not metallic.
    var dryL=left.slice(),dryR=right.slice(),taps=[.041,.073,.119,.181,.263,.397,.613];
    for(var j=0;j<taps.length;j++){
      var delay=Math.floor(taps[j]*rate*range(.94,1.06)),gain=p.space*[.42,.31,.23,.17,.11,.075,.045][j];
      for(var i=delay;i<n;i++){left[i]+=dryR[i-delay]*gain;right[i]+=dryL[i-delay]*gain;}
    }
    // Keep headroom, preserve transient dynamics, avoid abrupt field boundaries.
    var peak=0;
    for(var i=0;i<n;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
    var scale=Math.min(2.5,.46/Math.max(.001,peak));
    for(var i=0;i<n;i++){
      var fade=Math.min(1,i/(rate*.025),(n-1-i)/(rate*.9));
      left[i]=Math.tanh(left[i]*scale)*fade;right[i]=Math.tanh(right[i]*scale)*fade;
    }
    return {rate:rate,duration:n/rate,left:left,right:right};
  }
  // Native media path for iOS/iPadOS and explicit ?audio=media diagnostics.
  // PCM is synthesized locally; no network audio files, and no AudioContext.
  var appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/i.test(navigator.userAgent));
  function nativeSound(){
    var player=document.createElement('audio'), running=false, generation=0, url=null, timer=null, rareKey='', first=true;
    var R=Math.random, range=(a,b)=>a+(b-a)*R(), rate=22050, tau=Math.PI*2;
    var statusLabels=lang==='ja'?['音：起動中','音：ON','音：沈黙','音：再試行','音：OFF']:lang==='zh-Hant'?['聲音：啟動中','聲音：ON','聲音：沉默','聲音：重試','聲音：OFF']:['Sound starting','Sound on','Sound: silence','Sound: retry','Sound off'];
    player.preload='none';player.setAttribute('playsinline','');player.hidden=true;stage.appendChild(player);
    function label(i){btn.textContent=statusLabels[i];btn.setAttribute('aria-pressed',String(i===1||i===2));btn.setAttribute('aria-label',i===1||i===2?labels[3]:labels[2]);btn.title=statusLabels[i];}
    function clearURL(){if(url){URL.revokeObjectURL(url);url=null;}}
    function stop(error){generation++;running=false;clearTimeout(timer);player.onended=null;player.onplaying=null;player.onerror=null;try{player.pause();player.removeAttribute('src');player.load();}catch(e){}clearURL();label(error?3:4);}
    function state(){try{return canvas.getAttribute('aria-label')&&window.Worlding?window.Worlding.stateAt(window.Worlding.index):null;}catch(e){return null;}}
    function field(){
      var st=state();if(first){first=false;return 'light';}
      if(st&&st.rare){var key=String(st.seed)+':'+st.index;if(key!==rareKey){rareKey=key;return 'rare';}}
      var u=R();return u<.25?'subterranean':u<.45?'light':u<.65?'material':u<.66?'rare':'silence';
    }
    function wav(kind){
      var f=renderField(kind,state()),n=f.left.length,rate=f.rate;
      var buf=new ArrayBuffer(44+n*4),v=new DataView(buf);
      function str(off,s){for(var k=0;k<s.length;k++)v.setUint8(off+k,s.charCodeAt(k));}
      str(0,'RIFF');v.setUint32(4,36+n*4,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);
      v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*4,true);
      v.setUint16(32,4,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*4,true);
      for(var i=0;i<n;i++){v.setInt16(44+i*4,Math.round(f.left[i]*32767),true);v.setInt16(46+i*4,Math.round(f.right[i]*32767),true);}
      return new Blob([buf],{type:'audio/wav'});
    }
    function next(){
      if(!running||document.hidden||stage.hidden){stop(false);return;}
      var token=++generation,kind=field(),old=url;
      try{
        url=URL.createObjectURL(wav(kind));player.src=url;if(old)URL.revokeObjectURL(old);
        player.muted=false;
        player.onplaying=function(){if(token!==generation)return;clearTimeout(timer);label(kind==='silence'?2:1);};
        player.onended=function(){if(running&&token===generation)next();};
        player.onerror=function(){if(token===generation)stop(true);};
        // Directly called from the Sound button on first activation; reuse the same media element.
        label(0);timer=setTimeout(()=>{if(token===generation&&player.currentTime<.05)stop(true);},6500);
        var p=player.play();if(p&&p.catch)p.catch(()=>{if(token===generation)stop(true);});
      }catch(e){if(old)URL.revokeObjectURL(old);stop(true);}
    }
    btn.addEventListener('click',()=>{
      if(running){stop(false);return;}
      if(document.hidden||stage.hidden)return;
      try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch(e){}
      running=true;first=true;rareKey='';next();
    });
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(false);});
    window.addEventListener('pagehide',()=>stop(false));
    document.getElementById('w-exit')?.addEventListener('click',()=>stop(false));
    new MutationObserver(()=>{if(stage.hidden)stop(false);}).observe(stage,{attributes:true,attributeFilter:['hidden']});
    label(4);
  }
  if(appleMobile||new URLSearchParams(location.search).get('audio')==='media'||!(window.AudioContext||window.webkitAudioContext)){nativeSound();return;}
  var AC=window.AudioContext||window.webkitAudioContext, active=null, serial=0, pending=false, lastRare='', rarePending=false;
  var random=Math.random, between=(a,b)=>a+(b-a)*random(), clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  function ui(on){btn.textContent=labels[on?1:0];btn.setAttribute('aria-pressed',String(on));btn.setAttribute('aria-label',labels[on?3:2]);btn.title=labels[on?3:2];}
  ui(false);
  if(!AC){btn.disabled=true;btn.title=labels[4];btn.setAttribute('aria-label',labels[4]);return;}
  function own(s,node){s.nodes.add(node);return node;}
  function track(s,source,chain,end){
    own(s,source);chain.forEach(n=>own(s,n));
    source.onended=function(){[source].concat(chain).forEach(n=>{try{n.disconnect();}catch(e){}s.nodes.delete(n);});};
    source.stop(end);
  }
  function currentState(){
    if(!canvas.getAttribute('aria-label')||!window.Worlding)return null;
    try{return window.Worlding.stateAt(window.Worlding.index);}catch(e){return null;}
  }
  function choose(s){
    if(rarePending){rarePending=false;return 'rare';}
    var u=random();return u<.25?'subterranean':u<.45?'light':u<.65?'material':u<.66?'rare':'silence';
  }
  function sound(s,kind){
    var field=renderField(kind,currentState());
    if(kind==='silence')return field.duration;
    var c=s.ctx,b=c.createBuffer(2,field.left.length,field.rate),o=c.createBufferSource(),t=c.currentTime+.04;
    b.getChannelData(0).set(field.left);b.getChannelData(1).set(field.right);o.buffer=b;o.connect(s.bus);
    o.start(t);track(s,o,[],t+field.duration+.02);return field.duration;
  }
  function cycle(s){
    if(active!==s||document.hidden||stage.hidden)return;
    if(s.ctx.state!=='running'){disable();return;}
    var kind=s.first?'light':choose(s),d;
    s.first=false;
    try{d=sound(s,kind);}catch(e){disable();return;}
    s.timer=setTimeout(()=>cycle(s),(d+between(1.6,5))*1000);
  }
  function dispose(s){
    if(!s)return;clearTimeout(s.timer);clearTimeout(s.unlockTimer);
    try{var p=s.master.gain,t=s.ctx.currentTime;p.cancelScheduledValues(t);p.setTargetAtTime(0,t,.025);}catch(e){}
    setTimeout(()=>{s.nodes.forEach(n=>{try{if(typeof n.stop==='function')n.stop();}catch(e){}try{n.disconnect();}catch(e){}});s.nodes.clear();try{var p=s.ctx.close();if(p&&p.catch)p.catch(()=>{});}catch(e){}},150);
  }
  function disable(){
    serial++;pending=false;rarePending=false;var s=active;active=null;ui(false);dispose(s);
  }
  function enable(){
    if(active||pending||document.hidden||stage.hidden)return;
    var id=++serial,c=null,s=null;pending=true;ui(false);btn.textContent=lang==='ja'?'音：起動中':lang==='zh-Hant'?'聲音：啟動中':'Sound starting';
    try{
      c=new AC();var bus=c.createGain(),lim=c.createDynamicsCompressor(),master=c.createGain(),hp=c.createBiquadFilter();
      hp.type='highpass';hp.frequency.value=40;hp.Q.value=.707;lim.threshold.value=-22;lim.knee.value=12;lim.ratio.value=8;lim.attack.value=.015;lim.release.value=.35;
      master.gain.value=.55;bus.connect(hp);hp.connect(lim);lim.connect(master);master.connect(c.destination);
      s={ctx:c,bus:bus,master:master,nodes:new Set([bus,hp,lim,master]),timer:null,noise:null,first:true,unlockTimer:null};
      active=s;
      // Schedule the opening field during the gesture; some mobile browsers
      // need both resume and source.start to occur within that gesture.
      var openingDuration=sound(s,'light');s.first=false;
      s.unlockTimer=setTimeout(()=>{if(id===serial&&pending)disable();},4500);
      // resume is called synchronously inside the user's click (Safari/iOS).
      Promise.resolve(c.resume()).then(()=>{
        if(id!==serial||active!==s)return;pending=false;clearTimeout(s.unlockTimer);
        if(c.state!=='running'||document.hidden||stage.hidden){disable();return;}
        ui(true);
        var st=currentState();if(st&&st.rare){rarePending=true;lastRare=String(st.seed)+':'+st.index;}
        s.timer=setTimeout(()=>cycle(s),(openingDuration+between(1.6,5))*1000);
      }).catch(()=>{if(id===serial)disable();});
    }catch(e){if(active===s&&s){disable();}else{if(c)try{c.close();}catch(e2){}pending=false;ui(false);}}
  }
  btn.addEventListener('click',()=>{if(active||pending)disable();else enable();});
  new MutationObserver(()=>{
    if(!active)return;var st=currentState();if(st&&st.rare){var key=String(st.seed)+':'+st.index;if(key!==lastRare){lastRare=key;rarePending=true;}}
  }).observe(canvas,{attributes:true,attributeFilter:['aria-label']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)disable();});
  window.addEventListener('pagehide',disable);
  document.getElementById('w-exit')?.addEventListener('click',disable);
  new MutationObserver(()=>{if(stage.hidden)disable();}).observe(stage,{attributes:true,attributeFilter:['hidden']});
})();
