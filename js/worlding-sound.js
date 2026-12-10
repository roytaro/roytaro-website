/* Worlding — autonomous sound field. Original procedural synthesis; no audio files or external dependencies. */
(function () {
  'use strict';
  var btn=document.getElementById('w-sound'), stage=document.getElementById('w-stage'), canvas=document.getElementById('w-canvas');
  if(!btn||!stage||!canvas)return;
  var lang=document.documentElement.lang, labels=lang==='ja'?['音：OFF','音：ON','音響を有効にする','音響を無効にする','このブラウザでは音響を利用できません']:lang==='zh-Hant'?['聲音：OFF','聲音：ON','啟用聲音','關閉聲音','此瀏覽器無法使用聲音']:['Sound off','Sound on','Enable sound','Disable sound','Sound unavailable in this browser'];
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
      var st=state(),tidal=st&&st.tide&&Number.isFinite(st.tide.normalized)?1+.12*(Math.max(0,Math.min(1,st.tide.normalized))-.5):1;
      var duration=(kind==='silence'?range(10,25):kind==='rare'?range(26,34):range(22,29))*tidal;
      var n=Math.floor(rate*duration), mix=new Float32Array(n), i,j;
      function tone(at,d,f,amp,attack,release,drift){
        var offset=Math.max(0,Math.floor(at*rate)),len=Math.min(n-offset,Math.floor(d*rate)),phase=0,step=tau*f/rate;
        for(var k=0;k<len;k++){var t=k/rate,e=Math.max(0,Math.min(1,t/attack,(d-t)/release));phase+=step*(1+drift*t/d);mix[offset+k]+=Math.sin(phase)*amp*e;}
      }
      function grain(at,d,f,amp){
        var offset=Math.max(0,Math.floor(at*rate)),len=Math.min(n-offset,Math.floor(d*rate)),z=0,z2=0,a=1-Math.exp(-tau*f/rate),b=1-Math.exp(-tau*f*.35/rate);
        for(var k=0;k<len;k++){var t=k/rate,e=Math.max(0,Math.min(1,t/.035,(d-t)/.12));z+=a*((R()*2-1)-z);z2+=b*(z-z2);mix[offset+k]+=(z-z2)*amp*e;}
      }
      if(kind==='light'){
        for(var at=.02;at<duration-3;at+=range(3,6)){
          var f=[330,392,440,523,587,660,784][Math.floor(R()*7)]*range(.99,1.01),d=Math.min(range(3,5),duration-at);
          tone(at,d,f,.20,.035,d-.05,.001);tone(at,d,f*2.01,.055,.04,d-.05,0);tone(at,d,f*3.18,.019,.035,d-.05,0);
        }
      }else if(kind==='subterranean'){
        var base=range(65,83);[1,1.005,2.002,3.01,4.02].forEach((v,j)=>tone(0,duration,base*v,[.1,.06,.09,.055,.025][j],range(1,3),6,range(-.009,.009)));
      }else if(kind==='material'){
        for(var at=.05;at<duration-1;at+=range(.45,1.6))grain(at,range(.15,1),range(300,1900),range(.12,.35));
        grain(0,duration,360,.075);
      }else if(kind==='rare'){
        var base=range(93,116);[1,1.498,2.006,2.99,4.013,5.06,6.02].forEach((v,j)=>tone(j*.7,duration-j*.7,base*v,[.11,.075,.06,.04,.03,.02,.012][j],4+j*.3,10,range(-.004,.004)));
      }
      var buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
      function str(off,s){for(var k=0;k<s.length;k++)v.setUint8(off+k,s.charCodeAt(k));}
      str(0,'RIFF');v.setUint32(4,36+n*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*2,true);
      for(i=0;i<n;i++)v.setInt16(44+i*2,Math.round(Math.tanh(mix[i]*1.3)*32767),true);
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
  function envelope(g,t,d,amp,a,r){
    var p=g.gain;p.setValueAtTime(0,t);p.linearRampToValueAtTime(amp,t+a);
    p.setValueAtTime(amp,t+Math.max(a,d-r));p.linearRampToValueAtTime(0,t+d);
  }
  function route(s,source,g,pan,filter){
    var chain=[g];source.connect(g);var tail=g;
    if(filter){tail.connect(filter);chain.push(filter);tail=filter;}
    if(s.ctx.createStereoPanner){var p=s.ctx.createStereoPanner();p.pan.value=pan;tail.connect(p);tail=p;chain.push(p);}
    tail.connect(s.bus);return chain;
  }
  function tone(s,t,d,f,amp,pan,a,r,drift,type){
    var c=s.ctx,o=c.createOscillator(),g=c.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f,t);
    o.frequency.linearRampToValueAtTime(f*(1+drift),t+d);
    envelope(g,t,d,amp,a,r);
    var chain=route(s,o,g,pan);o.start(t);track(s,o,chain,t+d+.03);
  }
  function noiseBuffer(s){
    if(s.noise)return s.noise;
    var c=s.ctx,b=c.createBuffer(1,Math.ceil(c.sampleRate*2),c.sampleRate),a=b.getChannelData(0),z=0;
    for(var i=0;i<a.length;i++){z=.82*z+.18*(random()*2-1);a[i]=z;}
    s.noise=b;return b;
  }
  function grain(s,t,d,f,q,amp,pan){
    var c=s.ctx,o=c.createBufferSource(),g=c.createGain(),b=c.createBiquadFilter();o.buffer=noiseBuffer(s);o.loop=true;
    b.type='bandpass';b.frequency.setValueAtTime(f,t);b.frequency.linearRampToValueAtTime(f*between(.65,1.5),t+d);b.Q.value=q;
    envelope(g,t,d,amp,Math.min(.08,d*.3),Math.min(.25,d*.45));
    var chain=route(s,o,g,pan,b);o.start(t,between(0,1.7));track(s,o,chain,t+d+.03);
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
    var t=s.ctx.currentTime+.08, d, i, f, at, len, p, b, st=currentState();
    // The visual and acoustic clocks are independent; tides gently affect duration, not pitch.
    var tidal=st&&st.tide&&Number.isFinite(st.tide.normalized)?1+.12*(clamp(st.tide.normalized,0,1)-.5):1;
    if(kind==='subterranean'){
      d=between(23,35)*tidal;f=between(65,83);
      [1,1.005,2.002,3.01,4.02].forEach((ratio,j)=>tone(s,t,d,f*ratio,[.12,.075,.075,.045,.025][j],between(-.55,.55),between(1,3),between(5,8),between(-.009,.009)));
    }else if(kind==='light'){
      d=between(22,32)*tidal;at=.06;
      while(at<d-4){f=[330,392,440,523,587,660,784][Math.floor(random()*7)]*between(.985,1.015);len=Math.min(between(3,7),d-at);p=between(-.75,.75);
        [1,2.01,3.18].forEach((ratio,j)=>tone(s,t+at,len,f*ratio,[.15,.05,.018][j],p,.045,len-.08,between(-.001,.001)));
        at+=between(3.1,6.8);}
    }else if(kind==='material'){
      d=between(21,30)*tidal;at=between(.25,1.4);
      while(at<d-1.5){len=Math.min(between(.16,1.25),d-at);grain(s,t+at,len,between(260,1900),between(.8,4),between(.06,.22),between(-.85,.85));at+=between(.45,2.1);}
      for(i=0;i<3;i++)grain(s,t+between(1,5),d-6,between(170,460),.7,.035,between(-.4,.4));
    }else if(kind==='rare'){
      d=between(26,36)*tidal;b=between(93,116);
      [1,1.498,2.006,2.99,4.013,5.06,6.02].forEach((ratio,j)=>{
        at=j*.8;len=d-at;tone(s,t+at,len,b*ratio,[.09,.064,.043,.031,.023,.014,.009][j],between(-.8,.8),Math.min(7,len*.4),len*.42,between(-.006,.006));
      });
    }else d=between(10,25)*tidal;
    return d;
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
