/* Wandelt gesprochene Sätze in Lebensmittel mit Eiweißwert um. Läuft komplett auf dem Gerät. */
var Parser = (function () {
  'use strict';
  var FOLD = { 'ä': 'a', 'ö': 'o', 'ü': 'u', 'ß': 'ss', 'é': 'e', 'è': 'e', 'ê': 'e', 'á': 'a', 'à': 'a', 'ñ': 'n', 'ç': 'c' };
  function fold(s) { return String(s).normalize('NFC').toLowerCase().replace(/[äöüßéèêáàñç]/g, function (c) { return FOLD[c]; }); }
  var ENDS = ['ern', 'en', 'er', 'es', 'e', 'n', 's'];
  function stem(w) {
    for (var i = 0; i < ENDS.length; i++) {
      var e = ENDS[i];
      if (w.length - e.length >= 4 && w.slice(-e.length) === e) return w.slice(0, -e.length);
    }
    return w;
  }
  function key(tokens) { return stem(tokens.join('')); }
  function words(s) { return fold(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); }

  // ---------- Zahlen und Einheiten ----------
  var ONES = { null: 0, ein: 1, eins: 1, eine: 1, einen: 1, einer: 1, einem: 1, eines: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwolf: 12, dreizehn: 13, vierzehn: 14, funfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 };
  var TENS = { zwanzig: 20, dreissig: 30, vierzig: 40, funfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
  var HALF = { anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5, dreieinhalb: 3.5, dreiviertel: 0.75, viertel: 0.25 };
  function wordNum(w) {
    if (HALF[w]) return HALF[w];
    if (/^halb(e|er|es|en|em)?$/.test(w)) return 0.5;
    if (Object.prototype.hasOwnProperty.call(ONES, w)) return ONES[w];
    if (TENS[w]) return TENS[w];
    var m = /^(.*?)tausend(.*)$/.exec(w);
    if (m) return combine(m[1], m[2], 1000);
    m = /^(.*?)hundert(.*)$/.exec(w);
    if (m) return combine(m[1], m[2], 100);
    m = /^(ein|zwei|drei|vier|funf|sechs|sieben|acht|neun)und(.+)$/.exec(w);
    if (m && TENS[m[2]]) return ONES[m[1]] + TENS[m[2]];
    return null;
  }
  function combine(a, b, f) {
    var x = a ? wordNum(a) : 1, y = b ? wordNum(b.replace(/^und/, '')) : 0;
    return x === null || y === null ? null : x * f + y;
  }
  var UNITS = {};
  function unit(name, list) { list.split(' ').forEach(function (w) { UNITS[w] = name; }); }
  unit('g', 'g gr gramm'); unit('kg', 'kg kilo kilogramm'); unit('ml', 'ml milliliter'); unit('cl', 'cl zentiliter'); unit('l', 'l liter');
  unit('el', 'el essloffel loffel'); unit('tl', 'tl teeloffel'); unit('scheibe', 'scheibe scheiben'); unit('stück', 'stuck stucke stk');
  unit('portion', 'portion portionen'); unit('teller', 'teller tellern'); unit('schüssel', 'schussel schusseln schale schalen');
  unit('becher', 'becher bechern'); unit('glas', 'glas glaser glasern'); unit('tasse', 'tasse tassen'); unit('dose', 'dose dosen');
  unit('packung', 'packung packungen pack packchen paket'); unit('handvoll', 'handvoll'); unit('scoop', 'scoop scoops messloffel');
  unit('riegel', 'riegel'); unit('flasche', 'flasche flaschen'); unit('kugel', 'kugel kugeln'); unit('tafel', 'tafel tafeln'); unit('schuss', 'schuss');
  var METRIC = { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 };
  var GENERIC = { el: 15, tl: 5, scheibe: 30, teller: 300, schüssel: 300, becher: 200, glas: 200, tasse: 150, dose: 200, packung: 200, handvoll: 30, scoop: 30, riegel: 50, flasche: 500, kugel: 50, tafel: 100, schuss: 30 };
  function size(w) {
    if (/^gross(e|er|es|en|em)?$/.test(w)) return 1.3;
    if (/^klein(e|er|es|en|em)?$/.test(w)) return 0.7;
    if (/^doppelt(e|er|es|en)?$/.test(w)) return 2;
    if (w === 'etwas' || w === 'bisschen' || w === 'wenig') return 0.5;
    return null;
  }
  function state(w) {
    if (/^(roh|ungekocht|trocken)(e|er|es|en|em)?$/.test(w)) return 'roh';
    if (/^(gekocht|gegart|gedunstet)(e|er|es|en|em)?$/.test(w)) return 'gekocht';
    if (/^(gebraten|angebraten|gebacken)(e|er|es|en|em)?$/.test(w)) return 'gebraten';
    if (/^gegrillt(e|er|es|en|em)?$/.test(w)) return 'gegrillt';
    if (/^gerauchert(e|er|es|en|em)?$/.test(w)) return 'geräuchert';
    return null;
  }
  var STOP = {};
  ('ich habe hab hatte haben wir heute gestern morgen morgens fruh mittag mittags abend abends nachmittag nachmittags vormittag vormittags nacht nachts zum zur zu ' +
   'fruhstuck mittagessen abendessen abendbrot essen gegessen getrunken gab es gabs noch war waren das der die den dem des davon auch so ungefahr circa ca etwa rund ' +
   'mal nochmal in im auf als snack zwischendurch wieder von vom am um uhr insgesamt jeweils bei mir mich gemacht genommen dabei darauf drauf drin ganz ganze ganzen ganzer ganzes ' +
   'frisch frische frischer frisches frischen lecker leckere leckeren selbstgemacht selbstgemachte selbstgemachten normal normale normalen warm warme kalt kalte bio ' +
   'belegt belegte belegtes belegten bestrichen aus dem an fur nach vor training sport also ja genau ahm ah oh mein meine meinen meinem einfach nur sonst unterwegs hause daheim ' +
   'zuerst zunachst schliesslich gegen spater direkt eben halt noch mehr sowas kein keine keinen nichts bisschen').split(' ').forEach(function (w) { STOP[w] = 1; });
  var SOFT = { und: 1, mit: 1, plus: 1, sowie: 1, dazu: 1, danach: 1, dann: 1, ausserdem: 1, anschliessend: 1, oder: 1 };
  var BREAD = /brot|brötchen|toast|bagel|knäcke|reiswaffel|laugen/i;

  function tokenize(text) {
    var s = ' ' + fold(text).replace(/½/g, ' 0.5 ').replace(/¼/g, ' 0.25 ').replace(/¾/g, ' 0.75 ') + ' ';
    s = s.replace(/(\d),(\d)/g, '$1.$2').replace(/\b1\s*\/\s*2\b/g, '0.5').replace(/\b1\s*\/\s*4\b/g, '0.25').replace(/\b3\s*\/\s*4\b/g, '0.75');
    s = s.replace(/milch\s*(?:mit\s*)?1\.5\s*(?:%|prozent)(?:\s*fett)?/g, 'fettarme milch').replace(/1\.5\s*(?:%|prozent)(?:ige|iger|igen)?\s*(?:fett\s*)?milch/g, 'fettarme milch');
    s = s.replace(/\d+(?:\.\d+)?\s*(?:%|prozent)(?:ige[rsnm]?)?(?:\s*fett)?/g, ' ');
    s = s.replace(/(\d)\s*[-–]\s*(\d)/g, '$1 bis $2').replace(/(\d)([a-z])/g, '$1 $2').replace(/\bhand voll\b/g, 'handvoll');
    s = s.replace(/(\d)\.(\d)/g, '$1§$2').replace(/[,;.!?:\n\r()]+/g, ' | ').replace(/§/g, '.').replace(/[^a-z0-9.|]+/g, ' ');
    return s.trim().split(/\s+/).filter(Boolean);
  }

  // ---------- Nachschlagen ----------
  var baseMap = null, blsFold = null;
  function buildMap(foods, map) {
    foods.forEach(function (f) { f.w.forEach(function (w) { var k = key(words(w)); if (k && !map[k]) map[k] = f; }); });
    return map;
  }
  function favFood(f) { return { n: f.name, p: f.protein, g: 100, u: {}, s: {}, w: [f.name], fav: true, id: f.id }; }
  function dict(favs) {
    if (!baseMap) baseMap = buildMap(COMMON, Object.create(null));
    var own = buildMap((favs || []).map(favFood), Object.create(null));
    return function (k) { return own[k] || baseMap[k] || null; };
  }
  function prepBls() {
    if (!blsFold) blsFold = BLS.map(function (b) { return ' ' + fold(b[0]).replace(/[^a-z0-9]+/g, ' ') + ' '; });
  }
  function search(query, favs, limit) {
    var ts = words(query).map(stem), out = [], seen = {};
    if (!ts.length) return out;
    function add(f, score) { if (!seen[f.n]) { seen[f.n] = 1; out.push({ f: f, s: score }); } }
    (favs || []).forEach(function (f) { var n = ' ' + words(f.name).join(' '); if (ts.every(function (t) { return n.indexOf(t) >= 0; })) add(favFood(f), 1000); });
    COMMON.forEach(function (f) {
      var best = -1;
      [f.n].concat(f.w).forEach(function (w) {
        var n = ' ' + words(w).join(' ');
        if (ts.every(function (t) { return n.indexOf(t) >= 0; })) best = Math.max(best, 500 - n.length + (n.indexOf(' ' + ts[0]) === 0 ? 100 : 0));
      });
      if (best >= 0) add(f, best);
    });
    blsSearch(ts, 60).forEach(function (r) { add(blsFood(r.i), r.s); });
    out.sort(function (a, b) { return b.s - a.s; });
    return out.slice(0, limit || 25).map(function (o) { return o.f; });
  }
  function blsFood(i) { return { n: BLS[i][0], p: BLS[i][1], g: 100, u: {}, s: {}, w: [], bls: 1 }; }
  function blsSearch(ts, limit) {
    prepBls();
    var out = [];
    for (var i = 0; i < blsFold.length; i++) {
      var n = blsFold[i], ok = true, s = 200 - n.length;
      for (var j = 0; j < ts.length; j++) {
        var t = ts[j], at = n.indexOf(t.length < 4 ? ' ' + t + ' ' : t);
        if (at < 0) { ok = false; break; }
        if (n.indexOf(' ' + t) >= 0) s += 30;
        if (n.indexOf(' ' + t) === 0) s += 40;
      }
      if (ok) out.push({ i: i, s: s });
    }
    out.sort(function (a, b) { return b.s - a.s; });
    return out.slice(0, limit);
  }
  function near(a, b) { // höchstens ein Tippfehler
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++e > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
  }
  function guess(tokens) {
    var ts = tokens.map(stem), r = blsSearch(ts, 1);
    if (r.length) return blsFood(r[0].i);
    var k = key(tokens), x;
    if (k.length >= 6) for (x in baseMap) if (x.length >= 6 && near(k, x)) return baseMap[x];
    var best = '';
    for (x in baseMap) if (x.length >= 4 && x.length > best.length && k.length > x.length + 1 && k.slice(-x.length) === x) best = x;
    return best ? baseMap[best] : null;
  }

  // ---------- Mengen ----------
  function round1(x) { return Math.round(x * 10) / 10; }
  function weigh(food, q) {
    if (!q) return { grams: food.g, est: !food.fav };
    if (q.unit && METRIC[q.unit]) return { grams: q.n * METRIC[q.unit], est: false };
    var each;
    if (!q.unit) each = q.counted && food.u['stück'] ? food.u['stück'] : food.g;
    else if (q.unit === 'stück' || q.unit === 'portion' || food.fav) each = food.u[q.unit] || food.g;
    else each = food.u[q.unit] || GENERIC[q.unit] || food.g;
    return { grams: q.n * each * (q.size || 1), est: !food.fav };
  }
  function makeItem(food, q, st, unsure) {
    var w = weigh(food, q), p = st && food.s[st] !== undefined ? food.s[st] : food.p;
    var name = food.n;
    if (st && food.s[st] !== undefined) name = name.replace(/ \(.*\)$/, '') + ' (' + st + ')';
    return { name: name, p: p, grams: round1(w.grams), protein: round1(p * w.grams / 100), est: w.est || !!unsure, unsure: !!unsure, fav: !!food.fav };
  }

  function parse(text, favs) {
    var T = tokenize(text), find = dict(favs), items = [], ignored = [], i = 0;
    var pend = null, st = null, unk = [], skip = false, last = null, breadN = 0;

    function readQty(at) {
      var j = at, n = null, sz = null, counted = false, u = null, t = T[j];
      if (t === undefined) return null;
      function num(w) { return w === undefined ? null : /^\d+(\.\d+)?$/.test(w) ? parseFloat(w) : wordNum(w); }
      if (t === 'paar') { n = 3; j++; counted = true; }
      else {
        var times = /^(.+)mal$/.exec(t), tn = times ? wordNum(times[1]) : null;
        if (tn !== null) { n = tn; j++; counted = true; var after = readQty(j); if (after && after.unit) { after.n *= n; return after; } }
        else {
          n = num(t);
          if (n !== null) {
            j++; counted = true;
            if (n === 1 && T[j] === 'paar') { n = 3; j++; }
            else if (n === 1 && T[j] !== undefined && num(T[j]) !== null && num(T[j]) < 1) { n = num(T[j]); j++; }
            else if (T[j] === 'bis' && num(T[j + 1]) !== null) { n = (n + num(T[j + 1])) / 2; j += 2; }
            else if (T[j] === 'x' || T[j] === 'mal') { var q2 = readQty(j + 1); if (q2 && q2.unit) { q2.n *= n; return q2; } if (T[j] === 'mal' || T[j] === 'x') j++; }
            if (T[j] === 'uhr') return { skip: true, next: j + 1 };
          }
        }
      }
      if (T[j] !== undefined && size(T[j]) !== null) { sz = size(T[j]); j++; }
      if (T[j] !== undefined && num(T[j]) !== null && num(T[j]) < 1 && num(T[j]) > 0) { n = (n || 1) * num(T[j]); j++; }
      if (UNITS[T[j]]) { u = UNITS[T[j]]; j++; }
      if (n === null && sz === null && u === null) return null;
      while (T[j] === 'von' || T[j] === 'vom') j++;
      return { n: n === null ? 1 : n, unit: u, size: sz, counted: counted, next: j };
    }
    function match(at) {
      for (var len = Math.min(5, T.length - at); len > 0; len--) {
        var part = T.slice(at, at + len);
        if (part.indexOf('|') >= 0) continue;
        var f = find(key(part));
        if (f) return { food: f, next: at + len };
      }
      return null;
    }
    function foodFollows(j) {
      while (T[j] !== undefined && (state(T[j]) || size(T[j]) !== null)) j++;
      return T[j] !== undefined && T[j] !== '|' && (!!match(j) || (!SOFT[T[j]] && !STOP[T[j]] && T[j] !== 'ohne' && !readQty(j)));
    }
    function push(food, unsure) {
      var q = pend;
      if (!q && breadN > 1 && food.g <= 30 && !BREAD.test(food.n)) q = { n: breadN, unit: null, size: null, counted: false };
      last = makeItem(food, q, st, unsure); last.food = food; last.hasQty = !!pend; last.st = st;
      if (skip) { skip = false; last = null; } else items.push(last);
      if (BREAD.test(food.n) && pend && !METRIC[pend.unit]) breadN = Math.min(6, Math.round(pend.n));
      pend = null; st = null;
    }
    function flush() {
      if (!unk.length) return;
      var f = guess(unk);
      if (f) push(f, true);
      else if (unk.join('').length > 2) {
        if (!skip) items.push({ name: unk.join(' '), p: null, grams: pend ? round1(weigh({ g: 100, u: {}, s: {} }, pend).grams) : 100, protein: 0, est: true, unsure: true, unknown: true });
        skip = false; pend = null; st = null; last = null;
      } else ignored.push(unk.join(' '));
      unk = [];
    }
    while (i < T.length) {
      var t = T[i];
      if (t === '|') { flush(); pend = null; st = null; skip = false; breadN = 0; last = null; i++; continue; }
      var m = match(i);
      if (m) {
        if (unk.length) { var strong = blsSearch(unk.map(stem), 1).length; if (strong) { var keep = pend; flush(); if (!last) pend = keep; } else { ignored.push(unk.join(' ')); unk = []; } }
        push(m.food, false); i = m.next; continue;
      }
      if (t === 'ohne') { flush(); skip = true; i++; continue; }
      if (SOFT[t]) { flush(); pend = null; st = null; last = null; i++; continue; }
      var s = state(t);
      if (s) {
        if (last && !unk.length && !foodFollows(i + 1)) { var idx = items.indexOf(last), prev = last; if (prev.food.s[s] !== undefined) { var re = makeItem(prev.food, null, s, prev.unsure); re.grams = prev.grams; re.est = prev.est; re.protein = round1(re.p * re.grams / 100); items[idx] = re; re.food = prev.food; re.hasQty = prev.hasQty; last = re; } }
        else st = s;
        i++; continue;
      }
      var q = readQty(i);
      if (q) {
        if (q.skip) { i = q.next; continue; }
        flush();
        if (last && !last.hasQty && !foodFollows(q.next)) {
          var at = items.indexOf(last), upd = makeItem(last.food, q, last.st, last.unsure);
          upd.food = last.food; upd.hasQty = true; items[at] = upd; last = upd;
        } else pend = q;
        i = q.next; continue;
      }
      if (STOP[t]) { i++; continue; }
      unk.push(t); i++;
    }
    flush();
    items.forEach(function (x) { delete x.food; delete x.hasQty; delete x.st; });
    return { items: items, ignored: ignored };
  }
  return { parse: parse, search: search, makeItem: makeItem, fold: fold, round1: round1 };
})();
