/* Public pages only: photos cannot be saved by right-click, long-press or dragging. Text, links and phone numbers still can be copied. */
(function () {
  var css = document.createElement('style');
  css.textContent = 'img,picture,video{-webkit-touch-callout:none;-webkit-user-drag:none}';
  document.head.appendChild(css);
  ['contextmenu', 'dragstart'].forEach(function (t) {
    document.addEventListener(t, function (e) {
      // Some photos sit under a see-through layer, so look at everything below the pointer too.
      var hit = e.target.closest && e.target.closest('img,picture,video,svg image');
      if (!hit && t === 'contextmenu' && !String(getSelection())) hit = document.elementsFromPoint(e.clientX, e.clientY).some(function (n) { return /^(IMG|VIDEO)$/.test(n.tagName) || /url\(/.test(getComputedStyle(n).backgroundImage); });
      if (hit) e.preventDefault();
    });
  });
})();
