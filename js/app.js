/* Oberfläche. Alle Daten liegen in der IndexedDB dieses Geräts, es gibt keine Netzwerkaufrufe. */
(function () {
  'use strict';
  var L = Logic, S = L.empty(), P = Parser;
  var ui = { tab: 'heute', date: L.iso(new Date()), seen: L.iso(new Date()), draft: '', month: null, filter: 'alle', week: null, kind: 'week', anchor: null };
  var view = document.getElementById('view'), nav = document.getElementById('nav'), sheet = document.getElementById('sheet'), toastEl = document.getElementById('toast');
  var WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  var HABITS = [{ id: 'morgen', name: 'Morgenübungen', sub: 'Liegestütz, Plank, Wallsit' }, { id: 'dehnen', name: 'Dehnen', sub: 'Abends' }];
  function today() { return L.iso(new Date()); }

  // ---------- Bausteine ----------
  function h(tag, a) {
    var e = document.createElement(tag), k;
    for (k in a || {}) {
      if (a[k] === null || a[k] === undefined || a[k] === false) continue;
      if (k === 'on') for (var ev in a.on) e.addEventListener(ev, a.on[ev]);
      else if (k === 'cls') e.className = a[k];
      else if (k === 'value') e.value = a[k];
      else e.setAttribute(k, a[k] === true ? '' : a[k]);
    }
    for (var i = 2; i < arguments.length; i++) put(e, arguments[i]);
    return e;
  }
  function put(e, c) { if (Array.isArray(c)) c.forEach(function (x) { put(e, x); }); else if (c !== null && c !== undefined && c !== false) e.append(c); }
  var ICONS = {
    heute: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', kalender: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    planen: '<path d="M4 6h10M4 12h7M4 18h7M17 12v8M13 16h8"/>', rueckblick: '<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>', double: '<path d="m2 12.5 4.5 4.5L15 7M11 15.5l1.500 1.500L22 7"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    star: '<path d="m12 4 2.500 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M12 13v5M9.500 15.500h5"/>'
  };
  function icon(n) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[n]; return s; }
  function btn(text, cls, fn, ic) { return h('button', { type: 'button', cls: 'btn ' + (cls || ''), on: { click: fn } }, ic && icon(ic), text); }
  function iconBtn(ic, label, fn, off) { return h('button', { type: 'button', cls: 'icon', 'aria-label': label, disabled: off, on: { click: fn } }, icon(ic)); }
  function dot(sport, open) { return h('span', { cls: 'dot ' + sport + (open ? ' open' : '') }); }
  function fmt(x, d) { return Number(x).toLocaleString('de-DE', { maximumFractionDigits: d === undefined ? 1 : d }); }
  function dt(s, o) { return L.date(s).toLocaleDateString('de-DE', o); }
  function dayName(s) {
    var t = today();
    return s === t ? 'Heute' : s === L.add(t, -1) ? 'Gestern' : s === L.add(t, 1) ? 'Morgen' : dt(s, { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function span(a, b) { return dt(a, { day: 'numeric', month: 'short' }) + ' bis ' + dt(b, { day: 'numeric', month: 'short' }); }
  function number(v) { v = String(v).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(v) ? Math.min(parseFloat(v), 100000) : null; }
  function sum(items) { return items.reduce(function (a, i) { return a + (i.protein || 0); }, 0); }
  function duration(min) { return min >= 60 ? Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + min % 60 + ' min' : '') : min + ' min'; }
  function dist(sport, km) { return sport === 'schwimmen' ? fmt(km * 1000, 0) + ' m' : fmt(km) + ' km'; }

  // ---------- Speicher ----------
  var db = null, chain = Promise.resolve();
  function openDb() {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('fitnessalltag', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { r.result.onclose = function () { db = null; }; ok(r.result); };
      r.onerror = function () { no(r.error); };
    });
  }
  function tx(mode, fn) {
    return (db ? Promise.resolve(db) : openDb()).then(function (d) {
      db = d;
      return new Promise(function (ok, no) {
        var t = d.transaction('kv', mode), r = fn(t.objectStore('kv'));
        t.oncomplete = function () { ok(r.result); }; t.onerror = t.onabort = function () { no(t.error); };
      });
    });
  }
  function save() {
    var copy = JSON.parse(JSON.stringify(S));
    chain = chain.then(function () { return tx('readwrite', function (s) { return s.put(copy, 'state'); }); }).catch(function () {
      db = null; toast('Speichern hat nicht geklappt. Bitte App neu öffnen.');
    });
    return chain;
  }
  function change() { save(); render(); }
  function dayRec(d) { return S.days[d] || (S.days[d] = { meals: [], habits: {}, sports: [] }); }

  // ---------- Hinweis und Blatt ----------
  var toastTimer;
  function toast(text, undo) {
    clearTimeout(toastTimer); toastEl.textContent = '';
    toastEl.append(h('span', {}, text));
    if (undo) toastEl.append(h('button', { type: 'button', on: { click: function () { toastEl.className = ''; undo(); } } }, 'Rückgängig'));
    (sheet.open ? sheet : document.body).append(toastEl); // sonst liegt er hinter dem Blatt
    toastEl.className = 'on'; toastTimer = setTimeout(function () { toastEl.className = ''; }, undo ? 6000 : 3500);
  }
  function openSheet(title, body, back) {
    if (toastEl.parentNode === sheet) document.body.append(toastEl);
    sheet.textContent = '';
    sheet.append(h('div', { cls: 'shead' }, back && iconBtn('left', 'Zurück', back), h('h2', { id: 'sheet-title' }, title), iconBtn('x', 'Schließen', closeSheet)));
    put(sheet, body); sheet.scrollTop = 0;
    if (!sheet.open) sheet.showModal();
  }
  var closing = false;
  function closeSheet() { // Ansicht sofort erneuern, das close-Ereignis kommt erst später
    if (!sheet.open) return;
    closing = true; sheet.close(); document.body.append(toastEl); render();
  }
  sheet.addEventListener('close', function () { if (closing) { closing = false; return; } if (sheet.open) return; document.body.append(toastEl); render(); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) { var r = sheet.getBoundingClientRect(); if (e.clientY < r.top) closeSheet(); } });

  // ---------- Heute ----------
  function viewHeute() {
    var d = ui.date, x = L.day(S, d), t = today();
    var p = L.protein(S, d);
    var ta = h('textarea', { id: 'speak', rows: 3, 'aria-label': 'Was hast du gegessen?', placeholder: 'Zum Beispiel: 200 Gramm Quark und zwei Eier', value: ui.draft, on: { input: function () { ui.draft = ta.value; go.disabled = !ta.value.trim(); } } });
    var go = btn('Berechnen', 'main', function () { ta.blur(); analyse(ta.value); }); go.disabled = !ui.draft.trim();
    return [
      h('header', { cls: 'top' }, h('h1', {}, dayName(d)), iconBtn('left', 'Vorheriger Tag', function () { ui.date = L.add(d, -1); render(); }),
        iconBtn('right', 'Nächster Tag', function () { ui.date = L.add(d, 1); render(); }, d >= t), iconBtn('gear', 'Einstellungen', openSettings)),
      hintInstall(), hintSunday(), trainingBanner(),
      h('section', { cls: 'card' }, h('h2', {}, 'Eiweiß'), h('div', { cls: 'big' }, fmt(p, 0), h('small', {}, 'g')), ta,
        h('div', { cls: 'two gap' }, btn('Einsprechen', '', function () { ta.focus(); toast('Tippe jetzt auf das Mikrofon der Tastatur.'); }, 'mic'), go),
        S.favs.length ? h('div', { cls: 'chips gap' }, S.favs.map(function (f) { return h('button', { type: 'button', cls: 'chip', on: { click: function () { quickFav(f); } } }, icon('plus'), h('span', { cls: 'clip' }, f.name), h('span', { cls: 'muted' }, fmt(f.protein, 0) + ' g')); })) : null,
        x.meals.length ? h('ul', { cls: 'list gap' }, x.meals.map(mealLine)) : null),
      h('section', { cls: 'card' }, h('h2', {}, 'Gewohnheiten'), h('ul', { cls: 'list' }, HABITS.map(function (b) {
        var on = !!x.habits[b.id];
        return h('li', {}, h('button', { type: 'button', cls: 'line', 'aria-pressed': String(on), on: { click: function () { dayRec(d).habits[b.id] = !on; change(); } } }, h('span', { cls: 'tick' }, icon('check')), h('span', { cls: 'grow' }, h('b', {}, b.name), h('span', { cls: 'muted clip' }, b.sub))));
      }))),
      sportCard(d, x, t)
    ];
  }
  function mealLine(m) {
    return h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () { reviewMeal(m.items, m.text, m, []); } } },
      h('span', { cls: 'grow' }, h('span', { cls: 'clip' }, m.items.map(function (i) { return i.name; }).join(', ')), h('span', { cls: 'muted' }, m.time + ' Uhr')),
      m.items.some(function (i) { return i.unknown; }) ? h('span', { cls: 'tag' }, 'unvollständig') : null, h('span', { cls: 'val' }, fmt(sum(m.items), 0) + ' g')));
  }
  function sportCard(d, x, t) {
    var ps = L.planStates(S, d, t), open = ps.filter(function (p) { return !p.done; });
    var body = [];
    if (open.length || x.sports.length) body.push(h('ul', { cls: 'list' },
      open.map(function (p) {
        return h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () { enter(d, p.plan.sport); } } }, h('span', { cls: 'tick' }, icon('check')),
          h('span', { cls: 'grow' }, h('b', {}, L.sport(p.plan.sport).name), h('span', { cls: 'muted clip' }, 'Geplant um ' + p.plan.time + ' Uhr')), p.missed ? h('span', { cls: 'tag' }, 'verpasst') : null, dot(p.plan.sport, true)));
      }),
      x.sports.map(function (e) {
        return h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () { if (e.gym) trainingSheet(d, e); else sportSheet(d, e, e.sport); } } }, h('span', { cls: 'tick on ' + e.sport }, icon('check')),
          h('span', { cls: 'grow' }, h('b', {}, L.sport(e.sport).name), h('span', { cls: 'muted clip' }, details(e) || 'Erledigt'))));
      })));
    if (d <= t) body.push(h('div', { cls: 'chips gap' }, L.SPORTS.map(function (s) { return h('button', { type: 'button', cls: 'chip', 'aria-label': s.name + ' eintragen', on: { click: function () { enter(d, s.id); } } }, dot(s.id), s.name); })));
    return h('section', { cls: 'card' }, h('h2', {}, 'Sport'), body);
  }
  function enter(d, id) { if (id === 'gym') gymSheet(d); else sportSheet(d, null, id); }
  function details(e) { return [e.gym ? e.gym.name : '', e.gym ? nSets(L.setCount(e.gym)) : '', e.min ? duration(e.min) : '', e.km ? dist(e.sport, e.km) : ''].filter(Boolean).join(', '); }
  function trainingBanner() {
    var a = S.active; if (!a) return null;
    return h('section', { cls: 'card' }, h('h2', {}, a.start ? 'Training läuft' : 'Offenes Training'), h('p', { cls: 'muted' }, [a.name, nEx(a.ex.length), nSets(L.setCount(L.gymOf(a))) + ' geschafft'].filter(Boolean).join(', ')), h('div', { cls: 'gap' }, btn('Weiter trainieren', 'main', toTraining)));
  }
  function hintInstall() {
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent), alone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (!ios || alone || !S.settings.installHint) return null;
    return h('div', { cls: 'note warn' }, h('p', {}, 'Lege die App zuerst auf den Home-Bildschirm: Teilen, dann „Zum Home-Bildschirm“. Was du hier in Safari einträgst, wandert nicht mit.'),
      h('button', { type: 'button', cls: 'chip gap', on: { click: function () { S.settings.installHint = false; change(); } } }, 'Verstanden'));
  }
  function hintSunday() {
    if (ui.date !== today() || L.weekday(today()) !== 6) return null;
    return h('div', { cls: 'note' }, h('p', {}, 'Es ist Sonntag. Zeit für Rückblick und Planung.'), h('div', { cls: 'chips gap' },
      h('button', { type: 'button', cls: 'chip', on: { click: function () { ui.kind = 'week'; ui.anchor = today(); goTab('rueckblick'); } } }, 'Rückblick'),
      h('button', { type: 'button', cls: 'chip', on: { click: function () { ui.week = L.add(L.monday(today()), 7); goTab('planen'); } } }, 'Woche planen')));
  }

  // ---------- Eiweiß ----------
  function now() { return new Date().toTimeString().slice(0, 5); }
  function analyse(text) {
    var r = P.parse(text, S.favs);
    if (!r.items.length) { toast('Ich habe kein Lebensmittel erkannt.'); return; }
    reviewMeal(r.items, text, null, r.ignored);
  }
  function quickFav(f) {
    var m = { id: L.uid(), time: now(), text: f.name, items: [{ name: f.name, p: f.protein, grams: 100, protein: f.protein, est: false, unsure: false, unknown: false, fav: true }] }, d = ui.date;
    dayRec(d).meals.push(m); change();
    toast(f.name + ' eingetragen', function () { var a = dayRec(d).meals; a.splice(a.indexOf(m), 1); change(); });
  }
  /** Liste prüfen und ändern. meal ist gesetzt, wenn ein vorhandener Eintrag bearbeitet wird. */
  function reviewMeal(items, text, meal, ignored) {
    var list = JSON.parse(JSON.stringify(items)), d = ui.date;
    function show() {
      var total = h('b', {}), rows = h('div', {}, list.map(row));
      function upd() { total.textContent = fmt(sum(list)) + ' g'; }
      function row(it, i) {
        var val = h('span', { cls: 'val' }, it.unknown ? '?' : fmt(it.protein) + ' g');
        var field = h('input', { inputmode: 'decimal', 'aria-label': 'Menge von ' + it.name, value: fmt(it.fav ? it.grams / 100 : it.grams, 2).replace(/\./g, ''), on: {
          focus: function () { field.select(); },
          input: function () { var n = number(field.value); if (n === null) return; it.grams = it.fav ? n * 100 : n; it.est = it.unsure; if (it.p !== null) it.protein = P.round1(it.p * it.grams / 100); if (!it.unknown) val.textContent = fmt(it.protein) + ' g'; upd(); }
        } });
        return h('div', { cls: 'item' }, h('button', { type: 'button', cls: 'name', 'aria-label': it.name + ' ändern', on: { click: function () { pick(i); } } }, it.name),
          it.p === null && !it.unknown ? h('span', { cls: 'qty' }, 'selbst eingetragen') : h('span', { cls: 'qty' }, field, it.fav ? '×' : 'g'), val,
          iconBtn('x', it.name + ' entfernen', function () { list.splice(i, 1); show(); }),
          it.unknown ? h('span', { cls: 'tag' }, 'nicht erkannt, bitte antippen') : it.unsure ? h('span', { cls: 'tag' }, 'unsicher, bitte prüfen') : it.est ? h('span', { cls: 'tag' }, 'Menge geschätzt') : null);
      }
      upd();
      openSheet(meal ? 'Eintrag ändern' : 'Stimmt das so?', [
        text ? h('p', { cls: 'muted' }, '„' + text + '“') : null,
        ignored.length ? h('p', { cls: 'note warn gap' }, 'Nicht verstanden: ' + ignored.join(', ')) : null,
        rows, h('div', { cls: 'gap' }, btn('Lebensmittel ergänzen', '', function () { pick(-1); }, 'plus')),
        h('div', { cls: 'total gap' }, h('span', {}, 'Zusammen'), total),
        h('div', { cls: 'stack' },
          btn(meal ? 'Änderungen speichern' : 'Speichern', 'main', function () {
            if (!list.length) { if (meal) remove(); else closeSheet(); return; }
            var rec = dayRec(d);
            if (meal) meal.items = list; else { rec.meals.push({ id: L.uid(), time: now(), text: text, items: list }); ui.draft = ''; }
            save(); closeSheet();
            var miss = list.filter(function (i) { return i.unknown; }).length;
            toast(miss ? 'Gespeichert. ' + miss + ' Eintrag ohne Wert zählt nicht mit.' : 'Gespeichert');
          }),
          h('div', { cls: 'two' }, btn('Als Favorit', '', function () { favSheet({ name: '', protein: P.round1(sum(list)) }, show); }, 'star'),
            meal ? btn('Löschen', 'danger', remove, 'trash') : btn('Verwerfen', '', closeSheet)))
      ]);
    }
    function remove() {
      var a = dayRec(d).meals, i = a.indexOf(meal); a.splice(i, 1); save(); closeSheet();
      toast('Eintrag gelöscht', function () { a.splice(i, 0, meal); change(); });
    }
    function pick(i) {
      var it = list[i], ul = h('ul', { cls: 'list' });
      var q = h('input', { cls: 'field', type: 'search', placeholder: 'Lebensmittel suchen', 'aria-label': 'Lebensmittel suchen', autocomplete: 'off', value: it ? it.name.replace(/ \(.*\)$/, '') : '', on: { input: list_ } });
      function set(n) { if (it) list[i] = n; else list.push(n); show(); }
      function list_() {
        ul.textContent = ''; var fs = q.value.trim().length > 1 ? P.search(q.value, S.favs, 30) : [];
        fs.forEach(function (f) {
          ul.append(h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () {
            var n = P.makeItem(f, it && !it.fav && !f.fav && it.grams ? { n: it.grams, unit: 'g' } : null, null, false); if (it && it.est) n.est = true; set(n);
          } } }, h('span', { cls: 'grow' }, f.n), h('span', { cls: 'muted' }, fmt(f.p) + (f.fav ? ' g je Portion' : ' g je 100 g')))));
        });
        if (!fs.length && q.value.trim().length > 1) ul.append(h('li', { cls: 'empty' }, 'Nichts gefunden. Trag den Wert unten selbst ein.'));
      }
      var own = h('input', { cls: 'field', inputmode: 'decimal', placeholder: 'Eiweiß in Gramm', 'aria-label': 'Eiweiß in Gramm' });
      list_();
      openSheet(it ? 'Lebensmittel ändern' : 'Lebensmittel ergänzen', [q, ul, h('p', { cls: 'muted gap' }, 'Oder den Eiweißwert von der Packung eintragen:'),
        h('div', { cls: 'two gap' }, own, btn('Übernehmen', '', function () {
          var n = number(own.value); if (n === null) { toast('Bitte eine Zahl eintragen.'); return; }
          set({ name: q.value.trim() || 'Eigener Eintrag', p: null, grams: 0, protein: n, est: false, unsure: false, unknown: false, fav: false });
        }))], show);
      if (!it) q.focus();
    }
    show();
  }
  function favSheet(f, back) {
    var name = h('input', { cls: 'field', maxlength: 80, placeholder: 'Zum Beispiel: Mein Shake', value: f.name }), pr = h('input', { cls: 'field', inputmode: 'decimal', value: f.protein === '' ? '' : fmt(f.protein).replace(/\./g, '') });
    openSheet(f.id ? 'Favorit ändern' : 'Neuer Favorit', h('div', { cls: 'stack' }, h('label', {}, 'Name, so wie du ihn sagst', name), h('label', {}, 'Eiweiß je Portion in Gramm', pr),
      btn('Speichern', 'main', function () {
        var n = number(pr.value), t = name.value.trim(); if (!t || n === null) { toast('Bitte Name und Eiweiß eintragen.'); return; }
        if (S.favs.some(function (x) { return x.id !== f.id && P.fold(x.name) === P.fold(t); })) { toast('Diesen Favoriten gibt es schon.'); return; }
        if (f.id) { f.name = t; f.protein = n; } else S.favs.push({ id: L.uid(), name: t, protein: n });
        save(); back(); toast('Favorit gespeichert');
      }),
      f.id ? btn('Löschen', 'danger', function () { var i = S.favs.indexOf(f); S.favs.splice(i, 1); save(); back(); toast('Favorit gelöscht', function () { S.favs.splice(i, 0, f); save(); if (sheet.open) back(); else render(); }); }, 'trash') : null), back);
  }

  // ---------- Sport eintragen ----------
  function sportSheet(d, e, id, back) {
    var s = L.sport(id), min = h('input', { cls: 'field', inputmode: 'numeric', placeholder: 'freiwillig', value: e && e.min ? e.min : '' });
    var km = s.dist ? h('input', { cls: 'field', inputmode: 'decimal', placeholder: 'freiwillig', value: e && e.km ? fmt(s.dist === 'm' ? e.km * 1000 : e.km, 2).replace(/\./g, '') : '' }) : null;
    openSheet(s.name + ', ' + dayName(d), h('div', { cls: 'stack' },
      h('div', { cls: km ? 'two' : '' }, h('label', {}, 'Dauer in Minuten', min), km && h('label', {}, s.dist === 'm' ? 'Strecke in Metern' : 'Strecke in km', km)),
      btn(e ? 'Änderungen speichern' : 'Erledigt', 'main', function () {
        var m = min.value.trim() ? number(min.value) : 0, k = km && km.value.trim() ? number(km.value) : 0;
        if (m === null || k === null) { toast('Bitte nur Zahlen eintragen.'); return; }
        if (s.dist === 'm') k = k / 1000;
        if (e) { e.min = Math.round(m); e.km = k; } else dayRec(d).sports.push({ id: L.uid(), sport: id, min: Math.round(m), km: k });
        save(); closeSheet(); toast(s.name + ' eingetragen');
      }, 'check'),
      e ? btn('Löschen', 'danger', function () { var a = dayRec(d).sports, i = a.indexOf(e); a.splice(i, 1); save(); closeSheet(); toast(s.name + ' gelöscht', function () { a.splice(i, 0, e); change(); }); }, 'trash') : null), back);
  }

  // ---------- Gym ----------
  function exName(id) { var x = L.exercise(S, id); return x ? x.name : 'Übung'; }
  function plain(x) { return fmt(x, 2).replace(/\./g, ''); }
  function setText(s) { return s.kg ? fmt(s.kg, 2) + '\u00a0kg × ' + s.reps : s.reps + '\u00a0Wdh.'; }
  function setsText(a) { return a.map(setText).join(', '); }
  function day3(d) { return dt(d, { day: 'numeric', month: 'short', year: d.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' }); }
  function byName(a, b) { return a.name.localeCompare(b.name, 'de'); }
  function nEx(n) { return n + (n === 1 ? ' Übung' : ' Übungen'); }
  function nSets(n) { return n + (n === 1 ? ' Satz' : ' Sätze'); }
  function clockText() { return duration(Math.max(0, Math.floor((Date.now() - S.active.start) / 60000))); }
  function tick() { var c = document.getElementById('uhr'); if (c && S.active && S.active.start) c.textContent = clockText(); }
  setInterval(tick, 15000); document.addEventListener('visibilitychange', tick);
  function toTraining() { ui.tab = 'training'; if (sheet.open) closeSheet(); else render(); scrollTo(0, 0); }
  function nameSheet(title, value, hintText, done, back) {
    var f = h('input', { cls: 'field', maxlength: 60, value: value, placeholder: hintText });
    openSheet(title, h('div', { cls: 'stack' }, h('label', {}, 'Name', f), btn('Speichern', 'main', function () { var t = f.value.trim(); if (!t) { toast('Bitte einen Namen eintragen.'); return; } done(t); })), back);
  }
  function tplTaken(name, id) { var hit = S.templates.some(function (t) { return t.id !== id && L.key(t.name) === L.key(name); }); if (hit) toast('Diese Vorlage gibt es schon.'); return hit; }

  /** Einstieg über den Knopf „Gym“. */
  function gymSheet(d) {
    var again = function () { gymSheet(d); }, now = d === today(), simple = btn('Ohne Details eintragen', '', function () { sportSheet(d, null, 'gym', again); });
    if (S.active) { openSheet('Gym', h('div', { cls: 'stack' }, h('p', {}, 'Du hast noch ein offenes Training.'), btn('Weiter trainieren', 'main', toTraining), simple)); return; }
    openSheet('Gym, ' + dayName(d), [
      btn(now ? 'Training starten' : 'Training nachtragen', 'main', function () { startTraining(d, null); }),
      S.templates.length ? [h('h2', { cls: 'gap' }, 'Mit Vorlage'), h('ul', { cls: 'list' }, S.templates.slice().sort(byName).map(function (t) {
        return h('li', { cls: 'row' }, h('button', { type: 'button', cls: 'line', on: { click: function () { startTraining(d, t); } } }, h('span', { cls: 'grow' }, h('b', {}, t.name), h('span', { cls: 'muted clip' }, t.ex.map(exName).join(', ')))),
          iconBtn('gear', 'Vorlage ' + t.name + ' ändern', function () { tplSheet(t, again); }));
      }))] : null,
      h('div', { cls: 'stack gap' }, btn('Meine Übungen', '', function () { exList(again); }), simple)
    ]);
  }
  function startTraining(d, t) {
    var now = d === today();
    S.active = { id: L.uid(), date: d, start: now ? Date.now() : 0, last: 0, name: t ? t.name : '', tpl: t ? t.id : '', edit: '', min: 0, ex: [] };
    (t ? t.ex : []).forEach(addEx); save(); toTraining();
    if (!S.active.ex.length) pickSheet();
  }
  function addEx(id) {
    var prev = L.lastTime(S, id, S.active.date, S.active.edit), sets = [];
    for (var i = 0; i < (prev ? prev.sets.length : 3); i++) sets.push({ kg: null, reps: null, done: false });
    S.active.ex.push({ ex: id, sets: sets });
  }
  function inTraining(id) { return S.active ? S.active.ex.filter(function (x) { return x.ex === id; })[0] : null; }

  function viewTraining() {
    var a = S.active, day = a.date === today() ? '' : ' vom ' + day3(a.date);
    return [
      h('header', { cls: 'top' }, h('h1', {}, (a.name || 'Training') + day), a.start ? h('span', { cls: 'uhr', id: 'uhr', 'aria-label': 'Dauer' }, clockText()) : null),
      a.ex.length ? a.ex.map(function (x) { return exCard(x, a); }) : h('section', { cls: 'card' }, h('p', { cls: 'empty' }, 'Füge deine erste Übung hinzu.')),
      h('div', { cls: 'stack' }, btn('Übung hinzufügen', '', pickSheet, 'plus'), btn(a.edit ? 'Änderungen speichern' : 'Training beenden', 'main', finishSheet, 'check'),
        btn(a.edit ? 'Änderungen verwerfen' : 'Training verwerfen', 'danger', function () { S.active = null; ui.tab = 'heute'; change(); scrollTo(0, 0); toast('Verworfen', function () { if (S.active) return; S.active = a; save(); toTraining(); }); }))
    ];
  }
  function exCard(x, a) {
    var prev = L.lastTime(S, x.ex, a.date, a.edit), name = exName(x.ex), kg = [], reps = [];
    function hints() { x.sets.forEach(function (s, i) { var v = s.done ? { kg: null, reps: null } : L.hint(x, i, prev); kg[i].placeholder = v.kg ? plain(v.kg) : '–'; reps[i].placeholder = v.reps ? v.reps : '–'; }); }
    function bad(f) { return f.value.trim() !== '' && number(f.value) === null; }
    var rows = x.sets.map(function (s, i) {
      function field(k, mode, label) {
        var f = h('input', { cls: 'field', inputmode: mode, maxlength: 6, autocomplete: 'off', 'aria-label': 'Satz ' + (i + 1) + ', ' + label + ', ' + name, value: s[k] === null ? '' : plain(s[k]), on: {
          input: function () {
            var v = f.value.trim() ? number(f.value) : null; s[k] = v === null ? null : k === 'kg' ? v : Math.round(v);
            if (s.done && !s.reps) { s.done = false; show(); }
            hints(); save();
          }, focus: function () { f.select(); } } });
        return f;
      }
      kg[i] = field('kg', 'decimal', 'Gewicht in kg'); reps[i] = field('reps', 'numeric', 'Wiederholungen');
      var t = h('span', { cls: 'tick gym' }, icon('check')), b = h('button', { type: 'button', cls: 'chk', 'aria-label': 'Satz ' + (i + 1) + ' geschafft, ' + name, on: { click: function () {
        if (s.done) s.done = false;
        else {
          if (bad(kg[i]) || bad(reps[i])) { toast('Bitte nur Zahlen eintragen.'); return; }
          var v = L.effective(x, i, prev); if (!v.reps) { toast('Trag zuerst die Wiederholungen ein.'); reps[i].focus(); return; }
          s.kg = v.kg || null; s.reps = v.reps; s.done = true; a.last = Date.now();
        }
        change();
      } } }, t);
      var row = h('div', { cls: 'set' }, h('span', { cls: 'no' }, String(i + 1)), h('span', { cls: 'prev' }, prev && prev.sets[i] ? setText(prev.sets[i]) : '–'), kg[i], reps[i], b);
      function show() { row.classList.toggle('done', s.done); b.setAttribute('aria-pressed', String(s.done)); }
      show(); return row;
    });
    hints();
    return h('section', { cls: 'card' },
      h('button', { type: 'button', cls: 'line exh', 'aria-label': name + ', Verlauf und mehr', on: { click: function () { exSheet(x.ex); } } }, h('span', { cls: 'grow' }, h('b', {}, name), h('span', { cls: 'muted clip' }, prev ? 'Zuletzt am ' + day3(prev.date) : 'Zum ersten Mal')), icon('right')),
      h('div', { cls: 'sets' }, h('div', { cls: 'set head' }, h('span', {}, 'Satz'), h('span', {}, 'Letztes Mal'), h('span', {}, 'kg'), h('span', {}, 'Wdh.'), h('span', {})), rows),
      h('div', { cls: 'two gap' }, h('button', { type: 'button', cls: 'btn', disabled: x.sets.length < 2, 'aria-label': 'Letzten Satz entfernen, ' + name, on: { click: function () {
        var s = x.sets.pop(); change(); if (s.done || s.kg !== null || s.reps !== null) toast('Satz entfernt', function () { x.sets.push(s); change(); });
      } } }, 'Satz entfernen'), h('button', { type: 'button', cls: 'btn', 'aria-label': 'Satz hinzufügen, ' + name, on: { click: function () { x.sets.push({ kg: null, reps: null, done: false }); change(); } } }, icon('plus'), 'Satz')));
  }

  /** Übungen auswählen oder neu anlegen. Das Blatt bleibt offen, damit mehrere auf einmal gehen. */
  function pickSheet() {
    var box = h('div', {}), q = h('input', { cls: 'field', maxlength: 60, autocomplete: 'off', placeholder: 'Suchen oder neu anlegen', 'aria-label': 'Übung suchen oder neu anlegen', on: { input: list, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); create(); } } } });
    function create() { var t = q.value.trim(); if (!t) return; var x = L.addExercise(S, t); if (!inTraining(x.id)) addEx(x.id); save(); q.value = ''; list(); }
    function toggle(x) {
      var on = inTraining(x.id);
      if (on && on.sets.some(function (s) { return s.done || s.kg !== null || s.reps !== null; })) { toast('Hier sind schon Sätze eingetragen.'); return; }
      if (on) S.active.ex.splice(S.active.ex.indexOf(on), 1); else addEx(x.id);
      save(); list();
    }
    function list() {
      var t = L.key(q.value), all = S.exercises.filter(function (x) { return !x.gone; }).sort(byName), hit = all.filter(function (x) { return L.key(x.name).indexOf(t) >= 0; });
      box.textContent = '';
      put(box, [t && !all.some(function (x) { return L.key(x.name) === t; }) ? btn('„' + q.value.trim() + '“ anlegen', 'main', create, 'plus') : null,
        hit.length ? h('ul', { cls: 'list' }, hit.map(function (x) {
          var p = L.lastTime(S, x.id, S.active.date, S.active.edit);
          return h('li', {}, h('button', { type: 'button', cls: 'line gym', 'aria-pressed': String(!!inTraining(x.id)), on: { click: function () { toggle(x); } } }, h('span', { cls: 'tick' }, icon('check')), h('span', { cls: 'grow' }, h('b', {}, x.name), h('span', { cls: 'muted clip' }, p ? 'Zuletzt ' + setsText(p.sets) : 'Noch nie gemacht'))));
        })) : all.length || t ? null : h('p', { cls: 'empty' }, 'Tippe den Namen deiner ersten Übung ein, zum Beispiel Bankdrücken.')]);
    }
    openSheet('Übungen auswählen', h('div', { cls: 'stack' }, q, box, btn('Fertig', '', closeSheet))); list();
  }
  function exList(back) {
    var again = function () { exList(back); }, all = S.exercises.filter(function (x) { return !x.gone; }).sort(byName);
    openSheet('Meine Übungen', [all.length ? h('ul', { cls: 'list' }, all.map(function (x) {
      var b = L.best(L.sessions(S, x.id)); return h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () { exSheet(x.id, again); } } }, h('span', { cls: 'grow' }, x.name), b ? h('span', { cls: 'muted' }, setText(b)) : null));
    })) : h('p', { cls: 'empty' }, 'Noch keine Übungen angelegt.'),
      h('div', { cls: 'gap' }, btn('Übung anlegen', '', function () { nameSheet('Neue Übung', '', 'Zum Beispiel: Bankdrücken', function (t) { L.addExercise(S, t); save(); again(); }, again); }, 'plus'))], back);
  }
  /** Verlauf einer Übung. Aus dem Training heraus (ohne back) gibt es dort auch Reihenfolge und Entfernen. */
  function exSheet(id, back) {
    var x = L.exercise(S, id), again = function () { exSheet(id, back); }, past = L.sessions(S, id).reverse(), b = L.best(past), a = back ? null : S.active, me = a && inTraining(id), i = me ? a.ex.indexOf(me) : -1;
    function move(n) { a.ex.splice(i, 1); a.ex.splice(i + n, 0, me); save(); closeSheet(); }
    openSheet(x.name, [
      b ? h('p', { cls: 'note' }, b.kg ? 'Höchstes Gewicht: ' : 'Meiste Wiederholungen: ', h('b', {}, setText(b)), ' am ' + day3(b.date)) : null,
      past.length ? h('ul', { cls: 'list' }, past.map(function (p) { return h('li', { cls: 'line' }, h('span', { cls: 'grow' }, h('b', {}, day3(p.date)), h('span', { cls: 'muted' }, h('br'), setsText(p.sets)))); })) : h('p', { cls: 'empty' }, 'Noch kein fertiges Training mit dieser Übung.'),
      h('div', { cls: 'stack gap' },
        me && a.ex.length > 1 ? h('div', { cls: 'two' }, h('button', { type: 'button', cls: 'btn', disabled: i === 0, on: { click: function () { move(-1); } } }, 'Nach oben'), h('button', { type: 'button', cls: 'btn', disabled: i === a.ex.length - 1, on: { click: function () { move(1); } } }, 'Nach unten')) : null,
        btn('Umbenennen', '', function () { nameSheet('Übung umbenennen', x.name, '', function (t) {
          var o = S.exercises.filter(function (e) { return e.id !== id && L.key(e.name) === L.key(t); })[0];
          if (o) { toast(o.gone ? 'So hieß schon eine gelöschte Übung.' : 'Diese Übung gibt es schon.'); return; }
          x.name = t; save(); again();
        }, again); }),
        me ? btn('Aus dem Training nehmen', 'danger', function () { a.ex.splice(i, 1); save(); closeSheet(); toast(x.name + ' entfernt', function () { if (S.active !== a) return; a.ex.splice(i, 0, me); change(); }); }, 'trash')
          : back ? btn('Übung löschen', 'danger', function () { var ex = JSON.parse(JSON.stringify(S.exercises)), tp = S.templates; L.dropExercise(S, id); save(); back(); toast('Gelöscht. Alte Trainings bleiben.', function () { S.exercises = ex; S.templates = tp; save(); if (sheet.open) back(); else render(); }); }, 'trash') : null)
    ], back);
  }
  function tplSheet(t, back) {
    var again = function () { tplSheet(t, back); };
    openSheet(t.name, [h('ul', { cls: 'list' }, t.ex.map(function (id) { return h('li', { cls: 'line' }, exName(id)); })),
      h('p', { cls: 'muted' }, 'Andere Übungen? Starte mit der Vorlage, ändere das Training und pass sie beim Beenden an.'),
      h('div', { cls: 'stack gap' }, btn('Umbenennen', '', function () { nameSheet('Vorlage umbenennen', t.name, '', function (n) { if (tplTaken(n, t.id)) return; t.name = n; save(); again(); }, again); }),
        btn('Vorlage löschen', 'danger', function () { var i = S.templates.indexOf(t); S.templates.splice(i, 1); save(); back(); toast('Vorlage gelöscht', function () { S.templates.splice(i, 0, t); save(); if (sheet.open) back(); else render(); }); }, 'trash'))], back);
  }

  function finishSheet() {
    var a = S.active, open = 0, filled = [];
    a.ex.forEach(function (x) {
      var prev = L.lastTime(S, x.ex, a.date, a.edit);
      x.sets.forEach(function (s, i) { // graue Vorschläge gehören dazu, sobald im Satz etwas eingetragen ist
        if (s.done) return; var v = L.effective(x, i, prev);
        if ((s.kg !== null || s.reps !== null) && v.reps) filled.push([s, v]); else open++;
      });
    });
    var g = L.gymOf(a), n = L.setCount(g), ids = g.ex.map(function (x) { return x.ex; }), t = a.edit ? null : S.templates.filter(function (x) { return x.id === a.tpl; })[0], adapt = false;
    var count = filled.length ? h('div', { cls: 'note warn stack' }, h('p', {}, nSets(filled.length) + (filled.length === 1 ? ' ist' : ' sind') + ' ausgefüllt, aber nicht abgehakt.'), btn('Mitzählen', '', function () { filled.forEach(function (f) { f[0].kg = f[1].kg || null; f[0].reps = f[1].reps; f[0].done = true; }); save(); finishSheet(); }, 'check')) : null;
    if (!n) { if (count) openSheet('Training beenden', count); else toast('Hake zuerst mindestens einen Satz ab.'); return; }
    var mins = L.trained(a, Date.now()), min = h('input', { cls: 'field', inputmode: 'numeric', placeholder: 'freiwillig', value: mins || '' });
    var name = !t && !a.edit ? h('input', { cls: 'field', maxlength: 60, placeholder: 'Zum Beispiel: Push' }) : null;
    var diff = t && JSON.stringify(ids) !== JSON.stringify(t.ex) ? h('button', { type: 'button', cls: 'line gym', 'aria-pressed': 'false', on: { click: function () { adapt = !adapt; diff.setAttribute('aria-pressed', String(adapt)); } } }, h('span', { cls: 'tick' }, icon('check')), h('span', { cls: 'grow' }, 'Vorlage „' + t.name + '“ an diese Übungen anpassen')) : null;
    openSheet(a.edit ? 'Änderungen speichern' : 'Training beenden', h('div', { cls: 'stack' }, count,
      h('p', {}, h('b', {}, nEx(ids.length) + ', ' + nSets(n)), open ? h('span', { cls: 'muted' }, h('br'), nSets(open) + ' ohne Haken ' + (open === 1 ? 'wird' : 'werden') + ' nicht gespeichert.') : null),
      h('label', {}, 'Dauer in Minuten', min), name && h('label', {}, 'Als Vorlage speichern (freiwillig)', name), diff,
      btn('Speichern', 'main', function () {
        var m = min.value.trim() ? number(min.value) : 0, tn = name ? name.value.trim() : '', e = a.edit ? L.day(S, a.date).sports.filter(function (y) { return y.id === a.edit; })[0] : null;
        if (m === null) { toast('Bitte nur Zahlen eintragen.'); return; }
        if (tn) { if (tplTaken(tn)) return; S.templates.push({ id: L.uid(), name: tn, ex: ids }); g.name = tn; }
        if (adapt) t.ex = ids;
        if (e) { e.gym = g; e.min = Math.round(m); } else dayRec(a.date).sports.push({ id: a.edit || L.uid(), sport: 'gym', min: Math.round(m), km: 0, gym: g });
        S.active = null; ui.tab = 'heute'; ui.date = a.date; save(); closeSheet(); scrollTo(0, 0); toast(a.edit ? 'Geändert' : 'Stark! Training gespeichert.');
      }, 'check')));
  }
  /** Ein fertiges Training ansehen. */
  function trainingSheet(d, e, back) {
    var again = function () { trainingSheet(d, e, back); };
    openSheet((e.gym.name || 'Gym') + ', ' + dayName(d), [
      h('p', { cls: 'muted' }, [e.min ? duration(e.min) : '', nEx(e.gym.ex.length), nSets(L.setCount(e.gym))].filter(Boolean).join(', ')),
      h('ul', { cls: 'list' }, e.gym.ex.map(function (x) { return h('li', { cls: 'line' }, h('span', { cls: 'grow' }, h('b', {}, exName(x.ex)), h('span', { cls: 'muted' }, h('br'), setsText(x.sets)))); })),
      h('div', { cls: 'stack gap' },
        btn('Bearbeiten', '', function () {
          if (S.active) { toast('Beende zuerst dein offenes Training.'); return; }
          S.active = { id: L.uid(), date: d, start: 0, last: 0, name: e.gym.name, tpl: '', edit: e.id, min: e.min, ex: e.gym.ex.map(function (x) { return { ex: x.ex, sets: x.sets.map(function (s) { return { kg: s.kg, reps: s.reps, done: true }; }) }; }) };
          save(); toTraining();
        }),
        btn('Als Vorlage speichern', '', function () { nameSheet('Neue Vorlage', '', 'Zum Beispiel: Push', function (t) {
          var ids = e.gym.ex.map(function (x) { return x.ex; }).filter(function (id) { return !L.exercise(S, id).gone; });
          if (!ids.length) { toast('Die Übungen dieses Trainings sind gelöscht.'); return; }
          if (tplTaken(t)) return; S.templates.push({ id: L.uid(), name: t, ex: ids }); save(); again(); toast('Vorlage gespeichert');
        }, again); }),
        btn('Löschen', 'danger', function () {
          if (S.active && S.active.edit === e.id) { toast('Du bearbeitest dieses Training gerade.'); return; }
          var a = dayRec(d).sports, i = a.indexOf(e); a.splice(i, 1); save(); closeSheet(); toast('Training gelöscht', function () { a.splice(i, 0, e); change(); });
        }, 'trash'))
    ], back);
  }

  // ---------- Kalender ----------
  function ring(level, cls) { return h('span', { cls: 'ring ' + (cls || 'neutral') + (level ? ' s' + level : '') }, level ? icon(level === 2 ? 'double' : 'check') : null); }
  function viewKalender() {
    var t = today(), m = ui.month || t.slice(0, 7), y = +m.slice(0, 4), mo = +m.slice(5) - 1, days = L.monthDays(y, mo), f = ui.filter;
    function move(n) { var x = new Date(y, mo + n, 1); ui.month = L.iso(x).slice(0, 7); render(); }
    var isSport = !!L.sport(f), hits = 0;
    var cells = days.map(function (d) {
      var x = L.day(S, d), lvl = f === 'alle' ? L.status(S, d, t) : (isSport ? x.sports.some(function (e) { return e.sport === f; }) : x.habits[f]) ? 2 : 0;
      if (lvl) hits++;
      var kinds = {}; x.sports.forEach(function (e) { kinds[e.sport] = 1; });
      var ds = f !== 'alle' ? [] : Object.keys(kinds).map(function (k) { return dot(k); }).concat(L.planStates(S, d, t).filter(function (p) { return !p.done; }).map(function (p) { return dot(p.plan.sport, true); }));
      var says = dt(d, { day: 'numeric', month: 'long' }) + ': ' + (f === 'alle' ? ['nichts eingetragen', 'etwas gemacht', 'alles gemacht'][lvl] : lvl ? 'gemacht' : 'nicht gemacht') + Object.keys(kinds).map(function (k) { return ', ' + L.sport(k).name; }).join('');
      return h('button', { type: 'button', cls: 'cell' + (d === t ? ' today' : '') + (d > t ? ' future' : ''), 'aria-label': says, on: { click: function () { daySheet(d); } } },
        f === 'alle' ? ring(lvl) : ring(lvl ? 1 : 0, isSport ? f : 'neutral'), h('span', { cls: 'no' }, String(+d.slice(8))), h('span', { cls: 'dots' }, ds));
    });
    var blanks = []; for (var i = 0; i < L.weekday(days[0]); i++) blanks.push(h('span', {}));
    var st = L.stats(S, days, t);
    function chip(id, name) { return h('button', { type: 'button', cls: 'chip', 'aria-pressed': String(f === id), on: { click: function () { ui.filter = id; render(); } } }, L.sport(id) ? dot(id) : null, name); }
    return [
      h('header', { cls: 'top' }, h('h1', {}, new Date(y, mo, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })), iconBtn('left', 'Vorheriger Monat', function () { move(-1); }), iconBtn('right', 'Nächster Monat', function () { move(1); })),
      h('section', { cls: 'card' }, h('div', { cls: 'cal' }, WD.map(function (w) { return h('span', { cls: 'wd' }, w); }), blanks, cells),
        f === 'alle' ? h('div', { cls: 'legend' }, h('span', {}, ring(1), 'etwas gemacht'), h('span', {}, ring(2), 'alles gemacht'), h('span', {}, dot('neutral', true), 'geplant, offen')) : null,
        h('p', { cls: 'gap' }, f === 'alle' ? st.active + (st.active === 1 ? ' aktiver Tag, ' : ' aktive Tage, ') + st.complete + ' davon komplett' : hits + (hits === 1 ? ' Tag' : ' Tage') + ' mit ' + (isSport ? L.sport(f).name : HABITS.filter(function (b) { return b.id === f; })[0].name))),
      h('div', { cls: 'chips', role: 'group', 'aria-label': 'Filter' }, chip('alle', 'Alles'), L.SPORTS.map(function (s) { return chip(s.id, s.name); }), HABITS.map(function (b) { return chip(b.id, b.name); }))
    ];
  }
  function daySheet(d) {
    var t = today(), x = L.day(S, d), rows = [];
    HABITS.forEach(function (b) { if (d <= t) rows.push(h('li', { cls: 'line' }, h('span', { cls: 'tick' + (x.habits[b.id] ? ' on' : '') }, icon('check')), h('span', { cls: 'grow' }, b.name), x.habits[b.id] ? null : h('span', { cls: 'muted' }, 'offen'))); });
    x.sports.forEach(function (e) {
      var c = [h('span', { cls: 'tick on ' + e.sport }, icon('check')), h('span', { cls: 'grow' }, L.sport(e.sport).name), h('span', { cls: 'muted' }, details(e))];
      rows.push(e.gym ? h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () { trainingSheet(d, e, function () { daySheet(d); }); } } }, c, icon('right'))) : h('li', { cls: 'line' }, c));
    });
    L.planStates(S, d, t).filter(function (p) { return !p.done; }).forEach(function (p) { rows.push(h('li', { cls: 'line' }, h('span', { cls: 'tick' }), h('span', { cls: 'grow' }, L.sport(p.plan.sport).name + ', ' + p.plan.time + ' Uhr'), p.missed ? h('span', { cls: 'tag' }, 'verpasst') : h('span', { cls: 'muted' }, 'geplant'))); });
    openSheet(dt(d, { weekday: 'long', day: 'numeric', month: 'long' }), [
      rows.length ? h('ul', { cls: 'list' }, rows) : h('p', { cls: 'empty' }, 'Noch nichts geplant.'),
      d <= t ? h('p', { cls: 'gap' }, 'Eiweiß: ' + fmt(L.protein(S, d), 0) + ' g') : null,
      h('div', { cls: 'gap' }, d <= t ? btn('Tag bearbeiten', 'main', function () { ui.date = d; ui.tab = 'heute'; closeSheet(); scrollTo(0, 0); }) : btn('Woche planen', 'main', function () { ui.week = L.monday(d); ui.tab = 'planen'; closeSheet(); }))
    ]);
  }

  // ---------- Planen ----------
  function viewPlanen() {
    var t = today(), w = ui.week || (L.weekday(t) === 6 ? L.add(t, 1) : L.monday(t)), days = L.week(w), prevWeek = L.week(L.add(w, -7));
    ui.week = w;
    var plans = S.plans.filter(function (p) { return days.indexOf(p.date) >= 0; }), old = S.plans.filter(function (p) { return prevWeek.indexOf(p.date) >= 0; });
    var fresh = plans.filter(function (p) { return !p.exported && p.date >= t; }), all = plans.filter(function (p) { return p.date >= t; });
    var rel = L.monday(t) === w ? 'Diese Woche' : L.add(L.monday(t), 7) === w ? 'Nächste Woche' : 'Woche';
    return [
      h('header', { cls: 'top' }, h('div', { cls: 'grow' }, h('h1', {}, rel), h('span', { cls: 'muted' }, span(days[0], days[6]))), iconBtn('left', 'Vorherige Woche', function () { ui.week = L.add(w, -7); render(); }), iconBtn('right', 'Nächste Woche', function () { ui.week = L.add(w, 7); render(); })),
      !plans.length && old.length && days[6] >= t ? h('div', { cls: 'gap stack', }, btn('Plan der Vorwoche übernehmen', '', function () {
        var add = old.map(function (p) { return { id: L.uid(), date: L.add(p.date, 7), time: p.time, sport: p.sport, exported: false }; }).filter(function (p) { return p.date >= t; });
        S.plans = S.plans.concat(add); change(); toast(add.length + ' Einheiten übernommen', function () { S.plans = S.plans.filter(function (p) { return add.indexOf(p) < 0; }); change(); });
      }), h('span', {})) : null,
      h('section', { cls: 'card' }, h('ul', { cls: 'list' }, days.map(function (d) {
        return h('li', { cls: 'row' }, h('div', { cls: 'grow' }, h('div', { cls: 'line' }, h('span', { cls: 'grow' }, h('b', {}, dt(d, { weekday: 'long' })), ' ', h('span', { cls: 'muted' }, dt(d, { day: 'numeric', month: 'numeric' }))),
          d >= t ? iconBtn('plus', 'Einheit am ' + dt(d, { weekday: 'long' }) + ' planen', function () { planSheet(null, d); }) : null),
          L.planStates(S, d, t).map(function (p) {
            return h('button', { type: 'button', cls: 'line', on: { click: function () { planSheet(p.plan, d); } } }, dot(p.plan.sport, !p.done), h('span', { cls: 'grow' }, L.sport(p.plan.sport).name), p.missed ? h('span', { cls: 'tag' }, 'verpasst') : p.done ? h('span', { cls: 'muted' }, 'erledigt') : null, h('span', { cls: 'val' }, p.plan.time));
          })));
      }))),
      all.length ? h('section', { cls: 'card' }, h('h2', {}, 'Erinnerungen'),
        h('p', { cls: 'muted' }, fresh.length ? fresh.length + (fresh.length === 1 ? ' Einheit ist' : ' Einheiten sind') + ' noch nicht im Apple-Kalender. Erinnert wirst du um ' + S.settings.morning + ' Uhr und eine Stunde vorher.' : 'Alle geplanten Einheiten sind im Apple-Kalender.'),
        h('div', { cls: 'gap' }, btn(fresh.length ? 'In den Apple-Kalender' : 'Noch einmal übertragen', fresh.length ? 'main' : '', function () {
          var list = fresh.length ? fresh : all;
          if (S.settings.kurzbefehl) calSheet(list); else setupSheet(function () { calSheet(list); });
        }, 'cal'))) : null
    ];
  }
  function planSheet(p, d) {
    var sel = p ? p.sport : null, time = h('input', { cls: 'field', type: 'time', value: p ? p.time : '18:00' });
    var chips = h('div', { cls: 'chips', role: 'group', 'aria-label': 'Sportart' }, L.SPORTS.map(function (s) {
      return h('button', { type: 'button', cls: 'chip', 'aria-pressed': String(sel === s.id), on: { click: function (e) { sel = s.id; chips.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); }); e.currentTarget.setAttribute('aria-pressed', 'true'); } } }, dot(s.id), s.name);
    }));
    var was = p && p.exported, hint = 'Lösch bitte auch die alten Einträge im Apple-Kalender.';
    openSheet(dt(d, { weekday: 'long', day: 'numeric', month: 'long' }), h('div', { cls: 'stack' }, chips, h('label', {}, 'Uhrzeit', time),
      btn(p ? 'Änderungen speichern' : 'Einplanen', 'main', function () {
        if (!sel) { toast('Bitte eine Sportart wählen.'); return; }
        if (!/^\d\d:\d\d/.test(time.value)) { toast('Bitte eine Uhrzeit wählen.'); return; }
        var tm = time.value.slice(0, 5);
        if (p) { if (p.sport !== sel || p.time !== tm) { p.id = L.uid(); p.sport = sel; p.time = tm; p.exported = false; } else was = false; }
        else S.plans.push({ id: L.uid(), date: d, time: tm, sport: sel, exported: false });
        save(); closeSheet(); toast(was ? 'Geändert. ' + hint : 'Eingeplant');
      }),
      p ? btn('Löschen', 'danger', function () { var i = S.plans.indexOf(p); S.plans.splice(i, 1); save(); closeSheet(); toast(was ? 'Gelöscht. ' + hint : 'Gelöscht', function () { S.plans.splice(i, 0, p); change(); }); }, 'trash') : null));
  }

  // ---------- Dateien übergeben ----------
  function download(text, name, type) {
    var u = URL.createObjectURL(new Blob([text], { type: type })), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  function shareable(text, name, types) {
    for (var i = 0; i < types.length; i++) { try { var f = new File([text], name, { type: types[i] }); if (navigator.canShare && navigator.canShare({ files: [f] })) return f; } catch (e) { /* nächster Typ */ } }
    return null;
  }
  /** Einmalige Einrichtung: Der Kurzbefehl muss über Safari geladen werden, die App selbst kann ihn nicht hinzufügen. */
  function setupSheet(next, back) {
    var url = new URL('Fitnessplan.shortcut', location.href).href;
    openSheet('Einmal einrichten', [
      h('p', {}, 'Der Kurzbefehl „Fitnessplan“ trägt deine Einheiten in den Apple-Kalender ein. Alles bleibt auf deinem iPhone.'),
      h('ol', { cls: 'steps gap' }, h('li', {}, 'Tippe auf „In Safari laden“ und bestätige den Download.'), h('li', {}, 'Tippe in Safari auf den Download-Pfeil und dann auf „Fitnessplan“.'), h('li', {}, 'Wähle „Kurzbefehl hinzufügen“. Den Namen bitte nicht ändern.'), h('li', {}, 'Komm hierher zurück.')),
      h('div', { cls: 'stack' },
        h('a', { cls: 'btn main', href: 'x-safari-' + url }, 'In Safari laden'),
        btn('Klappt nicht? Adresse kopieren', '', function () { navigator.clipboard.writeText(url).then(function () { toast('Kopiert. Füge sie oben in Safari ein.'); }, function () { toast('Kopieren hat nicht geklappt.'); }); }),
        btn('Kurzbefehl ist hinzugefügt', '', function () { S.settings.kurzbefehl = true; save(); if (next) next(); else { closeSheet(); toast('Gemerkt'); } }, 'check'))
    ], back);
  }
  function calSheet(list) {
    var again = list.every(function (p) { return p.exported; }), n = list.length + (list.length === 1 ? ' Einheit' : ' Einheiten');
    openSheet('In den Apple-Kalender', [
      again ? h('p', { cls: 'note warn' }, 'Diese Einheiten sind schon eingetragen. Lösch sie vorher im Kalender, sonst stehen sie doppelt drin.') : null,
      h('ol', { cls: 'steps' }, h('li', {}, 'Tippe auf den dunklen Knopf.'), h('li', {}, 'Erlaube beim ersten Mal den Zugriff auf den Kalender.'), h('li', {}, 'Warte auf „Fertig“, komm zurück und bestätige unten.')),
      h('div', { cls: 'stack' },
        h('a', { cls: 'btn main', href: L.auftragUrl(L.auftrag(list, S.settings.morning)) }, icon('cal'), n + ' eintragen'),
        btn(list.length === 1 ? 'Termin ist im Kalender' : 'Termine sind im Kalender', '', function () { list.forEach(function (p) { p.exported = true; }); save(); closeSheet(); toast('Gemerkt'); }, 'check'),
        btn('Kurzbefehl fehlt? Neu einrichten', '', function () { setupSheet(function () { calSheet(list); }, function () { calSheet(list); }); }))
    ]);
  }

  // ---------- Rückblick ----------
  function viewRueckblick() {
    var t = today(), k = ui.kind, a = ui.anchor || t, p = L.period(k, a, t), st = L.stats(S, p.days, t), pr = L.stats(S, p.prev, t);
    function move(n) { if (k === 'week') ui.anchor = L.add(a, 7 * n); else { var x = L.date(a.slice(0, 7) + '-01'); x.setMonth(x.getMonth() + n); ui.anchor = L.iso(x); } render(); }
    function set(kind) { return h('button', { type: 'button', 'aria-pressed': String(k === kind), on: { click: function () { ui.kind = kind; ui.anchor = null; render(); } } }, kind === 'week' ? 'Woche' : 'Monat'); }
    var than = k === 'week' ? 'Vorwoche' : 'Vormonat', cmp = than + (p.running ? ' bis zum gleichen Tag' : '');
    function delta(x, y) { var n = x - y; var w = k === 'week'; return n === 0 ? (w ? 'wie in der ' : 'wie im ') + than : (n > 0 ? '+' : '−') + Math.abs(n) + (w ? ' zur ' : ' zum ') + than; }
    function numBox(n, of, label, prev) { return h('div', {}, h('div', { cls: 'n' }, String(n), of === null ? null : h('small', { cls: 'muted' }, ' von ' + of)), h('div', {}, label), prev === null ? null : h('div', { cls: 'muted' }, delta(n, prev))); }
    var used = L.SPORTS.filter(function (s) { return st.sports[s.id].n || pr.sports[s.id].n; }), hasPrev = pr.active > 0;
    var title = k === 'week' ? (p.running ? 'Diese Woche' : 'Woche') : dt(p.days[0], { month: 'long', year: 'numeric' });
    var s1 = L.streak(S, t, 1), s2 = L.streak(S, t, 2);
    return [
      h('header', { cls: 'top' }, h('div', { cls: 'grow' }, h('h1', {}, title), k === 'week' ? h('span', { cls: 'muted' }, span(p.days[0], p.days[6])) : null), iconBtn('left', 'Früher', function () { move(-1); }), iconBtn('right', 'Später', function () { move(1); }, p.days[p.days.length - 1] >= t)),
      h('div', { cls: 'seg', role: 'group', 'aria-label': 'Zeitraum' }, set('week'), set('month')),
      h('section', { cls: 'card' },
        k === 'week' ? h('div', { cls: 'strip' }, p.days.map(function (d, i) { return h('div', {}, ring(L.status(S, d, t)), WD[i]); })) : null,
        h('div', { cls: 'nums' + (k === 'week' ? ' gap' : '') }, numBox(st.active, st.elapsed, 'aktive Tage', hasPrev ? pr.active : null), numBox(st.complete, st.elapsed, 'komplette Tage', hasPrev ? pr.complete : null),
          numBox(st.morgen, st.elapsed, 'Morgenübungen', hasPrev ? pr.morgen : null), numBox(st.dehnen, st.elapsed, 'Dehnen', hasPrev ? pr.dehnen : null)),
        hasPrev && p.running ? h('p', { cls: 'muted gap' }, 'Verglichen wird mit ' + (k === 'week' ? 'der ' : 'dem ') + cmp + '.') : null),
      h('section', { cls: 'card' }, h('h2', {}, 'Sport'), used.length ? h('ul', { cls: 'list' }, used.map(function (s) {
        var v = st.sports[s.id], o = pr.sports[s.id];
        return h('li', { cls: 'line' }, dot(s.id), h('span', { cls: 'grow' }, h('b', {}, s.name), h('span', { cls: 'muted clip' }, [v.min ? duration(v.min) : '', v.km ? dist(s.id, v.km) : '', hasPrev ? delta(v.n, o.n) : ''].filter(Boolean).join(', '))), h('span', { cls: 'val' }, v.n + '×'));
      })) : h('p', { cls: 'empty' }, 'Noch kein Sport eingetragen.'),
        st.planned ? h('p', { cls: 'gap' }, st.done + ' von ' + st.planned + ' geplanten Einheiten geschafft' + (st.planned > st.done + st.missed.length ? ', ' + (st.planned - st.done - st.missed.length) + ' noch offen' : '')) : null,
        st.missed.length ? h('p', { cls: 'muted' }, 'Verpasst: ' + st.missed.map(function (m) { return L.sport(m.sport).name + ' am ' + dt(m.date, { weekday: 'short', day: 'numeric', month: 'numeric' }); }).join('; ')) : null),
      h('section', { cls: 'card' }, h('h2', {}, 'Serien'), h('div', { cls: 'nums' }, h('div', {}, h('div', { cls: 'n' }, String(s1)), h('div', {}, s1 === 1 ? 'Tag aktiv' : 'Tage am Stück aktiv'), h('div', { cls: 'muted' }, 'Rekord: ' + L.longest(S, t, 1))), h('div', {}, h('div', { cls: 'n' }, String(s2)), h('div', {}, s2 === 1 ? 'Tag komplett' : 'Tage am Stück komplett'), h('div', { cls: 'muted' }, 'Rekord: ' + L.longest(S, t, 2))))),
      h('section', { cls: 'card' }, h('h2', {}, 'Sicherung'), h('p', { cls: 'muted' }, lastBackup()), h('div', { cls: 'gap' }, btn('Sicherung speichern', '', doBackup)))
    ];
  }

  // ---------- Sicherung und Einstellungen ----------
  function lastBackup() { return S.settings.lastBackup ? 'Zuletzt gesichert am ' + dt(S.settings.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : 'Noch nie gesichert.'; }
  function doBackup() {
    var name = 'fitness-sicherung-' + today() + '.json', before = S.settings.lastBackup;
    S.settings.lastBackup = today(); var text = L.backup(S); S.settings.lastBackup = before;
    var f = shareable(text, name, ['application/json', 'text/plain']);
    function ok() { S.settings.lastBackup = today(); save(); if (sheet.open) openSettings(); else render(); toast('Sicherung erstellt'); }
    if (f && /iPhone|iPad|iPod/.test(navigator.userAgent)) navigator.share({ files: [f] }).then(ok, function (e) { if (e.name !== 'AbortError') { download(text, name, 'application/json'); ok(); } });
    else { download(text, name, 'application/json'); ok(); }
  }
  function doRestore(file) {
    file.text().then(function (x) {
      var n; try { n = L.restore(JSON.parse(x)); } catch (e) { toast(e instanceof SyntaxError ? 'Diese Datei ist keine Sicherung.' : e.message); return; }
      var ds = Object.keys(n.days).sort();
      openSheet('Sicherung einspielen?', h('div', { cls: 'stack' }, h('p', {}, ds.length ? 'Die Sicherung enthält ' + ds.length + (ds.length === 1 ? ' Tag' : ' Tage') + ', zuletzt ' + dt(ds[ds.length - 1], { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : 'Die Sicherung enthält noch keine Tage.'), h('p', { cls: 'note warn' }, 'Alle jetzigen Einträge in der App werden ersetzt.'),
        btn('Ersetzen', 'main', function () { var old = S; S = n; save(); closeSheet(); toast('Sicherung eingespielt', function () { S = old; change(); }); }), btn('Abbrechen', '', openSettings)), openSettings);
    });
  }
  function openSettings() {
    var file = h('input', { type: 'file', accept: '.json,application/json', cls: 'sr', tabindex: -1, 'aria-hidden': 'true', on: { change: function () { if (file.files[0]) doRestore(file.files[0]); } } });
    var morning = h('input', { cls: 'field', type: 'time', value: S.settings.morning, on: { change: function () { if (/^\d\d:\d\d/.test(morning.value)) { S.settings.morning = morning.value.slice(0, 5); save(); toast('Gilt für neue Termine'); } } } });
    openSheet('Einstellungen', [
      h('h2', {}, 'Favoriten'), S.favs.length ? h('ul', { cls: 'list' }, S.favs.map(function (f) { return h('li', {}, h('button', { type: 'button', cls: 'line', on: { click: function () { favSheet(f, openSettings); } } }, h('span', { cls: 'grow' }, f.name), h('span', { cls: 'val' }, fmt(f.protein) + ' g'))); })) : h('p', { cls: 'empty' }, 'Lege Gerichte an, die du oft isst.'),
      btn('Favorit anlegen', '', function () { favSheet({ name: '', protein: '' }, openSettings); }, 'plus'),
      h('h2', { cls: 'gap' }, 'Erinnerungen'), h('div', { cls: 'stack gap' }, h('label', {}, 'Erinnerung am Morgen um', morning),
        h('p', {}, 'Für den Sonntag sag einmal zu Siri: „Erinnere mich jeden Sonntag um ' + S.settings.sunday.replace(/^0/, '').replace(':00', '') + ' Uhr an den Wochenrückblick.“'), h('p', { cls: 'muted' }, 'Das ist nur einmal nötig. Du findest sie danach in der App „Erinnerungen“.')),
      h('h2', { cls: 'gap' }, 'Sicherung'), h('p', { cls: 'muted' }, lastBackup() + ' Wähle beim Speichern „In Dateien sichern“ und dann „Auf meinem iPhone“.'),
      h('div', { cls: 'two gap' }, btn('Speichern', '', doBackup), btn('Einspielen', '', function () { file.click(); })), file,
      h('h2', { cls: 'gap' }, 'Deine Daten'), h('p', { cls: 'muted' }, 'Alle Einträge liegen nur auf diesem Gerät. Die App sendet nichts. Löschst du sie vom Home-Bildschirm, sind die Einträge weg.'),
      h('h2', { cls: 'gap' }, 'Nährwerte'), h('p', { cls: 'muted' }, 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0. Lizenz CC BY 4.0, DOI 10.25826/Data20251217-134202-0. Auszug, gerundet. Einzelne Werte wie Proteinpulver sind eigene Richtwerte.'),
      h('p', { cls: 'muted gap' }, 'App-Version 3')
    ]);
  }

  // ---------- Rahmen ----------
  var TABS = [['heute', 'Heute', viewHeute], ['kalender', 'Kalender', viewKalender], ['planen', 'Planen', viewPlanen], ['rueckblick', 'Rückblick', viewRueckblick]];
  function goTab(id) { ui.tab = id; render(); scrollTo(0, 0); }
  function render() {
    var y = scrollY, act = document.activeElement, label = act && view.contains(act) ? act.getAttribute('aria-label') || act.textContent : null, tab;
    if (ui.tab === 'training' && !S.active) ui.tab = 'heute';
    tab = ui.tab === 'training' ? ['training', 'Training', viewTraining] : TABS.filter(function (x) { return x[0] === ui.tab; })[0];
    view.textContent = ''; put(view, tab[2]());
    nav.textContent = ''; TABS.forEach(function (x) { nav.append(h('button', { type: 'button', 'aria-current': x[0] === ui.tab ? 'page' : null, on: { click: function () { if (x[0] === 'heute') ui.date = today(); if (x[0] === 'planen') ui.week = null; if (x[0] === 'kalender') ui.month = null; if (x[0] === 'rueckblick') ui.anchor = null; goTab(x[0]); } } }, icon(x[0]), x[1])); });
    if (label) Array.prototype.some.call(view.querySelectorAll('button'), function (b) { if ((b.getAttribute('aria-label') || b.textContent) === label) { b.focus({ preventScroll: true }); return true; } return false; });
    scrollTo(0, y);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || ui.seen === today()) return;
    if (ui.date === ui.seen) ui.date = today(); // über Nacht offen geblieben
    ui.seen = today(); ui.week = null; if (!sheet.open) render();
  });
  tx('readonly', function (s) { return s.get('state'); }).then(function (x) {
    if (x) S = L.restore({ app: 'fitnessalltag', data: x });
    if (S.active) ui.tab = 'training'; // iOS beendet die App im Hintergrund, danach geht es im Training weiter
    render();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }).catch(function () {
    // Nicht mit leerem Stand weitermachen, sonst würden vorhandene Daten überschrieben.
    view.textContent = ''; view.append(h('div', { cls: 'note warn' }, h('p', {}, 'Deine Daten konnten nicht geladen werden. Schließ die App ganz und öffne sie neu. Es wurde nichts gelöscht.')), btn('Neu laden', 'main', function () { location.reload(); }));
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
