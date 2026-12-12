(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var canvas=$('preview'),ctx=canvas.getContext('2d',{alpha:false}),form=$('export-form'),record=$('record'),cancel=$('cancel'),progress=$('progress'),status=$('status'),downloads=$('downloads'),videoLink=$('video-link'),metaLink=$('metadata-link');
var active=null,urls=[];
function say(s){status.textContent=s;}
function clock(s){s=Math.max(0,Math.floor(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
function choices(){
 var res=$('resolution').value.split('x').map(Number),duration=Number($('duration').value),fps=Number($('fps').value),format=$('format').value,mode=$('environment').value,language=$('language').value,seed=$('seed').value.trim().toLowerCase(),first=Number($('first').value);
 if(![180,600,1800,3600].includes(duration)||![24,30].includes(fps)||!Number.isInteger(first)||first<0||first>999||!['ja','en'].includes(language)||!['fixed','day'].includes(mode)||!['auto','mp4','webm'].includes(format)||!['1920x1080','1080x1920','3840x2160','2160x3840','1080x1080','1280x720'].includes(res.join('x'))||seed&&!/^[a-z0-9]{1,16}$/.test(seed))throw Error('設定を確認してください / Check settings.');
 var pixels=res[0]*res[1],bps=pixels>4000000?14000000:pixels>1500000?7000000:4000000;
 return {width:res[0],height:res[1],duration:duration,fps:fps,format:format,mode:mode,language:language,seed:seed||Worlding.newSeed(),first:first,bps:bps};
}
function formatOptions(format){
 var mp4=['video/mp4;codecs=avc1.420034','video/mp4;codecs=avc1','video/mp4'],webm=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
 return format==='mp4'?mp4:format==='webm'?webm:mp4.concat(webm);
}
function formats(format){
 if(typeof MediaRecorder==='undefined'||!MediaRecorder.isTypeSupported||!canvas.captureStream)return [];
 return formatOptions(format).filter(function(m){try{return MediaRecorder.isTypeSupported(m);}catch(e){return false;}});
}
function estimate(){
 try{
 var o=choices(),m=formats(o.format),size=Math.round(o.bps*o.duration/8/1000000);
 $('estimate').textContent='推定最大目安 / Estimated size: '+size+' MB · '+(m.length?(m[0].indexOf('mp4')>=0?'MP4':'WebM'):'この形式は未対応 / Unsupported format')+(size>350?' · 大容量：直接保存対応ブラウザが必要 / Direct save required':'');
 }catch(e){$('estimate').textContent=e.message;}
}
var initialLang=new URLSearchParams(location.search).get('lang');if(initialLang==='en'||initialLang==='zh-hant')$('language').value='en';else if(initialLang==='ja')$('language').value='ja';
form.addEventListener('change',estimate);estimate();
function buffer(w,h){var c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function url(blob){var u=URL.createObjectURL(blob);urls.push(u);return u;}
function cleanLinks(){urls.forEach(function(u){URL.revokeObjectURL(u);});urls=[];downloads.hidden=true;videoLink.hidden=true;videoLink.removeAttribute('href');metaLink.removeAttribute('href');}
function lock(v){Array.from(form.elements).forEach(function(e){e.disabled=v&&e!==cancel;});cancel.disabled=!v;}
function cancelError(){return Error('録画を中止しました / Recording cancelled.');}
function check(job){if(job.cancelled)throw cancelError();if(document.hidden)throw Error('タブが非表示になりました。前面に保って再実行してください / Keep this tab visible.');}
function nextFrame(){return new Promise(function(resolve){requestAnimationFrame(resolve);});}
function makeRecorder(stream,types,bps){
 var err=null;
 for(var i=0;i<types.length;i++){try{return new MediaRecorder(stream,{mimeType:types[i],videoBitsPerSecond:bps});}catch(e){err=e;}}
 throw err||Error('動画エンコーダーが利用できません / No supported encoder.');
}
function composite(from,to,ground,kind,k){
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
 if(kind==='cut'||!from||k>=1){ctx.drawImage(to,0,0);return;}
 if(kind==='dissolve'){ctx.drawImage(from,0,0);ctx.globalAlpha=k*k*(3-2*k);ctx.drawImage(to,0,0);}
 else if(k<.5){ctx.drawImage(ground,0,0);ctx.globalAlpha=1-k*2;ctx.drawImage(from,0,0);}
 else{ctx.drawImage(ground,0,0);ctx.globalAlpha=(k-.5)*2;ctx.drawImage(to,0,0);}
 ctx.globalAlpha=1;
}
function baseName(o){return 'Worlding-'+o.seed+'-'+o.duration+'s-'+o.width+'x'+o.height+'-'+o.language;}
function scheduleStates(engine,o,snapshot){
 var list=[],offset=0,prev=null;
 // Reconstruct the beginning with the same seed and initial environment.
 var initial=engine.exportEnvironment(snapshot,o.mode,0);engine.setEnvironmentForTest(initial);
 for(var i=0;i<o.first;i++)prev=engine.generate(o.seed,i,prev,o.width/o.height);
 while(offset<o.duration*1000){
  var env=engine.exportEnvironment(snapshot,o.mode,offset/(o.duration*1000));
  engine.setEnvironmentForTest(env);
  var s=engine.generate(o.seed,o.first+list.length,prev,o.width/o.height);
  var transition=list.length&&s.transition!=='cut'?(s.transition==='dissolve'?2400:3200):0;
  var end=Math.min(o.duration*1000,offset+transition+Math.max(1000,Number(s.hold)||15000));
  var overlap=list.length?engine.poemOverlap(prev,s):0;
  list.push({index:s.index,start:offset,end:end,transition:transition,poemOverlap:overlap,kind:transition?s.transition:'cut',environment:env,poem:{id:s.poem.id,title:s.poem.title||null,date:s.poem.date||null,lines:s.poem.lines,generatedLine:s.poem.generatedLine||null},rare:!!s.rare});
  prev=s;offset=end;
 }
 return list;
}
async function run(job,o,types){
 var stream=null,rec=null,writer=null,chunks=[],writes=Promise.resolve(),writeFailure=null,stopped=null,started=false,bytes=0,wake=null,info=null,actualMime='',usedDirect=false;
 var filename=baseName(o),ext=types[0].indexOf('mp4')>=0?'mp4':'webm';
 try{
  // Acquire the file handle in the original click event before the first await.
  // A file picker chooses the format before loading assets.
  if(job.handlePromise){job.handle=await job.handlePromise;check(job);}
  say('素材と環境を読み込み中 / Loading materials and environment…');
  var snapshot=await Worlding.exportPrepare(o.language);check(job);
  if(snapshot.poemSource&&snapshot.poemSource.indexOf('legacy')===0)throw Error('最新の詩データを取得できませんでした / Latest poetry corpus unavailable.');
  if(navigator.wakeLock&&navigator.wakeLock.request){try{wake=await navigator.wakeLock.request('screen');}catch(e){}}
  check(job);
  canvas.width=o.width;canvas.height=o.height;
  var a=buffer(o.width,o.height),b=buffer(o.width,o.height),ground=buffer(o.width,o.height);
  say('生成状態を構成中 / Preparing the sequence…');
  await nextFrame();check(job);
  var plan=scheduleStates(Worlding,o,snapshot);
  var prior=null;
  Worlding.setEnvironmentForTest(Worlding.exportEnvironment(snapshot,o.mode,0));
  for(var j=0;j<o.first;j++)prior=Worlding.generate(o.seed,j,prior,o.width/o.height);
  function drawState(i,target){
    var item=plan[i];Worlding.setEnvironmentForTest(item.environment);
    prior=Worlding.generate(o.seed,item.index,prior,o.width/o.height);
    Worlding.render(prior,target,ground,true);return prior;
  }
  var currentState=drawState(0,a),previousState=null,nextState=null;
  composite(null,a,ground,'cut',1);Worlding.paintPoetry(ctx,null,currentState,0,0,'cut',1,plan[0].environment);
  stream=canvas.captureStream(o.fps);
  if(!stream.getVideoTracks().length)throw Error('Canvas capture unavailable.');
  rec=makeRecorder(stream,types,o.bps);
  actualMime=rec.mimeType||types[0];var actualExt=actualMime.indexOf('mp4')>=0?'mp4':'webm';
  if(job.handle&&actualExt!==ext)throw Error('保存形式が一致しません / Encoder format mismatch.');
  ext=actualExt;
  if(job.handle){writer=await job.handle.createWritable();usedDirect=true;}
  check(job);
  rec.ondataavailable=function(e){
    if(!e.data||!e.data.size)return;bytes+=e.data.size;
    if(writer){writes=writes.then(function(){return writer.write(e.data);}).catch(function(err){writeFailure=err;job.cancelled=true;});}
    else {chunks.push(e.data);if(bytes>450000000){writeFailure=Error('録画データがメモリ上限を超えました / Recording exceeds memory limit.');job.cancelled=true;}}
  };
  stopped=new Promise(function(resolve,reject){rec.onstop=resolve;rec.onerror=function(e){job.cancelled=true;reject(e.error||Error('Recording error'));};});
  // Register a rejection handler immediately, even if the frame loop is still running.
  stopped.catch(function(){});
  rec.start(1000);started=true;
  var t0=performance.now(),lastDraw=-Infinity,pos=0,nextReady=false,frameCount=0;
  function prepareNext(){if(pos+1<plan.length&&!nextReady){nextState=drawState(pos+1,b);nextReady=true;}}
  // Prepare the second state while the first holds. Only three full-size buffers
  // are retained, regardless of recording length.
  while(true){
   var now=await nextFrame();check(job);
   if(writeFailure)throw writeFailure;
   if(rec.state!=='recording')throw Error('録画が停止しました / Encoder stopped.');
   var elapsed=now-t0;if(elapsed>=o.duration*1000)break;
   while(pos+1<plan.length&&elapsed>=plan[pos+1].start){
     prepareNext();var swap=a;a=b;b=swap;previousState=currentState;currentState=nextState;nextState=null;pos++;nextReady=false;
     // Do not overwrite the previous frame or the transition ground until transition ends.
   }
   var item=plan[pos],k=item.transition?Math.min(1,Math.max(0,(elapsed-item.start)/item.transition)):1;
   if(now-lastDraw>=1000/o.fps*.85){
    composite(pos?b:null,a,ground,item.kind,k);
    Worlding.paintPoetry(ctx,previousState,currentState,elapsed-item.start,item.poemOverlap,item.kind,k,item.environment);lastDraw=now;frameCount++;
   }
   // Render the following state only once the current transition is complete.
   if(k>=1&&elapsed-item.start>=item.poemOverlap&&pos+1<plan.length&&!nextReady)prepareNext();
   progress.value=Math.min(1,elapsed/(o.duration*1000));
   say(clock(elapsed/1000)+' / '+clock(o.duration)+' · State '+(item.index+1)+' · '+Math.round(progress.value*100)+'%');
  }
  check(job);var recordingElapsed=(performance.now()-t0)/1000;rec.stop();await stopped;await writes;if(writeFailure)throw writeFailure;
  if(!bytes)throw Error('録画データが空です / Empty recording.');
  if(writer){await writer.close();writer=null;}
  else{videoLink.href=url(new Blob(chunks,{type:actualMime.split(';')[0]}));videoLink.download=filename+'.'+ext;videoLink.hidden=false;}
  info={artwork:'Worlding',artist:'Roy Taro',exportedAt:new Date().toISOString(),algorithm:snapshot.version,seed:o.seed,requestedDurationSeconds:o.duration,recordingElapsedSeconds:recordingElapsed,width:o.width,height:o.height,fpsRequested:o.fps,format:actualMime,bytes:bytes,language:o.language,environmentMode:o.mode,environmentSnapshot:snapshot.environment,tideSeries:snapshot.tideSeries,assetSet:snapshot.assetSet,poetryCorpus:snapshot.poemSet,poetrySource:snapshot.poemSource,loadedAssets:snapshot.loadedAssets,firstState:o.first,states:plan,renderedFrameRequests:frameCount,audio:false};
  metaLink.href=url(new Blob([JSON.stringify(info,null,2)+'\n'],{type:'application/json'}));metaLink.download=filename+'.json';downloads.hidden=false;progress.value=1;
  say((usedDirect?'ファイルを保存しました / Video saved.':'録画完了。映像を保存してください / Recording complete. Save the video.')+' '+ext.toUpperCase()+' · '+Math.round(bytes/1000000)+' MB · '+plan.length+' states');
 }catch(e){
  if(rec&&rec.state!=='inactive'){try{rec.stop();}catch(_){}}
  if(started&&stopped){try{await stopped;}catch(_){}}
  try{await writes;}catch(_){}
  if(writer){try{await writer.abort();}catch(_){}}
  progress.value=0;say(writeFailure?writeFailure.message:e.message||String(e));
 }finally{
  if(stream)stream.getTracks().forEach(function(t){t.stop();});
  if(wake){try{await wake.release();}catch(_){}}
  chunks=[];active=null;lock(false);
 }
}
form.addEventListener('submit',function(e){
 e.preventDefault();if(active)return;
 try{
  var o=choices(),types=formats(o.format);
  if(!types.length)throw Error('このブラウザ・形式は録画未対応です。別の形式またはPCを使用してください / Unsupported recording format.');
  var max=o.bps*o.duration/8,needsFile=max>350000000;
  if(needsFile&&!window.showSaveFilePicker)throw Error('この長さ・解像度は直接保存対応のPCブラウザが必要です。短い時間または低い解像度を選択してください / Choose a smaller export or a desktop browser with direct file saving.');
  var job={cancelled:false,handlePromise:null};cleanLinks();progress.value=0;
  if(window.showSaveFilePicker&&needsFile){
   var ext=types[0].indexOf('mp4')>=0?'mp4':'webm',mime=ext==='mp4'?'video/mp4':'video/webm';
   types=types.filter(function(m){return m.indexOf(mime)===0;});
   job.handlePromise=window.showSaveFilePicker({suggestedName:baseName(o)+'.'+ext,types:[{description:'Worlding video',accept:{[mime]:['.'+ext]}}]});
  }
  $('seed').value=o.seed;active=job;lock(true);run(job,o,types);
 }catch(err){say(err.message||String(err));}
});
cancel.addEventListener('click',function(){if(active){active.cancelled=true;say('中止処理中 / Cancelling…');}});
document.addEventListener('visibilitychange',function(){if(document.hidden&&active)active.cancelled=true;});
window.addEventListener('beforeunload',function(e){if(active){e.preventDefault();e.returnValue='';}});
})();