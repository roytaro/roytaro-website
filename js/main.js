/* Roy Taro — archive enhancements. The pages are fully readable without this file. */
(function () {
  'use strict';

  // Today's date in a given IANA time zone, as YYYY-MM-DD.
  function todayIn(tz) {
    try {
      var p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
      return o.year + '-' + o.month + '-' + o.day;
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  }

  // Re-evaluate exhibition status at view time (pages are built statically and may be older than today).
  function statusOf(el) {
    var s = el.getAttribute('data-start'), e = el.getAttribute('data-end');
    if (!s || !e) return null;
    var t = todayIn(el.getAttribute('data-tz'));
    return t < s ? 'upcoming' : (t <= e ? 'current' : 'past');
  }
  document.querySelectorAll('[data-start][data-end]').forEach(function (el) {
    var st = statusOf(el); if (!st) return;
    el.setAttribute('data-status', st);
    var label = el.matches('[data-status-label]') ? el : el.querySelector('[data-status-label]');
    if (label && st !== 'past') label.textContent = label.getAttribute('data-label-' + st);
    if (st === 'past') {
      if (label) label.hidden = true;
      // An ended exhibition leaves the "now" sections; it stays in the archive.
      if (el.classList.contains('now-item')) {
        el.hidden = true;
        var sec = el.closest('.home-now');
        if (sec && !sec.querySelector('.now-item:not([hidden])')) sec.hidden = true;
      }
      var nowList = el.closest('.ex-now');
      if (nowList) {
        var archive = document.querySelector('section:not(.ex-now) .ex-list');
        if (archive) archive.insertBefore(el, archive.firstChild);
        if (!nowList.querySelector('.ex-row')) nowList.hidden = true;
      }
    }
  });

  // Filters (works by category, exhibitions by type). Hidden without JS, so every item stays visible.
  document.querySelectorAll('.filters').forEach(function (group) {
    var scope = group.closest('section') || document;
    var items = scope.querySelectorAll('.work-grid-all > li, .ex-list > li');
    if (!items.length) items = document.querySelectorAll('.work-grid-all > li');
    group.hidden = false;
    group.addEventListener('click', function (ev) {
      var b = ev.target.closest('button[data-filter]'); if (!b) return;
      var vals = b.getAttribute('data-filter').split(' ');
      group.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      items.forEach(function (li) {
        var k = li.getAttribute('data-cat') || li.getAttribute('data-type');
        li.hidden = !(vals[0] === 'all' || vals.indexOf(k) !== -1);
      });
    });
  });
})();

/* Traditional Chinese switch for all corresponding archive pages. */
(function(){var root=document.documentElement.getAttribute("data-root");if(root===null)return;var base=new URL(root||"./",location.href),path=location.pathname.slice(base.pathname.length).replace(/index\.html$/,"").replace(/^(ja|zh-hant)\//,"");if(path&&!path.endsWith("/"))path+="/";var routes=["","works/","exhibitions/","projects/","about/","contact/","works/atlas/","works/sun-gazer/","works/box-with-painting/","works/jade-light-in-desert/","works/ridge-rises/","works/drawing-with-stone-pen/","works/painting-with-stone-brush/","works/parallel-landscape-enoshima/","works/landscape-enoshima-0412/","works/light-spring/","works/liminal-landscape-house/","works/perspectives-of-mountain/","works/mythical-sea/","works/landscape-of-the-sun/","works/cosmo-egg/","works/raven-eats-the-sun/","works/jade-sun/","works/thinker/","works/summit-pond/","exhibitions/jade-sun-2027/","exhibitions/the-ridge-rises-2026/","exhibitions/painting-with-marble-2026/","exhibitions/sun-gazer-2026/","exhibitions/landscape-of-the-sun-2025/","exhibitions/cosmo-egg-2024/","exhibitions/raven-eats-the-sun-2023/","exhibitions/jade-room-represents-2023/","exhibitions/hirono-air-2025-26/","exhibitions/shared-horizon-2026/","exhibitions/enoshima-art-festival-2025-26/","exhibitions/tsurumi-public-art-project-2024-26/"];if(!routes.includes(path))return;var sw=document.querySelector(".lang-switch");if(sw&&!sw.querySelector("[hreflang=\"zh-Hant\"]")&&!sw.querySelector("[lang=\"zh-Hant\"]")&&document.documentElement.lang!=="zh-Hant"){var a=document.createElement("a");a.href=new URL("zh-hant/"+path,base).href;a.lang="zh-Hant";a.hreflang="zh-Hant";a.textContent="中文";sw.appendChild(document.createTextNode("　"));sw.appendChild(a);}if(!document.head.querySelector("link[hreflang=\"zh-Hant\"]")){var l=document.createElement("link");l.rel="alternate";l.hreflang="zh-Hant";l.href="https://www.roytaro.com/zh-hant/"+path;document.head.appendChild(l);}})();

/* Projects navigation for existing archive pages. */
(function(){var nav=document.querySelector(".site-nav");if(!nav||Array.from(nav.querySelectorAll("a")).some(function(a){return a.textContent.trim()==="Projects";}))return;var ex=Array.from(nav.querySelectorAll("a")).find(function(a){return a.textContent.trim()==="Exhibitions";});if(!ex)return;var li=document.createElement("li"),a=document.createElement("a");a.href=ex.getAttribute("href").replace(/exhibitions\/$/,"projects/");a.textContent="Projects";li.appendChild(a);ex.parentElement.after(li);})();

/* Archive navigation and current copyright year. */
(function () {
  'use strict';
  var lang = document.documentElement.lang || 'en';
  var ja = lang === 'ja', zh = lang.toLowerCase() === 'zh-hant';
  document.querySelectorAll('footer p, footer').forEach(function(el) {
    if (!el.querySelector('p') && /^\s*© Roy Taro 2018(?:[–-]\d{4})?\s*$/.test(el.textContent)) el.textContent = '© Roy Taro 2018–' + Math.max(2026,new Date().getFullYear());
  });
  document.querySelectorAll('header a[lang="ja"], header a[hreflang="ja"]').forEach(function(a) { if(a.textContent.trim()==='JP') a.textContent='日本語'; });
  var header = document.querySelector('.site-header');
  if (!header) return;
  var nav = header.querySelector('.site-nav'), sw = header.querySelector('.lang-switch');
  if (!nav || !sw) return;
  var cv = Array.from(nav.querySelectorAll('a')).find(function(a){return a.textContent.trim()==='CV';});
  if (!cv) return;
  var label = ja ? 'メニュー' : zh ? '選單' : 'Menu';
  nav.id = 'archive-nav'; sw.id = 'archive-languages';
  var quick = document.createElement('a');
  quick.className = 'mobile-cv'; quick.href = cv.getAttribute('href'); quick.textContent = 'CV';
  if (cv.hasAttribute('aria-current')) quick.setAttribute('aria-current','page');
  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'archive-menu-toggle'; btn.setAttribute('aria-expanded','false');
  btn.setAttribute('aria-controls','archive-nav archive-languages'); btn.setAttribute('aria-label',label);
  btn.innerHTML = '<span aria-hidden="true" class="menu-lines"><span></span><span></span><span></span></span>';
  header.insertBefore(quick,nav); header.insertBefore(btn,nav);
  header.classList.add('archive-menu-ready');
  function setOpen(open) { header.classList.toggle('archive-menu-open',open); btn.setAttribute('aria-expanded',String(open)); }
  btn.addEventListener('click',function(){setOpen(btn.getAttribute('aria-expanded')!=='true');});
  header.addEventListener('keydown',function(e){if(e.key==='Escape' && btn.getAttribute('aria-expanded')==='true'){setOpen(false);btn.focus();}});
  var mq=window.matchMedia('(max-width: 1040px)');
  if(mq.addEventListener)mq.addEventListener('change',function(){setOpen(false);});
})();
