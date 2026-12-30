/* Datum, Haken, Serien, Rückblick und Kalenderdatei. Ohne Oberfläche, damit alles testbar ist. */
var Logic = (function () {
  'use strict';
  var SPORTS = [
    { id: 'laufen', name: 'Laufen', dist: 'km' }, { id: 'gym', name: 'Gym' }, { id: 'fussball', name: 'Fußball' },
    { id: 'padel', name: 'Padel' }, { id: 'schwimmen', name: 'Schwimmen', dist: 'm' }
  ];
  function sport(id) { return SPORTS.filter(function (s) { return s.id === id; })[0]; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function date(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); } // mittags, damit die Zeitumstellung nicht stört
  function add(s, n) { var d = date(s); d.setDate(d.getDate() + n); return iso(d); }
  function weekday(s) { return (date(s).getDay() + 6) % 7; } // Montag = 0
  function monday(s) { return add(s, -weekday(s)); }
  function range(from, n) { var o = []; for (var i = 0; i < n; i++) o.push(add(from, i)); return o; }
  function week(s) { return range(monday(s), 7); }
  function monthDays(y, m) { return range(y + '-' + pad(m + 1) + '-01', new Date(y, m + 1, 0).getDate()); }

  function day(st, d) { return st.days[d] || { meals: [], habits: {}, sports: [] }; }
  function protein(st, d) { return day(st, d).meals.reduce(function (a, m) { return a + m.items.reduce(function (b, x) { return b + (x.protein || 0); }, 0); }, 0); }
  function plansOn(st, d) { return st.plans.filter(function (p) { return p.date === d; }).sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; }); }
  /** Ordnet jeder Planung höchstens eine Einheit derselben Sportart zu. */
  function planStates(st, d, today) {
    var left = {}; day(st, d).sports.forEach(function (s) { left[s.sport] = (left[s.sport] || 0) + 1; });
    return plansOn(st, d).map(function (p) {
      var done = (left[p.sport] || 0) > 0; if (done) left[p.sport]--;
      return { plan: p, done: done, missed: !done && d < today };
    });
  }
  /** 0 = nichts, 1 = mindestens eine Sache, 2 = Morgenübungen, Dehnen und geplanter Sport erledigt. */
  function status(st, d, today) {
    var x = day(st, d), any = x.habits.morgen || x.habits.dehnen || x.sports.length > 0;
    if (!any) return 0;
    var plans = planStates(st, d, today || d).every(function (p) { return p.done; });
    return x.habits.morgen && x.habits.dehnen && plans ? 2 : 1;
  }
  function streak(st, today, level) {
    var d = today, n = 0;
    if (status(st, d, today) < level) d = add(d, -1); // heute ist noch nicht vorbei
    while (status(st, d, today) >= level) { n++; d = add(d, -1); }
    return n;
  }
  function longest(st, today, level) {
    var ds = Object.keys(st.days).filter(function (d) { return d <= today; }).sort(), best = 0, run = 0, prev = null;
    ds.forEach(function (d) {
      if (status(st, d, today) >= level) { run = prev && add(prev, 1) === d ? run + 1 : 1; prev = d; best = Math.max(best, run); }
      else { run = 0; prev = null; }
    });
    return best;
  }
  function stats(st, days, today) {
    var r = { days: days.length, elapsed: 0, active: 0, complete: 0, morgen: 0, dehnen: 0, planned: 0, done: 0, missed: [], units: 0, sports: {} };
    SPORTS.forEach(function (s) { r.sports[s.id] = { n: 0, min: 0, km: 0 }; });
    days.forEach(function (d) {
      if (d <= today) r.elapsed++;
      var x = day(st, d), s = status(st, d, today);
      if (s > 0) r.active++; if (s === 2) r.complete++;
      if (x.habits.morgen) r.morgen++; if (x.habits.dehnen) r.dehnen++;
      x.sports.forEach(function (e) { var t = r.sports[e.sport]; if (!t) return; r.units++; t.n++; t.min += e.min || 0; t.km += e.km || 0; });
      planStates(st, d, today).forEach(function (p) { r.planned++; if (p.done) r.done++; if (p.missed) r.missed.push(p.plan); });
    });
    return r;
  }
  /** Zeitraum und fairer Vergleich: Läuft er noch, wird nur bis zum gleichen Tag verglichen. */
  function period(kind, anchor, today) {
    var days, prev;
    if (kind === 'week') { days = week(anchor); prev = week(add(days[0], -7)); }
    else {
      var a = date(anchor); days = monthDays(a.getFullYear(), a.getMonth());
      var b = new Date(a.getFullYear(), a.getMonth() - 1, 1); prev = monthDays(b.getFullYear(), b.getMonth());
    }
    var running = days[0] <= today && today < days[days.length - 1];
    if (running) prev = prev.slice(0, days.indexOf(today) + 1);
    return { days: days, prev: prev, running: running };
  }

  // ---------- Kalenderdatei ----------
  function esc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function bytes(c) { var n = c.codePointAt(0); return n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4; }
  function foldLine(l) {
    var out = '', n = 0;
    Array.from(l).forEach(function (c) { var b = bytes(c); if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; });
    return out;
  }
  function stamp(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }
  function local(d, t) { return d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00'; }
  function plusMinutes(d, t, m) { var x = date(d), p = t.split(':'); x.setHours(+p[0], +p[1] + m, 0, 0); return local(iso(x), pad(x.getHours()) + ':' + pad(x.getMinutes())); }
  function alarm(min, text) { return ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(text), 'TRIGGER:' + (min ? '-PT' + min + 'M' : 'PT0M'), 'END:VALARM']; }
  function wrap(events) {
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fitnessalltag//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'].concat(events, ['END:VCALENDAR']).map(foldLine).join('\r\n') + '\r\n';
  }
  /** Minuten vor Beginn: eine Stunde vorher und morgens, falls das früher liegt. */
  function alarms(time, morning) {
    var p = time.split(':'), q = morning.split(':'), before = (+p[0] * 60 + +p[1]) - (+q[0] * 60 + +q[1]);
    return before > 60 ? [before, 60] : [60];
  }
  function ics(plans, morning, now) {
    var ev = [];
    plans.forEach(function (p) {
      var n = sport(p.sport).name;
      ev.push('BEGIN:VEVENT', 'UID:' + p.id + '@fitnessalltag', 'DTSTAMP:' + stamp(now || new Date()), 'DTSTART:' + local(p.date, p.time),
        'DTEND:' + plusMinutes(p.date, p.time, 60), 'SUMMARY:' + esc(n));
      alarms(p.time, morning).forEach(function (m) { ev = ev.concat(alarm(m, n + ' um ' + p.time + ' Uhr')); });
      ev.push('END:VEVENT');
    });
    return wrap(ev);
  }
  function icsSunday(today, time, now) {
    var d = add(monday(today), 6), t = 'Rückblick und Woche planen';
    return wrap(['BEGIN:VEVENT', 'UID:sonntag-' + d + '@fitnessalltag', 'DTSTAMP:' + stamp(now || new Date()), 'DTSTART:' + local(d, time),
      'DTEND:' + plusMinutes(d, time, 20), 'RRULE:FREQ=WEEKLY;BYDAY=SU', 'SUMMARY:' + esc(t)].concat(alarm(0, t), ['END:VEVENT']));
  }

  // ---------- Daten ----------
  function empty() { return { v: 1, days: {}, plans: [], favs: [], settings: { morning: '08:00', sunday: '20:00', lastBackup: null, installHint: true } }; }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function num(x) { return typeof x === 'number' && isFinite(x) && x >= 0 ? x : 0; }
  function str(x, n) { return typeof x === 'string' ? x.slice(0, n || 300) : ''; }
  var D = /^\d{4}-\d{2}-\d{2}$/, H = /^([01]\d|2[0-3]):[0-5]\d$/;
  /** Prüft eine Sicherung und übernimmt nur bekannte Felder. Wirft einen Fehler, wenn sie nicht passt. */
  function restore(o) {
    if (!isObj(o) || o.app !== 'fitnessalltag' || !isObj(o.data) || o.data.v !== 1 || !isObj(o.data.days) || !Array.isArray(o.data.plans) || !Array.isArray(o.data.favs)) throw new Error('Das ist keine Sicherung dieser App.');
    var s = empty(), d = o.data;
    Object.keys(d.days).forEach(function (k) {
      var x = d.days[k]; if (!D.test(k) || !isObj(x)) return;
      s.days[k] = {
        meals: (x.meals || []).filter(isObj).map(function (m) {
          return { id: str(m.id, 40) || uid(), time: H.test(m.time) ? m.time : '12:00', text: str(m.text, 2000), items: (m.items || []).filter(isObj).map(function (i) {
            return { name: str(i.name), p: i.p === null ? null : num(i.p), grams: num(i.grams), protein: num(i.protein), est: !!i.est, unsure: !!i.unsure, unknown: !!i.unknown, fav: !!i.fav };
          }) };
        }),
        habits: { morgen: !!(x.habits || {}).morgen, dehnen: !!(x.habits || {}).dehnen },
        sports: (x.sports || []).filter(function (e) { return isObj(e) && sport(e.sport); }).map(function (e) { return { id: str(e.id, 40) || uid(), sport: e.sport, min: num(e.min), km: num(e.km) }; })
      };
    });
    s.plans = d.plans.filter(function (p) { return isObj(p) && D.test(p.date) && H.test(p.time) && sport(p.sport); }).map(function (p) { return { id: str(p.id, 40) || uid(), date: p.date, time: p.time, sport: p.sport, exported: !!p.exported }; });
    s.favs = d.favs.filter(function (f) { return isObj(f) && str(f.name); }).map(function (f) { return { id: str(f.id, 40) || uid(), name: str(f.name, 80), protein: num(f.protein) }; });
    var t = isObj(d.settings) ? d.settings : {};
    if (H.test(t.morning)) s.settings.morning = t.morning;
    if (H.test(t.sunday)) s.settings.sunday = t.sunday;
    if (D.test(t.lastBackup)) s.settings.lastBackup = t.lastBackup;
    s.settings.installHint = t.installHint !== false;
    return s;
  }
  function backup(st) { return JSON.stringify({ app: 'fitnessalltag', exported: new Date().toISOString(), data: st }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  return { SPORTS: SPORTS, sport: sport, iso: iso, date: date, add: add, weekday: weekday, monday: monday, week: week, monthDays: monthDays, day: day, protein: protein, plansOn: plansOn,
    planStates: planStates, status: status, streak: streak, longest: longest, stats: stats, period: period, ics: ics, icsSunday: icsSunday, alarms: alarms, empty: empty, restore: restore, backup: backup, uid: uid };
})();
