/*
 * Worlding — a generative space made from Roy Taro's own paintings and poems.
 * Algorithm version 0.7.0. See WORLDING.md for the concept, rules and reproduction.
 *
 * Structure (one file, separated by responsibility):
 *   Random      seeded PRNG (no Math.random in composition)
 *   Library     loads approved materials (worlding-assets.json, poems.json, works.json)
 *   StateEngine sequence of world states for (seed, index)
 *   RuleEngine  relations between elements (light ↔ colour, density ↔ poem, edges ↔ lines, void ↔ emergence)
 *   Composer    places elements in normalised space (unit = viewport height)
 *   Renderer    draws a state into an offscreen canvas (Canvas 2D)
 *   Transition  cut / dissolve / through-ground between states, holds, pause
 *   Interface   Enter, New state, Pause, Full screen, Info, Exit, language
 * Artwork data comes from this site's own files. Typeface files may load from Google Fonts. No generative AI.
 */
(function () {
  'use strict';
  var ALGORITHM_VERSION = '0.8.5';
  var ROOT = document.documentElement.getAttribute('data-root') || '../';
  var params = new URLSearchParams(location.search);
  var LANG = params.get('lang') === 'zh-hant' ? 'zh-Hant' : params.get('lang') === 'ja' ? 'ja' : 'en';
  // The Chinese interface uses the existing English poetry corpus exclusively.
  var POEM_LANG = LANG === 'zh-Hant' ? 'en' : LANG;
  var EXPORT_MODE = document.documentElement.hasAttribute('data-worlding-export');
  var REDUCED = !EXPORT_MODE && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------ Interface text */
  var UI = {
    en: { skip: 'Skip to content', langSwitch: '日本語', enter: 'Enter', back: 'Return to the archive', newState: 'New',
      pause: 'Pause', resume: 'Resume', play: 'Play', fullscreen: 'Full screen', exitFull: 'Exit full screen', info: 'Info', exit: 'Exit', closeLaw: 'Close',
      copy: 'Copy link to this state', copied: 'Copied.', loading: 'Gathering materials…',
      failed: 'The visual materials could not be loaded. The poems and light remain.',
      nocanvas: 'This browser cannot draw Worlding. The paintings and poems can be seen in Works and Poetry.',
      intro1: "A self-generating project. Fragments of Roy Taro's paintings and drawings and lines from his poems meet anew under shifting light, so a different image appears with every visit.",
      intro2: "Every image comes from an existing painting or drawing. In English, poems draw on the artist's original English lines and AI-assisted translations of his Japanese poems. The final line is recomposed from this vocabulary and environmental conditions.",
      swipeHint: 'Swipe left on the image to move to the next state.',
      intro3: 'Still images, no sound. A new state appears from time to time; you can pause at any moment.',
      note: "Composition depends on the window's proportions; the same seed, state, environmental snapshot and material/poetry corpus versions reproduce the arrangement at the same proportions and in the same language.",
      seed: 'Seed', state: 'State', algorithm: 'Algorithm', assets: 'Material set', light: 'Light', fragments: 'Visual materials',
      poem: 'Poem', mode: 'Rhythm', none: '—', undated: 'undated',
      modes: { dense: 'dense', sparse: 'sparse', silence: 'silence' },
      describe: function (s) { return 'World state ' + (s.index + 1) + '. Light: ' + s.light.label_en + '. ' + s.elements.length + ' visual fragments' + (s.sun ? ', the Jade Sun is present' : '') + (s.scene&&!s.scene.showPoem?'. No visible poem.':'. Poem: ' + s.poem.lines.join(' / ')); } },
    ja: { skip: '本文へ移動', langSwitch: 'EN', enter: 'Enter', back: 'アーカイブへ戻る', newState: '次へ',
      pause: '一時停止', resume: '再開', play: '再生', fullscreen: '全画面', exitFull: '全画面を終了', info: '情報', exit: '退出', closeLaw: '閉じる',
      copy: 'この状態へのリンクをコピー', copied: 'コピーしました。', loading: '素材を集めています…',
      failed: '絵画・ドローイングの断片を読み込めませんでした。詩と光のみで続けます。',
      nocanvas: 'このブラウザではWorldingを表示できません。作品と詩は「作品」「詩」のページでご覧いただけます。',
      intro1: "自動生成プロジェクト。Roy Taroの絵画・ドローイングの断片と詩の行が、移り変わる光のもとで新しく結びつき、訪れるたびに異なるイメージがあらわれます。",
      intro2: "画像はすべて既存の絵画やドローイングに由来します。詩の行は作家自身の詩から引用され、最後の一行だけが作家の詩の語彙からプログラムによって生成されます。",
      swipeHint: '画面を左にスワイプすると、次の状態へ移行します。',
      intro3: '静止した画面と、無音。ときどき新しい状態があらわれます。いつでも一時停止できます。',
      note: '構図は画面の縦横比によって変わります。同じシード・状態番号・環境情報・素材と詩のデータが揃うと、同じ縦横比で同じ配置を再現します。',
      seed: 'シード', state: '状態', algorithm: 'アルゴリズム', assets: '素材セット', light: '光', fragments: '絵画の断片',
      poem: '詩', mode: 'リズム', none: '—', undated: '日付なし',
      modes: { dense: '密', sparse: '疎', silence: '静止' },
      describe: function (s) { return '世界の状態 ' + (s.index + 1) + '。光：' + s.light.label_ja + '。絵画の断片 ' + s.elements.length + '点' + (s.sun ? '、翡翠の太陽があらわれている' : '') + (s.scene&&!s.scene.showPoem?'。詩は現れていない。':'。詩：' + s.poem.lines.join(' / ')); } }
  };
  UI['zh-Hant'] = {"skip":"跳至內容","langSwitch":"日本語","enter":"Enter","back":"返回作品檔案","newState":"下一個","pause":"暫停","resume":"繼續","play":"播放","fullscreen":"全螢幕","exitFull":"離開全螢幕","info":"資訊","exit":"離開","closeLaw":"關閉","copy":"複製此狀態的連結","copied":"已複製。","loading":"正在收集素材…","failed":"無法載入繪畫與素描片段。將以詩與光繼續。","nocanvas":"此瀏覽器無法顯示 Worlding。可在 Works 瀏覽作品。","intro1":"自動生成計畫。Roy Taro 的繪畫與素描片段、詩句在變化的光線下重新結合，每次造訪都會浮現不同的圖像。","intro2":"所有圖像均源自既有繪畫與素描。詩句僅以英文呈現，取自藝術家的英文原句及既有的日文詩歌英文輔助翻譯。最後一行由這些詞彙與環境條件重新組合而成。","swipeHint":"向左滑動畫面，即可前往下一個狀態。","intro3":"靜止的畫面，無聲。新的狀態不時浮現，可隨時暫停。","note":"構圖隨畫面長寬比而變化。相同的種子、狀態編號、環境資訊與素材及詩歌語料版本，在相同長寬比及詩歌語言下可重現相同配置。","seed":"種子","state":"狀態","algorithm":"演算法","assets":"素材組","light":"光","fragments":"視覺素材","poem":"詩","mode":"節奏","none":"—","undated":"日期不詳","modes":{"dense":"密","sparse":"疏","silence":"靜止"}};
  UI['zh-Hant'].describe = function(s){return '世界狀態 '+(s.index+1)+'。光：'+s.light.label_en+'。視覺素材 '+s.elements.length+' 件'+(s.scene&&!s.scene.showPoem?'。此狀態沒有詩。':'。詩：'+s.poem.lines.join(' / '));};
  var t = UI[LANG];
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-i18n]').forEach(function (el) { var k = el.getAttribute('data-i18n'); if (t[k]) el.textContent = t[k]; });
  document.querySelectorAll('[data-href-' + LANG.toLowerCase() + ']').forEach(function (el) { el.setAttribute('href', el.getAttribute('data-href-' + LANG.toLowerCase())); });
  var langLink = document.querySelector('.w-lang');
  if (langLink) { langLink.setAttribute('href', LANG === 'ja' ? '?lang=en' : '?lang=ja'); langLink.setAttribute('lang', LANG === 'ja' ? 'en' : 'ja'); }
  var zhLink=document.getElementById('w-lang-zh'),enLink=document.getElementById('w-lang-en'); if(zhLink)zhLink.hidden=LANG==='zh-Hant'; if(enLink)enLink.hidden=LANG!=='zh-Hant';
  if(LANG==='zh-Hant'&&document.getElementById('w-law-btn')){document.getElementById('w-law-btn').textContent='法則';}
  if (LANG === 'ja') document.title = 'Worlding — Roy Taro';

  /* ------------------------------------------------------------ Random */
  function hash32(str) { // MurmurHash3-style string hash
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function mulberry32(a) {
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  }
  function rngFor(seed, index, salt) { return mulberry32(hash32(seed + '|' + index + '|' + salt)); }
  function range(r, a, b) { return a + (b - a) * r(); }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }
  function weighted(r, arr, wf) {
    var ws = arr.map(wf), sum = ws.reduce(function (a, b) { return a + b; }, 0), x = r() * sum;
    for (var i = 0; i < arr.length; i++) { x -= ws[i]; if (x <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  function newSeed() {
    var a = new Uint32Array(2); (window.crypto || window.msCrypto).getRandomValues(a);
    return (a[0].toString(36) + a[1].toString(36)).slice(0, 8);
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ------------------------------------------------------------ Colour */
  function hexRgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function rgbHex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2); }).join(''); }
  function mix(a, b, k) { var x = hexRgb(a), y = hexRgb(b); return rgbHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * k; })); }
  function lum(h) { var c = hexRgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function hueOf(h) {
    var c = hexRgb(h).map(function (v) { return v / 255; }), mx = Math.max.apply(null, c), mn = Math.min.apply(null, c), d = mx - mn;
    if (!d) return 0; var hh = mx === c[0] ? ((c[1] - c[2]) / d) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
    return (hh * 60 + 360) % 360;
  }
  function hueDist(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
  function rgba(h, a) { var c = hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

  /* ------------------------------------------------------------ Library */
  var LIB = { assets: [], lights: [], poems: [], works: {}, images: {}, assetSet: '', loadedImages: 0 };
  function getJSON(path) {
    var controller=typeof AbortController==='function'?new AbortController():null,timer;
    return Promise.race([fetch(ROOT+path,{cache:'no-cache',signal:controller?controller.signal:undefined}).then(function(r){if(!r.ok)throw new Error(path);return r.json();}),new Promise(function(_,reject){timer=setTimeout(function(){if(controller)controller.abort();reject(new Error('Timed out: '+path));},12000);})]).finally(function(){clearTimeout(timer);});
  }
  // auto Narrative is the canonical live source; legacy poems are the offline/failure fallback.
  function archiveText(row) {
    if (typeof row.text === 'string') return row.text.trim();
    if (typeof row.html !== 'string') return '';
    return row.html.replace(/<div\b[^>]*class="wp-block-spacer"[^>]*><\/div>/gi,'')
      .replace(/<br\s*\/?>/gi,'\n').replace(/<\/(?:p|pre)>[ \t]*\n?/gi,'\n')
      .replace(/<\/?[^>]+>/g,'').replace(/&nbsp;/gi,' ')
      .replace(/&#(x[0-9a-f]+|\d+);/gi,function(m,n){
        var v=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);
        return v>=0&&v<=0x10ffff?String.fromCodePoint(v):m;
      }).replace(/&(?:amp|lt|gt|quot|apos);/g,function(m){return {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m];})
      .replace(/[\u200b\u200c\u200d\ufeff]/g,'').replace(/^\s*\d{8}(?=\s|$)\s*/,'')
      .split('\n').map(function(l){return l.replace(/[ \t]+$/,'');}).join('\n').trim();
  }
  function poemNorm(s){return s.replace(/[\u200b\u200c\u200d\ufeff]/g,'').replace(/\s+/g,' ').trim();}
  function poemLanguage(s){
    var en=s.split('\n').some(isEnglishLine),ja=/[\u3040-\u30ff\u3400-\u9fff]/.test(s);
    return ja?(en?'ja+en':'ja'):(en?'en':'other');
  }
  function archiveCorpus(records,legacy,translations){
    var old=Object.create(null),seen=Object.create(null),out=[],matching=Object.create(null);
    legacy.forEach(function(p){old[p.id]=p;});
    // Three undated fragments were previously catalogued separately, but belong
    // to the same dated archive groups. Preserve their original attribution.
    var fragments={'an-20250210':['an-after-20250210'],'an-20240901':['an-after-20240901','an-after-start']};
    function add(row,id,date,text,sourceId){
      if(!text.trim()||seen[id])throw new Error('Invalid or duplicate archive poem: '+id);
      seen[id]=true;
      var prior=old[id],lang=poemLanguage(text);
      if(prior&&poemNorm(prior.text)===poemNorm(text))matching[id]=true;
      out.push({id:id,project:'auto-narrative-1',date:date,text:text,language:lang,
        source_url:ROOT+'poetry/auto-narrative/#'+sourceId,
        worlding_enabled:row.worlding_enabled!==false&&(!prior||prior.worlding_enabled!==false),
        source_kind:'original',permitted_fragments:'line-or-stanza'});
    }
    records.forEach(function(row){
      if(!row||!/^\d{8}$/.test(row.date)||!/^an-\d{8}(?:-\d+)?$/.test(row.id))throw new Error('Invalid archive row');
      var text=archiveText(row),parts=[],ids=fragments[row.id]||[];
      // Split only when the archived trailing lines actually match the old fragment.
      for(var i=ids.length-1;i>=0;i--){
        var p=old[ids[i]];if(!p)continue;
        var lines=text.split('\n'),target=p.text.split('\n').map(function(l){return poemNorm(l);}).filter(Boolean);
        var indexed=lines.map(function(l,j){return {line:poemNorm(l),i:j};}).filter(function(l){return l.line;});
        var tail=indexed.slice(-target.length);
        if(target.length&&tail.length===target.length&&tail.every(function(l,j){return l.line===target[j];})){
          var start=tail[0].i;
          parts.unshift({id:p.id,text:lines.slice(start).join('\n').trim()});
          text=lines.slice(0,start).join('\n').trim();
        }
      }
      var d=row.date.slice(0,4)+'-'+row.date.slice(4,6)+'-'+row.date.slice(6);
      add(row,row.id,d,text,row.id);
      parts.forEach(function(p){add(row,p.id,null,p.text,row.id);});
    });
    // Existing AI translations are valid only for unchanged source text.
    return {poems:out,translations:(translations||[]).filter(function(t){return matching[t.source_id];})};
  }
  function loadArchiveCorpus(legacy,translations) {
    var dir='poetry/auto-narrative/data/';
    return getJSON(dir+'index.json').then(function(index){
      if(!index||index.schema!==1||!Array.isArray(index.years)||!index.years.length||
        !index.years.every(function(y){return typeof y==='string'&&/^\d{4}$/.test(y);}))throw new Error('Invalid archive index');
      var years=Array.from(new Set(index.years)).sort().reverse();
      return Promise.all(years.map(function(y){
        return getJSON(dir+y+'.json').then(function(rows){
          if(!Array.isArray(rows)||!rows.every(function(r){return r&&typeof r.date==='string'&&r.date.slice(0,4)===y;}))throw new Error('Invalid archive year '+y);
          return rows;
        });
      }));
    }).then(function(groups){
      var corpus=archiveCorpus([].concat.apply([],groups),legacy,translations);
      if(!corpus.poems.some(function(p){return p.worlding_enabled;}))throw new Error('Empty archive');
      return corpus;
    }).catch(function(){return {poems:legacy,translations:translations||[],fallback:true};});
  }
  // Supplemental author-approved texts, separate from the public auto Narrative archive.
  // A failure to load this optional file must not interrupt the existing artwork.
  function mergeRoyPoems(corpus,extra) {
    var seenIds=new Set(corpus.poems.map(function(p){return p.id;}));
    function key(s){return poemNorm(s).replace(/[ \u3000]+/g,'');}
    var known=new Set();
    corpus.poems.forEach(function(p){
      if(p.worlding_enabled&&typeof p.text==='string')p.text.split(/\n\s*\n/).forEach(function(s){if(key(s))known.add(key(s));});
    });
    var additions=[];
    (Array.isArray(extra)?extra:[]).forEach(function(p){
      if(!p||p.author!=='Roy Taro'||p.worlding_enabled!==true||typeof p.id!=='string'||!/^rt-poem-[a-z0-9-]+$/.test(p.id)||
        typeof p.text!=='string'||typeof p.title!=='string'||seenIds.has(p.id)||
        /星\s*と\s*太陽|the stars and the sun|stars and sun/i.test(p.title))return;
      var groups=p.text.split(/\n\s*\n/).map(function(s){
        return s.split('\n').filter(function(l){
          if(!l.trim()||/^\s*[*＊]\s*$/.test(l))return false;
          return !((p.duplicate_languages||[]).indexOf('en')>=0&&isEnglishLine(l));
        }).join('\n');
      }).filter(function(s){return s.trim()&&!known.has(key(s));});
      if(!groups.length)return;
      groups.forEach(function(s){known.add(key(s));});
      seenIds.add(p.id);
      additions.push(Object.assign({},p,{text:groups.join('\n\n'),source_kind:'original',language:poemLanguage(groups.join('\n\n'))}));
    });
    return {poems:corpus.poems.concat(additions),translations:corpus.translations,fallback:corpus.fallback,extraCount:additions.length};
  }
  // Optical centre of ink on paper, or of local colour boundaries in a painting.
  // The drawing axis uses image proportions so a square thumbnail cannot skew it.
  function materialMark(px, paper, aspect) {
    var mass=0, sx=0, sy=0, xx=0, yy=0, xy=0;
    for (var row=0; row<48; row++) for (var col=0; col<48; col++) {
      var i=4*(row*48+col), weight=0;
      if (paper) {
        weight=Math.max(0, .95-Math.min(px[i]/paper[0],px[i+1]/paper[1],px[i+2]/paper[2]));
      } else {
        var left=col ? i-4 : i, above=row ? i-192 : i;
        for (var k=0;k<3;k++) weight+=Math.abs(px[i+k]-px[left+k])+Math.abs(px[i+k]-px[above+k]);
      }
      weight*=px[i+3]/255;
      var x=(col+.5)/48, y=(row+.5)/48;
      mass+=weight; sx+=weight*x; sy+=weight*y;
      xx+=weight*x*x; yy+=weight*y*y; xy+=weight*x*y;
    }
    if (!mass) return {x:.5,y:.5,angle:0};
    sx/=mass; sy/=mass;
    var vx=(xx/mass-sx*sx)*aspect*aspect, vy=yy/mass-sy*sy;
    return {x:sx,y:sy,angle:Math.atan2(2*(xy/mass-sx*sy)*aspect,vx-vy)*90/Math.PI};
  }
  function loadLibrary(onProgress) {
    return Promise.all([getJSON('data/worlding-assets.json'), getJSON('data/poems.json'), getJSON('data/works.json').catch(function () { return { works: [] }; }), POEM_LANG==='en'?getJSON('data/worlding-poems-en.json').catch(function(){return {translations:[]};}):Promise.resolve({translations:[]})])
      .then(function (res) {
        LIB.assets = res[0].assets.filter(function (a) { return a.asset_type === 'painting-fragment' || a.asset_type === 'drawing'; });
        LIB.lights = res[0].light_sources; LIB.assetSet = res[0].asset_set_version;
        return Promise.all([loadArchiveCorpus(res[1].poems,res[3].translations),getJSON('data/worlding-poems-roy-taro.json').catch(function(){return {poems:[]};})]).then(function(sources){
        var corpus=mergeRoyPoems(sources[0],sources[1].poems);
        LIB.poems = prepareCorpus(corpus.poems,corpus.translations,POEM_LANG);
        if(!LIB.poems.length) LIB.poems=prepareCorpus(res[1].poems,res[3].translations,POEM_LANG);
        LIB.poemSet=hash32(JSON.stringify(LIB.poems.map(function(p){return [p.id,p.sourceKind,p.rawText];}))).toString(16);
        LIB.poemSource=(corpus.fallback?'legacy':'auto Narrative')+(corpus.extraCount?' + Roy Taro Poems':'');
        res[2].works.forEach(function (w) { LIB.works[w.id] = w; });
        return Promise.all(LIB.assets.map(function (a) {
          return new Promise(function (resolve) {
            var im = new Image(); im.decoding = 'async';
            var done=false,timer=setTimeout(function(){finish(false);},12000);
            function finish(ok){if(done)return;done=true;clearTimeout(timer);im.onload=im.onerror=null;if(ok){LIB.images[a.id]=im;LIB.loadedImages++;onProgress&&onProgress();}resolve();}
            im.onload=function(){finish(true);};im.onerror=function(){finish(false);};
            im.src = ROOT + a.file_path;
          });
        }));
        });
      }).then(function () {
        LIB.assets = LIB.assets.filter(function (a) { return LIB.images[a.id]; }); // only materials that actually loaded
        LIB.assets.forEach(function (a) {
          var im = LIB.images[a.id], c = document.createElement('canvas');
          c.width = c.height = 48;
          var cx = c.getContext('2d'); cx.drawImage(im, 0, 0, 48, 48);
          var px = cx.getImageData(0, 0, 48, 48).data;
          var drawing = a.asset_type === 'drawing', paper = drawing ? estimatePaper(px) : null;
          a.mark = materialMark(px, paper, im.naturalWidth / im.naturalHeight);
          if (drawing) {
            a.width = im.naturalWidth; a.height = im.naturalHeight;
            var bins = {}, edges = 0, n = 0;
            for (var i = 0; i < px.length; i += 4) {
              if (px[i+3] < 128) continue;
              var rgb = [px[i], px[i+1], px[i+2]], key = rgb.map(function(v){return Math.min(255, Math.round(v/32)*32).toString(16).padStart(2,'0');}).join('');
              bins[key] = (bins[key] || 0) + 1; n++;
              if (i >= 4 && i % (48*4) !== 0) edges += Math.abs(px[i]-px[i-4])+Math.abs(px[i+1]-px[i-3])+Math.abs(px[i+2]-px[i-2]);
            }
            a.palette = Object.keys(bins).sort(function(x,y){return bins[y]-bins[x];}).slice(0,5).map(function(k){return '#'+k;});
            if (!a.palette.length) a.palette = ['#808080'];
            a.edge_density = n ? edges/(n*765) : 0;
            a.stroke_angle = a.mark.angle;
          }
          a._hues = a.palette.map(hueOf);
          if (a.asset_type === 'drawing') {
            // Chromatic pigments must differ from the paper itself.
            var chromatic = 0, marked = 0;
            for (var p = 0; p < px.length; p += 4) {
              if (px[p+3] < 128) continue;
              var deficits = [0,1,2].map(function(k){ return clamp(1-px[p+k]/paper[k],0,1); });
              var hi = Math.max.apply(null, deficits), lo = Math.min.apply(null, deficits);
              if (hi > 0.07) { marked++; if (hi-lo > 0.12) chromatic++; }
            }
            a.chromatic = marked > 0 && chromatic/marked > 0.18;
          }
        });
      });
  }
  // Quoted lines are kept intact. Only the final line may be recomposed from attested author vocabulary.
  function preparePoem(p) {
    var stanzas = p.text.split(/\n\s*\n/).map(function (s) { return s.split('\n').filter(function (l) { return l.trim(); }); }).filter(function (s) { return s.length; });
    return { id: p.id, date: p.date, stanzas: stanzas, source: p.source_url, project: p.project, sourceKind:p.source_kind||'original', rawText:p.text, title:p.title||null, vocabularyOnly:p.prose===true };
  }
  function isJa(s) { return /[぀-ヿ一-鿿]/.test(s) && !/[A-Za-z]{3,}/.test(s); }


  // Use actual English lines, not a poem-level language label. A bilingual stanza
  // is split at non-English lines rather than mixing the two languages.
  function isEnglishLine(l){return /[A-Za-z]/.test(l)&&!/[\u3040-\u30ff\u31f0-\u31ff\u3400-\u9fff\uf900-\ufaff\uff66-\uff9f\u3005\u3006\u3007]/.test(l);}
  function englishStanzas(stanzas){
    var out=[];
    stanzas.forEach(function(st){
      var run=[];
      st.forEach(function(l){if(isEnglishLine(l))run.push(l);else if(run.length){out.push(run);run=[];}});
      if(run.length)out.push(run);
    });
    return out;
  }
  function prepareCorpus(poems,translations,lang){
    var approved=poems.filter(function(p){return p.worlding_enabled&&p.text&&p.text.trim();});
    if(lang!=='en')return approved.map(preparePoem);
    var out=[],byId=Object.create(null);
    approved.forEach(function(p){
      byId[p.id]=p;
      var entry=preparePoem(p);entry.stanzas=englishStanzas(entry.stanzas);
      if(entry.stanzas.length)out.push(entry);
    });
    (Array.isArray(translations)?translations:[]).forEach(function(tr){
      var original=byId[tr.source_id];
      if(!original||original.language!=='ja'||tr.language!=='en'||typeof tr.text!=='string')return;
      var entry=preparePoem(Object.assign({},original,{text:tr.text,source_kind:'ai_translation'}));
      entry.stanzas=englishStanzas(entry.stanzas);
      if(entry.stanzas.length)out.push(entry);
    });
    return out;
  }
  function selectPoem(r,poems,lang){
    if(lang!=='en')return pick(r,poems);
    var original=poems.filter(function(p){return p.sourceKind!=='ai_translation';});
    var translated=poems.filter(function(p){return p.sourceKind==='ai_translation';});
    if(!translated.length)return pick(r,original);
    if(!original.length)return pick(r,translated);
    return pick(r,r()<0.65?original:translated);
  }

  /* ------------------------------------------------------------ Poetic recomposition */
  // Curated candidate vocabulary, admitted only if attested in the enabled poems.
  // Japanese candidates are checked against the original lines; English uses word boundaries.
  var POETIC_CANDIDATES={
    jaN:'山|山々|庭|草木|樹|樹々|葉むら|星|星たち|眼|水辺|海|雲|空|銀河|陽|橋|光|月|夜|草原|大地|森|世界|風景|水平線|地平|川|島|波|火|炎|太陽|記憶|沈黙|雪原|月光|流星|水晶|繭|井戸|影|木立|石|光の雪|星の網|銀の網|世界の果て|海の果て|空の果て'.split('|'),
    jaV:'立ちあがる|こぼれる|かがやく|溶けていく|燃える|流れる|ひろがる|浮かびあがる|沈んでいる|息づいている|点滅する|眠る|夢みる|見つめる|消えていく|あらわれる|時を待つ|回転する|過ぎ去っていく|降る|浮かぶ|ひらく|息をひそめる|揺れる|のびる|またたく|ふるえる'.split('|'),
    enN:'mountain garden sea sky light night fire world island tree horizon moon land river shadow wind landscape flame meadow cloud sun starlight water dream abyss echo stream star flower spring winter forest stone silence memory crystal cocoon galaxy smoke mist shore rain snow dawn dusk darkness sunlight moonlight bird crow tide bridge field pond lake eye tower furnace thread wave sand color sound wing gate harbor boat lantern lightning current mirror'.split(' '),
    enV:'is radiant|is calm|is silent|is embossed|falls|leaks|gleams|burns|dreams|rises|shines|sleeps|flows|descends|floats|shatters|trembles|shimmers|spreads|flickers|beats|sways|stands|waits|emerges|disappears|withdraws|rests'.split('|'),
    jaP:['の','が','に','へ','から','と','で'],enP:['the','of','in','under','and','from','to','with','above','beyond','within','beneath','into','like'],
    jaM:'青い|白い|赤い|黒い|遠い|暗い|おぼろな|透明な|銀色の|紫の|緑の|七色の|燃える'.split('|'),
    enM:'white blue red black green silver violet pale distant silent dark transparent burning'.split(' '),
    jaL:'果て|底|奥|向こう|なか|中|気配|輪郭|糸'.split('|'),enL:'edge depth end thread outline'.split(' ')
  };
  var poeticLibrary=null,poeticCache=null;
  function poeticVocabulary(poems){
    if(poeticLibrary===poems&&poeticCache)return poeticCache;
    var all=poems.reduce(function(a,p){return a.concat.apply(a,p.stanzas);},[]);
    var ja=all.filter(function(l){return /[ぁ-んァ-ヶ一-龯]/.test(l);});
    var en=all.filter(function(l){return /[A-Za-z]/.test(l)&&!/[ぁ-んァ-ヶ一-龯]/.test(l);});
    var jt=ja.join('\n'),et=en.join('\n').toLowerCase(),seen=new Set(all.map(poeticNormalize));
    function hasJa(x){return jt.indexOf(x)>=0;}
    function hasEn(x){return new RegExp('(?:^|[^a-z])'+x+'(?:$|[^a-z])','i').test(et);}
    poeticLibrary=poems;poeticCache={seen:seen};
    Object.keys(POETIC_CANDIDATES).forEach(function(k){poeticCache[k]=POETIC_CANDIDATES[k].filter(k.slice(0,2)==='ja'?hasJa:hasEn);});
    return poeticCache;
  }
  function poeticNormalize(l){return l.trim().toLowerCase().replace(/[\s\u3000、。,.!?！？「」『』]/g,'');}
  // The environment supplies tendencies, never vocabulary. Every lexical component
  // still has to occur in the enabled poems. Missing inputs have neutral weights.
  var POETIC_GROUPS={
    ja:{
      still:'沈んでいる|息づいている|眠る|夢みる|見つめる|時を待つ|息をひそめる'.split('|'),
      motion:'立ちあがる|こぼれる|溶けていく|流れる|ひろがる|浮かびあがる|回転する|過ぎ去っていく|消えていく|降る|浮かぶ|ひらく|揺れる|のびる|ふるえる'.split('|'),
      rise:'立ちあがる|浮かびあがる|あらわれる|ひろがる|ひらく|のびる'.split('|'),
      fall:'こぼれる|沈んでいる|溶けていく|消えていく|降る'.split('|'),
      drift:'流れる|回転する|過ぎ去っていく|ひろがる|浮かぶ|揺れる|ふるえる'.split('|'),
      bright:'太陽|陽|光|空|草木|葉むら|庭|草原|水晶|山|山々|光の雪'.split('|'),
      dark:'夜|月|月光|星|星たち|銀河|影|沈黙|記憶|流星|星の網|井戸'.split('|'),
      mist:'海|水辺|雲|森|川|雪原|波|水平線|地平|石|繭'.split('|')
    },
    en:{
      still:['is calm','is silent','is embossed','dreams','sleeps','stands','waits','rests'],
      motion:['falls','leaks','burns','rises','gleams','flows','descends','floats','shatters','trembles','spreads','flickers','beats','sways','emerges','disappears','withdraws'],
      rise:['rises','gleams','emerges','floats'],fall:['falls','leaks','descends','shatters','disappears'],drift:['leaks','gleams','burns','flows','floats','sways','spreads','withdraws'],
      bright:'sun light sky garden meadow flower mountain spring flame crystal sunlight dawn color lightning'.split(' '),
      dark:'night moon star starlight shadow dream abyss echo silence memory darkness moonlight galaxy dusk cocoon'.split(' '),
      mist:'sea water cloud stream river horizon wind winter forest rain snow mist smoke shore tide pond lake current wave'.split(' ')
    }
  };
  function poeticClimate(env){
    env=env||{};
    var wind=env.wind,pressure=env.pressure,rain=env.rain,h=env.hirono;
    var a=wind?wind.direction*Math.PI/180:0;
    return {wind:wind?clamp(wind.speed/12,0,1):null,
      north:wind?Math.cos(a):0,eastWest:wind?Math.abs(Math.sin(a)):0,
      pressure:pressure?clamp((pressure.value-790)/30,-1,1):0,
      wet:rain?clamp(Math.log(1+rain.value)/Math.log(5),0,1):null,
      phase:h?hironoPhase(h):null,cloud:h?clamp(h.cloud/100,0,1):0};
  }
  function poeticVerbWeight(v,g,c){
    if(c.wind===null)return 1;
    var w=1;
    if(g.still.indexOf(v)>=0)w*=1+3.2*(1-c.wind);
    if(g.motion.indexOf(v)>=0)w*=0.65+4.0*c.wind;
    // In the artwork's convention, north wind draws downward; south wind lifts.
    if(g.fall.indexOf(v)>=0)w*=1+2.0*Math.max(0,c.north)*c.wind;
    if(g.rise.indexOf(v)>=0)w*=1+2.0*Math.max(0,-c.north)*c.wind;
    if(g.drift.indexOf(v)>=0)w*=1+2.0*c.eastWest*c.wind;
    return w;
  }
  function poeticNounWeight(n,g,c){
    if(!c.phase)return 1;
    var w=1,night=c.phase==='night',twilight=c.phase==='dawn'||c.phase==='dusk';
    if(g.bright.indexOf(n)>=0)w*=night?0.65:1+2.5*(1-c.cloud)*(twilight?0.65:1);
    if(g.dark.indexOf(n)>=0)w*=night?4:twilight?2:0.8;
    if(g.mist.indexOf(n)>=0)w*=1+2.2*c.cloud;
    return w;
  }
  // Curated readings and phonetic families: no external language model at runtime.
  var JA_READINGS={山:'やま',山々:'やまやま',庭:'にわ',草木:'くさき',樹:'き',樹々:'きぎ',葉むら:'はむら',星:'ほし',星たち:'ほしたち',眼:'め',水辺:'みずべ',海:'うみ',雲:'くも',空:'そら',銀河:'ぎんが',陽:'ひ',橋:'はし',光:'ひかり',月:'つき',夜:'よる',草原:'そうげん',大地:'だいち',森:'もり',世界:'せかい',風景:'ふうけい',水平線:'すいへいせん',地平:'ちへい',川:'かわ',島:'しま',波:'なみ',火:'ひ',炎:'ほのお',太陽:'たいよう',記憶:'きおく',沈黙:'ちんもく',雪原:'せつげん',月光:'げっこう',流星:'りゅうせい',水晶:'すいしょう',繭:'まゆ',井戸:'いど',影:'かげ',木立:'こだち',石:'いし','光の雪':'ひかりのゆき','星の網':'ほしのあみ','銀の網':'ぎんのあみ','世界の果て':'せかいのはて','海の果て':'うみのはて','空の果て':'そらのはて','立ちあがる':'たちあがる','溶けていく':'とけていく','燃える':'もえる','流れる':'ながれる','浮かびあがる':'うかびあがる','沈んでいる':'しずんでいる','息づいている':'いきづいている','点滅する':'てんめつする','眠る':'ねむる','夢みる':'ゆめみる','見つめる':'みつめる','消えていく':'きえていく','時を待つ':'ときをまつ','回転する':'かいてんする','過ぎ去っていく':'すぎさっていく','降る':'ふる','浮かぶ':'うかぶ','息をひそめる':'いきをひそめる','揺れる':'ゆれる','青い':'あおい','白い':'しろい','赤い':'あかい','黒い':'くろい','遠い':'とおい','暗い':'くらい','透明な':'とうめいな','銀色の':'ぎんいろの','紫の':'むらさきの','緑の':'みどりの','七色の':'なないろの','果て':'はて','底':'そこ','奥':'おく','向こう':'むこう','中':'なか','気配':'けはい','輪郭':'りんかく','糸':'いと'};
  var JA_KEYS=Object.keys(JA_READINGS).sort(function(a,b){return b.length-a.length;});
  function jaReading(line){
    var out='',i=0;
    while(i<line.length){
      var k=JA_KEYS.find(function(k){return line.slice(i,i+k.length)===k;});
      if(k){out+=JA_READINGS[k];i+=k.length;}
      else{var ch=line[i++];if(/[ぁ-ゖァ-ヺ]/.test(ch))out+=/[ァ-ヺ]/.test(ch)?String.fromCharCode(ch.charCodeAt(0)-96):ch;else if(/[一-龯]/.test(ch))out+='?';}
    }
    return out;
  }
  function moraCount(s){return Array.from(s.replace(/[ぁぃぅぇぉゃゅょゎ]/g,'')).length;}
  function vowels(s){
    var groups=['あかがさざただなはばぱまやらわぁゃ','いきぎしじちぢにひびぴみりぃ','うくぐすずつづぬふぶぷむゆるぅゅ','えけげせぜてでねへべぺめれぇ','おこごそぞとどのほぼぽもよろをぉょ'];
    return Array.from(s.replace(/っ/g,'')).map(function(k){var i=groups.findIndex(function(g){return g.indexOf(k)>=0;});return i>=0?'aiueo'[i]:k==='ん'?'n':'?';}).join('');
  }
  var RHYME={};['light night white starlight moonlight sunlight bright','sea tree','sky eye','stone alone','flame name','rain vein','shore door','moon soon','snow flow glow','fire wire','sound ground','day gray','deep sleep','air there','still hill','dawn drawn','wing spring','tide side','stream dream','blue through','dark mark','mist kissed','gold cold','end bend','fall wall','star far'].forEach(function(g,i){g.split(' ').forEach(function(w){RHYME[w]=i;});});
  function endWord(l){var a=l.toLowerCase().match(/[a-z]+/g);return a?a[a.length-1]:'';}
  function rhyme(a,b,ja){
    if(!a||!b)return 0;
    if(ja){var x=vowels(jaReading(a)).replace(/^.*\?/,'').slice(-3),y=vowels(jaReading(b)).replace(/^.*\?/,'').slice(-3);return x.length>=2&&y.length>=2?(x.length===3&&x===y?1.9:x.slice(-2)===y.slice(-2)?1.1:0):0;}
    var x=endWord(a),y=endWord(b);return x!==y&&RHYME[x]!==undefined&&RHYME[x]===RHYME[y]?2:0;
  }
  function syllables(w){w=w.toLowerCase().replace(/[^a-z]/g,'');if(!w)return 0;var a=w.replace(/(?:[^l]e|ed)$/,'').match(/[aeiouy]+/g);return Math.max(1,a?a.length:1);}
  var IMAGE_DOMAINS={
    ja:['山 山々 庭 草木 樹 樹々 葉むら 草原 大地 森 木立 石 島 繭','海 水辺 川 波 井戸','空 雲 水平線 地平 風景 世界 世界の果て 海の果て 空の果て','星 星たち 銀河 陽 光 月 夜 月光 流星 太陽 火 炎 水晶 光の雪 星の網 銀の網 雪原','眼 記憶 沈黙 影 橋'],
    en:['mountain garden island tree land meadow flower forest stone cocoon field sand bird crow wing','sea river water stream shore tide pond lake wave current','sky horizon landscape world cloud wind rain snow mist smoke','light night fire flame moon sun starlight star galaxy crystal sunlight moonlight dawn dusk lightning color','shadow dream abyss echo silence memory darkness eye sound thread mirror gate bridge tower furnace harbor boat lantern spring winter']
  };
  var DOMAINS={ja:{},en:{}};Object.keys(IMAGE_DOMAINS).forEach(function(k){IMAGE_DOMAINS[k].forEach(function(g,i){g.split(' ').forEach(function(n){DOMAINS[k][n]=i;});});});
  function domain(n,ja){var d=DOMAINS[ja?'ja':'en'][n];return d===undefined?4:d;}
  function verbAffinity(v,n,ja){
    var d=domain(n,ja);
    if(ja){
      if(/降る|こぼれる|流れる/.test(v))return d===1||d===3||/雲|影/.test(n)?1.8:d===0?0.06:0.22;
      if(/浮かぶ|浮かびあがる/.test(v))return /島|影|月|雲|星|光|波|山/.test(n)?1.8:0.4;
      if(/回転する|点滅する/.test(v))return d===3?1.5:0.13;
      if(/見つめる|夢みる|息をひそめる|時を待つ/.test(v))return /眼|樹|森|山|夜|海|草木|木立/.test(n)?1.5:0.22;
      if(/眠る|沈んでいる/.test(v))return d===0||d===3||d===4?1.4:0.65;
      if(/のびる|ひらく/.test(v))return /影|光|空|草木|葉むら|樹|庭|波/.test(n)?1.5:0.3;
      if(/溶けていく|消えていく/.test(v))return d===3||d===2||d===4?1.5:0.6;
    }else{
      if(/flows|leaks|falls|descends/.test(v))return d===1||d===3||/rain|snow|mist|shadow/.test(n)?1.7:0.12;
      if(/dreams|sleeps|rests|waits/.test(v))return /bird|crow|tree|forest|garden|mountain|night|sea|stone/.test(n)?1.7:0.3;
      if(/gleams|shines|flickers|shimmers/.test(v))return d===3||d===1?1.7:0.45;
      if(/stands|sways/.test(v))return d===0||/tower|bridge|flame|shadow/.test(n)?1.5:0.25;
    }
    return 1;
  }
  // The author's original lines, including the spaces between them, form a
  // small empirical prosody model. Translations supply words, not style data.
  var styleLibrary=null,styleProfiles=null;
  function lineLanguage(l){return /[ぁ-んァ-ヶ一-龯]/.test(l)?'ja':isEnglishLine(l)?'en':null;}
  function openEnding(l,ja){
    l=l.trim();
    var m=ja?l.match(/(ように|ような|とき|から|まで|の|に|へ|を|が|は|と|で)$/):l.toLowerCase().match(/\b(of|in|to|the|and|like|when|as|under|with|from|you|are|is|into)$/);
    return m?m[0]:'';
  }
  function styleTokens(l,nouns,ja){
    var out=[],str=l.toLowerCase();
    if(ja){for(var i=0;i<str.length;){var n=nouns.find(function(v){return str.slice(i,i+v.length)===v;});if(n){out.push(n);i+=n.length;}else i++;}}
    else (str.match(/[a-z]+/g)||[]).forEach(function(w){if(nouns.indexOf(w)>=0)out.push(w);});
    return out;
  }
  function makePoeticStyle(poems,lex){
    if(styleLibrary===poems&&styleProfiles)return styleProfiles;
    var profiles={};
    ['ja','en'].forEach(function(lang){
      var ja=lang==='ja',ns=(ja?lex.jaN:lex.enN).slice().sort(function(a,b){return b.length-a.length;}),p={nouns:ns,lines:0,poems:0,gaps:0,gapSamples:[],cuts:0,short:0,open:0,repeats:0,echoes:0,pair:{},domains:{},lengths:[],ends:{},sound:0,adjacent:0};
      function add(map,k,v){map[k]=(map[k]||0)+v;}
      poems.filter(function(poem){return poem.sourceKind!=='ai_translation';}).forEach(function(poem){
        var raw=poem.rawText||poem.stanzas.map(function(st){return st.join('\n');}).join('\n\n'),history=[],blanks=0,used=false;
        raw.split(/\r?\n/).forEach(function(rawLine){
          if(!rawLine.trim()){if(history.length)blanks++;return;}
          if(lineLanguage(rawLine)!==lang){history=[];blanks=0;return;}
          used=true;var l=rawLine.trim(),tokens=styleTokens(l,ns,ja),end=openEnding(l,ja),prev=history[history.length-1];
          p.lines++;var len=ja?l.replace(/\s/g,'').length:l.split(/\s+/).length;p.lengths.push(len);
          if(len<=(ja?4:2))p.short++;
          if(end){p.open++;add(p.ends,end,1);}
          if(ja?/\S[ 　]+\S/.test(l):/\S(?: {2,}|\s[—–]\s)\S/.test(l))p.cuts++;
          if(prev){p.adjacent++;if(blanks)p.gaps++;p.gapSamples.push(Math.min(blanks,3));if(tokens.some(function(n){return prev.tokens.indexOf(n)>=0;}))p.echoes++;if(rhyme(l,prev.line,ja)>0)p.sound++;}
          if(new Set(tokens).size<tokens.length)p.repeats++;
          tokens.forEach(function(a,i){
            tokens.slice(i+1).forEach(function(b){if(a!==b){add(p.pair,a+'|'+b,1);add(p.pair,b+'|'+a,.65);add(p.domains,domain(a,ja)+'|'+domain(b,ja),1);}});
            history.slice(-3).forEach(function(h,j,arr){var w=1/(1+arr.length-j+(blanks?.75:0));h.tokens.forEach(function(b){if(a!==b){add(p.pair,b+'|'+a,w);add(p.domains,domain(b,ja)+'|'+domain(a,ja),w);}});});
          });
          history.push({line:l,tokens:tokens});if(history.length>3)history.shift();blanks=0;
        });if(used)p.poems++;
      });
      p.domainMax=Math.max.apply(null,[1].concat(Object.keys(p.domains).map(function(k){return p.domains[k];})));profiles[lang]=p;
    });styleLibrary=poems;styleProfiles=profiles;return profiles;
  }
  function styleRate(p,k,denom){return p[k]/Math.max(1,p[denom||'lines']);}
  function stylePair(p,a,b,ja){
    if(!a||!b||a===b)return 1;
    var pair=p.pair[a+'|'+b]||0,rev=p.pair[b+'|'+a]||0,d=p.domains[domain(a,ja)+'|'+domain(b,ja)]||0;
    return .72+.36*Math.sqrt(d/p.domainMax)+.58*Math.min(1,Math.log1p(pair+rev*.5)/1.7);
  }
  function styleAlliteration(a,b,ja){
    if(!a||!b||a===b)return 0;if(!ja)return a[0]===b[0]?.8:0;
    var x=vowels(jaReading(a)),y=vowels(jaReading(b));
    if(!x||!y||x[0]==='?'||y[0]==='?')return 0;
    return x.slice(0,2)===y.slice(0,2)&&x.length>1?.8:x[0]===y[0]?.28:0;
  }
  function poeticLayout(seed,index,poem,env,details){
    var ja=lineLanguage(poem.lines[poem.lines.length-1])==='ja',lex=poeticVocabulary(LIB.poems),style=makePoeticStyle(LIB.poems,lex)[ja?'ja':'en'];
    var r=rngFor(seed,index,'poetic-silence'),c=poeticClimate(env),moon=lunarField(env),n=poem.lines.length,offsets=[],pos=0,gap=0;
    if(poem.generatedLine&&n>1){
      var chance=clamp(styleRate(style,'gaps','adjacent')*(details&&details.mode==='silence'?1.55:.88),.04,.64);
      if(r()<clamp(chance+moon.strength*.16,0,.76)){var samples=style.gapSamples.filter(function(x){return x>0;});gap=clamp(((samples.length?pick(r,samples):1)*.43+range(r,.02,.18))*(1+moon.strength*.22),.35,1.24)*(1-c.pressure*.12);}
    }
    for(var i=0;i<n;i++){if(i===n-1)pos+=gap;offsets.push(pos);pos++;}
    return {offsets:offsets,gap:gap,units:pos};
  }
  function poeticLastLine(seed,index,quoted,sourceLast,previous,env,details){
    var lex=poeticVocabulary(LIB.poems),r=rngFor(seed,index,'poetic-final-line-v3'),c=poeticClimate(env||ENV),moon=lunarField(env||ENV);
    var anchor=quoted[quoted.length-1]||sourceLast||'',ja=/[ぁ-んァ-ヶ一-龯]/.test(anchor);
    if(!ja&&!/[A-Za-z]/.test(anchor))return null;
    var ns=ja?lex.jaN:lex.enN,vs=ja?lex.jaV:lex.enV,ps=ja?lex.jaP:lex.enP,g=POETIC_GROUPS[ja?'ja':'en'],ms=ja?lex.jaM:lex.enM,ls=ja?lex.jaL:lex.enL;
    if(ns.length<2)return null;
    var style=makePoeticStyle(LIB.poems,lex)[ja?'ja':'en'],anchorNouns=styleTokens(anchor,style.nouns,ja),anchorEnd=openEnding(anchor,ja);
    var context=quoted.join(' ').toLowerCase(),prior=(previous||'').toLowerCase();
    function inText(n,t){return ja?t.indexOf(n)>=0:new RegExp('(?:^|[^a-z])'+n+'(?:$|[^a-z])','i').test(t);}
    function echo(n){return inText(n,context);}
    var familiar=ns.filter(echo),fresh=ns.filter(function(n){return !echo(n);});
    var excluded=new Set(quoted.map(poeticNormalize));if(previous)excluded.add(poeticNormalize(previous));
    var mode=weighted(r,['measured','resonant','open','rupture','echo','silence'],function(m){var w={measured:ja?23:15,resonant:18+styleRate(style,'sound','adjacent')*24,open:12+styleRate(style,'open')*35,rupture:9+styleRate(style,'cuts')*25,echo:8+styleRate(style,'echoes','adjacent')*40,silence:9+styleRate(style,'gaps','adjacent')*24}[m];if(m==='echo')w*=1+.65*moon.strength;if(m==='open')w*=1+.35*moon.night*(1-moon.illumination);if(m==='silence')w*=1+.60*moon.night*(1-moon.illumination);return w;});
    if(details)details.mode=mode;
    var target=ja?(c.pressure>0.45?pick(r,[5,7,7,12]):c.pressure< -0.45?pick(r,[12,12,17,7]):pick(r,[5,7,7,12,12,17])):pick(r,[3,4,5,6,8]);
    var endings=quoted.slice(-3),candidates=[],seen=new Set(),soundCache={};
    function has(p){return ps.indexOf(p)>=0;}
    function noun(pool){return weighted(r,pool,function(n){var connection=anchorNouns.length?Math.max.apply(null,anchorNouns.map(function(a){return stylePair(style,a,n,ja);})):1;return poeticNounWeight(n,g,c)*(inText(n,prior)?0.3:1)*(mode==='rupture'?1:connection);});}
    function verb(n){return vs.length?weighted(r,vs,function(v){return poeticVerbWeight(v,g,c)*verbAffinity(v,n,ja)*(context.indexOf(v)>=0?0.05:1);}):null;}
    function add(line,kind,a,b,v,form){
      var key=poeticNormalize(line),len=ja?line.replace(/\s/g,'').length:line.trim().split(/\s+/).length;
      if(!line||line.length>(ja?22:48)||lex.seen.has(key)||excluded.has(key)||seen.has(key))return;
      if(v&&context.indexOf(v.toLowerCase())>=0)return;
      if(a&&b&&(a===b||a.indexOf(b)>=0||b.indexOf(a)>=0||echo(a)&&echo(b)))return;
      if(ja&&/(のの|がが|にに|へへ|果ての果て)/.test(line))return;
      seen.add(key);
      var reading=ja?jaReading(line):'',beats=ja?moraCount(reading):line.split(/\s+/).reduce(function(n,w){return n+syllables(w);},0);
      var meter=ja&&reading.indexOf('?')>=0?0.3:Math.exp(-Math.pow((beats-target)/(ja?1.65:1.7),2)/2);
      // The caesura can embody a real 5/7 interval rather than simply adding punctuation.
      if(ja&&line.indexOf('　')>=0){var m=line.split('　').map(function(x){return moraCount(jaReading(x));});if(m.length===2&&((m[0]===5&&m[1]===7)||(m[0]===7&&m[1]===5)))meter=1.4;}
      var length=0.06+Math.exp(-Math.pow((len-(ja?9-c.pressure*3.3:4.5-c.pressure*1.6)-moon.night*(1-moon.illumination)*(ja?1.6:.65))/(ja?3.0:1.7),2)/2);
      var sound=endings.reduce(function(n,l){return Math.max(n,rhyme(line,l,ja));},0);
      if(a&&b){var k=a+'|'+b;if(soundCache[k]===undefined)soundCache[k]=rhyme(a,b,ja)+styleAlliteration(a,b,ja);sound+=soundCache[k]*0.65;}
      var visual=a&&b?(domain(a,ja)!==domain(b,ja)?1.5:0.75):0.95;
      if(a&&b&&domain(a,ja)===4&&domain(b,ja)===4)visual*=0.3;
      var contextWeight=a&&echo(a)||b&&echo(b)?(mode==='echo'?2.3:1.13):(mode==='echo'?.7:1);
      var relation=stylePair(style,a,b,ja),end=openEnding(line,ja),short=len<=(ja?4:2);
      if(anchorNouns.length)relation*=Math.sqrt(stylePair(style,anchorNouns[anchorNouns.length-1],b||a,ja));
      if(mode==='rupture')relation=1.12/relation;
      if(end){relation*=.85+Math.min(.9,(style.ends[end]||0)/Math.max(1,style.open)*4);if(end===anchorEnd)relation*=.48;}
      if(anchorEnd&&form==='continuation')relation*=1.85;
      if(short)relation*=.8+styleRate(style,'short')*1.5;
      var link=c.wet===null?1:kind==='subject'?1.7-1.25*c.wet:kind==='belonging'?1.1-0.25*c.wet:kind==='parallel'?0.75+1.7*c.wet:0.65+2.6*c.wet;
      var f=mode==='measured'?(0.15+2.6*meter):mode==='resonant'?(0.55+sound*2.3)*(0.7+0.6*meter):mode==='open'?(form==='open'||form==='cut'?2.6:0.38):(form==='cut'||form==='fragment'?2.1:form==='open'?1.1:0.72);
      if(mode==='echo')f=(form==='repeat'?3:.65+sound*1.4)*(a&&echo(a)||b&&echo(b)?1.5:.8);
      if(mode==='silence')f=(short?2.2:.7)*(end||form==='open'||form==='cut'?1.8:.55);
      if(form==='continuation')f*=anchorEnd?1.35:.35;
      if(form==='hanging')f*=mode==='open'||mode==='silence'?2:.42;
      if(form==='repeat'&&mode!=='echo')f*=.20;
      if(form==='repeat')f*=1+.40*moon.strength;
      if(form==='hanging'||form==='open')f*=1+.22*moon.night*(1-moon.illumination);
      if(form==='plain')f*=0.32;
      if(form==='image')f*=1.22;
      if(!ja&&line.indexOf('—')>=0)f*=mode==='rupture'?0.9:0.35;
      if(v)f*=verbAffinity(v,b||a,ja)*(c.wind===null?1.1:1.0+c.wind*0.8);
      if(a&&inText(a,prior)||b&&inText(b,prior))f*=0.55;
      candidates.push({line:line,weight:Math.max(0.001,length*visual*contextWeight*link*f*relation)});
    }
    for(var i=0;i<32;i++){
      var a=noun(familiar.length&&r()<0.30?familiar:ns),b=noun(fresh.length?fresh:ns);
      if(a===b||a.indexOf(b)>=0||b.indexOf(a)>=0)continue;
      var v=verb(b),va=verb(a),m=ms.length?pick(r,ms):null,l=ls.length?pick(r,ls):null;
      if(ja){
        var loc=l&&(/果て|奥|向こう|底|なか|中/.test(l))&&!/の/.test(a)&&a.indexOf(l)<0&&b.indexOf(l)<0;
        if(has('の')){
          if(m&&!/の/.test(a)&&!(/の/.test(b)&&m.slice(-1)==='の'))add(m+a+'の'+b,'belonging',a,b,null,'image');
          if(loc&&has('に'))add(a+'の'+l+'に'+b,'spatial',a,b,null,'open');
          if(loc&&has('に')&&v)add(a+'の'+l+'に'+v+b,'spatial',a,b,v,'image');
          if(loc&&has('へ'))add(a+'の'+l+'へ　'+b,'spatial',a,b,null,'cut');
          if(l&&/輪郭|糸|気配/.test(l)&&has('と'))add(a+'の'+l+'と'+b,'parallel',a,b,null,'fragment');
          if(!/の/.test(a)&&!/の/.test(b))add(a+'の'+b,'belonging',a,b,null,'plain');
        }
        if(v&&has('に'))add(a+'に'+v+b,'spatial',a,b,v,'image');
        if(v&&has('から')&&/こぼれる|流れる|浮かびあがる|立ちあがる|あらわれる|降る/.test(v))add(a+'から'+v+b,'emergence',a,b,v,'image');
        if(m&&has('に'))add(m+a+'に'+b,'spatial',a,b,null,'open');
        if(m)add(m+a+'　'+b,'parallel',a,b,null,'cut');
        if(m&&has('と'))add(m+a+'と'+b,'parallel',a,b,null,'fragment');
        if(v&&has('が')&&has('に'))add(a+'に'+b+'が'+v,'spatial',a,b,v,'image');
        if(va&&has('が'))add(a+'が'+va,'subject',a,null,va,'plain');
        if(m&&r()<0.4)add(m+b,'subject',b,null,null,'open');
        if(mode==='open'||mode==='silence'||mode==='rupture'){
          var tails=['に','へ','を','が','と','の'].filter(function(t){return style.ends[t]>0;});
          if(tails.length&&m)add(m+b+weighted(r,tails,function(t){return style.ends[t];}),'spatial',b,null,null,'hanging');
          if(has('の')&&!/の/.test(a)&&has('へ'))add(a+'の'+b+'へ','spatial',a,b,null,'hanging');
          if(style.ends['ように']&&has('の'))add(b+'のように','parallel',b,null,null,'hanging');
        }
        if(anchorEnd&&v&&has('に'))add(b+'に'+v,'spatial',b,null,v,'continuation');
        if(anchorEnd&&v)add(v,'subject',null,null,v,'continuation');
        if(mode==='echo'&&has('へ')&&has('の')&&!/の/.test(a))add(a+'へ　'+a+'の'+b,'parallel',a,b,null,'repeat');
        if(mode==='echo'&&has('と')&&m)add(a+'と　'+m+a,'parallel',a,null,null,'repeat');
        if(mode==='silence')add(b,'subject',b,null,null,'open');
      }else{
        if(m&&has('in'))add(m+' '+b+' in the '+a,'spatial',a,b,null,'image');
        if(m&&has('under'))add(m+' '+b+' under the '+a,'spatial',a,b,null,'image');
        if(m&&has('of'))add('the '+a+' of '+m+' '+b,'belonging',a,b,null,'image');
        if(l&&has('of')&&has('in'))add('the '+l+' of '+a+' in the '+b,'spatial',a,b,null,'open');
        if(has('beyond'))add(b+' beyond the '+a,'spatial',a,b,null,'open');
        if(has('within'))add(b+' within the '+a,'spatial',a,b,null,'open');
        if(has('into')&&v&&/falls|flows|leaks|descends|floats/.test(v))add(b+' '+v+' into the '+a,'emergence',a,b,v,'image');
        if(has('in')&&v)add('in the '+a+', '+b+' '+v,'spatial',a,b,v,'image');
        if(va&&has('the'))add('the '+a+' '+va,'subject',a,null,va,'plain');
        if(m&&r()<0.4)add(m+' '+b,'subject',b,null,null,'open');
        if(m)add(a+' — '+m+' '+b,'parallel',a,b,null,'cut');
        if(has('in'))add(a+' in the '+b,'spatial',a,b,null,'open');
        if(has('of'))add('the '+a+' of the '+b,'belonging',a,b,null,'plain');
        if(m&&has('and'))add(m+' '+a+' and '+b,'parallel',a,b,null,'fragment');
        if(mode==='open'||mode==='silence'||mode==='rupture'){
          var tails=['of','in','to','like','and'].filter(function(t){return style.ends[t]>0&&has(t);});
          if(tails.length&&m)add(m+' '+b+' '+weighted(r,tails,function(t){return style.ends[t];}),'spatial',b,null,null,'hanging');
          if(has('like'))add('like '+(m?m+' ':'')+b,'parallel',b,null,null,'hanging');
        }
        if(anchorEnd&&v)add(v,'subject',null,null,v,'continuation');
        if(anchorEnd&&m)add(m+' '+b,'subject',b,null,null,'continuation');
        if(mode==='echo'&&has('of'))add(a+'  '+a+' of '+b,'parallel',a,b,null,'repeat');
        if(mode==='echo'&&has('like'))add(a+' like '+(m?m+' ':'')+b,'parallel',a,b,null,'repeat');
        if(mode==='silence')add(b,'subject',b,null,null,'open');
      }
    }
    if(!candidates.length)return null;
    candidates.sort(function(a,b){return b.weight-a.weight;});
    var top=candidates.slice(0,Math.max(14,Math.ceil(candidates.length*0.22)));
    return weighted(r,top,function(x){return Math.pow(x.weight,1.7);}).line;
  }

  /* ------------------------------------------------------------ Composer helpers */
  // Golden field: a seeded tendency, never a visible grid.
  var PHI = (1 + Math.sqrt(5)) / 2, G = 1 / PHI, g = 1 - G;
  function goldenField(seed, index, W) {
    var r = rngFor(seed, index, 'golden-field:' + W.toFixed(2));
    var roll = r(), mode = roll < 0.60 ? 'ordered' : roll < 0.90 ? 'drift' : 'rupture';
    var flipX = r() < 0.5, flipY = r() < 0.5;
    function point(x, y) { return [flipX ? 1-x : x, flipY ? 1-y : y]; }
    var points = W < 1 ?
      [point(g,g),point(G,G),point(G,g),point(g,G),point(G*G*G,G),point(G,1-G*G*G)] :
      [point(g,G),point(G,g),point(g,g),point(G,G),point(G*G*G,g),point(1-G*G*G,G)];
    return {points:points,mode:mode,
      jitter:mode==='ordered'?0.055:mode==='drift'?0.17:0.34,
      attraction:mode==='ordered'?1.25:mode==='drift'?0.55:0.06,
      randomShare:mode==='ordered'?0.12:mode==='drift'?0.35:0.82};
  }
  function goldenCandidate(r, field, W, slot, attempt) {
    if (r() < field.randomShare) return [r()*W,r()];
    var p = attempt%4===0 ? pick(r,field.points) : field.points[slot%field.points.length];
    return [clamp(p[0]+(r()-r())*field.jitter,0,1)*W,clamp(p[1]+(r()-r())*field.jitter,0,1)];
  }
  function goldenDistance(x,y,W,field,slot) {
    var p=field.points[slot%field.points.length],u=x/W;
    var own=Math.hypot(u-p[0],y-p[1]);
    var nearest=field.points.reduce(function(d,a){return Math.min(d,Math.hypot(u-a[0],y-a[1]));},2);
    return own*0.65+nearest*0.35;
  }
  function overlapArea(a, b) {
    var w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function freeRatio(rects, W) { // share of the field (W × 1) not covered, sampled on a grid
    var n = 0, free = 0, cols = 28, rows = Math.max(10, Math.round(28 / W));
    for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) {
      var x = (i + 0.5) / cols * W, y = (j + 0.5) / rows; n++;
      if (!rects.some(function (r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; })) free++;
    }
    return free / n;
  }
  function coverAt(rects, x, y) { return rects.some(function (r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }); }


  /* ------------------------------------------------------------ Environmental coupling: Chimeric Landscape */
  // A visit samples three places once. Shared state links freeze the inputs for reproducibility.
  var ENV = {wind:null, pressure:null, rain:null, hirono:null, myogi:null,tide:null};
  // Enoshima offshore model, not a harbour gauge. Cache only hourly numbers.
  var TIDE_SOURCE={lat:35.29,lon:139.48},tideLive=true,tideSeries=[],tideLastAttempt=0,tideRequest=null;
  function tideRows(data){
    var h=data&&data.hourly,t=h&&h.time,v=h&&h.sea_level_height_msl;
    if(!Array.isArray(t)||!Array.isArray(v)||t.length!==v.length)return [];
    return t.slice(0,96).map(function(x,i){return {ms:Date.parse(x+'+09:00'),value:v[i]};}).filter(function(x){return Number.isFinite(x.ms)&&typeof x.value==='number'&&Number.isFinite(x.value)&&Math.abs(x.value)<20;}).sort(function(a,b){return a.ms-b.ms;});
  }
  function tideAt(rows,time){
    var ms=Date.parse(time+'+09:00');if(!Number.isFinite(ms)||rows.length<2)return null;
    var right=rows.findIndex(function(x){return x.ms>=ms;});if(right<0)return null;
    var b=rows[right],a=right>0?rows[right-1]:b;
    if(ms<a.ms||b.ms-a.ms>3600000*1.1)return null;
    var value=a.value+(b.value-a.value)*(b.ms===a.ms?0:(ms-a.ms)/(b.ms-a.ms));
    var window=rows.filter(function(x){return Math.abs(x.ms-ms)<=13*3600000;}).map(function(x){return x.value;});
    if(window.length<12)return null;
    var lo=Math.min.apply(null,window),hi=Math.max.apply(null,window);
    if(hi-lo<.015)return null;
    function round(n){return Math.round(n*10000)/10000;}
    return {level:round(value),normalized:round(clamp((value-lo)/(hi-lo),0,1)),time:time,trend:b.value-a.value>.008?'rising':b.value-a.value<-.008?'falling':'still'};
  }
  function tideField(env){
    var t=env&&env.tide;if(!t)return {level:null,normalized:.5,exposure:0,submerge:0,trend:null};
    return {level:t.level,normalized:t.normalized,exposure:Math.max(0,1-2*t.normalized),submerge:Math.max(0,2*t.normalized-1),time:t.time,trend:t.trend};
  }
  function fetchTide(){
    if(tideRequest)return tideRequest;
    tideLastAttempt=Date.now();
    var url='https://marine-api.open-meteo.com/v1/marine?latitude='+TIDE_SOURCE.lat+'&longitude='+TIDE_SOURCE.lon+'&hourly=sea_level_height_msl&timezone=Asia%2FTokyo&past_days=1&forecast_days=2&cell_selection=sea';
    var ctrl=typeof AbortController==='function'?new AbortController():null,timer;
    tideRequest=Promise.race([
      fetch(url,ctrl?{signal:ctrl.signal,cache:'no-store'}:{cache:'no-store'}).then(function(r){if(!r.ok)throw Error('marine');return r.json();}),
      new Promise(function(_,reject){timer=setTimeout(function(){if(ctrl)ctrl.abort();reject(Error('marine timeout'));},4500);})
    ]).then(function(d){var rows=tideRows(d);if(rows.length)tideSeries=rows;}).catch(function(){}).then(function(){clearTimeout(timer);tideRequest=null;});
    return tideRequest;
  }
  function updateTide(){
    if(!tideLive)return false;
    var current=tideAt(tideSeries,myogiTime(Date.now())),changed=JSON.stringify(current)!==JSON.stringify(ENV.tide);
    ENV.tide=current;
    if(!tideRequest&&Date.now()-tideLastAttempt>(current?6*3600000:15*60000))fetchTide();
    return changed;
  }
  // Mount Myogi / Soma-dake, geometric solar altitude, independent of network.
  var MYOGI_SOURCE={lat:36.29861,lon:138.74889},myogiLive=true;
  function myogiTime(ms){return new Date(Math.floor(ms/900000)*900000+9*3600000).toISOString().slice(0,16);}
  function myogiSun(time){
    var ms=Date.parse(time+'+09:00');if(!Number.isFinite(ms))return null;
    var date=new Date(ms+9*3600000),year=date.getUTCFullYear(),day=(Date.UTC(year,date.getUTCMonth(),date.getUTCDate())-Date.UTC(year,0,1))/86400000+1;
    var days=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000,hour=date.getUTCHours()+date.getUTCMinutes()/60,rad=Math.PI/180;
    var g=2*Math.PI/days*(day-1+(hour-12)/24);
    var eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
    var dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
    var minutes=hour*60+eq+4*MYOGI_SOURCE.lon-540,ha=(minutes/4-180)*rad,lat=MYOGI_SOURCE.lat*rad;
    var alt=Math.asin(clamp(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(ha),-1,1))/rad;
    return {time:time,altitude:Math.round(alt*100)/100};
  }
  // Approximate geocentric phase from low-order solar/lunar longitude.
  // J2000 epoch; phase-equivalent age is not an exact elapsed lunation age.
  function lunarPhase(time){
    var ms=Date.parse(time+'+09:00');if(!Number.isFinite(ms))return null;
    var d=(ms-Date.UTC(2000,0,1,12))/86400000,rad=Math.PI/180;
    function sin(x){return Math.sin(x*rad);}
    function norm(x){return ((x%360)+360)%360;}
    var Ls=norm(280.460+.9856474*d),Ms=norm(357.528+.9856003*d),sun=Ls+1.915*sin(Ms)+.020*sin(2*Ms);
    var Lm=norm(218.316+13.176396*d),Mm=norm(134.963+13.064993*d),D=norm(Lm-Ls),F=norm(93.272+13.229350*d);
    var moon=Lm+6.289*sin(Mm)+1.274*sin(2*D-Mm)+.658*sin(2*D)+.214*sin(2*Mm)-.186*sin(Ms)-.114*sin(2*F);
    var phase=norm(moon-sun),fraction=(1-Math.cos(phase*rad))/2;
    return {time:time,phase:phase,age:phase/360*29.53059,illumination:fraction};
  }
  function lunarField(env){
    var p=env&&env.myogi&&lunarPhase(env.myogi.time);
    if(!p)return {age:null,illumination:0,night:0,strength:0,veil:0};
    // Myogi's local solar altitude is the night gate; this is a poetic
    // phase response, not a simulation of observed lunar irradiance.
    var night=clamp(-env.myogi.altitude/12,0,1),strength=night*p.illumination;
    return {age:p.age,illumination:p.illumination,night:night,strength:strength,veil:.075*Math.pow(strength,1.35),time:p.time};
  }
  function myogiField(env){
    if(!env.myogi)return {altitude:null,height:.5,gravity:0,vertical:0,intensity:.5,lightY:.5};
    var a=env.myogi.altitude,day=clamp(a/77,0,1),twilight=clamp((a+18)/18,0,1),rise=clamp((a-15)/55,0,1);
    return {altitude:a,height:day,gravity:a<0?.36+.36*(1-twilight):.36-.93*clamp(a/65,0,1),vertical:rise,intensity:.12+.23*twilight+.65*Math.sqrt(day),lightY:.79-.62*day};
  }
  var HIRONO_SOURCE={key:'hirono',lat:37.21742,lon:141.00776,vars:'temperature_2m,cloud_cover,precipitation,wind_speed_10m,is_day,weather_code'};
  var hironoLive=true, hironoLastAttempt=0, hironoPending=null, hironoRequest=false;
  var ENV_SOURCES = [
    {key:'wind', lat:34.19, lon:139.1335, elevation:138, vars:'wind_speed_10m,wind_direction_10m'},
    {key:'pressure',lat:36.694228,lon:137.784525,elevation:2060,vars:'surface_pressure'},
    {key:'rain',lat:24.320129,lon:124.08766,vars:'precipitation'}, HIRONO_SOURCE
  ];
  function validEnv(e) {
    var result={wind:null,pressure:null,rain:null,hirono:null,myogi:null,tide:null};
    function finite(v,min,max){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;}
    function time(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v);}
    if(!e||typeof e!=='object')return result;
    if(e.wind&&finite(e.wind.speed,0,150)&&finite(e.wind.direction,0,360)&&time(e.wind.time))result.wind={speed:e.wind.speed,direction:e.wind.direction,time:e.wind.time};
    if(e.pressure&&finite(e.pressure.value,600,1000)&&time(e.pressure.time))result.pressure={value:e.pressure.value,time:e.pressure.time};
    if(e.rain&&finite(e.rain.value,0,200)&&time(e.rain.time))result.rain={value:e.rain.value,time:e.rain.time};
    var h=e.hirono;
    if(h&&finite(h.temperature,-60,60)&&finite(h.cloud,0,100)&&finite(h.precipitation,0,200)&&finite(h.wind,0,150)&&(h.is_day===0||h.is_day===1)&&finite(h.weather_code,0,100)&&time(h.time))result.hirono={temperature:h.temperature,cloud:h.cloud,precipitation:h.precipitation,wind:h.wind,is_day:h.is_day,weather_code:h.weather_code,time:h.time};
    if(e.myogi&&time(e.myogi.time))result.myogi=myogiSun(e.myogi.time);
    var t=e.tide;if(t&&finite(t.level,-20,20)&&finite(t.normalized,0,1)&&time(t.time)&&Number.isFinite(Date.parse(t.time+'+09:00')))result.tide={level:t.level,normalized:t.normalized,time:t.time,trend:['rising','falling','still'].indexOf(t.trend)>=0?t.trend:'still'};
    return result;
  }
  function envFromHash(hash) {
    var m=/(?:^#|&)env=([^&]{1,1800})/.exec(hash);
    if(!m)return null;
    try{var raw=JSON.parse(decodeURIComponent(m[1]));if(!raw||typeof raw!=='object')return null;return {env:validEnv(raw),hasHirono:Object.prototype.hasOwnProperty.call(raw,'hirono'),hasMyogi:!!(raw.myogi&&validEnv(raw).myogi),hasTide:Object.prototype.hasOwnProperty.call(raw,'tide')};}catch(e){return null;}
  }
  function envHash(){return '&env='+encodeURIComponent(JSON.stringify(ENV));}
  function fetchWeatherSource(p){
    var url='https://api.open-meteo.com/v1/forecast?latitude='+p.lat+'&longitude='+p.lon+'&current='+p.vars+'&wind_speed_unit=ms&timezone=Asia%2FTokyo&forecast_days=1&cell_selection=land'+(p.elevation?'&elevation='+p.elevation:'');
    var controller=typeof AbortController==='function'?new AbortController():null, timer;
    return Promise.race([
      fetch(url,controller?{signal:controller.signal,cache:'no-store'}:{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('weather');return r.json();}),
      new Promise(function(_,reject){timer=setTimeout(function(){if(controller)controller.abort();reject(new Error('weather timeout'));},4500);})
    ]).then(function(d){
      var c=d.current||{},v;
      if(p.key==='wind')v={speed:c.wind_speed_10m,direction:c.wind_direction_10m,time:c.time};
      else if(p.key==='hirono')v={temperature:c.temperature_2m,cloud:c.cloud_cover,precipitation:c.precipitation,wind:c.wind_speed_10m,is_day:c.is_day,weather_code:c.weather_code,time:c.time};
      else v={value:p.key==='pressure'?c.surface_pressure:c.precipitation,time:c.time};
      return [p.key,v];
    }).catch(function(){return [p.key,null];}).then(function(v){clearTimeout(timer);return v;});
  }
  function fetchEnvironment(){
    var saved=envFromHash(location.hash);
    hironoLastAttempt=Date.now();
    if(saved){
      ENV=saved.env;
      myogiLive=!saved.hasMyogi;if(myogiLive)ENV.myogi=myogiSun(myogiTime(Date.now()));
      hironoLive=!saved.hasHirono;tideLive=!saved.hasTide;
      return Promise.all([hironoLive?fetchWeatherSource(HIRONO_SOURCE).then(function(row){ENV.hirono=validEnv({hirono:row[1]}).hirono;}):Promise.resolve(),tideLive?fetchTide().then(function(){ENV.tide=tideAt(tideSeries,myogiTime(Date.now()));}):Promise.resolve()]);
    }
    hironoLive=true;myogiLive=true;tideLive=true;
    return Promise.all([Promise.all(ENV_SOURCES.map(fetchWeatherSource)),fetchTide()]).then(function(result){var time=myogiTime(Date.now()),raw={myogi:{time:time},tide:tideAt(tideSeries,time)};result[0].forEach(function(row){raw[row[0]]=row[1];});ENV=validEnv(raw);});
  }
  // Refresh the background only, at the next state boundary; the three ecological inputs stay fixed.
  function refreshHirono(){
    if(!hironoLive||hironoRequest||Date.now()-hironoLastAttempt<15*60*1000)return;
    hironoLastAttempt=Date.now();hironoRequest=true;
    fetchWeatherSource(HIRONO_SOURCE).then(function(row){
      var h=validEnv({hirono:row[1]}).hirono;
      if(h)hironoPending=h;
      hironoRequest=false;
    },function(){hironoRequest=false;});
  }
  function environmentForces(e){
    var wind=e.wind, speed=wind?clamp(wind.speed/18,0,1):0;
    // Weather directions describe where wind comes from; north is up in the field.
    var angle=wind?wind.direction*Math.PI/180:0;
    return {wx:-Math.sin(angle)*speed,wy:Math.cos(angle)*speed,
      pressure:e.pressure?clamp((e.pressure.value-790)/35,-1,1):0,
      rain:e.rain?clamp(Math.log(1+e.rain.value)/Math.log(5),0,1):0};
  }

  /* ------------------------------------------------------------ Artificial ecology */
  function ecology(elements, field, W, seed, index) {
  // Discrete ecological succession: settle a field before rendering, not continuous animation.
  var er = rngFor(seed, index, 'ecology:' + W.toFixed(2));
  var n = elements.length, steps = 22, short = Math.min(W, 1), weather=environmentForces(ENV),solar=myogiField(ENV);
  elements.forEach(function(e) {
    e.age = e.carried ? (e.age || 1) + 1 : 1;
    e.vitality = e.carried ? clamp((e.vitality || 0.7) - 0.07 + range(er,-0.04,0.06),0.1,1) : range(er,0.65,1);
    e._homeX = e.x + e.w/2; e._homeY = e.y + e.h/2;
    if(e.asset.asset_type==='painting-fragment') {if(typeof e.baseFeather!=='number')e.baseFeather=e.feather||0; e.feather=clamp(e.baseFeather+weather.rain*0.075,0,0.18);}
  });
  for (var k=0; k<steps; k++) {
    var forces = elements.map(function(){return [0,0];});
    for (var i=0; i<n; i++) {
      var a=elements[i], ax=a.x+a.w/2, ay=a.y+a.h/2;
      for (var j=i+1; j<n; j++) {
        var b=elements[j], dx=b.x+b.w/2-ax, dy=b.y+b.h/2-ay;
        var d=Math.hypot(dx,dy);
        if(d<0.00001){dx=short*0.001;dy=0;d=dx;}
        var colorDistance=180;
        a.asset._hues.slice(0,3).forEach(function(h){
          b.asset._hues.slice(0,3).forEach(function(v){colorDistance=Math.min(colorDistance,hueDist(h,v));});
        });
        var related=1-colorDistance/180, mixed=a.asset.asset_type!==b.asset.asset_type;
        var reach=short*(mixed?0.7:0.55);
        var target=Math.min(short*0.65,Math.max(short*0.10,0.32*Math.hypot(a.w+b.w,a.h+b.h)*(1-weather.pressure*0.28)));
        var overlap=overlapArea(a,b)/Math.max(0.000001,Math.min(a.w*a.h,b.w*b.h));
        var f= d<reach ? (d-target)*(mixed?0.27:0.16)*(0.45+related*0.55) : 0;
        if(overlap>0.36) f-=short*(overlap-0.36)*0.4;
        if(d<target*0.6) f-=0.12*(target-d);
        f=clamp(f,-short*0.045,short*0.035);
        forces[i][0]+=dx/d*f; forces[i][1]+=dy/d*f;
        forces[j][0]-=dx/d*f; forces[j][1]-=dy/d*f;
      }
      var home=field.mode==='ordered'?0.20:field.mode==='drift'?0.10:0.035;
      forces[i][0]+=(a._homeX-ax)*home; forces[i][1]+=(a._homeY-ay)*home;
      // A pressure field contracts toward the centre or expands away from it.
      forces[i][0]+=(W/2-ax)*weather.pressure*0.014+weather.wx*short*0.015;
      forces[i][1]+=(0.5-ay)*weather.pressure*0.014+weather.wy*short*0.015;
      if(solar.altitude!==null){forces[i][1]+=solar.gravity*short*.018;forces[i][0]+=(a._homeX-ax)*solar.vertical*.06;}
    }
    elements.forEach(function(e,i){
      var mobility=e.asset.asset_type==='drawing'?1:0.65;
      e.x=clamp(e.x+clamp(forces[i][0]*mobility,-short*0.025,short*0.025),-0.06*e.w,W-e.w*0.94);
      e.y=clamp(e.y+clamp(forces[i][1]*mobility,-short*0.025,short*0.025),-0.06*e.h,1-e.h*0.94);
    });
  }
  elements.forEach(function(e){
    var neighbors=elements.filter(function(b){return b!==e&&Math.hypot(b.x+b.w/2-e.x-e.w/2,b.y+b.h/2-e.y-e.h/2)<short*0.45;});
    var symbiosis=neighbors.some(function(b){return b.asset.asset_type!==e.asset.asset_type;});
    var crowd=neighbors.reduce(function(v,b){return v+overlapArea(e,b)/Math.max(0.000001,e.w*e.h);},0);
    e.vitality=clamp(e.vitality+(symbiosis?0.09:0.015)-Math.max(0,crowd-0.4)*0.11,0.1,1);
    // Vitality is persistent; opacity is derived from the original material range, not repeatedly multiplied.
    if(typeof e.baseOpacity!=='number')e.baseOpacity=e.opacity;
    e.opacity=clamp(e.baseOpacity*(0.72+0.28*e.vitality),0,1);
    delete e._homeX;delete e._homeY;
  });
}

  /* ------------------------------------------------------------ Material variation */
  // Independent seeded choices keep transformations reproducible.
  function drawingAngle(seed,index,id,previous){
    var r=rngFor(seed,index,'drawing-orientation:'+id),roll=r(),a;
    if(typeof previous==='number'){
      if(roll<0.52)return previous;
      if(roll<0.87)a=previous+range(r,-35,35);
      else a=previous+(r()<0.5?-1:1)*pick(r,[90,180]);
    }else{
      if(roll<0.40)a=0;
      else if(roll<0.73)a=range(r,-40,40);
      else if(roll<0.93)a=pick(r,[-90,90,180])+range(r,-9,9);
      else a=range(r,-180,180);
    }
    return ((a+180)%360+360)%360-180;
  }
  function drawingGeometry(w,h,angle,W){
    var a=angle*Math.PI/180,c=Math.abs(Math.cos(a)),q=Math.abs(Math.sin(a));
    var bw=w*c+h*q,bh=w*q+h*c;
    var k=Math.min(1,W*G/Math.max(0.000001,bw),0.92/Math.max(0.000001,bh));
    return {w:bw*k,h:bh*k,drawW:w*k,drawH:h*k,angle:angle};
  }
  function invertedColor(color){return rgbHex(hexRgb(color).map(function(v){return 255-v;}));}

  /* ------------------------------------------------------------ Painting as material */
  function paintColor(e,i){
    var p=e.asset.palette||['#808080'],c=p[i%p.length]||'#808080';
    return e.inverted?invertedColor(c):c;
  }
  function paintMaterial(e,seed,index){
    var r=rngFor(seed,index,'paint-material:'+e.asset.id),previous=e.paintState,roll=r();
    var structural=(e.asset.edge_density||0)>=0.29||(e.asset.coherence||0)>=0.35;
    var rain=environmentForces(ENV).rain,moon=lunarField(ENV),tide=tideField(ENV);
    if(e.carried&&previous==='dissolving'){
      e.paintState=roll<0.72-moon.strength*.025?'dissolving':roll<0.90?'particle-return':'trace';
    }else if(e.carried&&previous==='particle-return'){
      e.paintState=roll<0.68?'trace':'particle-return';
    }else if(e.carried&&previous==='trace'){
      e.paintState=roll<0.55?'trace':'normal';
    }else if(e.carried&&previous&&roll<0.34){
      e.paintState=previous;
    }else {
      var phase=weighted(r,['normal','structural','dissolving','chroma-extract','extreme-crop','particle-return','trace'],function(k){
        return {normal:38,structural:structural?15:0,dissolving:18+rain*10,'chroma-extract':13,'extreme-crop':12,'particle-return':7+rain*6+moon.strength*2.2+tide.submerge*2.5,trace:e.carried?6:1}[k];
      });
      e.paintState=phase;
    }
    e.materialSeed=seed+'|'+index+'|'+e.asset.id;
    if(e.paintState==='dissolving'){
      e.dissolve=clamp(e.carried&&previous==='dissolving'?(e.dissolve||0.2)+range(r,0.12,0.26):range(r,0.23,0.60),0,0.97);
    }else e.dissolve=0;
    if(e.paintState==='chroma-extract'){
      if(!e.carried||previous!=='chroma-extract'||typeof e.chromaIndex!=='number')e.chromaIndex=Math.floor(r()*Math.min(5,e.asset.palette.length));
      e.chromaWidth=range(r,55,100);
    }
    if(e.paintState==='extreme-crop'){
      if(!e.carried||previous!=='extreme-crop'||!e.crop){
        var zoom=range(r,0.07,0.23),rw=zoom,rh=zoom,ratio=e.w/e.h/(e.asset.width/e.asset.height);
        if(ratio>1)rh=rw/ratio;else rw=rh*ratio;
        e.crop={x:range(r,0,1-rw),y:range(r,0,1-rh),w:rw,h:rh};
      }
    }else e.crop=null;
    if(e.paintState==='trace')e.traceOpacity=clamp(e.carried&&previous==='trace'?(e.traceOpacity||0.23)*0.62:range(r,0.13,0.32),0.035,0.32);
    if(e.paintState==='particle-return')e.particleAmount=e.carried&&previous==='particle-return'?clamp((e.particleAmount||0.65)+0.18,0,1):range(r,0.60,0.98);
  }
  function paintRelations(s,prev){
    var r=rngFor(s.seed,s.index,'paint-relations'),short=Math.min(s.W,1),weather=environmentForces(ENV);
    var paints=s.elements.filter(function(e){return e.asset.asset_type==='painting-fragment';});
    s.paintTraces=(prev&&prev.paintTraces||[]).filter(function(t){return t.life>1&&t.alpha>0.018;}).map(function(t){
      return Object.assign({},t,{life:t.life-1,alpha:t.alpha*0.58,x:t.x+weather.wx*short*0.018,y:t.y+weather.wy*short*0.018});
    });
    if(prev){
      var lost=prev.elements.filter(function(e){return e.asset.asset_type==='painting-fragment'&&!paints.some(function(p){return p.asset.id===e.asset.id;});});
      lost.sort(function(a,b){return b.opacity-a.opacity;});
      lost.slice(0,2).forEach(function(e){
        s.paintTraces.push({assetId:e.asset.id,x:e.x+e.w/2,y:e.y+e.h/2,rx:e.w*range(r,0.35,0.65),ry:e.h*range(r,0.35,0.65),color:paintColor(e,1),color2:paintColor(e,0),alpha:range(r,0.10,0.23)*e.opacity,life:3+Math.floor(r()*2),kind:pick(r,['stain','edge','line']),angle:(e.asset.stroke_angle||0)*Math.PI/180});
      });
    }
    s.paintTraces=s.paintTraces.slice(-8);
    var pairs=[];
    for(var i=0;i<paints.length;i++)for(var j=i+1;j<paints.length;j++){
      var a=paints[i],b=paints[j],ax=a.x+a.w/2,ay=a.y+a.h/2,bx=b.x+b.w/2,by=b.y+b.h/2,d=Math.hypot(ax-bx,ay-by);
      if(a.paintState==='trace'||b.paintState==='trace'||a.paintState==='particle-return'||b.paintState==='particle-return')continue;
      if(d<short*0.49||overlapArea(a,b)>0)pairs.push({a:a,b:b,d:d});
    }
    s.paintHybrids=[];
    if(pairs.length&&r()<0.45+weather.rain*0.22){
      pairs.sort(function(a,b){return a.d-b.d;});
      var p=pairs[0],a=p.a,b=p.b,ca=paintColor(a,Math.floor(r()*a.asset.palette.length)),cb=paintColor(b,Math.floor(r()*b.asset.palette.length));
      s.paintHybrids.push({assetIds:[a.asset.id,b.asset.id],x:(a.x+a.w/2+b.x+b.w/2)/2,y:(a.y+a.h/2+b.y+b.h/2)/2,rx:Math.min(s.W*0.48,(a.w+b.w)/2+p.d*0.35),ry:Math.min(0.55,(a.h+b.h)/2+p.d*0.35),color:mix(ca,cb,range(r,0.28,0.72)),color2:mix(ca,cb,0.78),alpha:range(r,0.24,0.46)});
    }
  }

  /* ------------------------------------------------------------ Scene orchestration */
  // A single compositional principle and at most one conspicuous event.
  // All scene decisions use their own seeded stream, not extra images.
  function sceneProfile(seed,index,prev,W,field){
    var r=rngFor(seed,index,'scene-orchestration'),f=environmentForces(ENV);
    var drawings=LIB.assets.some(function(a){return a.asset_type==='drawing';}),paintings=LIB.assets.some(function(a){return a.asset_type==='painting-fragment';});
    var mode=weighted(r,['balanced','horizontal-band','vertical-band','diagonal','radial','edge-cluster','void-center','large-field'],function(m){
      var solar=myogiField(ENV),w={balanced:50,'horizontal-band':10,'vertical-band':9,diagonal:8,radial:5,'edge-cluster':7,'void-center':7,'large-field':4}[m];
      if(solar.altitude!==null){if(m==='horizontal-band')w*=1.75-1.15*solar.height;if(m==='vertical-band')w*=.62+2.2*solar.vertical;if(m==='edge-cluster'&&solar.altitude<0)w*=1.2;}
      return w;});
    var primary=weighted(r,['none','drawing-swarm','fragmentation','line-to-plane','absence'],function(m){
      var w={none:49,'drawing-swarm':drawings?14:0,fragmentation:paintings?18:0,'line-to-plane':drawings?9:0,absence:10}[m];
      if(prev&&prev.scene&&prev.scene.primary===m&&m!=='none')w*=m==='absence'?.15:.32;
      return w;
    });
    if(primary==='absence')mode='balanced';
    // A few quiet anchors instead of a new collection of decorative shapes.
    if(mode!=='balanced'){
      var flip=r()<.5,axis=range(r,.28,.72),pts=[];
      for(var i=0;i<6;i++){
        var t=.12+i*.152,u,v,ang=i*Math.PI/3;
        if(mode==='horizontal-band'){u=t;v=axis+(r()-.5)*.12;}
        else if(mode==='vertical-band'){u=axis+(r()-.5)*.12;v=t;}
        else if(mode==='diagonal'){u=t;v=flip?1-t:t;}
        else if(mode==='radial'){u=.5+.29*Math.cos(ang);v=.5+.31*Math.sin(ang);}
        else if(mode==='edge-cluster'){u=flip?range(r,.12,.30):range(r,.70,.88);v=range(r,.22,.79);}
        else if(mode==='void-center'){u=.5+.36*Math.cos(ang);v=.5+.36*Math.sin(ang);}
        else {u=flip?.34:.66;v=.42+(i%3-1)*.13;}
        pts.push([clamp(u,.06,.94),clamp(v,.06,.94)]);
      }
      field.points=pts;field.mode='ordered';field.jitter=mode==='radial'?.07:.10;field.attraction=1.45;field.randomShare=.12;
    }
    var absence=primary==='absence'?weighted(r,['background','poem','light','painting','drawing'],function(k){return {background:19,poem:32,light:22,painting:paintings?15:0,drawing:drawings?12:0}[k];}):null;
    var archive=(prev&&prev.sceneArchive||[]).filter(function(a){return index-a.index<=48;}).slice(-12);
    var available=archive.filter(function(a){return index-a.index>=12;});
    var recurrence=primary!=='absence'&&primary!=='line-to-plane'&&available.length&&r()< (primary==='none'?.085:.035)?pick(r,available):null;
    var transfer=primary!=='absence'&&!recurrence&&r()<(primary==='none'?.33:.28);
    return {structure:mode,primary:primary,secondary:transfer?'color-transfer':null,recurrence:recurrence?recurrence.index:null,recall:recurrence,absence:absence,showPoem:absence!=='background'&&absence!=='light',cost:(primary==='none'||primary==='absence'?0:3)+(transfer||recurrence?1:0),windX:f.wx,windY:f.wy};
  }
  function fitSceneElement(e,W,cx,cy){
    var k=Math.min(1,W*.86/Math.max(.0001,e.w),.82/Math.max(.0001,e.h));
    e.w*=k;e.h*=k;if(e.drawW)e.drawW*=k;if(e.drawH)e.drawH*=k;
    e.x=clamp(cx-e.w/2,-.04*e.w,W-.96*e.w);e.y=clamp(cy-e.h/2,-.04*e.h,1-.96*e.h);
    return e;
  }
  function sceneRemember(s,prev){
    var archive=(prev&&prev.sceneArchive||[]).filter(function(a){return s.index-a.index<=48;}).slice(-11);
    if(s.index%3===0&&s.scene.primary!=='absence'&&s.elements.length){
      var parts=s.elements.slice(0,2).map(function(e){return {id:e.asset.id,x:e.x/s.W,y:e.y,w:e.w/s.W,h:e.h,angle:e.angle||0,opacity:e.opacity};});
      archive.push({index:s.index,parts:parts});
    }
    s.sceneArchive=archive.slice(-12);
  }
  function sceneRecall(s,elements,field){
    var p=s.scene.recall;if(!p)return;if(!elements.length){s.scene.recurrence=null;s.scene.cost--;return;}
    var r=rngFor(s.seed,s.index,'scene-recurrence'),W=s.W,slot=elements.length-1;
    var part=pick(r,p.parts),asset=LIB.assets.find(function(a){return a.id===part.id;});
    // Recall a single quiet form, not a screenshot or the old scene. Never
    // displace the anchor required by the current main event.
    if(!asset||(s.scene.primary!=='none'&&elements.length<2)||elements.some(function(e,i){return i!==slot&&e.asset.id===part.id;})){s.scene.recurrence=null;s.scene.cost--;return;}
    var e=elements[slot],scale=range(r,.72,.95),h=Math.min(.42,part.h*scale),w=h*asset.width/asset.height;
    var recalled={asset:asset,w:w,h:h,opacity:Math.min(.56,part.opacity*.70),feather:.10,z:e.z,recalled:true};
    if(asset.asset_type==='drawing')Object.assign(recalled,drawingGeometry(w,h,part.angle+range(r,-24,24),W));
    var cx=(part.x+part.w/2)*W+range(r,-.06,.06)*W,cy=part.y+part.h/2+range(r,-.08,.08);
    var target=field.points[slot%field.points.length];cx=cx*.78+target[0]*W*.22;cy=cy*.78+target[1]*.22;
    elements[slot]=fitSceneElement(recalled,W,cx,cy);
  }
  function sceneTransfer(s,prev){
    if(s.scene.secondary!=='color-transfer')return;
    var r=rngFor(s.seed,s.index,'scene-transfer'),paint=s.elements.filter(function(e){return e.asset.asset_type==='painting-fragment';}),draw=s.elements.filter(function(e){return e.asset.asset_type==='drawing';});
    if(!paint.length&&prev)paint=prev.elements.filter(function(e){return e.asset.asset_type==='painting-fragment';});
    if(!paint.length){var a=LIB.assets.filter(function(a){return a.asset_type==='painting-fragment';});if(a.length)paint=[{asset:pick(r,a)}];}
    if(!paint.length){s.scene.secondary=null;s.scene.cost--;return;}
    var source=pick(r,paint),color=paintColor(source,Math.floor(r()*Math.min(3,source.asset.palette.length)));
    if(draw.length){var target=draw[0];target.transferInk=color;target.ink=color;}
    else {var host=s.elements[0];if(host)s.transferField={x:host.x+host.w/2,y:host.y+host.h/2,rx:host.w*.85,ry:host.h*.75,color:color,color2:color,alpha:.12};else {s.scene.secondary=null;s.scene.cost--;return;}}
    s.scene.transferColor=color;
  }
  function scenePieces(s,field){
    var r=rngFor(s.seed,s.index,'scene-pieces'),W=s.W,p=s.scene.primary,els=s.elements;
    var kind=p==='fragmentation'?'painting-fragment':'drawing',host=els.find(function(e){return e.asset.asset_type===kind;});
    if(p==='none'||p==='absence'||!host)return els.slice();
    var rest=els.filter(function(e){return e!==host;}),pieces=[],cx=host.x+host.w/2,cy=host.y+host.h/2;
    var pattern=pick(r,['chain','branch','islands']),n=p==='fragmentation'?2+Math.floor(r()*4):p==='line-to-plane'?4+Math.floor(r()*3):3+Math.floor(r()*5);
    var dir=Math.hypot(s.scene.windX,s.scene.windY)>.12?Math.atan2(s.scene.windY,s.scene.windX):range(r,0,Math.PI*2);
    if(s.scene.structure==='vertical-band')dir=Math.PI/2;if(s.scene.structure==='horizontal-band')dir=0;
    if(s.scene.structure==='diagonal')dir=Math.atan2(field.points[5][1]-field.points[0][1],(field.points[5][0]-field.points[0][0])*W);
    if(p==='fragmentation'){
      var cut=pick(r,['strip','rectangle','organic']),horizontal=r()<.5;
      for(var i=0;i<n;i++){
        var cw=horizontal?range(r,.62,.95):1/n,ch=horizontal?1/n:range(r,.62,.95);
        var crop={x:horizontal?range(r,0,1-cw):i/n,y:horizontal?i/n:range(r,0,1-ch),w:cw,h:ch};
        if(cut==='rectangle'||cut==='organic'){crop.w*=range(r,.65,.94);crop.h*=range(r,.65,.94);}
        var factor=range(r,.80,1.15),w=host.w*crop.w*factor,h=host.h*crop.h*factor;
        var e=Object.assign({},host,{w:w,h:h,crop:crop,paintState:'extreme-crop',feather:cut==='organic'?.16:.07,opacity:host.opacity*range(r,.67,.95),pieceShape:cut==='organic'?'organic':null,scenePiece:true});
        var t=(i-(n-1)/2)/Math.max(1,n-1),span=Math.min(W,1)*.46;
        fitSceneElement(e,W,cx+Math.cos(dir)*t*span+range(r,-.035,.035)*W,cy+Math.sin(dir)*t*span+range(r,-.04,.04));
        pieces.push(e);
      }
    }else{
      var isPlane=p==='line-to-plane',span=Math.min(W,1)*(isPlane?.10:.44);
      for(var i=0;i<n;i++){
        var t=(i-(n-1)/2)/Math.max(1,n-1),scale=isPlane?range(r,.58,.80):range(r,.38,.72)*(1-i/n*.32),angle=(host.angle||0)+range(r,-42,42);
        var e=Object.assign({},host,drawingGeometry((host.drawW||host.w)*scale,(host.drawH||host.h)*scale,angle,W),{opacity:host.opacity*(isPlane?range(r,.16,.27):range(r,.29,.57)),scenePiece:true});
        var cross=pattern==='branch'?(i%2?1:-1)*Math.abs(t)*span*.45:pattern==='islands'?range(r,-.3,.3)*span:range(r,-.07,.07)*span;
        fitSceneElement(e,W,cx+Math.cos(dir)*t*span-Math.sin(dir)*cross,cy+Math.sin(dir)*t*span+Math.cos(dir)*cross);
        pieces.push(e);
      }
      if(isPlane){
        // Dense accumulation of actual drawing masks, underlaid with one
        // translucent pigment field; no per-pixel animation or new textures.
        var color=host.transferInk||paintColor(host,0),bounds=pieces.reduce(function(b,e){return [Math.min(b[0],e.x),Math.min(b[1],e.y),Math.max(b[2],e.x+e.w),Math.max(b[3],e.y+e.h)];},[W,1,0,0]);
        s.linePlane={x:(bounds[0]+bounds[2])/2,y:(bounds[1]+bounds[3])/2,rx:Math.max(.01,(bounds[2]-bounds[0])*.48),ry:Math.max(.01,(bounds[3]-bounds[1])*.48),color:color,color2:color,alpha:.24};
      }
    }
    s.scene.pieceCount=pieces.length;return rest.concat(pieces);
  }
  function calmMaterials(s){
    var strong=s.scene.primary!=='none'&&s.scene.primary!=='absence',special=0;
    s.elements.forEach(function(e){
      if(e.asset.asset_type!=='painting-fragment')return;
      if(strong||s.scene.primary==='absence'||special>=1){e.paintState='normal';e.crop=null;e.inverted=false;e.feather=Math.max(e.feather||0,.065);}
      else if(e.paintState!=='normal'||e.inverted)special++;
    });
    if(s.scene.primary==='absence'){s.paintTraces=[];s.paintHybrids=[];}
    else if(strong){s.paintTraces=s.paintTraces.slice(-1);s.paintHybrids=[];}
    else {s.paintTraces=s.paintTraces.slice(-3);if(special||s.scene.secondary||s.scene.recurrence!==null)s.paintHybrids=[];}
  }

  /* Rare chromatic mandala: one encounter in each 400-state interval. */
  function rareIndex(seed,index){
    var block=Math.floor(index/400),r=rngFor(seed,block,'mandala-encounter');
    return block*400+150+Math.floor(r()*100);
  }
  function chromaticMandala(s){
    var r=rngFor(s.seed,s.index,'mandala-pigment'),paints=LIB.assets.filter(function(a){return a.asset_type==='painting-fragment'&&a.palette&&a.palette.length;}),colors=[],ids=[];
    var n=Math.min(paints.length,3+Math.floor(r()*2));
    paints=paints.slice();
    for(var i=0;i<n;i++){var a=paints.splice(Math.floor(r()*paints.length),1)[0];ids.push(a.id);colors=colors.concat(a.palette.slice(0,2));}
    if(!colors.length)colors=[s.light.color,s.ground];
    var lex=poeticVocabulary(LIB.poems.filter(function(p){return p.sourceKind!=='ai_translation';}));
    var pool=(POEM_LANG==='ja'?lex.jaN.filter(function(w){return !/[\sの]/.test(w);}):lex.enN.filter(function(w){return /^[a-z]+$/i.test(w);}));
    // Original-corpus vocabulary only; the standard loaded corpus has ample nouns.
    var word=pool.length?pick(r,pool):null;
    return {type:'chromatic-mandala',word:word,colors:colors,assetIds:ids,rings:6+Math.floor(r()*4),sectors:pick(r,[6,8,10,12]),phase:r()*Math.PI*2,scale:range(r,.34,.43),seed:Math.floor(r()*4294967296)};
  }
  function enterMandala(s,prev){
    s.rare=chromaticMandala(s);
    s.scene={structure:'radial',primary:'none',secondary:null,recurrence:null,absence:null,showPoem:true,cost:0};
    s.composition='ordered';s.mode='silence';s.elements=[];s.displayElements=[];s.lines=[];s.sun=null;s.paintTraces=[];s.paintHybrids=[];s.transferField=null;s.linePlane=null;s.density=.34;
    s.sceneArchive=(prev&&prev.sceneArchive||[]).filter(function(a){return s.index-a.index<=48;}).slice(-12);
    s.poem={id:'mandala-'+s.index,date:null,lines:s.rare.word?[s.rare.word]:[],generatedLine:null,quotedLines:s.rare.word?[s.rare.word]:[],sourceKind:'original',ja:POEM_LANG==='ja',form:null,spacing:{offsets:[0],units:1,gap:0},vertical:false};
    s.poemBox={x:s.W*.5,y:.5,w:0,h:0};s.poemSize=.02;s.poemLineH=1;
    s.hold=REDUCED?60000:26000;s.transition=REDUCED?'cut':'dissolve';s.tint=0;
    return s;
  }
  /* Painterly refinement: a bounded, seeded, per-state composition pass.
     No learning, external storage, or wholesale recolouring of paintings. */
  function painterProfile(s){
    var r=rngFor(s.seed,s.index,'painterly-profile'),W=s.W,quiet=s.scene.primary==='none',bg=hironoPalette(ENV.hirono);
    var mode=!quiet?'restrained':weighted(r,['quiet','distributed','contrast','open'],function(m){return {quiet:32,distributed:30,contrast:18,open:20}[m];}),v=null;
    if(quiet&&r()<(mode==='open'?.85:.43)){
      var vw=W*range(r,.27,.46),vh=range(r,.25,.45),cx=pick(r,[.27,.5,.73])*W,cy=pick(r,[.27,.5,.73]);
      v={x:clamp(cx-vw/2,.025*W,W-vw-.025*W),y:clamp(cy-vh/2,.025,.975-vh),w:vw,h:vh};
    }
    return {mode:mode,void:v,ground:hironoAt(bg,.45),poemAlpha:quiet?range(r,.53,.91):.87,
      poemSpacing:quiet?range(r,.94,1.13):1,poemTracking:quiet?range(r,0,.045):0,adjusted:0,integration:false};
  }
  function pigmentDistance(a,b){
    var x=hexRgb(a),y=hexRgb(b),sa=(Math.max.apply(null,x)-Math.min.apply(null,x))/255,sb=(Math.max.apply(null,y)-Math.min.apply(null,y))/255;
    return clamp(hueDist(hueOf(a),hueOf(b))/180*Math.min(1,Math.min(sa,sb)*3)*.55+Math.abs(lum(a)-lum(b))*.32+Math.abs(sa-sb)*.25,0,1);
  }
  function chromaticWeight(a,s,existing){
    if(s.refinement.mode==='restrained'||a.asset_type!=='painting-fragment'||!a.palette||!a.palette.length)return 1;
    var first=existing.find(function(e){return e.asset.asset_type==='painting-fragment'&&e.asset.palette.length;});
    var ref=first?first.asset.palette[0]:s.refinement.ground;
    var d=Math.min.apply(null,a.palette.slice(0,3).map(function(c){return pigmentDistance(c,ref);}));
    if(s.refinement.mode==='contrast'&&existing.length===1)return .8+1.6*d;
    return .48+1.12*Math.exp(-d*d/(s.refinement.mode==='quiet'?.075:.19));
  }
  function voidCost(a,v){return v?overlapArea(a,v)/Math.max(.000001,Math.min(a.w*a.h,v.w*v.h)):0;}
  function materialWeight(e,s){
    var color=e.asset.asset_type==='drawing'?(e.ink==='original'?paintColor(e,0):e.ink||'#FFFFFF'):paintColor(e,0);
    return Math.sqrt(e.w*e.h)*e.opacity*(.68+.62*pigmentDistance(color,s.refinement.ground))*(e.asset.asset_type==='drawing'?.76:1)*(e.paintState==='trace'||e.paintState==='particle-return'?.50:1);
  }
  function compositionCost(e,others,s,original){
    var area=Math.max(.000001,e.w*e.h),over=others.reduce(function(n,o){return n+overlapArea(e,o);},0)/area;
    var gap=others.length?Math.min.apply(null,others.map(function(o){return Math.hypot(e.x+e.w/2-o.x-o.w/2,e.y+e.h/2-o.y-o.h/2);})):0;
    return Math.max(0,over-.38)*1.8+Math.abs(Math.min(over,.38)-(others.length?.14:0))*.40+
      voidCost(e,s.refinement.void)*1.35+Math.max(0,gap-Math.min(s.W,1)*.65)*.12+
      Math.hypot((e.x-original.x)/s.W,e.y-original.y)*.9;
  }
  function refineComposition(s,els){
    if(s.scene.primary!=='none'||!els.length)return;
    var r=rngFor(s.seed,s.index,'painterly-composition'),W=s.W,short=Math.min(W,1),p=s.refinement;
    var ranks=els.slice().sort(function(a,b){return materialWeight(b,s)-materialWeight(a,s);});
    if(ranks.length>=3&&p.mode!=='distributed'&&r()<.78){
      var a=ranks[0],b=ranks[ranks.length-1];
      if(!a.carried&&s.scene.structure!=='large-field'){
        var f=range(r,1.06,1.16),cx=a.x+a.w/2,cy=a.y+a.h/2;
        a.w*=f;a.h*=f;if(a.drawW)a.drawW*=f;if(a.drawH)a.drawH*=f;fitSceneElement(a,W,cx,cy);
      }
      if(!b.carried&&s.scene.structure!=='large-field'){
        var f=range(r,.47,.73),cx=b.x+b.w/2,cy=b.y+b.h/2;
        b.w*=f;b.h*=f;if(b.drawW)b.drawW*=f;if(b.drawH)b.drawH*=f;fitSceneElement(b,W,cx,cy);
      }
    }
    ranks.slice().reverse().forEach(function(e){
      var other=els.filter(function(o){return o!==e;}),orig={x:e.x,y:e.y},best=Object.assign({},e),score=compositionCost(best,other,s,orig),d=short*(e.carried?.025:.058);
      for(var i=0;i<6;i++){
        var ang=i*Math.PI/3,trial=Object.assign({},e);
        trial.x=clamp(e.x+Math.cos(ang)*d,-.06*e.w,W-.94*e.w);trial.y=clamp(e.y+Math.sin(ang)*d,-.06*e.h,1-.94*e.h);
        var cost=compositionCost(trial,other,s,orig);
        if(cost<score-.005){best=trial;score=cost;}
      }
      if(best.x!==e.x||best.y!==e.y){e.x=best.x;e.y=best.y;p.adjusted++;}
    });
    // A single partial contact between a drawing and a normal painting.
    if(!s.scene.secondary&&s.scene.recurrence===null&&r()<.32){
      var pairs=[];
      els.forEach(function(d){if(d.asset.asset_type!=='drawing')return;els.forEach(function(a){if(a.asset.asset_type!=='painting-fragment'||a.paintState!=='normal')return;var dist=Math.hypot(d.x+d.w/2-a.x-a.w/2,d.y+d.h/2-a.y-a.h/2);if(dist<short*.65)pairs.push({d:d,a:a,dist:dist});});});
      pairs.sort(function(a,b){return a.dist-b.dist;});
      if(pairs.length){
        var pair=pairs[0],d=pair.d,a=pair.a,trial=Object.assign({},d),dx=a.x+a.w/2-d.x-d.w/2,dy=a.y+a.h/2-d.y-d.h/2,step=Math.min(.30,short*.055/Math.max(.00001,Math.hypot(dx,dy)));
        trial.x=clamp(d.x+dx*step,-.06*d.w,W-.94*d.w);trial.y=clamp(d.y+dy*step,-.06*d.h,1-.94*d.h);
        var overlap=overlapArea(trial,a)/Math.max(.000001,Math.min(d.w*d.h,a.w*a.h)),before=overlapArea(d,a)/Math.max(.000001,Math.min(d.w*d.h,a.w*a.h));
        if(overlap>.08&&overlap<.65&&overlap>=before-.01&&voidCost(trial,p.void)<=voidCost(d,p.void)+.06){
          d.x=trial.x;d.y=trial.y;p.integration=true;p.drawingId=d.asset.id;p.paintId=a.asset.id;p.pigment=paintColor(a,0);
        }
      }
    }
  }
  function markPosition(e) {
    var mark=e.asset.mark, a=(e.angle||0)*Math.PI/180;
    var dx=(mark.x-.5)*(e.drawW||e.w), dy=(mark.y-.5)*(e.drawH||e.h);
    return {x:e.x+e.w/2+dx*Math.cos(a)-dy*Math.sin(a),
      y:e.y+e.h/2+dx*Math.sin(a)+dy*Math.cos(a)};
  }
  function relateMaterials(s, els) {
    if (s.scene.primary!=='none' || s.refinement.integration || els.length<2) return;
    var r=rngFor(s.seed,s.index,'material-interval');
    var visible=els.filter(function(e){return !e.crop && e.paintState!=='trace' && e.paintState!=='particle-return';});
    if (visible.length<2) return;
    var lead=weighted(r,visible,function(e){return .01+materialWeight(e,s);});
    var partners=visible.filter(function(e){return e!==lead && !e.carried;});
    if (!partners.length) return;
    var reply=pick(r,partners), source=markPosition(lead), mark=markPosition(reply);
    var angle=(lead.asset.stroke_angle+(lead.angle||0))*Math.PI/180;
    var across=r()<.32, gap=range(r,.045,.22)*Math.min(s.W,1);
    if (across) angle+=Math.PI/2;
    var dx=Math.cos(angle), dy=Math.sin(angle);
    var span=(Math.abs(dx)*(lead.w+reply.w)+Math.abs(dy)*(lead.h+reply.h))/2;
    var others=els.filter(function(e){return e!==reply;});
    var best=null, bestCost=Infinity, sign=r()<.5?-1:1;
    for (var side=0; side<2; side++,sign*=-1) {
      var tx=source.x+sign*dx*(span+gap), ty=source.y+sign*dy*(span+gap);
      var trial=Object.assign({},reply);
      trial.x=clamp(reply.x+tx-mark.x,-.06*reply.w,s.W-.94*reply.w);
      trial.y=clamp(reply.y+ty-mark.y,-.06*reply.h,1-.94*reply.h);
      var miss=Math.hypot(trial.x-reply.x+mark.x-tx,trial.y-reply.y+mark.y-ty);
      if (miss>gap*.75 || voidCost(trial,s.refinement.void)>.20) continue;
      var cost=compositionCost(trial,others,s,reply)+miss/gap;
      if (cost<bestCost) {best=trial;bestCost=cost;}
    }
    if (!best || bestCost>compositionCost(reply,others,s,reply)+.65) return;
    reply.x=best.x; reply.y=best.y;
    var end=markPosition(reply);
    s.refinement.relation={x:(source.x+end.x)/2,y:(source.y+end.y)/2};
  }
  function refineVisible(s){
    if(s.scene.primary!=='none')return;
    var p=s.refinement,r=rngFor(s.seed,s.index,'painterly-edges'),ordered=s.displayElements.slice().sort(function(a,b){return materialWeight(b,s)-materialWeight(a,s);});
    var n=ordered.length,leaders=p.mode==='distributed'?2:1;
    ordered.forEach(function(e,i){
      if(n>1&&i>=leaders)e.opacity*=range(r,.79,.96);
      if(e.asset.asset_type==='painting-fragment'&&e.paintState!=='trace'&&e.paintState!=='particle-return'&&r()<.76){
        var soft=range(r,.085,.18),hard=range(r,.005,.025),side=Math.floor(r()*4);
        e.edgeProfile=[range(r,.65,1.15),range(r,.65,1.15),range(r,.65,1.15),range(r,.65,1.15)].map(function(v,j){return j===side?soft:j===(side+2)%4?hard:(e.feather||.035)*v;});
      }
      if(p.integration&&e.asset.id===p.drawingId&&e.ink!=='original'&&e.ink!=='#101010'){
        var a=s.displayElements.find(function(x){return x.asset.id===p.paintId;});
        if(a){
          var x=(Math.max(e.x,a.x)+Math.min(e.x+e.w,a.x+a.w))/2-e.x-e.w/2,y=(Math.max(e.y,a.y)+Math.min(e.y+e.h,a.y+a.h))/2-e.y-e.h/2,ang=(e.angle||0)*Math.PI/180;
          e.refinedInk={color:p.pigment,x:clamp(.5+(x*Math.cos(ang)+y*Math.sin(ang))/Math.max(.00001,e.drawW||e.w),0,1),y:clamp(.5+(-x*Math.sin(ang)+y*Math.cos(ang))/Math.max(.00001,e.drawH||e.h),0,1)};
        }
      }
    });
    p.scaleSpan=n>1?Math.sqrt(ordered.reduce(function(m,e){return Math.max(m,e.w*e.h);},0)/Math.max(.000001,ordered.reduce(function(m,e){return Math.min(m,e.w*e.h);},Infinity))):1;
  }
  /* ------------------------------------------------------------ State + Rule engines */
  function generate(seed, index, prev, W) {
    var r = rngFor(seed, index, 'state:' + W.toFixed(2));
    var s = { seed: seed, index: index, W: W };
    var field = goldenField(seed,index,W);
    s.scene=sceneProfile(seed,index,prev,W,field);
    s.myogi=myogiField(ENV);s.moon=lunarField(ENV);s.tide=tideField(ENV);
    if(s.myogi.altitude!==null){var mr=rngFor(seed,index,'myogi-light');s.myogi.lightX=W*(.38+mr()*.24);var bias=s.myogi.gravity*.115;field.points=field.points.map(function(p){return [p[0],clamp(p[1]+bias,.06,.94)];});}
    s.composition = field.mode;

    // Rule 1 — light source. A Jade Sun that has just been seen is less likely to return at once
    // (the disappearance of one element conditions the appearance of another).
    s.light = weighted(r, LIB.lights, function (l) {
      var w = l.weight;
      if (prev && prev.sun && l.id === 'jade') w *= 0.3;
      if (prev && prev.light.id === l.id) w *= 0.55;
      return w;
    });
    if(s.scene.absence==='light')s.light=LIB.lights.find(function(l){return l.id==='jade';})||s.light;
    s.lightHue = hueOf(s.light.color);

    // Rule 2 — rhythm. After a dense world, a sparse or silent one becomes more likely.
    var pd = prev ? prev.density : 0.4, roll = r();
    var pSil = 0.06 + (pd > 0.55 ? 0.12 : 0), pSparse = pd > 0.5 ? 0.5 : 0.28;
    s.mode = roll < pSil ? 'silence' : (roll < pSil + pSparse ? 'sparse' : 'dense');
    if (!LIB.assets.length||s.scene.primary==='absence') s.mode = 'silence';

    // Ground: the light tints the whole field; a pale light turns the ground pale.
    var pale = s.light.id === 'pale-noon';
    s.ground = pale ? mix('#ECE8DC', s.light.color, 0.35) : mix('#141B29', s.light.color, range(r, 0.08, 0.2));
    s.groundLight = lum(s.ground) > 0.4;
    s.relation = r() < 0.6 ? 'harmony' : 'contrast';

    if(index===rareIndex(seed,index))return enterMandala(s,prev);

    s.refinement=painterProfile(s);
    // Poem selection (line / stanza / whole short poem). Avoid repeating the previous poem.
    var selectable = LIB.poems.filter(function(p){return !p.vocabularyOnly;});
    if(!selectable.length)selectable=LIB.poems;
    var poems = selectable.filter(function (p) { return !prev || p.id !== prev.poem.id; });
    if(!poems.length)poems=selectable;
    var P = selectPoem(r,poems,POEM_LANG), st = pick(r, P.stanzas), lines;
    if (st.length <= 6) lines = st.slice();
    else { var n = 2 + Math.floor(r() * 4), start = Math.floor(r() * (st.length - n + 1)); lines = st.slice(start, start + n); }
    var quoted=lines.length>1?lines.slice(0,-1):lines.slice(),sourceLast=lines[lines.length-1];
    var poemDetails={};
    var finalLine=poeticLastLine(seed,index,quoted,sourceLast,prev&&prev.poem.generatedLine,ENV,poemDetails);
    if(finalLine)lines=quoted.concat([finalLine]);
    var chars = lines.join('').length;
    s.poem = { id: P.id, date: P.date, lines: lines, source: P.source, ja: isJa(lines.join('')), generatedLine:finalLine, quotedLines:finalLine?quoted:lines.slice(), sourceKind:P.sourceKind||'original', title:P.title||null };
    s.poem.form=poemDetails.mode||null;
    s.poem.spacing=poeticLayout(seed,index,s.poem,ENV,poemDetails);
    s.poem.vertical = s.poem.ja && lines.length <= 6 && Math.max.apply(null, lines.map(function (l) { return l.length; })) <= 16 && r() < 0.55;

    // Rule 3 — the length of the poem changes how many forms the world can hold (more words, more void).
    var base = s.mode === 'dense' ? 5 : (s.mode === 'sparse' ? 3 : 0);
    var count = s.mode === 'silence' ? (r() < 0.5 ? 1 : 0) : clamp(base + (r() < 0.5 ? 1 : 0) - Math.floor(lines.length / 3) - (chars > 60 ? 1 : 0), 1, 6);

    // A wide support can hold more distinct material, not necessarily
    // horizontal movement. Orientation never changes the direction of forces.
    var wide=clamp((W-1)/.60,0,1),wideR=rngFor(seed,index,'wide-support-density');
    var extra=wide>0?Math.floor(wide*(s.mode==='dense'?3:1.5)+wideR()):0;
    if(s.scene.primary==='absence')count=/^(painting|drawing)$/.test(s.scene.absence)?1:0;
    else if(s.scene.primary!=='none')count=1+(r()<.28?1:0)+(s.mode!=='silence'&&wideR()<wide*.70?1:0);
    else if(s.mode==='silence')count=Math.min(count,1);
    else if(s.scene.structure==='large-field')count=Math.min(count+Math.floor(wide+wideR()),wide>=.5?3:2);
    else count=Math.min(count+extra,4+Math.ceil(wide*4));

    // Tall supports occasionally condense into a richer field. Keep this
    // stream independent so wide supports retain their exact prior sequence.
    var portraitBase=count,portraitBoost=0,tall=clamp((1-W)/.55,0,1);
    var portraitR=rngFor(seed,index,'portrait-support-density');
    if(W<1&&s.mode==='dense'&&s.scene.primary==='none'&&!s.scene.secondary&&s.scene.recurrence===null&&s.scene.structure!=='large-field'){
      if(portraitR()<.18+tall*.28){
        portraitBoost=1+(portraitR()<.22*tall?1:0);
        count=Math.min(6,count+portraitBoost);
      }
    }

    // Low water exposes at most one additional form; preserve the prior
    // support caps and strong-event exclusions.
    if(s.tide.exposure>.44&&s.scene.primary==='none'&&s.mode==='dense'&&s.scene.structure!=='large-field'&&!s.scene.secondary&&s.scene.recurrence===null&&rngFor(seed,index,'tide-exposure')()<s.tide.exposure*.55){count=Math.min(count+1,W<1?(portraitBoost?6:4):4+Math.ceil(wide*4));}

    // Rule 4 — light ↔ colour: fragments are chosen by the relation between their palette and the light.
    function affinity(a) {
      var d = Math.min.apply(null, a._hues.slice(0, 3).map(function (h) { return hueDist(h, s.lightHue); })) / 180;
      return s.relation === 'harmony' ? 1 - d : d;
    }
    var elements = [], rects = [];
    // Continuity — part of the previous world is kept, displaced and rescaled.
    if (prev && prev.elements.length && s.mode !== 'silence' && s.scene.primary==='none') {
      var keep = Math.min(prev.elements.length, r() < 0.7 ? 1 : 2);
      var sr = rngFor(seed, index, 'ecology-survival:' + W.toFixed(2));
      var pool = prev.elements.filter(function(e) {
        var life = typeof e.vitality === 'number' ? e.vitality : 0.7;
        return sr() < clamp(0.35 + life * 0.65 - Math.max(0, (e.age || 1) - 3) * 0.10, 0.12, 0.97);
      });
      keep = Math.min(keep, pool.length,count);
      for (var k = 0; k < keep; k++) {
        var e0 = pool.splice(Math.floor(r() * pool.length), 1)[0];
        var sc = range(r, 0.8, 1.2), e1 = Object.assign({}, e0);
        e1.w = e0.w * sc; e1.h = e0.h * sc;
        if(e0.asset.asset_type==='drawing'){
          var nextAngle=drawingAngle(seed,index,e0.asset.id,e0.angle);
          Object.assign(e1,drawingGeometry((e0.drawW||e0.w)*sc,(e0.drawH||e0.h)*sc,nextAngle,W));
        }
        e1.x = clamp(e0.x + W * range(r, -0.075, 0.075), -0.1 * e1.w, W - e1.w * 0.9);
        e1.y = clamp(e0.y + range(r, -0.1, 0.1), -0.1 * e1.h, 1 - e1.h * 0.9);
        // Retain continuity while responding to the new golden field.
        var cp=field.points[k%field.points.length],pull=field.mode==='ordered'?0.48:field.mode==='drift'?0.22:0;
        e1.x=clamp(e1.x+(cp[0]*W-e1.w/2-e1.x)*pull,-0.1*e1.w,W-e1.w*0.9);
        e1.y=clamp(e1.y+(cp[1]-e1.h/2-e1.y)*pull,-0.1*e1.h,1-e1.h*0.9);
        e1.carried = true; elements.push(e1); rects.push(e1);
      }
    }
    var used = {}; elements.forEach(function (e) { used[e.asset.id] = 1; });
    for (var c = elements.length; c < count; c++) {
      // Rule 5 — void ↔ emergence: the less free space, the less likely another form appears.
      var fr = freeRatio(rects, W);
      var emergence=fr*(1.35+wide*(s.scene.primary==='none'&&s.mode==='dense'?.53:.25)+(portraitBoost?.10+.10*tall:0)+s.tide.exposure*.10*(s.scene.primary==='none'&&s.mode==='dense'?1:0));
      if(c>0&&((wide>0||portraitBoost)&&fr<.29||r()>emergence))break;
      var cand = LIB.assets.filter(function (a) { return !used[a.id]; });
      if(c===0&&s.scene.primary!=='none'){
        var required=s.scene.primary==='fragmentation'||s.scene.absence==='painting'?'painting-fragment':'drawing';
        var selected=cand.filter(function(a){return a.asset_type===required;});if(selected.length)cand=selected;
      }
      if (!cand.length) break;
      var a = weighted(r, cand, function (x) { return (0.12 + Math.pow(affinity(x), 2))*chromaticWeight(x,s,elements); });
      used[a.id] = 1;
      var ar = a.width / a.height;
      var hgt = range(r, a.scale_range[0], a.scale_range[1]) * (1 - 0.3 * clamp(a.edge_density / 2, 0, 1)) * (s.mode === 'sparse' ? 1.35 : 1.15);
      hgt = Math.max(hgt, 0.2) * (W < 1 ? 0.85 : 1);
      // Secondary forms can echo a golden interval in scale.
      if(c>0 && field.mode!=='rupture' && r()<0.55) hgt*=G;
      var wid = hgt * ar; if (wid > W * G) { wid = W * G; hgt = wid / ar; }
      // Additional forms act as subordinate material, not new effects.
      if(wide>0&&c>=4){var subordinate=1-wide*range(wideR,.12,.29);wid*=subordinate;hgt*=subordinate;}
      else if(portraitBoost&&c>=portraitBase){var subordinate=1-tall*range(portraitR,.08,.18);wid*=subordinate;hgt*=subordinate;}
      if(c===0&&s.scene.structure==='large-field'&&s.scene.primary==='none'){var boost=Math.min(1.8,W*.84/wid,.72/hgt);wid*=boost;hgt*=boost;}
      if(s.scene.primary==='absence'){wid*=.58;hgt*=.58;}
      var geometry=null;
      if(a.asset_type==='drawing'){
        geometry=drawingGeometry(wid,hgt,drawingAngle(seed,index,a.id),W);
        wid=geometry.w;hgt=geometry.h;
      }
      // Placement: prefer partial overlap (interference) over isolation or full cover, avoid the exact centre.
      var best = null, bestScore = -1e9;
      for (var q = 0; q < 28; q++) {
        var pt=goldenCandidate(r,field,W,c,q);
        var rc={x:clamp(pt[0]-wid/2,-0.06*wid,W-wid*0.94),y:clamp(pt[1]-hgt/2,-0.06*hgt,1-hgt*0.94),w:wid,h:hgt};
        var ov = rects.reduce(function (acc, o) { return acc + overlapArea(rc, o); }, 0) / (wid * hgt);
        var cx = (rc.x + wid / 2) / W - 0.5, cy = rc.y + hgt / 2 - 0.5;
        var score = -Math.abs(ov - (rects.length ? 0.2 : 0)) - 0.8 * Math.max(0, ov - 0.42) - 0.25 * Math.max(0, 0.18 - Math.hypot(cx, cy)) - field.attraction*goldenDistance(rc.x+wid/2,rc.y+hgt/2,W,field,c) - voidCost(rc,s.refinement.void)*1.15 + r() * 0.05;
        if (score > bestScore) { bestScore = score; best = rc; }
      }
      var el = { asset: a, x: best.x, y: best.y, w: wid, h: hgt, opacity: range(r, a.opacity_range[0], a.opacity_range[1]),
        feather: r() < 0.5 ? 0 : range(r, 0.03, 0.08), z: r() };
      if(geometry)Object.assign(el,geometry);
      if(wide>0&&c>=4)el.opacity*=1-wide*range(wideR,.08,.24);
      else if(portraitBoost&&c>=portraitBase)el.opacity*=1-tall*range(portraitR,.06,.16);
      elements.push(el); rects.push(el);
    }
    sceneRecall(s,elements,field);rects=elements.slice();
    ecology(elements, field, W, seed, index);
    elements.sort(function (p, q) { return (p.carried ? -1 : 0) - (q.carried ? -1 : 0) || p.z - q.z; });
    // Independent seeded colour choices preserve the existing composition RNG.
    elements.forEach(function (e) {
      if (e.asset.asset_type !== 'drawing') {
        var ir=rngFor(seed,index,'painting-inversion:'+e.asset.id);
        e.inverted=ir()<(e.carried&&e.inverted?0.40:0.04);
        paintMaterial(e,seed,index);
        return;
      }
      delete e.transferInk;
      var inkR = rngFor(seed, index, 'drawing-ink:' + e.asset.id), roll = inkR();
      if (!s.groundLight && roll < 0.08) e.ink = '#101010';
      else if (e.asset.chromatic && roll < (s.groundLight ? 0.15 : 0.20)) e.ink = 'original';
      else if (s.groundLight) e.ink = '#20211F';
      else e.ink = inkR() < 0.45 ? '#FFFFFF' : mix('#FFFFFF', s.light.color, range(inkR, 0.08, 0.20));
    });
    refineComposition(s,elements);
    relateMaterials(s,elements);
    s.elements = elements;
    paintRelations(s,prev);calmMaterials(s);sceneTransfer(s,prev);
    s.displayElements=scenePieces(s,field);rects=s.displayElements.slice();
    // One drawing at most receives the optical echo. Feather is render-only
    // so carried fragments cannot accumulate lunar softness over time.
    var lunarStrength=s.moon.strength*(s.scene.primary==='none'?1:.55);if(lunarStrength<.025)lunarStrength=0;
    var moonDrawing=s.displayElements.find(function(e){return e.asset.asset_type==='drawing';});
    s.displayElements=s.displayElements.map(function(e){
      var cy=e.y+e.h/2,depth=clamp((cy-.24)/.68,0,1),strength=s.scene.primary==='none'?1:.45;
      var immersion=s.tide.submerge*depth*strength,exposure=s.tide.exposure*depth*strength;
      return Object.assign({},e,{opacity:clamp(e.opacity*(1-.17*immersion+.055*exposure),0,1),lunarFeather:e.asset.asset_type==='painting-fragment'?.027*lunarStrength:0,lunarBleed:e===moonDrawing?lunarStrength:0,tideFeather:e.asset.asset_type==='painting-fragment'?.024*immersion-.008*exposure:0});
    });
    refineVisible(s);rects=s.displayElements.slice();
    sceneRemember(s,prev);delete s.scene.recall;
    var fr2 = freeRatio(rects, W);
    s.density = 1 - fr2;

    // Rule 6 — edges ↔ lines: lines are born only at boundaries of fragments that face open space,
    // follow the fragment's dominant stroke direction and carry its colours.
    s.lines = [];
    elements.forEach(function (e) {
      var nl = r() < 0.55 ? 1 : (r() < 0.35 ? 2 : 0);
      if(s.scene.primary!=='none'||e.paintState==='trace'||e.paintState==='particle-return')return;
      var rain=environmentForces(ENV).rain, rainR=rngFor(seed,index,'rain-lines:'+e.asset.id);
      if(rainR()<rain*0.9)nl+=1;
      if(rainR()<rain*0.45)nl+=1;
      for (var i = 0; i < nl; i++) {
        var side = Math.floor(r() * 4), u = range(r, 0.1, 0.9), px, py, nx, ny;
        if (side === 0) { px = e.x + u * e.w; py = e.y; nx = 0; ny = -1; }
        else if (side === 1) { px = e.x + e.w; py = e.y + u * e.h; nx = 1; ny = 0; }
        else if (side === 2) { px = e.x + u * e.w; py = e.y + e.h; nx = 0; ny = 1; }
        else { px = e.x; py = e.y + u * e.h; nx = -1; ny = 0; }
        // Emit from the actual rotated drawing edge, not the surrounding bounding box.
        if(e.asset.asset_type==='drawing'&&typeof e.angle==='number'){
          var da=e.angle*Math.PI/180,dc=Math.cos(da),ds=Math.sin(da),lx=(px-e.x-e.w/2)*e.drawW/e.w,ly=(py-e.y-e.h/2)*e.drawH/e.h;
          px=e.x+e.w/2+lx*dc-ly*ds;py=e.y+e.h/2+lx*ds+ly*dc;
          var nnx=nx*dc-ny*ds;ny=nx*ds+ny*dc;nx=nnx;
        }
        if (coverAt(rects.filter(function (o) { return o.asset.id !== e.asset.id; }), px + nx * 0.03, py + ny * 0.03)) continue; // boundary must face open space
        var ang = (e.asset.stroke_angle + (e.angle||0) + range(r, -18, 18)) * Math.PI / 180, dx = Math.cos(ang), dy = Math.sin(ang);
        if (dx * nx + dy * ny < 0) { dx = -dx; dy = -dy; }
        var len = range(r, 0.12, 0.38) * (0.6 + fr2), pts = [[px, py]], x = px, y = py, bend = range(r, -0.9, 0.9)*(1+rain*0.55);
        for (var k2 = 1; k2 <= 14; k2++) {
          var a2 = Math.atan2(dy, dx) + bend * 0.06 * k2 + range(r, -0.05, 0.05);
          x += Math.cos(a2) * len / 14; y += Math.sin(a2) * len / 14; pts.push([x, y]);
        }
        var lineColor = e.asset.palette[1 + Math.floor(r() * 2)] || e.asset.palette[0];
        if (e.asset.asset_type === 'drawing' && e.ink !== 'original') lineColor = e.ink;
        if(e.inverted)lineColor=invertedColor(lineColor);
        s.lines.push({ pts: pts, color: lineColor, drawingInk: e.asset.asset_type === 'drawing' && e.ink !== 'original' && !e.transferInk ? e.ink : null, width: range(r, 0.0022, 0.0065), alpha: range(r, 0.6, 0.92) });
      }
    });

    s.lines=s.lines.slice(0,4);
    // Rule 7 — density ↔ poem: the poem appears where the field is least occupied.
    var fs = Math.min(0.028,W*0.06), lineH = (s.poem.ja ? 1.9 : 1.6)*s.refinement.poemSpacing, maxLen = Math.max.apply(null, lines.map(function (l) { return l.length; }));
    var tw, th;
    var units=s.poem.spacing.units;
    if(s.poem.vertical)fs=Math.min(fs,W*0.86/Math.max(1,units*lineH),0.78/Math.max(1,maxLen*1.05));
    else fs=Math.min(fs,0.76/Math.max(1,units*lineH));
    if (s.poem.vertical) { tw = units * fs * lineH; th = Math.min(0.8, maxLen * fs * 1.05); }
    else { tw = Math.min(W * 0.8, maxLen * fs * (s.poem.ja ? 1.0 : 0.5)); th = units * fs * lineH; }
    var bestP = null, bestPS = -1e9;
    for (var q2 = 0; q2 < 36; q2++) {
      var pp=goldenCandidate(r,field,W,1,q2);
      var pr={x:clamp(pp[0]-tw/2,W*0.04,Math.max(W*0.05,W*0.96-tw)),y:clamp(pp[1]-th/2,0.07,Math.max(0.08,0.86-th)),w:tw,h:th};
      var ovp = rects.reduce(function (acc, o) { return acc + overlapArea(pr, o); }, 0) / (tw * th);
      var sc2 = -ovp * 3 - (pr.y + th > 0.86 ? 1 : 0) - field.attraction*goldenDistance(pr.x+tw/2,pr.y+th/2,W,field,1) + r() * 0.08;
      if(s.refinement.void)sc2+=Math.min(1,overlapArea(pr,s.refinement.void)/Math.max(.000001,tw*th))*.30;
      var interval=s.refinement.relation;
      if (interval) {
        // Let a line begin or end near the open interval between the marks.
        var ex=s.poem.vertical?pr.x+tw:pr.x, ey=pr.y;
        var fx=s.poem.vertical?ex:ex+tw, fy=s.poem.vertical?ey+th:ey;
        var distance=Math.min(Math.hypot(ex-interval.x,ey-interval.y),Math.hypot(fx-interval.x,fy-interval.y));
        sc2+=.38*Math.exp(-distance/(.23*Math.min(W,1)));
      }
      // Preserve the earlier poem's negative space during a poetic echo.
      if(hasPoem(prev)&&s.scene.showPoem){
        var ppb=prev.poemBox,pad=Math.max(fs,prev.poemSize)*.7;
        var reserve={x:ppb.x-pad,y:ppb.y-pad,w:ppb.w+pad*2,h:ppb.h+pad*2};
        sc2-=12*overlapArea(pr,reserve)/Math.max(.000001,tw*th);
      }
      if (sc2 > bestPS) { bestPS = sc2; bestP = pr; }
    }
    s.poemBox = bestP; s.poemSize = fs; s.poemLineH = lineH;

    // Rule 8 — the Jade Sun appears under jade light, in open space, in varying optical phases.
    s.sun = null;
    var canSun = (s.scene.absence==='light')||(s.scene.primary==='none'&&s.light.id === 'jade' && (fr2 > 0.3 || s.mode === 'silence'));
    if (canSun && (s.scene.absence==='light'||r() < (s.mode === 'silence' ? 0.95 : 0.7))) {
      var rad = Math.min(W * 0.22, s.mode === 'silence' ? range(r, 0.12, 0.2) : range(r, 0.05, 0.12)), bs = null, bsv = -1;
      for (var q3 = 0; q3 < 40; q3++) {
        var sp=goldenCandidate(r,field,W,2,q3);
        var cx2=clamp(sp[0],rad,W-rad),cy2=clamp(sp[1],rad,1-rad);
        var dmin = rects.concat(s.scene.showPoem?[bestP]:[]).reduce(function (m, o) {
          var ddx = Math.max(o.x - cx2, 0, cx2 - (o.x + o.w)), ddy = Math.max(o.y - cy2, 0, cy2 - (o.y + o.h)); return Math.min(m, Math.hypot(ddx, ddy));
        }, 9);
        var sunScore=dmin/Math.min(1,W)-field.attraction*0.7*goldenDistance(cx2,cy2,W,field,2);
        if(s.myogi.altitude!==null)sunScore-=Math.abs(cy2-s.myogi.lightY)*1.55;
        if(bs===null || sunScore>bsv){bsv=sunScore;bs=[cx2,cy2];}
      }
      s.sun = { x: bs[0], y: bs[1], r: rad, behind: r() < 0.6, color: s.groundLight ? '#2F8F6C' : '#3FAE86' };
      s.sun.layers=jadeLayers(seed,index,ENV,REDUCED,prev&&prev.sun&&prev.sun.layers);
      if(s.myogi.altitude!==null)s.sun.layers.forEach(function(l){l.alpha*=.38+.62*s.myogi.intensity;});
      if(s.elements.some(function(e){return e.paintState&&e.paintState!=='normal';})||s.scene.secondary||s.scene.recurrence!==null)s.sun.layers=s.sun.layers.slice(0,1);
    }
    if(s.scene.primary==='none'&&s.lines.length){var lr=rngFor(seed,index,'painterly-lines');s.lines.forEach(function(l,i){l.alpha*=i===0?range(lr,.86,1):range(lr,.48,.81);l.width*=range(lr,.76,1);});}
    s.tint = range(r, 0.14, 0.34);
    s.hold = REDUCED ? 60000 : (s.mode === 'silence' ? range(r, 9000, 14000) : range(r, 15000, 28000));
    s.transition = !prev ? 'dissolve' : (r() < 0.28 ? 'cut' : (r() < 0.72 ? 'dissolve' : 'through-ground'));
    if (REDUCED) s.transition = 'cut';
    return s;
  }


  /* ------------------------------------------------------------ Hirono: atmospheric / maritime color field */
  // Four solar phases x five weather families. Five Bezier control colors, sky to sea.
  // These are artist-defined color fields, not measured sky/sea RGB values.
  var HIRONO_PALETTES={
    dawn:{
      clear:   ['#526f98','#a3acc5','#edc3aa','#819da6','#375e75'],
      broken:  ['#65758d','#a5a3b2','#d5b6ac','#829397','#405f71'],
      overcast:['#68737f','#939da8','#b5b8ba','#7d8c94','#465b68'],
      rain:    ['#3f5369','#728493','#a8aab0','#617f87','#304f61'],
      snow:    ['#8194ad','#c1c9d3','#ede8e4','#a1b5c1','#58778d']
    },
    day:{
      clear:   ['#568fbe','#9cbddd','#dce1d9','#6594a5','#24536e'],
      broken:  ['#7296b6','#b0c1cd','#d8dcd7','#7396a0','#375c70'],
      overcast:['#87929e','#a4afb8','#c1c8c8','#81949b','#4b6573'],
      rain:    ['#566878','#7c919e','#a8b2b4','#607f88','#2e4e60'],
      snow:    ['#9aafc4','#cdd8e1','#eff1ec','#b1c6cc','#6a8c9e']
    },
    dusk:{
      clear:   ['#5d719a','#b0a1ba','#edb58f','#7f92a4','#344f6b'],
      broken:  ['#68728e','#ada0ad','#d8ac9a','#7d8794','#414f68'],
      overcast:['#777989','#a19da5','#b8aeb0','#7a8895','#465769'],
      rain:    ['#43526d','#776f85','#9d8f9b','#5b6e83','#30445d'],
      snow:    ['#8593ab','#c6b8c8','#efdedc','#a1b0c1','#586d86']
    },
    night:{
      clear:   ['#111b32','#223650','#485d72','#263d50','#0c1c2c'],
      broken:  ['#1a2438','#334459','#596674','#344b5b','#152636'],
      overcast:['#292e39','#414a56','#636d75','#394b55','#1b2a34'],
      rain:    ['#15232f','#293b4a','#4b5d66','#293e49','#101f2a'],
      snow:    ['#344459','#65768b','#a7b3c0','#627d8c','#283e50']
    }
  };
  function hironoPhase(h){
    if(!h)return 'day';
    // Approximate solar elevation at Hirono from local JST, date and longitude.
    var ms=Date.parse(h.time+'+09:00');
    if(!Number.isFinite(ms))return h.is_day?'day':'night';
    var date=new Date(ms+9*3600000),dayOfYear=(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-Date.UTC(date.getUTCFullYear(),0,1))/86400000+1;
    var hour=date.getUTCHours()+date.getUTCMinutes()/60,rad=Math.PI/180;
    var gamma=2*Math.PI/365*(dayOfYear-1+(hour-12)/24);
    var eq=229.18*(0.000075+0.001868*Math.cos(gamma)-0.032077*Math.sin(gamma)-0.014615*Math.cos(2*gamma)-0.040849*Math.sin(2*gamma));
    var dec=0.006918-0.399912*Math.cos(gamma)+0.070257*Math.sin(gamma)-0.006758*Math.cos(2*gamma)+0.000907*Math.sin(2*gamma)-0.002697*Math.cos(3*gamma)+0.00148*Math.sin(3*gamma);
    var solarMinutes=hour*60+eq+4*HIRONO_SOURCE.lon-9*60,angle=(solarMinutes/4-180)*rad,lat=HIRONO_SOURCE.lat*rad;
    var altitude=Math.asin(clamp(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(angle),-1,1))/rad;
    if(altitude>12)return 'day';
    if(altitude<-9)return 'night';
    return solarMinutes<720?'dawn':'dusk';
  }
  function hironoWeather(h){
    if(!h)return 'broken';
    var c=h.weather_code;
    if([71,73,75,77,85,86].indexOf(c)>=0)return 'snow';
    if(h.precipitation>0.05||(c>=51&&c<=67)||(c>=80&&c<=82)||c>=95)return 'rain';
    if(c===45||c===48||h.cloud>=78||c===3)return 'overcast';
    if(h.cloud>=25||c===2)return 'broken';
    return 'clear';
  }
  function hironoPalette(h){
    var phase=hironoPhase(h),weather=hironoWeather(h),colors=HIRONO_PALETTES[phase][weather].slice();
    var cloud=h?clamp(h.cloud/100,0,1):0.45,rain=h?clamp(Math.log(1+h.precipitation)/Math.log(5),0,1):0;
    var wind=h?clamp(h.wind/18,0,1):0.2,warmth=h?clamp((h.temperature+5)/40,0,1):0.45;
    // Small continuous deviations inside each family; preserve the designed palette.
    colors=colors.map(function(c,i){
      var warm=warmth>0.5,amount=Math.abs(warmth-0.5)*(phase==='night'?0.06:0.12);
      c=mix(c,warm?'#d2b699':'#819bad',amount);
      if(h&&(h.weather_code===45||h.weather_code===48))c=mix(c,phase==='night'?'#62717b':'#c1c7c7',0.18);
      if(h&&h.weather_code>=95)c=mix(c,'#344255',0.12+rain*0.12);
      return c;
    });
    return {phase:phase,weather:weather,colors:colors,rgb:colors.map(hexRgb),grain:0.20+cloud*0.07+rain*0.10,wind:wind};
  }
  // One quartic Bezier color curve across the entire viewport. No join at the horizon.
  function hironoAt(bg,y){
    var t=clamp(y,0,1),u=1-t,weights=[u*u*u*u,4*u*u*u*t,6*u*u*t*t,4*u*t*t*t,t*t*t*t];
    return rgbHex([0,1,2].map(function(k){return bg.rgb.reduce(function(v,c,i){return v+c[k]*weights[i];},0);}));
  }
  function localPale(bg,y){return lum(hironoAt(bg,y))>0.30;}
  var grainTile=document.createElement('canvas'), grainKey='';
  function drawHirono(ctx,s,canvas,bg){
    var w=canvas.width,h=canvas.height,g=ctx.createLinearGradient(0,0,0,h);
    for(var k=0;k<=48;k++)g.addColorStop(k/48,hironoAt(bg,k/48));
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    // Myogi changes luminance without replacing Hirono's chromatic field.
    // A broad low-contrast gradient, never a second visible solar disk.
    if(s.myogi&&s.myogi.altitude!==null){
      var sol=s.myogi,yy=sol.lightY*h,xx=sol.lightX*h,reach=Math.max(w,h)*(.78+.25*(1-sol.height)),lg=ctx.createRadialGradient(xx,yy,0,xx,yy,reach);
      var strength=.025+.105*sol.intensity;lg.addColorStop(0,'rgba(255,255,255,'+strength+')');lg.addColorStop(.42,'rgba(255,255,255,'+(strength*.46)+')');lg.addColorStop(1,'rgba(255,255,255,0)');
      ctx.fillStyle=lg;ctx.fillRect(0,0,w,h);
    }
    // A single diffuse veil, no moon disk, image, blur filter or animation.
    if(s.moon&&s.moon.veil>.0001){
      var mr=rngFor(s.seed,s.index,'lunar-veil'),mx=w*(.24+mr()*.52),my=h*(.13+mr()*.55),reach=Math.max(w,h)*1.14,mg=ctx.createRadialGradient(mx,my,0,mx,my,reach),a=s.moon.veil;
      mg.addColorStop(0,'rgba(239,244,250,'+a+')');mg.addColorStop(.46,'rgba(239,244,250,'+(a*.63)+')');mg.addColorStop(1,'rgba(239,244,250,0)');ctx.fillStyle=mg;ctx.fillRect(0,0,w,h);
    }
    // A submerged lower field, without any literal waterline.
    if(s.tide&&s.tide.submerge>.02){var tg=ctx.createLinearGradient(0,h*.40,0,h),ta=.045*s.tide.submerge;tg.addColorStop(0,'rgba(225,235,239,0)');tg.addColorStop(1,'rgba(225,235,239,'+ta+')');ctx.fillStyle=tg;ctx.fillRect(0,h*.40,w,h*.60);}
    // Pixel-scale pigment grain: deterministic tile, refreshed per state, not animated.
    var key=s.seed+'|'+s.index;
    if(key!==grainKey){
      grainTile.width=256;grainTile.height=256;
      var gc=grainTile.getContext('2d'),im=gc.createImageData(256,256),p=im.data,r=rngFor(s.seed,s.index,'hirono-grain');
      for(var i=0;i<p.length;i+=4){var v=r()<0.5?0:255;p[i]=v;p[i+1]=v;p[i+2]=v;p[i+3]=Math.round(18+r()*112);}
      gc.putImageData(im,0,0);grainKey=key;
    }
    ctx.save();ctx.globalAlpha=bg.grain;ctx.globalCompositeOperation='soft-light';ctx.fillStyle=ctx.createPattern(grainTile,'repeat');ctx.fillRect(0,0,w,h);ctx.restore();
    // Subtle horizontal pigment marks in the sea, not an illustration of waves.
    var rr=rngFor(s.seed,s.index,'hirono-sea-grain'),n=Math.min(1900,Math.round(w*h/1300));
    ctx.save();ctx.globalAlpha=0.12+bg.wind*0.08;
    for(var j=0;j<n;j++){
      var y=rr()*h,x=rr()*w,t=clamp((y/h-0.20)/0.75,0,1),weight=t*t*(3-2*t);
      if(rr()>weight)continue;
      ctx.fillStyle=rr()<0.5?'rgba(225,235,237,0.30)':'rgba(5,20,35,0.28)';
      ctx.fillRect(x,y,1+rr()*(3+bg.wind*7)*weight,0.65+rr()*0.8);
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------ Renderer */
  var feather = document.createElement('canvas'), fctx = feather.getContext('2d');
  // Estimate the paper colour from the brighter opaque pixels, not pure white.
  function estimatePaper(px) {
    var samples = [];
    for (var i=0; i<px.length; i+=4) {
      if (px[i+3] >= 230) samples.push([px[i],px[i+1],px[i+2]]);
    }
    if (!samples.length) return [255,255,255];
    samples.sort(function(a,b){return (a[0]+a[1]+a[2])-(b[0]+b[1]+b[2]);});
    var bright = samples.slice(Math.floor(samples.length*0.85), Math.max(1,Math.ceil(samples.length*0.98)));
    if (!bright.length) bright = [samples[samples.length-1]];
    return [0,1,2].map(function(k){return Math.max(32,bright.reduce(function(sum,p){return sum+p[k];},0)/bright.length);});
  }
  // A continuous ink mask retains pressure and tonal variation; no binary threshold.
  var drawingMasks = new Map(), inkCanvas = document.createElement('canvas'), inkCtx = inkCanvas.getContext('2d');
  function drawingMask(asset) {
    if (drawingMasks.has(asset.id)) {
      var hit=drawingMasks.get(asset.id); drawingMasks.delete(asset.id); drawingMasks.set(asset.id,hit); return hit;
    }
    var im=LIB.images[asset.id], c=document.createElement('canvas');
    var scale=Math.min(1,1200/Math.max(im.naturalWidth,im.naturalHeight));
    c.width=Math.max(1,Math.round(im.naturalWidth*scale)); c.height=Math.max(1,Math.round(im.naturalHeight*scale));
    var cx=c.getContext('2d',{willReadFrequently:true}); cx.drawImage(im,0,0,c.width,c.height);
    var sample=document.createElement('canvas'); sample.width=48; sample.height=48;
    var sx=sample.getContext('2d'); sx.drawImage(im,0,0,48,48);
    var paper=estimatePaper(sx.getImageData(0,0,48,48).data);
    var image=cx.getImageData(0,0,c.width,c.height), p=image.data;
    for(var i=0;i<p.length;i+=4){
      var density=Math.max(0,1-p[i]/paper[0],1-p[i+1]/paper[1],1-p[i+2]/paper[2]);
      var coverage=Math.pow(clamp((density-0.025)/0.975,0,1),0.72);
      var divisor=Math.max(coverage,0.001);
      p[i]=clamp((p[i]-paper[0]*(1-coverage))/divisor,0,255);
      p[i+1]=clamp((p[i+1]-paper[1]*(1-coverage))/divisor,0,255);
      p[i+2]=clamp((p[i+2]-paper[2]*(1-coverage))/divisor,0,255);
      p[i+3]=Math.round(p[i+3]*coverage);
    }
    cx.putImageData(image,0,0);
    drawingMasks.set(asset.id,c);
    if(drawingMasks.size>8){var oldest=drawingMasks.keys().next().value;var old=drawingMasks.get(oldest);drawingMasks.delete(oldest);old.width=old.height=1;}
    return c;
  }
  function drawLunarInk(ctx,img,w,h,bleed,U){
    if(bleed>.025){var a=ctx.globalAlpha,d=clamp(U*.0012,.65,2.2)*bleed;ctx.globalAlpha=a*.11*bleed;ctx.drawImage(img,-w/2-d,-h/2+d*.5,w,h);ctx.drawImage(img,-w/2+d,-h/2-d*.5,w,h);ctx.globalAlpha=a;}
    ctx.drawImage(img,-w/2,-h/2,w,h);
  }
  function drawDrawing(ctx,el,U) {
    var mask=drawingMask(el.asset),w=Math.max(1,(el.drawW||el.w)*U),h=Math.max(1,(el.drawH||el.h)*U);
    ctx.save();
    ctx.translate((el.x+el.w/2)*U,(el.y+el.h/2)*U);
    ctx.rotate((el.angle||0)*Math.PI/180);
    try{
      if(el.ink==='original'){drawLunarInk(ctx,mask,w,h,el.lunarBleed,U);return;}
      inkCanvas.width=Math.min(1200,Math.max(1,Math.ceil(w)));
      inkCanvas.height=Math.min(1200,Math.max(1,Math.ceil(h)));
      inkCtx.globalCompositeOperation='source-over';inkCtx.drawImage(mask,0,0,inkCanvas.width,inkCanvas.height);
      inkCtx.globalCompositeOperation='source-in';inkCtx.fillStyle=el.ink||'#FFFFFF';inkCtx.fillRect(0,0,inkCanvas.width,inkCanvas.height);
      if(el.refinedInk&&el.ink!=='#101010'){
        var p=el.refinedInk,px=p.x*inkCanvas.width,py=p.y*inkCanvas.height,rad=Math.max(1,Math.max(inkCanvas.width,inkCanvas.height)*.46),g=inkCtx.createRadialGradient(px,py,0,px,py,rad);
        g.addColorStop(0,rgba(p.color,.38));g.addColorStop(.52,rgba(p.color,.18));g.addColorStop(1,rgba(p.color,0));
        inkCtx.globalCompositeOperation='source-atop';inkCtx.fillStyle=g;inkCtx.fillRect(0,0,inkCanvas.width,inkCanvas.height);
      }
      inkCtx.globalCompositeOperation='source-over';drawLunarInk(ctx,inkCanvas,w,h,el.lunarBleed,U);
    }finally{ctx.restore();}
  }
  // Canvas inversion works in Safari without relying on CanvasRenderingContext2D.filter.
  // Bounded, lazily computed LRU: no duplicate source images or persistent storage.
  var invertedImages=new Map();
  function invertedImage(asset,img){
    if(invertedImages.has(asset.id)){
      var cached=invertedImages.get(asset.id);invertedImages.delete(asset.id);invertedImages.set(asset.id,cached);return cached;
    }
    var c=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));
    c.width=Math.max(1,Math.round((img.naturalWidth||img.width)*scale));c.height=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));
    try{
      var cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0,c.width,c.height);
      var im=cx.getImageData(0,0,c.width,c.height),p=im.data;
      for(var i=0;i<p.length;i+=4){p[i]=255-p[i];p[i+1]=255-p[i+1];p[i+2]=255-p[i+2];}
      cx.putImageData(im,0,0);
    }catch(err){return img;}
    invertedImages.set(asset.id,c);
    if(invertedImages.size>3){var key=invertedImages.keys().next().value,prev=invertedImages.get(key);invertedImages.delete(key);prev.width=prev.height=1;}
    return c;
  }
  // One bounded RGB analysis cache; one reusable mask surface. No per-frame pixel processing.
  var paintSamples=new Map(),paintMask=document.createElement('canvas');
  function smooth01(t){t=clamp(t,0,1);return t*t*(3-2*t);}
  function paintSample(asset,img){
    if(paintSamples.has(asset.id))return paintSamples.get(asset.id);
    var c=document.createElement('canvas'),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,k=Math.min(1,192/Math.max(w,h));
    c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    try{
      var cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0,c.width,c.height);
      var im=cx.getImageData(0,0,c.width,c.height),data=im.data,n=c.width*c.height,luma=new Float32Array(n);
      for(var i=0;i<n;i++){var p=i*4;luma[i]=0.299*data[p]+0.587*data[p+1]+0.114*data[p+2];}
      var sample={w:c.width,h:c.height,data:data,luma:luma};
      if(paintSamples.size>=16)paintSamples.delete(paintSamples.keys().next().value);
      paintSamples.set(asset.id,sample);return sample;
    }catch(err){return null;}
    finally{c.width=c.height=1;}
  }
  function samplePixel(sample,x,y,invert){
    var p=(Math.min(sample.h-1,Math.max(0,Math.floor(y*sample.h)))*sample.w+Math.min(sample.w-1,Math.max(0,Math.floor(x*sample.w))))*4,d=sample.data;
    return rgbHex(invert?[255-d[p],255-d[p+1],255-d[p+2]]:[d[p],d[p+1],d[p+2]]);
  }
  function paintMaskFor(el,sample){
    var w=sample.w,h=sample.h,ctx=paintMask.getContext('2d'),state=el.paintState,amount=el.dissolve||0;
    paintMask.width=w;paintMask.height=h;
    var im=ctx.createImageData(w,h),p=im.data,d=sample.data,l=sample.luma,chosen=hexRgb(el.asset.palette[el.chromaIndex||0]||el.asset.palette[0]),base=hexRgb(el.asset.palette[0]),r=rngFor(el.materialSeed,0,'mask'),phase=r()*6.28,phase2=r()*6.28;
    var total=0;
    function at(x,y){return l[clamp(y,0,h-1)*w+clamp(x,0,w-1)];}
    for(var y=0;y<h;y++)for(var x=0;x<w;x++){
      var i=y*w+x,q=i*4,u=(x+0.5)/w,v=(y+0.5)/h,edge=Math.min(u,v,1-u,1-v),alpha=1;
      if(state==='structural'){
        // Local and wider contrast, plus deviation from dominant pigment, retain form interiors as well as edges.
        var near=(Math.abs(at(x+2,y)-at(x-2,y))+Math.abs(at(x,y+2)-at(x,y-2)))*0.5;
        var broad=Math.abs(l[i]-(at(x+8,y)+at(x-8,y)+at(x,y+8)+at(x,y-8))*0.25);
        var dist=Math.hypot(d[q]-base[0],d[q+1]-base[1],d[q+2]-base[2]);
        alpha=smooth01((Math.max(near*1.6,broad*1.7,dist*0.38)-12)/38);
        alpha*=smooth01(edge/0.10);
      }else if(state==='chroma-extract'){
        var distance=Math.hypot(d[q]-chosen[0],d[q+1]-chosen[1],d[q+2]-chosen[2]);
        alpha=1-smooth01((distance-el.chromaWidth*0.35)/(el.chromaWidth*0.85));alpha*=smooth01(edge/0.11);
      }else if(state==='dissolving'){
        var noise=0.55*Math.sin(u*15+v*9+phase)+0.30*Math.sin(u*33-v*24+phase2)+0.15*(r()*2-1);
        alpha=smooth01((edge-amount*0.24+noise*0.12)/(0.07+amount*0.09));
        alpha*=1-amount*0.28;
      }
      alpha*=d[q+3]/255;
      p[q]=255;p[q+1]=255;p[q+2]=255;p[q+3]=Math.round(alpha*255);total+=alpha;
    }
    if(total<w*h*0.008)return null;
    ctx.putImageData(im,0,0);return paintMask;
  }
  function softPaintField(ctx,t,U){
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=t.alpha;
    ctx.translate(t.x*U,t.y*U);ctx.scale(Math.max(1,t.rx*U),Math.max(1,t.ry*U));
    var g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,rgba(t.color,0.93));g.addColorStop(0.44,rgba(t.color2||t.color,0.50));g.addColorStop(1,rgba(t.color,0));
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function drawPaintMemory(ctx,s,U){
    (s.paintTraces||[]).forEach(function(t){
      if(t.kind==='stain'){softPaintField(ctx,t,U);return;}
      ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=t.alpha*0.65;
      ctx.translate(t.x*U,t.y*U);ctx.rotate(t.angle);ctx.strokeStyle=t.color;ctx.lineWidth=Math.max(0.5,U*0.002);
      ctx.beginPath();
      if(t.kind==='edge'){ctx.ellipse(0,0,Math.max(1,t.rx*U),Math.max(1,t.ry*U),0,0.3,Math.PI*1.65);}
      else {ctx.moveTo(-t.rx*U,0);ctx.quadraticCurveTo(0,-t.ry*U*0.35,t.rx*U,0);}
      ctx.stroke();ctx.restore();
    });
    (s.paintHybrids||[]).forEach(function(t){softPaintField(ctx,t,U);});
  }
  function drawPaintParticles(ctx,el,U){
    var img=LIB.images[el.asset.id];if(!img)return;
    var sample=paintSample(el.asset,img),r=rngFor(el.materialSeed,0,'pigment-particles'),weather=environmentForces(ENV),amount=el.particleAmount||0.8;
    var n=Math.round(450+750*amount),spread=0.18+amount*0.65,unit=Math.max(0.65,U/1100);
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=el.opacity*(0.28+0.22*amount);
    for(var i=0;i<n;i++){
      var u=r(),v=r(),x=el.x+u*el.w+(r()+r()-1)*el.w*spread+weather.wx*spread*0.17,
          y=el.y+v*el.h+(r()+r()-1)*el.h*spread+weather.wy*spread*0.17;
      ctx.fillStyle=sample?samplePixel(sample,u,v,el.inverted):paintColor(el,i);
      var size=unit*range(r,0.7,2.5);ctx.fillRect(x*U,y*U,size,size);
    }
    ctx.restore();
  }
  function drawFragment(ctx, el, U) {
    if(el.asset.asset_type==='drawing'){drawDrawing(ctx,el,U);return;}
    var original=LIB.images[el.asset.id];if(!original)return;
    var img=el.inverted?invertedImage(el.asset,original):original;
    var x=el.x*U,y=el.y*U,w=Math.max(1,el.w*U),h=Math.max(1,el.h*U),state=el.paintState||'normal';
    if(state==='trace'){
      softPaintField(ctx,{x:el.x+el.w/2,y:el.y+el.h/2,rx:el.w*0.60,ry:el.h*0.60,color:paintColor(el,0),color2:paintColor(el,1),alpha:el.opacity*(el.traceOpacity||0.20)},U);return;
    }
    if(state==='particle-return')return; // pigment is already deposited into the background
    var crop=state==='extreme-crop'&&el.crop;
    function imageAt(target,dw,dh){
      if(crop){
        var iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
        target.drawImage(img,crop.x*iw,crop.y*ih,crop.w*iw,crop.h*ih,0,0,dw,dh);
      }else target.drawImage(img,0,0,dw,dh);
    }
    var masked=state==='structural'||state==='chroma-extract'||state==='dissolving';
    var mask=masked?paintSample(el.asset,original):null;
    mask=mask?paintMaskFor(el,mask):null;
    var amount=Math.min(.22,Math.max(el.feather||0,state==='normal'?0:state==='extreme-crop'?0.10:masked?0.11:0)+(el.lunarFeather||0)+(el.tideFeather||0));amount=Math.max(0,amount);
    if(!mask&&!amount&&!crop&&!el.edgeProfile){ctx.drawImage(img,x,y,w,h);return;}
    var k=Math.min(1,1024/Math.max(w,h)),dw=Math.max(1,Math.ceil(w*k)),dh=Math.max(1,Math.ceil(h*k));
    feather.width=dw;feather.height=dh;fctx.globalCompositeOperation='source-over';fctx.globalAlpha=1;
    imageAt(fctx,dw,dh);
    fctx.globalCompositeOperation='destination-in';
    if(mask)fctx.drawImage(mask,0,0,dw,dh);
    if(amount||el.edgeProfile){
      var short=Math.min(dw,dh),edge=el.edgeProfile,extra=(el.lunarFeather||0)+(el.tideFeather||0);
      var sides=edge?edge.map(function(v){return clamp(v+extra+(masked?.025:0),0,.27)*short;}):[amount*short,amount*short,amount*short,amount*short];
      function fade(horizontal,left,right){
        var span=horizontal?dw:dh;if(left+right<.01)return;
        var g=fctx.createLinearGradient(0,0,horizontal?dw:0,horizontal?0:dh);
        g.addColorStop(0,left>.01?'rgba(0,0,0,0)':'#000');if(left>.01)g.addColorStop(Math.min(.45,left/span),'#000');
        if(right>.01)g.addColorStop(1-Math.min(.45,right/span),'#000');g.addColorStop(1,right>.01?'rgba(0,0,0,0)':'#000');
        fctx.fillStyle=g;fctx.fillRect(0,0,dw,dh);
      }
      fade(true,sides[3],sides[1]);fade(false,sides[0],sides[2]);
    }
    fctx.globalCompositeOperation='source-over';
    ctx.drawImage(feather,x,y,w,h);
  }
  /* Jade optical phases — bounded, deterministic, drawn once per state. */
  var JADE_MODES=['soft-blur','grain-cloud','dot-ring','broken-arc','multi-ring','diffuse-core','pixel-halo','radial-noise'];
  function jadeLayers(seed,index,env,reduced,previous){
    var r=rngFor(seed,index,'jade-optical-phases'),f=environmentForces(env),wind=Math.hypot(f.wx,f.wy),rain=f.rain;
    var h=env.hirono,night=h&&hironoPhase(h)==='night',cloud=h?clamp(h.cloud/100,0,1):0;
    var weights={'soft-blur':22+cloud*7,'grain-cloud':15+rain*15,'dot-ring':12,'broken-arc':11+wind*13,'multi-ring':9+(night?9:0),'diffuse-core':11+(night?12:0)+cloud*5,'pixel-halo':7,'radial-noise':12+wind*10};
    var available=reduced?['soft-blur','diffuse-core']:JADE_MODES.slice(),count=reduced?(r()<0.18?2:1):(r()<0.10?3:r()<0.54?2:1),out=[];
    var oldPrimary=previous&&previous[0]&&previous[0].mode;
    for(var i=0;i<count&&available.length;i++){
      var m=weighted(r,available,function(k){return weights[k]*(i===0&&k===oldPrimary?0.22:1);});
      available.splice(available.indexOf(m),1);
      out.push({mode:m,scale:i===0?range(r,0.85,1.22):range(r,0.75,1.28),alpha:range(r,i===0?0.64:0.30,i===0?0.98:0.57),offset:range(r,0,Math.PI*2),seed:Math.floor(r()*4294967296)});
    }
    // Every point-based phase shares one strict per-state budget, not a
    // separate 900-particle allowance for each layer.
    var pointModes={'grain-cloud':620,'dot-ring':85,'pixel-halo':520,'radial-noise':128};
    var desired=out.reduce(function(n,l){return n+(pointModes[l.mode]||0);},0),factor=Math.min(1,840/Math.max(1,desired));
    out.forEach(function(l){l.budget=Math.floor((pointModes[l.mode]||0)*factor);});
    return out;
  }
  function jadeGradient(ctx,x,y,r,color,stops){
    var g=ctx.createRadialGradient(x,y,0,x,y,Math.max(.1,r));
    stops.forEach(function(p){g.addColorStop(p[0],rgba(color,p[1]));});
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  function drawJadeLayer(ctx,layer,x,y,rr,color,U){
    var r=mulberry32(layer.seed),R=Math.max(1,rr*layer.scale),m=layer.mode,phi=layer.offset,unit=Math.max(.55,U/1100),i,a,d,px,py,sz;
    ctx.save();ctx.globalAlpha=layer.alpha;ctx.lineCap='round';ctx.lineJoin='round';
    if(m==='soft-blur'){
      // The apparent edge emerges through a wide radial gradient, never a
      // filter or shadow blur. Vary the peak and thickness of the halo.
      var peak=range(r,.48,.67),width=range(r,.12,.22);
      jadeGradient(ctx,x,y,R*1.38,color,[[0,.07],[Math.max(.05,peak-width),.12],[peak,.86],[Math.min(.95,peak+width),.16],[1,0]]);
    }else if(m==='diffuse-core'){
      jadeGradient(ctx,x,y,R*1.62,color,[[0,.77],[.18,.59],[.42,.30],[.72,.075],[1,0]]);
    }else if(m==='grain-cloud'){
      var n=layer.budget,band=range(r,.12,.28),phase=phi;
      for(i=0;i<n;i++){
        a=r()*Math.PI*2;d=R*(.69+(r()+r()-1)*band+.07*Math.sin(a*3+phase));
        px=x+Math.cos(a)*d;py=y+Math.sin(a)*d;
        sz=Math.min(R*.10,unit*range(r,.65,3.4));
        ctx.fillStyle=rgba(color,range(r,.20,.92));ctx.fillRect(px-sz/2,py-sz/2,sz,sz);
      }
    }else if(m==='dot-ring'){
      var n=Math.min(layer.budget,Math.floor(range(r,22,70))),gap=range(r,0,.22);
      for(i=0;i<n;i++){
        if(r()<gap)continue;
        a=phi+i/n*Math.PI*2+range(r,-.028,.028);d=R*range(r,.66,.78);
        sz=Math.max(.45,Math.min(R*.10,unit*range(r,1.4,5.4)));
        ctx.fillStyle=rgba(color,range(r,.36,.94));ctx.beginPath();ctx.arc(x+Math.cos(a)*d,y+Math.sin(a)*d,sz,0,Math.PI*2);ctx.fill();
      }
    }else if(m==='broken-arc'){
      var segments=2+Math.floor(r()*4);
      for(i=0;i<segments;i++){
        a=phi+i/segments*Math.PI*2+range(r,-.26,.26);d=R*range(r,.58,.84);
        ctx.lineWidth=Math.max(unit*.75,R*range(r,.026,.09));ctx.strokeStyle=rgba(color,range(r,.32,.82));
        ctx.beginPath();ctx.arc(x,y,d,a,a+range(r,.24,1.25));ctx.stroke();
      }
    }else if(m==='multi-ring'){
      var rings=2+Math.floor(r()*3),shift=range(r,-.035,.035);
      for(i=0;i<rings;i++){
        d=R*(.38+i*.15+range(r,-.03,.03));ctx.lineWidth=Math.max(unit*.65,R*range(r,.014,.037));
        ctx.strokeStyle=rgba(color,range(r,.22,.69));ctx.beginPath();ctx.arc(x+R*shift*i,y-R*shift*i,d,0,Math.PI*2);ctx.stroke();
      }
    }else if(m==='pixel-halo'){
      // Sampling a fixed grid keeps cost independent of display resolution.
      // The number of plotted cells is capped by the shared particle budget.
      var grid=30,step=2*R/grid,cells=[],low=range(r,.43,.59),high=range(r,.79,.96);
      for(var iy=0;iy<grid;iy++)for(var ix=0;ix<grid;ix++){
        var xx=(ix+.5)/grid*2-1,yy=(iy+.5)/grid*2-1,dist=Math.hypot(xx,yy),angle=Math.atan2(yy,xx);
        if(dist>low&&dist<high+.055*Math.sin(angle*4+phi)&&r()<.59)cells.push([ix,iy]);
      }
      // Seeded shuffle prevents the budget truncation from favouring one side.
      for(i=cells.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),tmp=cells[i];cells[i]=cells[j];cells[j]=tmp;}
      for(i=0;i<Math.min(cells.length,layer.budget);i++){
        var cell=cells[i],w=step*range(r,.60,.98);ctx.fillStyle=rgba(color,range(r,.21,.79));ctx.fillRect(x-R+cell[0]*step,y-R+cell[1]*step,w,w);
      }
    }else if(m==='radial-noise'){
      var points=Math.max(12,layer.budget),freq=3+Math.floor(r()*5),amp=range(r,.035,.12),phase2=r()*Math.PI*2;
      ctx.beginPath();
      for(i=0;i<points;i++){
        a=i/points*Math.PI*2;d=R*(.72+amp*Math.sin(a*freq+phi)+amp*.45*Math.sin(a*11+phase2)+range(r,-.018,.018));
        px=x+Math.cos(a)*d;py=y+Math.sin(a)*d;
        if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      ctx.closePath();ctx.lineWidth=Math.max(unit*.7,R*range(r,.015,.043));ctx.strokeStyle=rgba(color,.72);ctx.stroke();
    }
    ctx.restore();
  }
  function drawSun(ctx,s,U,bg){
    var sun=s.sun;if(!sun)return;
    var x=sun.x*U,y=sun.y*U,rr=sun.r*U,layers=sun.layers||jadeLayers(s.seed,s.index,ENV,REDUCED,null);
    var pale=bg?localPale(bg,sun.y):s.groundLight;
    // Preserve jade pigment against both pale and dark weather fields.
    ctx.save();ctx.globalCompositeOperation=pale?'multiply':'source-over';
    layers.forEach(function(l){drawJadeLayer(ctx,l,x,y,rr,sun.color,U);});
    ctx.restore();
  }
  function drawLines(ctx, s, U, bg) {
    s.lines.forEach(function (ln) {
      var color=ln.color;
      if(bg&&ln.drawingInk){var y=ln.pts[0][1];color=ln.drawingInk==='#101010'?'#101010':(localPale(bg,y)?'#20211F':mix('#FFFFFF',s.light.color,0.12));}
      ctx.strokeStyle = rgba(color, ln.alpha); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (var i = 1; i < ln.pts.length; i++) { // tapering stroke
        var k = i / ln.pts.length;
        ctx.lineWidth = Math.max(0.6, ln.width * U * (1 - k * 0.8));
        ctx.beginPath(); ctx.moveTo(ln.pts[i - 1][0] * U, ln.pts[i - 1][1] * U); ctx.lineTo(ln.pts[i][0] * U, ln.pts[i][1] * U); ctx.stroke();
      }
    });
  }
  // Editorial readings for selected difficult/ambiguous words in Roy Taro's
  // Japanese corpus. Longest match first; do not guess unknown kanji readings.
  var POEM_RUBY={
    '廃墟':'はいきょ','草木':'そうぼく','火焔':'かえん','火焔樹':'かえんじゅ','繭':'まゆ','流星':'りゅうせい',
    '蒼穹':'そうきゅう','翡翠':'ひすい','残響':'ざんきょう','無慈悲':'むじひ','遊星':'ゆうせい','彼方':'かなた','陽光':'ようこう','山影':'やまかげ','星影':'ほしかげ','胎動':'たいどう','啓示':'けいじ','木立':'こだち','樹上':'じゅじょう','洞窟':'どうくつ','無辺':'むへん','精霊':'せいれい','慟哭':'どうこく','稜線':'りょうせん','残照':'ざんしょう','岩肌':'いわはだ','白雪':'はくせつ','真昼':'まひる','波柱':'なみばしら','天蓋':'てんがい','稲妻':'いなずま','深淵':'しんえん','野火':'のび','光芒':'こうぼう','山陵':'さんりょう','湖畔':'こはん','舟首':'ふなしゅ','倒木':'とうぼく','鈍色':'にびいろ','真珠':'しんじゅ','絨毯':'じゅうたん','地衣':'ちい','白鷺':'しらさぎ','皓皓':'こうこう','光暈':'こううん','朱色':'しゅいろ','蝋燭':'ろうそく','小径':'こみち','繁茂':'はんも','暮色':'ぼしょく','波涛':'はとう','螺旋':'らせん','岩棚':'いわだな','外縁':'がいえん','円環':'えんかん','胎内':'たいない','網膜':'もうまく','明滅':'めいめつ','一隻':'いっせき','轟音':'ごうおん','虹彩':'こうさい','燎原':'りょうげん','金木犀':'きんもくせい','木犀':'もくせい','緋色':'ひいろ','僧侶':'そうりょ','水脈':'すいみゃく','巫女':'みこ','淵':'ふち','渦':'うず','雫':'しずく','霞':'かすみ','靄':'もや','暁':'あかつき','黄昏':'たそがれ','薄明':'はくめい','黎明':'れいめい','静謐':'せいひつ','漆黒':'しっこく','群青':'ぐんじょう','紺碧':'こんぺき','琥珀':'こはく','瑠璃':'るり','礫':'れき','珊瑚':'さんご','苔':'こけ','羊歯':'しだ','棘':'とげ','樹皮':'じゅひ','樹冠':'じゅかん','樹海':'じゅかい','潮汐':'ちょうせき','水面':'すいめん','水底':'みなそこ','海原':'うなばら','波紋':'はもん','堆積':'たいせき','浸食':'しんしょく','侵食':'しんしょく','渓流':'けいりゅう','地層':'ちそう','砂礫':'されき','火口':'かこう','熔岩':'ようがん','溶岩':'ようがん','燐光':'りんこう','燭光':'しょっこう','陽炎':'かげろう','蜃気楼':'しんきろう','彗星':'すいせい','惑星':'わくせい','星雲':'せいうん','天球':'てんきゅう','虚空':'こくう','輪廻':'りんね','刹那':'せつな','寂寥':'せきりょう','憧憬':'しょうけい','憂鬱':'ゆううつ','彷徨':'ほうこう','邂逅':'かいこう','余韻':'よいん','残滓':'ざんし','痕跡':'こんせき','空隙':'くうげき','欠片':'かけら','断崖':'だんがい','峡谷':'きょうこく','樹氷':'じゅひょう','霧氷':'むひょう','雪解':'ゆきどけ','雪原':'せつげん','白夜':'びゃくや','極光':'きょっこう','露草':'つゆくさ','睡蓮':'すいれん','紫陽花':'あじさい','椿':'つばき','楓':'かえで','欅':'けやき','梢':'こずえ','鴉':'からす','鷺':'さぎ','鷗':'かもめ','鴎':'かもめ','鷲':'わし','鷹':'たか','蝶':'ちょう','蛹':'さなぎ','蛍':'ほたる','蝉':'せみ','蜻蛉':'とんぼ','翅':'はね','翼':'つばさ','鱗':'うろこ','鱗片':'りんぺん','貝殻':'かいがら','骸骨':'がいこつ','亡骸':'なきがら','産声':'うぶごえ','祈祷':'きとう','祭祀':'さいし','曼荼羅':'まんだら','菩薩':'ぼさつ','仄暗':'ほのぐら','仄か':'ほのか','儚':'はかな','煌め':'きらめ','囁':'ささや','呟':'つぶや','佇':'たたず','滲':'にじ','掠':'かす','漂':'ただよ','微睡':'まどろ','疼':'うず','轟':'とどろ','紡':'つむ','穿':'うが','零れ':'こぼれ','翳り':'かげり','翳':'かげ','歪':'ゆが','澱':'おり','凪':'なぎ','鬱蒼':'うっそう','鬱積':'うっせき'
  };
  // Only annotate complete editorial entries; the reading of ambiguous
  // isolated kanji is deliberately left to the artist.
  ['仄暗','仄か','儚','煌め','囁','呟','佇','滲','掠','漂','微睡','疼','轟','紡','穿','零れ','翳','歪','澱','礫','舟首','精霊','白雪','水面','水底','水脈','野火','雪解','憧憬','蜻蛉','翅','翼'].forEach(function(w){delete POEM_RUBY[w];});
  var RUBY_KEYS=Object.keys(POEM_RUBY).sort(function(a,b){return b.length-a.length;});
  function rubySpans(line){
    var spans=[],i=0;
    while(i<line.length){
      var word=RUBY_KEYS.find(function(w){return line.slice(i,i+w.length)===w;});
      if(word){spans.push({start:i,end:i+word.length,reading:POEM_RUBY[word]});i+=word.length;}
      else i++;
    }
    return spans;
  }
  var poemGeometryCache=new WeakMap();
  function poemGeometry(ctx,s){
    var U=ctx.canvas.height,W=ctx.canvas.width,cache=poemGeometryCache.get(s);
    if(cache&&cache.U===U&&cache.W===W)return cache;
    var p=s.poem,box=s.poemBox,scale=EXPORT_MODE?U/1080:1,
      fs=Math.round(clamp(s.poemSize*U,10*scale,28*scale)),offsets=p.spacing?p.spacing.offsets:null;
    var lh=fs*s.poemLineH,rfs=Math.max(6*scale,fs*.47),fontFamily='px "Inter","Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif';
    var font='300 '+fs+fontFamily,rfont='400 '+rfs+fontFamily,tracking=!p.vertical&&s.refinement?(fs*s.refinement.poemTracking).toFixed(2)+'px':'0px';
    var pad=Math.max(2,fs*.25),lines=[];
    ctx.save();ctx.font=font;if('letterSpacing' in ctx)ctx.letterSpacing=tracking;
    p.lines.forEach(function(line,i){
      var off=offsets?offsets[i]:i,spans=p.ja?rubySpans(line):[],x,y,rect,rubies=[],sx=1;
      if(p.vertical){
        x=box.x*U+box.w*U-lh-off*lh;y=box.y*U;
        spans.forEach(function(r){rubies.push({reading:r.reading,x:x+fs*1.10,y:y+r.start*fs*1.05,length:(r.end-r.start)*fs*1.05});});
        rect={x:x-pad,y:y-pad,w:fs*(spans.length?1.65:1.58)+pad*2,h:Math.max(fs,line.length*fs*1.05)+pad*2};
      }else{
        x=box.x*U;y=box.y*U+off*lh;
        var natural=Math.max(1,ctx.measureText(line).width),limit=Math.max(10,W-x-W*.03);
        sx=Math.min(1,limit/natural);
        spans.forEach(function(r){
          var left=ctx.measureText(line.slice(0,r.start)).width,right=ctx.measureText(line.slice(0,r.end)).width;
          rubies.push({reading:r.reading,x:(left+right)/2,length:Math.max(1,right-left)});
        });
        var top=spans.length?rfs+fs*.17:0;
        rect={x:x-pad,y:y-top-pad,w:natural*sx+pad*2,h:fs*1.25+top+pad*2};
      }
      lines.push({text:line,x:x,y:y,rect:rect,rubies:rubies,sx:sx});
    });
    ctx.restore();
    cache={U:U,W:W,fs:fs,rfs:rfs,font:font,rfont:rfont,tracking:tracking,lines:lines};
    poemGeometryCache.set(s,cache);return cache;
  }
  function drawPoem(ctx,s,U,bg,lineOpacity){
    var p=s.poem,box=s.poemBox,g=poemGeometry(ctx,s),fs=g.fs;
    var pale=bg?localPale(bg,box.y+box.h/2):s.groundLight;
    var alpha=s.refinement?s.refinement.poemAlpha:.9,ink=pale?rgba('#20211F',alpha):rgba('#E8EEE8',alpha);
    ctx.save();ctx.font=g.font;ctx.fillStyle=ink;ctx.textBaseline='top';ctx.textAlign='left';
    ctx.shadowColor=pale?'rgba(236,232,220,0.42)':'rgba(16,23,19,0.42)';ctx.shadowBlur=fs*.23;
    if('letterSpacing' in ctx)ctx.letterSpacing=g.tracking;
    g.lines.forEach(function(l,i){
      ctx.globalAlpha=lineOpacity?lineOpacity(i):1;if(ctx.globalAlpha<=0)return;
      if(p.vertical){
        Array.from(l.text).forEach(function(ch,j){
          var dx=/[、。，．]/.test(ch)?fs*.55:0,dy=/[、。，．]/.test(ch)?-fs*.55:0;
          if(/[ー―…〜（）「」『』]/.test(ch)){
            ctx.save();ctx.translate(l.x+fs/2,l.y+j*fs*1.05+fs/2);ctx.rotate(Math.PI/2);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(ch,0,0);ctx.restore();
          }else ctx.fillText(ch,l.x+dx,l.y+j*fs*1.05+dy);
        });
        ctx.save();ctx.font=g.rfont;ctx.shadowBlur=fs*.10;if('letterSpacing' in ctx)ctx.letterSpacing='0px';
        l.rubies.forEach(function(r){
          var chars=Array.from(r.reading),step=Math.min(g.rfs*1.02,r.length/chars.length),top=r.y+(r.length-step*chars.length)/2;
          ctx.save();ctx.font='400 '+Math.min(g.rfs,step*.98)+'px "Noto Sans JP","Hiragino Sans",sans-serif';
          chars.forEach(function(ch,j){ctx.fillText(ch,r.x,top+j*step);});ctx.restore();
        });ctx.restore();
      }else{
        ctx.save();ctx.translate(l.x,l.y);ctx.scale(l.sx,1);ctx.fillText(l.text,0,0);
        ctx.font=g.rfont;ctx.textAlign='center';ctx.shadowBlur=fs*.10;if('letterSpacing' in ctx)ctx.letterSpacing='0px';
        l.rubies.forEach(function(r){ctx.fillText(r.reading,r.x,-g.rfs-fs*.12,r.length);});
        ctx.restore();
      }
    });
    ctx.restore();
  }
  // If the composition cannot fit both poems, only intersecting old lines
  // leave early; new intersecting lines wait until that space is clear.
  function clearPoemCollisions(oldLines,newLines,alpha,k){
    var oldHits=oldLines.map(function(a){return newLines.some(function(b){return overlapArea(a.rect,b.rect)>0;});});
    var newHits=newLines.map(function(b){return oldLines.some(function(a){return overlapArea(a.rect,b.rect)>0;});});
    var split=.22;
    return {old:alpha.old.map(function(v,i){return oldHits[i]?v*Math.max(0,1-k/split):v;}),
      incoming:alpha.incoming.map(function(v,i){if(!newHits[i])return v;var t=clamp((k-split)/.20,0,1);return v*t*t*(3-2*t);})};
  }
  // Poetry has its own temporal layer: the preceding text sheds lines at
  // different rates, while the new poem becomes legible much sooner.
  function hasPoem(s){return !!(s&&!s.rare&&s.poem&&s.poem.lines.length&&(!s.scene||s.scene.showPoem));}
  function poemOverlap(previous,current){
    if(REDUCED||!hasPoem(previous)||!hasPoem(current))return 0;
    return Math.round(range(mulberry32(hash32(String(current.seed)+'|poem-echo|'+current.index)),3000,5000));
  }
  function poemEchoAlphas(previous,current,elapsed,duration){
    var r=mulberry32(hash32(String(current.seed)+'|poem-lines|'+current.index)),n=previous.poem.lines.length;
    var survivor=Math.floor(r()*n),k=clamp(elapsed/duration,0,1),old=[];
    for(var i=0;i<n;i++){
      var end=i===survivor?1:range(r,.42,.75);
      old.push(Math.pow(Math.max(0,1-k/end),i===survivor?.85:1.45));
    }
    var incoming=current.poem.lines.map(function(line,i){
      var delay=range(r,0,.13),u=clamp((k-delay)/.36,0,1);
      return u*u*(3-2*u);
    });
    return {old:old,incoming:incoming};
  }
  function paintPoetry(ctx,previous,current,elapsed,overlap,kind,k,environment){
    var bg=hironoPalette((environment||ENV).hirono),U=ctx.canvas.height;
    if(overlap>0&&elapsed<overlap){
      var alpha=poemEchoAlphas(previous,current,elapsed,overlap);
      alpha=clearPoemCollisions(poemGeometry(ctx,previous).lines,poemGeometry(ctx,current).lines,alpha,clamp(elapsed/overlap,0,1));
      drawPoem(ctx,previous,U,bg,function(i){return alpha.old[i];});
      drawPoem(ctx,current,U,bg,function(i){return alpha.incoming[i];});
    }else if(overlap>0||kind==='cut'||k>=1){
      if(hasPoem(current))drawPoem(ctx,current,U,bg);
    }else{
      var e=k*k*(3-2*k),out=kind==='dissolve'?1-e:Math.max(0,1-k*2),inc=kind==='dissolve'?e:Math.max(0,(k-.5)*2);
      if(hasPoem(previous)&&out>0)drawPoem(ctx,previous,U,bg,function(){return out;});
      if(hasPoem(current)&&inc>0)drawPoem(ctx,current,U,bg,function(){return inc;});
    }
  }
  function drawScenePiece(ctx,el,U){
    if(!el.pieceShape){drawFragment(ctx,el,U);return;}
    var x=el.x*U,y=el.y*U,w=el.w*U,h=el.h*U;
    ctx.save();ctx.beginPath();ctx.moveTo(x+w*.08,y+h*.36);ctx.quadraticCurveTo(x+w*.26,y-h*.04,x+w*.72,y+h*.08);ctx.quadraticCurveTo(x+w*1.04,y+h*.26,x+w*.91,y+h*.69);ctx.quadraticCurveTo(x+w*.72,y+h*1.02,x+w*.28,y+h*.94);ctx.quadraticCurveTo(x-w*.04,y+h*.78,x+w*.08,y+h*.36);ctx.closePath();ctx.clip();drawFragment(ctx,el,U);ctx.restore();
  }
  function drawChromaticMandala(ctx,s,canvas,bg){
    var m=s.rare,w=canvas.width,h=canvas.height,short=Math.min(w,h),R=short*m.scale,cx=w/2,cy=h/2,r=mulberry32(m.seed),tau=2*Math.PI;
    ctx.save();ctx.translate(cx,cy);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    // Rings share a rotational rhythm, but their pigments have soft, irregular
    // boundaries. No outline, tiled ornament, external image or particle cloud.
    for(var k=m.rings-1;k>=0;k--){
      var radius=R*(.18+.82*(k+1)/m.rings),width=R*range(r,.085,.155),sectors=m.sectors;
      var phase=m.phase+(k%2)*Math.PI/sectors+range(r,-.06,.06),base=pick(r,m.colors),alpha=range(r,.30,.62);
      for(var j=0;j<sectors;j++){
        var angle=phase+j*tau/sectors,rr=radius*range(r,.965,1.035),x=Math.cos(angle)*rr,y=Math.sin(angle)*rr,radial=width*range(r,.84,1.13),tangent=rr*Math.PI/sectors*range(r,.79,1.13);
        var color=j%2===0?base:mix(base,m.colors[(k+j)%m.colors.length],.28);
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(radial,tangent);
        var g=ctx.createRadialGradient(0,0,0,0,0,1);
        g.addColorStop(0,rgba(color,alpha));g.addColorStop(.54,rgba(color,alpha*.92));g.addColorStop(.84,rgba(color,alpha*.32));g.addColorStop(1,rgba(color,0));
        ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
      }
    }
    var core=mix(m.colors[0],hironoAt(bg,.5),.57),cg=ctx.createRadialGradient(0,0,0,0,0,R*.24);
    cg.addColorStop(0,rgba(core,.76));cg.addColorStop(.60,rgba(core,.42));cg.addColorStop(1,rgba(core,0));ctx.fillStyle=cg;ctx.fillRect(-R*.24,-R*.24,R*.48,R*.48);
    if(m.word){var central=mix(hironoAt(bg,.5),core,.76),ink=lum(central)>.32?'#121918':'#F0F2E9';
      ctx.fillStyle=rgba(ink,.19);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='300 '+Math.max(10,Math.min(26,Math.round(short*.034)))+'px "Inter","Noto Sans JP","Hiragino Sans",sans-serif';ctx.fillText(m.word,0,0,R*.36);}
    ctx.restore();
  }
  function render(s, canvas, backgroundBuffer, omitPoem) {
    var ctx=canvas.getContext('2d'),U=canvas.height,bg=hironoPalette(ENV.hirono);
    ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    if(s.rare){if(backgroundBuffer){var rb=backgroundBuffer.getContext('2d');rb.globalAlpha=1;rb.globalCompositeOperation='source-over';drawHirono(rb,s,backgroundBuffer,bg);ctx.drawImage(backgroundBuffer,0,0);}else drawHirono(ctx,s,canvas,bg);drawChromaticMandala(ctx,s,canvas,bg);return;}
    if(backgroundBuffer){
      var bc=backgroundBuffer.getContext('2d');bc.globalAlpha=1;bc.globalCompositeOperation='source-over';
      drawHirono(bc,s,backgroundBuffer,bg);drawPaintMemory(bc,s,U);
      if(s.transferField)softPaintField(bc,s.transferField,U);if(s.linePlane)softPaintField(bc,s.linePlane,U);
      s.elements.filter(function(e){return e.paintState==='particle-return';}).forEach(function(e){drawPaintParticles(bc,e,U);});
      ctx.drawImage(backgroundBuffer,0,0);
    }else {
      drawHirono(ctx,s,canvas,bg);drawPaintMemory(ctx,s,U);
      if(s.transferField)softPaintField(ctx,s.transferField,U);if(s.linePlane)softPaintField(ctx,s.linePlane,U);
      s.elements.filter(function(e){return e.paintState==='particle-return';}).forEach(function(e){drawPaintParticles(ctx,e,U);});
    }
    if(s.sun&&s.sun.behind)drawSun(ctx,s,U,bg);
    (s.displayElements||s.elements).forEach(function(el){
      var pale=localPale(bg,el.y+el.h/2),item=el;
      if(el.asset.asset_type==='drawing'&&el.transferInk){item=Object.assign({},el,{ink:mix(el.transferInk,pale?'#20211F':'#FFFFFF',.19)});}
      else if(el.asset.asset_type==='drawing'&&el.ink!=='original'&&el.ink!=='#101010'){
        item=Object.assign({},el,{ink:pale?'#20211F':mix('#FFFFFF',s.light.color,0.12)});
      }
      // Local pigment contact is applied inside the drawing mask, not as an overall tint.
      ctx.globalAlpha=el.opacity;
      ctx.globalCompositeOperation=el.asset.asset_type==='drawing'||el.inverted||el.paintState==='chroma-extract'||el.paintState==='trace'?'source-over':(pale?'multiply':'source-over');
      drawScenePiece(ctx,item,U);
    });
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    drawLines(ctx,s,U,bg);
    if(s.sun&&!s.sun.behind)drawSun(ctx,s,U,bg);
    // Light remains in material selection, ink and the Jade Sun; it no longer recolors Hirono.
    if(!omitPoem&&hasPoem(s))drawPoem(ctx,s,U,bg);
  }

  /* ------------------------------------------------------------ Transition + loop */
  var stage, canvas, ctx, bufA, bufB, statusEl, info, infoBtn, pauseBtn, fullBtn, law, lawBtn, lawClose;
  var seed, index = 0, states = [], fieldW = 1.6, paused = false, hiddenPause = false, holdTimer = null, holdLeft = 0, holdStart = 0, anim = null, presentedState = null, activeTransition = null;
  function sizeCanvas() {
    var dprMax = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory && navigator.deviceMemory <= 4) ? 1.25 : 2;
    var dpr = Math.min(window.devicePixelRatio || 1, dprMax);
    var w = stage.clientWidth, h = stage.clientHeight;
    var scale = Math.min(dpr, Math.sqrt(4200000 / Math.max(1, w * h))); // cap total pixels for long-running displays
    [canvas, bufA, bufB].forEach(function (c) { c.width = Math.round(w * scale); c.height = Math.round(h * scale); });
    fieldW = w / Math.max(1, h);
  }
  function stateAt(i) {
    // Only the most recent states are retained; a compact scene archive lives
    // inside each one. Old links can still be reconstructed by seeded replay.
    if(states.length&&i<states[0].index)states=[];
    var cached=states.find(function(s){return s.index===i;});if(cached)return cached;
    var last=states[states.length-1]||null;
    for(var n=last?last.index+1:0;n<=i;n++){
      last=generate(seed,n,last,fieldW);states.push(last);if(states.length>4)states.shift();
    }
    return last;
  }
  function updateURL() {
    try { history.replaceState(null, '', location.pathname + location.search + '#seed=' + seed + '&state=' + index + envHash()); } catch (e) { /* file:// */ }
  }
  function describe(s) {
    canvas.setAttribute('aria-label', t.describe(s));
    var poemEl = document.getElementById('w-poem-text');
    var shown=s.scene&&!s.scene.showPoem?[]:s.poem.lines.slice();if(s.poem.spacing&&s.poem.spacing.gap>0.55&&shown.length>1)shown.splice(shown.length-1,0,'');
    poemEl.textContent = shown.length?shown.join('\n') + '\n\n— ' + (s.poem.title ? s.poem.title : 'auto Narrative, ' + (s.poem.date ? s.poem.date.replace(/-/g, '') : t.undated)):(LANG==='zh-Hant'?'此狀態沒有詩。':LANG==='ja'?'この状態では詩は現れません。':'No poem appears in this state.');
    if(shown.length&&s.poem.sourceKind==='ai_translation')poemEl.textContent+='\n'+(LANG==='zh-Hant'?'（引用詩句：藝術家日文詩歌的既有 AI 輔助英文翻譯）':'(Quoted lines: AI-assisted English translation of the artist’s Japanese poem)');
    if(shown.length&&s.poem.generatedLine)poemEl.textContent+='\n'+(LANG==='zh-Hant'?'（最後一行：依英文語料與環境條件重新組合）':LANG==='ja'?'（最終行：作家の語彙と環境条件から自動生成）':'(Final line: recomposed from the English corpus and environmental conditions)');
    var titles = s.elements.map(function (e) {
      var w = LIB.works[e.asset.source_work_id]; return w ? (LANG === 'ja' ? w.title_ja : w.title_en) + (w.year ? ' (' + w.year + ')' : '') : (LANG === 'ja' ? e.asset.source_label_ja : e.asset.source_label_en) || e.asset.source_work_id;
    }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    var rows = [[t.seed, seed], [t.state, String(index)], [t.light, LANG === 'ja' ? s.light.label_ja : s.light.label_en], [t.mode, t.modes[s.mode]],
      [t.fragments, titles.join(', ') || t.none], [t.algorithm, ALGORITHM_VERSION], [t.assets, LIB.assetSet], [LANG==='ja'?'詩のデータ':LANG==='zh-Hant'?'詩歌語料':'Poetry corpus',LIB.poemSource+' · '+LIB.poemSet]];
    var ja=LANG==='ja', missing=ja?'未取得・作用なし':'Unavailable — no effect';
    if(s.refinement){var modes={quiet:'純化',distributed:'分散',contrast:'緊張',open:'余白',restrained:'抑制'};rows.push([ja?'造形的洗練':'Painterly refinement',(ja?modes[s.refinement.mode]:s.refinement.mode)+(s.refinement.integration?(ja?' / 素材の統合':' / material integration'):'')]);}
    if(s.rare){poemEl.textContent=s.rare.word||'';rows.push([ja?'稀少現象':'Rare phenomenon',ja?'色彩曼荼羅':'Chromatic mandala']);}
    if(s.scene){var sceneNames={balanced:'均衡','horizontal-band':'水平','vertical-band':'垂直',diagonal:'対角',radial:'放射','edge-cluster':'偏在','void-center':'中心の空白','large-field':'大色面',none:'通常','drawing-swarm':'群生',fragmentation:'分割','line-to-plane':'線から色面',absence:'不在','color-transfer':'色彩転移',recurrence:'再来'};function sn(k){return ja?(sceneNames[k]||k):k;}
      rows.push([ja?'空間構造':'Spatial structure',sn(s.scene.structure)]);var phenomena=[sn(s.scene.primary)];if(s.scene.secondary)phenomena.push(sn(s.scene.secondary));if(s.scene.recurrence!==null)phenomena.push(sn('recurrence'));rows.push([ja?'生成現象':'Scene phenomena',phenomena.join(' / ')]);}
    function stamped(v,unit){return v?v.value+' '+unit+' / '+v.time+' JST':missing;}
    if(s.myogi&&s.myogi.altitude!==null){rows.push([ja?'太陽高度｜妙義山':'Solar elevation | Mount Myogi',s.myogi.altitude.toFixed(1)+'° / '+ENV.myogi.time+' JST']);rows.push([ja?'妙義山の力':'Myogi field',ja?(s.myogi.gravity>0.12?'沈降':s.myogi.gravity<-.12?'上昇':'均衡'):(s.myogi.gravity>.12?'Descent':s.myogi.gravity<-.12?'Ascent':'Equilibrium')]);}
    if(s.moon&&s.moon.age!==null)rows.push([ja?'月相｜概算':'Lunar phase | Approx.',(ja?'相当月齢 ':'Phase-equivalent age ')+s.moon.age.toFixed(1)+(ja?'日・照明率 ':' d · illuminated ')+Math.round(s.moon.illumination*100)+'% / '+(s.moon.night>0?(ja?'夜間作用':'Night influence'):(ja?'日中・作用なし':'Daylight — inactive'))+' / '+s.moon.time+' JST']);
    rows.push([ja?'潮位｜江の島沖（モデル）':'Sea level | Offshore Enoshima (model)',s.tide&&s.tide.level!==null?s.tide.level.toFixed(2)+' m MSL · '+Math.round(s.tide.normalized*100)+'% · '+(ja?({rising:'上げ潮',falling:'下げ潮',still:'静止'}[s.tide.trend]):s.tide.trend)+' / '+s.tide.time+' JST':missing]);
    rows.push([ja?'風｜神津島':'Wind | Kozushima',ENV.wind?ENV.wind.speed+' m/s · '+ENV.wind.direction+'° / '+ENV.wind.time+' JST':missing]);
    rows.push([ja?'現地気圧｜八方池':'Surface pressure | Happo Pond',stamped(ENV.pressure,'hPa')]);
    rows.push([ja?'降水量｜竹富島':'Precipitation | Taketomi',stamped(ENV.rain,'mm / 15 min')]);
    var inv=s.elements.filter(function(e){return e.inverted;}).length,rot=s.elements.filter(function(e){return e.asset.asset_type==='drawing'&&Math.abs(e.angle||0)>0.1;}).length;
    if(inv||rot)rows.push([ja?'素材の変容':'Material variation',(ja?'色彩反転 ':'Inverted ')+inv+' · '+(ja?'回転 ':'Rotated ')+rot]);
    var pn={normal:ja?'通常':'normal',structural:ja?'造形抽出':'form extraction',dissolving:ja?'溶解':'dissolution','chroma-extract':ja?'色彩抽出':'colour extraction','extreme-crop':ja?'極端拡大':'magnification','particle-return':ja?'粒子還元':'pigment dispersal',trace:ja?'痕跡':'trace'};
    var phases=s.elements.filter(function(e){return e.paintState;}).map(function(e){return pn[e.paintState];}).filter(function(p,i,a){return a.indexOf(p)===i;});
    if(s.paintHybrids&&s.paintHybrids.length)phases.push(ja?'浸透':'interpenetration');
    if(s.paintTraces&&s.paintTraces.length)phases.push((ja?'残存痕跡 ':'Residual traces ')+s.paintTraces.length);
    if(phases.length)rows.push([ja?'絵画の物質相':'Painting material states',phases.join(' / ')]);
    var h=ENV.hirono, hp=hironoPalette(h);
    var phaseNames={dawn:'朝',day:'日中',dusk:'夕暮れ',night:'夜'},weatherNames={clear:'晴天',broken:'晴れ・雲',overcast:'曇天・霧',rain:'雨・雷雨',snow:'雪'};
    if(s.poem.generatedLine)rows.push([ja?'詩の環境法則':'Poetic climate',ja?'神津島：動詞／八方池：長さ／竹富島：結合／広野町：名詞':'Kozushima: verbs / Happo: length / Taketomi: connections / Hirono: nouns']);
    rows.push([ja?'背景色彩':'Color field',ja?phaseNames[hp.phase]+' / '+weatherNames[hp.weather]:(hp.phase+' / '+hp.weather)]);
    rows.push([ja?'背景｜福島県広野町':'Background | Hirono, Fukushima',h?(h.temperature+' °C · '+(ja?'雲量 ':'Cloud ')+h.cloud+'% · '+(ja?'降水 ':'Precip. ')+h.precipitation+' mm · '+h.wind+' m/s / '+h.time+' JST'):(ja?'未取得・仮の色面':'Unavailable — fallback palette')]);
    if(LANG==='zh-Hant'){var zhInfo={"Painterly refinement":"繪畫性調整","Rare phenomenon":"稀有現象","Chromatic mandala":"色彩曼陀羅","Spatial structure":"空間結構","Scene phenomena":"生成現象","Solar elevation | Mount Myogi":"太陽高度｜妙義山","Myogi field":"妙義山的力","Lunar phase | Approx.":"月相｜約略值","Sea level | Offshore Enoshima (model)":"潮位｜江之島外海（模型）","Wind | Kozushima":"風｜神津島","Surface pressure | Happo Pond":"地表氣壓｜八方池","Precipitation | Taketomi":"降水量｜竹富島","Material variation":"素材變化","Painting material states":"繪畫物質狀態","Poetic climate":"詩的環境法則","Color field":"背景色彩","Background | Hirono, Fukushima":"背景｜福島廣野町","Environmental data":"環境資料","Tidal model":"潮位模型","Unavailable — no effect":"未取得・無作用","Unavailable — fallback palette":"未取得・備用色盤","Kozushima: verbs / Happo: length / Taketomi: connections / Hirono: nouns":"神津島：動詞／八方池：長度／竹富島：連結／廣野町：名詞"};rows=rows.map(function(r){return [zhInfo[r[0]]||r[0],zhInfo[r[1]]||r[1]];});}
    var dl = document.getElementById('w-info-list'); dl.textContent = '';
    rows.forEach(function (r) { var dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = r[0]; dd.textContent = r[1]; dl.appendChild(dt); dl.appendChild(dd); });
    var dt=document.createElement('dt'),dd=document.createElement('dd'),source=document.createElement('a');
    dt.textContent=LANG==='zh-Hant'?'環境資料':ja?'環境データ':'Environmental data';source.href='https://open-meteo.com/';source.textContent='Open-Meteo';source.target='_blank';source.rel='noopener noreferrer';dd.appendChild(source);dd.appendChild(document.createTextNode(LANG==='zh-Hant'?'（模型估算值；廣野町於一般造訪時約每15分鐘更新；分享連結固定；CC BY 4.0）':ja?'（モデル推定値・広野町は通常入場時と約15分ごとに更新、共有URLは固定、CC BY 4.0）':' (model estimates; Hirono refreshes about every 15 minutes on live visits; shared links fixed; CC BY 4.0)'));dl.appendChild(dt);dl.appendChild(dd);
    var mt=document.createElement('dt'),md=document.createElement('dd'),ma=document.createElement('a');mt.textContent=LANG==='zh-Hant'?'潮位模型':ja?'潮位モデル':'Tidal model';ma.href='https://open-meteo.com/en/docs/marine-weather-api';ma.target='_blank';ma.rel='noopener noreferrer';ma.textContent='Open-Meteo Marine / Meteo-France SMOC';md.appendChild(ma);md.appendChild(document.createTextNode(LANG==='zh-Hant'?'（EU Copernicus Marine Service Information；沿岸模型估算值，非實測）':ja?'（EU Copernicus Marine Service Information。沿岸の推定値、実測ではない）':' (EU Copernicus Marine Service Information; coastal model estimates, not gauge observations)'));dl.appendChild(mt);dl.appendChild(md);
  }
  function present(i, forceCut) {
    cancelAnimationFrame(anim); clearTimeout(holdTimer); activeTransition=null;
    var previous=presentedState;
    if(hironoPending&&i!==index){
      var oldHirono=ENV.hirono;ENV.hirono=hironoPending;hironoPending=null;
      // Replay the deterministic sequence with the new snapshot, so copied links reproduce it.
      // The previous on-screen frame is still retained for the visual transition.
      if(JSON.stringify(oldHirono)!==JSON.stringify(ENV.hirono))states=[];
    }
    if(myogiLive&&i!==index){var mt=myogiTime(Date.now());if(!ENV.myogi||ENV.myogi.time!==mt){ENV.myogi=myogiSun(mt);states=[];}}
    if(i!==index&&updateTide())states=[];
    refreshHirono();
    var s = stateAt(i), from = document.createElement('canvas');
    from.width = canvas.width; from.height = canvas.height;
    from.getContext('2d').drawImage(previous?bufB:canvas,0,0);
    render(s, bufB, bufA, true);presentedState=s;
    index = i; updateURL(); describe(s);
    document.body.classList.toggle('w-pale', localPale(hironoPalette(ENV.hirono),0.94));
    var type=forceCut?'cut':s.transition, visualDur=type==='cut'?0:type==='dissolve'?2400:3200;
    var overlap=forceCut?0:poemOverlap(previous,s),dur=Math.max(visualDur,overlap);
    // Keep the original state cadence: the poem echo runs inside the
    // beginning of the new state's hold, rather than adding extra time.
    var remainingHold=Math.max(0,s.hold+visualDur-dur);
    function settled(){ctx.globalAlpha=1;ctx.drawImage(bufB,0,0);paintPoetry(ctx,null,s,0,0,'cut',1);}
    if(!dur){settled();schedule(s.hold);return;}
    var tr={started:performance.now(),pausedAt:null,last:-Infinity,frame:frame};
    activeTransition=tr;
    function frame(now){
      if(activeTransition!==tr||paused||hiddenPause)return;
      if(now-tr.last<32){anim=requestAnimationFrame(frame);return;}
      tr.last=now;
      var elapsed=Math.max(0,now-tr.started),k=visualDur?clamp(elapsed/visualDur,0,1):1,e=k*k*(3-2*k);
      ctx.globalAlpha=1;
      if(k>=1||type==='cut')ctx.drawImage(bufB,0,0);
      else if(type==='dissolve'){ctx.drawImage(from,0,0);ctx.globalAlpha=e;ctx.drawImage(bufB,0,0);}
      else if(k<.5){ctx.drawImage(bufA,0,0);ctx.globalAlpha=1-k*2;ctx.drawImage(from,0,0);}
      else{ctx.drawImage(bufA,0,0);ctx.globalAlpha=(k-.5)*2;ctx.drawImage(bufB,0,0);}
      ctx.globalAlpha=1;paintPoetry(ctx,previous,s,elapsed,overlap,type,k);
      if(elapsed<dur)anim=requestAnimationFrame(frame);
      else{activeTransition=null;settled();schedule(remainingHold);}
    }
    if(paused||hiddenPause)tr.pausedAt=performance.now();
    else anim=requestAnimationFrame(frame);
  }
  function schedule(ms) {
    clearTimeout(holdTimer); holdLeft = ms; holdStart = performance.now();
    if (!paused && !hiddenPause) holdTimer = setTimeout(function () { present(index + 1); }, ms);
  }
  function freezeClock(){
    clearTimeout(holdTimer);cancelAnimationFrame(anim);
    if(activeTransition){
      if(activeTransition.pausedAt===null)activeTransition.pausedAt=performance.now();
    }else holdLeft=Math.max(0,holdLeft-(performance.now()-holdStart));
  }
  function resumeClock(){
    if(paused||hiddenPause)return;
    if(activeTransition){
      var tr=activeTransition;
      if(tr.pausedAt!==null){tr.started+=performance.now()-tr.pausedAt;tr.pausedAt=null;}
      tr.last=-Infinity;anim=requestAnimationFrame(tr.frame);
    }else schedule(Math.max(holdLeft,1500));
  }
  function setPaused(p) {
    if(p&&!paused&&!hiddenPause)freezeClock();
    paused = p; pauseBtn.setAttribute('aria-pressed', p ? 'true' : 'false');
    pauseBtn.textContent = p ? (REDUCED && index === 0 && !pauseBtn._played ? t.play : t.resume) : t.pause;
    if(!p){pauseBtn._played=true;resumeClock();}
  }
  document.addEventListener('visibilitychange', function () {
    if (!stage || stage.hidden || !presentedState) return;
    if(document.hidden){if(!paused&&!hiddenPause)freezeClock();hiddenPause=true;}
    else{hiddenPause=false;resumeClock();}
  });

  /* ------------------------------------------------------------ Interface */
  function isFull() { return document.fullscreenElement || document.webkitFullscreenElement || stage.classList.contains('expanded'); }
  function toggleFull() {
    if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    if (stage.classList.contains('expanded')) { stage.classList.remove('expanded'); fullBtn.textContent = t.fullscreen; return; }
    var req = stage.requestFullscreen || stage.webkitRequestFullscreen;
    if (req) { var pr = req.call(stage); if (pr && pr.catch) pr.catch(function () { stage.classList.add('expanded'); fullBtn.textContent = t.exitFull; }); }
    else { stage.classList.add('expanded'); fullBtn.textContent = t.exitFull; } // in-page fallback (e.g. iPhone Safari)
  }
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) {
    document.addEventListener(ev, function () { fullBtn && (fullBtn.textContent = isFull() ? t.exitFull : t.fullscreen); onResize(); });
  });
  var resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!stage || stage.hidden) return;
      var oldW = fieldW; sizeCanvas();
      if (Math.abs(oldW - fieldW) > 0.01) states = []; // composition is defined for the current proportions
      present(index, true);
    }, 250);
  }
  var idleTimer = null;
  function wake() {
    document.body.classList.remove('w-idle'); clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { if (info.hidden && (!law || law.hidden)) document.body.classList.add('w-idle'); }, 3500);
  }

  // Canvas-only, single-finger leftward swipe. Vertical scrolling and pinch zoom
  // remain native; edge-starting gestures are left to the browser/OS.
  function bindLeftSwipe(surface,canAdvance,onAdvance){
    var gesture=null;
    function cancel(){gesture=null;}
    surface.addEventListener('touchstart',function(ev){
      cancel();
      if(ev.touches.length!==1||!canAdvance())return;
      var t=ev.touches[0],width=surface.getBoundingClientRect().width;
      if(t.clientX<24||t.clientX>width-24)return;
      gesture={id:t.identifier,x:t.clientX,y:t.clientY,time:performance.now(),threshold:clamp(width*0.12,48,90),index:index};
    },{passive:true});
    surface.addEventListener('touchmove',function(ev){
      if(!gesture)return;
      if(ev.touches.length!==1){cancel();return;}
      var t=ev.touches[0];
      if(t.identifier!==gesture.id){cancel();return;}
      var dx=t.clientX-gesture.x,dy=Math.abs(t.clientY-gesture.y);
      if(dy>24&&dy>Math.abs(dx)*1.2)cancel();
    },{passive:true});
    surface.addEventListener('touchend',function(ev){
      var g=gesture;cancel();
      if(!g||ev.touches.length||!canAdvance()||g.index!==index||performance.now()-g.time>1000)return;
      var t=Array.prototype.find.call(ev.changedTouches,function(v){return v.identifier===g.id;});
      if(!t)return;
      var dx=t.clientX-g.x,dy=Math.abs(t.clientY-g.y);
      if(-dx>=g.threshold&&-dx>dy*1.5)onAdvance();
    },{passive:true});
    surface.addEventListener('touchcancel',cancel,{passive:true});
  }

  function start() {
    var enter = document.getElementById('w-enter');
    stage = document.getElementById('w-stage'); canvas = document.getElementById('w-canvas'); statusEl = document.getElementById('w-status');
    info = document.getElementById('w-info'); infoBtn = document.getElementById('w-info-btn'); pauseBtn = document.getElementById('w-pause'); fullBtn = document.getElementById('w-full');
    law = document.getElementById('w-law'); lawBtn = document.getElementById('w-law-btn'); lawClose = document.getElementById('w-law-close');
    var lawTitle = document.getElementById('w-law-title-' + LANG);
    law.setAttribute('aria-labelledby',lawTitle.id);
    lawClose.setAttribute('aria-label',LANG==='zh-Hant'?'關閉世界生成法則':LANG==='ja'?'世界の生成法則を閉じる':'Close Law');
    function setLaw(open,restoreFocus){
      if(open){info.hidden=true;infoBtn.setAttribute('aria-expanded','false');law.scrollTop=0;}
      law.hidden=!open;lawBtn.setAttribute('aria-expanded',String(open));wake();
      if(open)lawTitle.focus({preventScroll:true});
      else if(restoreFocus)lawBtn.focus({preventScroll:true});
    }
    lawBtn.addEventListener('click',function(){setLaw(law.hidden,true);});
    lawClose.addEventListener('click',function(){setLaw(false,true);});
    ctx = canvas.getContext && canvas.getContext('2d');
    bufA = document.createElement('canvas'); bufB = document.createElement('canvas');
    var m = /seed=([a-z0-9]{1,16})/i.exec(location.hash), n = /state=(\d{1,6})/.exec(location.hash);
    seed = m ? m[1].toLowerCase() : newSeed();
    var startIndex = n ? parseInt(n[1], 10) : 0, readyForSwipe=false;

    enter.addEventListener('click', function () {
      if (!ctx) { statusEl.textContent = t.nocanvas; stage.hidden = false; return; }
      enter.disabled = true;
      document.getElementById('w-intro').hidden = true; stage.hidden = false; document.body.classList.add('w-running');
      statusEl.textContent = t.loading;
      sizeCanvas(); ctx.fillStyle = '#141B29'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      LIB.loadedImages=0;LIB.images={};states=[];presentedState=null;
      var environmentTimeout;
      var environmentReady=Promise.race([fetchEnvironment().catch(function(e){console.warn('Worlding environment unavailable',e);}),new Promise(function(resolve){environmentTimeout=setTimeout(resolve,4500);})]).finally(function(){clearTimeout(environmentTimeout);});
      Promise.all([loadLibrary(),environmentReady]).then(function () {
        if (!document.fonts || !document.fonts.load) return;
        var poemText = LIB.poems.map(function(p) { return p.rawText || ''; }).join(' ');
        return Promise.race([Promise.all([
          document.fonts.load('300 24px "Inter"', poemText),
          document.fonts.load('300 24px "Noto Sans JP"', poemText)
        ]).catch(function () {}), new Promise(function(resolve) { setTimeout(resolve, 3500); })]);
      }).then(function () {
        statusEl.textContent = LIB.assets.length ? '' : t.failed;
        if (!LIB.poems.length) throw new Error('no poems');
        paused = false;
        present(startIndex, false);
        readyForSwipe=true;
        if (REDUCED) setPaused(true); // with reduced motion the world waits for the visitor
        pauseBtn.focus({ preventScroll: true }); wake();
      }).catch(function (err) {
        console.error('Worlding startup failed',err);
        cancelAnimationFrame(anim);clearTimeout(holdTimer);activeTransition=null;readyForSwipe=false;
        stage.hidden=true;document.getElementById('w-intro').hidden=false;document.body.classList.remove('w-running','w-idle');
        enter.disabled=false;var warning=document.getElementById('w-retry-message');
        if(!warning){warning=document.createElement('p');warning.id='w-retry-message';warning.className='w-small';warning.setAttribute('role','alert');enter.parentNode.appendChild(warning);}
        warning.textContent=LANG==='ja'?'読み込みに失敗しました。Enterを押して再試行してください。':LANG==='zh-Hant'?'載入失敗，請再次按 Enter。':'Loading failed. Press Enter to try again.';
      });
    });
    function nextState(){if(!readyForSwipe)return;present(index+1,REDUCED||paused);statusEl.textContent='';wake();}
    document.getElementById('w-new').addEventListener('click',nextState);
    bindLeftSwipe(canvas,function(){return readyForSwipe&&!stage.hidden&&info.hidden&&law.hidden;},nextState);
    pauseBtn.addEventListener('click', function () { setPaused(!paused); });
    fullBtn.addEventListener('click', toggleFull);
    infoBtn.addEventListener('click', function () { if(info.hidden&&!law.hidden)setLaw(false,false); info.hidden = !info.hidden; infoBtn.setAttribute('aria-expanded', String(!info.hidden)); wake(); });
    document.getElementById('w-exit').addEventListener('click', function (ev) {
      if (document.fullscreenElement) { document.exitFullscreen(); }
    });
    document.getElementById('w-copy').addEventListener('click', function () {
      var url = location.origin + location.pathname + (LANG === 'zh-Hant' ? '?lang=zh-hant' : LANG === 'ja' ? '?lang=ja' : '') + '#seed=' + seed + '&state=' + index + envHash();
      var done = function () { document.getElementById('w-copied').textContent = t.copied; };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt('', url); }); else prompt('', url);
    });
    // Capture arrow navigation before the browser or a focused toolbar
    // button can consume it. Safari may report the legacy key identifier.
    function onRightArrow(ev){
      if(!(ev.key==='ArrowRight'||ev.key==='Right'||ev.code==='ArrowRight'||ev.keyCode===39))return;
      if(stage.hidden||!readyForSwipe||ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.isComposing)return;
      var target=ev.target;
      if(target&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))return;
      ev.preventDefault();ev.stopPropagation();
      if(!ev.repeat)nextState();
    }
    window.addEventListener('keydown',onRightArrow,true);
    // Restore document focus after native fullscreen entry/exit and after
    // clicking the artwork, without scrolling or interfering with toolbar clicks.
    stage.tabIndex=-1;
    function focusWorld(){if(!stage.hidden&&readyForSwipe){try{stage.focus({preventScroll:true});}catch(e){stage.focus();}}}
    canvas.addEventListener('click',focusWorld);
    ['fullscreenchange','webkitfullscreenchange'].forEach(function(ev){
      document.addEventListener(ev,focusWorld);
    });
    document.addEventListener('keydown', function (ev) {
      if (stage.hidden || ev.target.tagName === 'INPUT') return;
      if (!law.hidden && ev.key === 'Escape') { ev.preventDefault(); setLaw(false,true); return; }
      if (!law.hidden && law.contains(ev.target)) return;
      if (ev.key === 'n' || ev.key === 'N') { nextState(); }
      else if (ev.key === ' ' && ev.target === document.body) { ev.preventDefault(); setPaused(!paused); }
      else if (ev.key === 'f' || ev.key === 'F') { toggleFull(); }
      else if (ev.key === 'i' || ev.key === 'I') { infoBtn.click(); }
      else if (ev.key === 'Escape') { if (!info.hidden) infoBtn.click(); else if (stage.classList.contains('expanded')) toggleFull(); }
      wake();
    });
    ['pointermove', 'pointerdown', 'focusin'].forEach(function (ev) { stage.addEventListener(ev, wake, { passive: true }); });
    window.addEventListener('resize', onResize);
  }
  if (!EXPORT_MODE) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); }

  // Exhibition export: use the same generator and renderer without running the interactive UI.
  // A recording samples live data once; compressed-day mode advances solar time
  // and model tide where data exists, while holding measured weather inputs fixed.
  var exportLibraryPromise=null,exportLibraryLang=null;
  function exportPrepare(language){
    if(!EXPORT_MODE)return Promise.reject(new Error('Export mode required'));
    var chosen=language==='ja'?'ja':'en';
    if(exportLibraryLang!==chosen){POEM_LANG=chosen;exportLibraryLang=chosen;exportLibraryPromise=null;LIB.loadedImages=0;LIB.images={};}
    if(!exportLibraryPromise)exportLibraryPromise=loadLibrary().then(function(){
      if(!LIB.assets.length||!LIB.lights.length||!LIB.poems.length)throw new Error('Worlding materials unavailable');
      if(!document.fonts||!document.fonts.load)return;
      var words=LIB.poems.map(function(p){return p.rawText||'';}).join(' ');
      return Promise.race([Promise.all([document.fonts.load('300 24px "Inter"',words),document.fonts.load('300 24px "Noto Sans JP"',words)]).catch(function(){}),new Promise(function(resolve){setTimeout(resolve,3500);})]);
    }).catch(function(e){exportLibraryPromise=null;LIB.loadedImages=0;LIB.images={};throw e;});
    return exportLibraryPromise.then(function(){return fetchEnvironment();}).then(function(){
      return {environment:JSON.parse(JSON.stringify(ENV)),tideSeries:tideSeries.slice(),assetSet:LIB.assetSet,poemSet:LIB.poemSet,poemSource:LIB.poemSource,loadedAssets:LIB.assets.length,poems:LIB.poems.length,language:POEM_LANG,version:ALGORITHM_VERSION};
    });
  }
  function exportEnvironment(snapshot,mode,fraction){
    var e=JSON.parse(JSON.stringify(snapshot.environment));
    if(mode!=='day')return validEnv(e);
    var origin=e.myogi&&e.myogi.time?e.myogi.time.slice(0,10):myogiTime(Date.now()).slice(0,10);
    var ms=Date.parse(origin+'T00:00+09:00')+Math.min(1439,Math.max(0,Math.floor(fraction*1440)))*60000;
    var time=new Date(ms+9*3600000).toISOString().slice(0,16);
    e.myogi={time:time};
    if(e.hirono){e.hirono.time=time;e.hirono.is_day=myogiSun(time).altitude>0?1:0;}
    e.tide=tideAt(snapshot.tideSeries||[],time);
    return validEnv(e);
  }

  // Exposed for testing and preservation (e.g. rendering a given state offline).
  window.Worlding = { version: ALGORITHM_VERSION, generate: generate, render: render, poemOverlap:poemOverlap, poemEchoAlphas:poemEchoAlphas, rubySpans:rubySpans, clearPoemCollisions:clearPoemCollisions, paintPoetry:paintPoetry, library: LIB, exportPrepare:exportPrepare, exportEnvironment:exportEnvironment, newSeed:newSeed,
    poeticVocabulary:poeticVocabulary, poeticLastLine:poeticLastLine, poeticClimate:poeticClimate, poeticStyle:function(){return makePoeticStyle(LIB.poems,poeticVocabulary(LIB.poems));}, prepareCorpus:prepareCorpus, archiveCorpus:archiveCorpus, loadArchiveCorpus:loadArchiveCorpus, mergeRoyPoems:mergeRoyPoems,
    setEnvironmentForTest: function(e){ENV=validEnv(e);}, environmentForces:environmentForces, myogiSun:myogiSun, myogiField:myogiField, lunarPhase:lunarPhase, lunarField:lunarField, tideField:tideField, tideAt:tideAt, tideRows:tideRows, rareIndex:rareIndex, hironoPalette:hironoPalette, hironoAt:hironoAt,
    stateAt: function (i) { return stateAt(i); }, get seed() { return seed; }, get index() { return index; } };
})();
