document.querySelectorAll('.mw-collapsible').forEach(function (box) {
  var toggle = document.createElement('a');
  toggle.className = 'mw-collapsible-toggle';
  toggle.href = '#';
  var body = Array.prototype.slice.call(box.childNodes);
  function set(collapsed) {
    body.forEach(function (n) { if (n.nodeType === 1) n.hidden = collapsed; });
    toggle.textContent = collapsed ? (box.dataset.expandtext || '展开') : (box.dataset.collapsetext || '折叠');
    box.classList.toggle('mw-collapsed', collapsed);
  }
  toggle.addEventListener('click', function (e) { e.preventDefault(); set(!box.classList.contains('mw-collapsed')); });
  box.insertBefore(toggle, box.firstChild);
  set(box.classList.contains('mw-collapsed'));
});
