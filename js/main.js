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
