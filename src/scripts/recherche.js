(function () {
  var r = document.querySelector('[data-recherche]');
  if (!r) return;
  /*norm*/
  function norm(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').replace(/^ | $/g, '');
  }
  /*fin*/
  var champ = r.querySelector('input'), liste = r.querySelector('ul'), etat = r.querySelector('[role=status]'),
    lis = Array.prototype.slice.call(liste.children),
    cles = lis.map(function (li) { return ' ' + norm(li.querySelector('a').textContent); });
  function visibles() {
    return Array.prototype.slice.call(liste.querySelectorAll('li:not([hidden]) a'));
  }
  function filtrer() {
    var q = norm(champ.value), mots = q ? q.split(' ') : [], n = 0;
    lis.forEach(function (li, i) {
      var ok = mots.length > 0 && mots.every(function (m) { return cles[i].indexOf(' ' + m) > -1; });
      li.hidden = !ok;
      if (ok) n++;
    });
    liste.hidden = !n;
    etat.textContent = !mots.length ? '' : n ? n + (n > 1 ? ' résultats' : ' résultat') : 'Aucun résultat';
  }
  champ.addEventListener('input', filtrer);
  r.querySelector('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = visibles()[0];
    if (a) location.assign(a.href);
  });
  r.addEventListener('keydown', function (e) {
    var k = e.key, v = visibles(), i = v.indexOf(document.activeElement);
    if (k === 'Escape') {
      champ.value = '';
      filtrer();
      champ.focus();
    } else if ((k === 'ArrowDown' || k === 'ArrowUp') && v.length) {
      i += k === 'ArrowDown' ? 1 : -1;
      (i < 0 ? champ : v[Math.min(i, v.length - 1)]).focus();
    } else return;
    e.preventDefault();
  });
  r.hidden = false;
})();
