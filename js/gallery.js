/* Lightbox for artwork images. Without JavaScript the links simply open the large image file. */
(function () {
  'use strict';
  var dlg = document.querySelector('dialog.lightbox');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  var img = dlg.querySelector('img'), cap = dlg.querySelector('figcaption');
  var prev = dlg.querySelector('.lb-prev'), next = dlg.querySelector('.lb-next'), close = dlg.querySelector('.lb-close');
  var links = Array.prototype.slice.call(document.querySelectorAll('a.lb'));
  var idx = 0, opener = null, touchX = null;

  function show(i) {
    idx = (i + links.length) % links.length;
    var a = links[idx], src = a.querySelector('img');
    img.src = a.getAttribute('href');
    img.width = +a.getAttribute('data-w'); img.height = +a.getAttribute('data-h');
    img.alt = src ? src.alt : '';
    cap.textContent = a.getAttribute('data-caption') || '';
    prev.hidden = next.hidden = links.length < 2;
  }
  links.forEach(function (a, i) {
    a.addEventListener('click', function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
      ev.preventDefault(); opener = a; show(i); dlg.showModal(); close.focus();
    });
  });
  prev.addEventListener('click', function () { show(idx - 1); });
  next.addEventListener('click', function () { show(idx + 1); });
  close.addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('close', function () { img.removeAttribute('src'); if (opener) opener.focus(); });
  dlg.addEventListener('click', function (ev) { if (ev.target === dlg || ev.target.classList.contains('lb-inner')) dlg.close(); });
  dlg.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); show(idx - 1); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); show(idx + 1); }
  });
  dlg.addEventListener('touchstart', function (ev) { touchX = ev.touches[0].clientX; }, { passive: true });
  dlg.addEventListener('touchend', function (ev) {
    if (touchX === null) return;
    var dx = ev.changedTouches[0].clientX - touchX; touchX = null;
    if (Math.abs(dx) > 50 && links.length > 1) show(idx + (dx < 0 ? 1 : -1));
  });
})();
