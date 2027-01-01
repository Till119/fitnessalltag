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

  // ---------- Gym ----------
  function key(s) { return String(s).trim().toLowerCase().replace(/\s+/g, ' '); }
  function exercise(st, id) { return st.exercises.filter(function (x) { return x.id === id; })[0] || null; }
  /** Legt eine Übung an. Gibt es den Namen schon, auch gelöscht, wird diese weiterverwendet, damit ihr Verlauf bleibt. */
  function addExercise(st, name) {
    var x = st.exercises.filter(function (e) { return key(e.name) === key(name); })[0];
    if (x) { x.gone = false; return x; }
    x = { id: uid(), name: String(name).trim().replace(/\s+/g, ' '), gone: false }; st.exercises.push(x); return x;
  }
  /** Löscht eine Übung aus Liste und Vorlagen. Kommt sie in Trainings vor, bleibt ihr Name dort lesbar. */
  function dropExercise(st, id) {
    var used = sessions(st, id).length || (st.active && st.active.ex.some(function (x) { return x.ex === id; }));
    if (used) exercise(st, id).gone = true; else st.exercises = st.exercises.filter(function (x) { return x.id !== id; });
    st.templates = st.templates.map(function (t) { return { id: t.id, name: t.name, ex: t.ex.filter(function (x) { return x !== id; }) }; }).filter(function (t) { return t.ex.length; });
  }
  /** Alle Trainings mit einer Übung, ältestes zuerst. Auf Wunsch nur bis zu einem Tag oder bis vor einen Eintrag. */
  function sessions(st, id, until, before) {
    var out = [];
    Object.keys(st.days).sort().some(function (d) {
      if (until && d > until) return true;
      return st.days[d].sports.some(function (e) {
        if (before && e.id === before) return true;
        if (e.gym) e.gym.ex.forEach(function (x) { if (x.ex === id && x.sets.length) out.push({ date: d, sets: x.sets }); });
        return false;
      });
    });
    return out;
  }
  function lastTime(st, id, until, before) { return sessions(st, id, until, before).pop() || null; }
  /** Vorschlag für einen Satz: derselbe Satz vom letzten Mal, sonst der Satz davor. */
  function hint(x, i, prev) {
    if (prev && prev.sets[i]) return { kg: prev.sets[i].kg, reps: prev.sets[i].reps };
    return i > 0 ? effective(x, i - 1, prev) : { kg: null, reps: null };
  }
  function effective(x, i, prev) {
    var s = x.sets[i]; if (s.done) return { kg: s.kg, reps: s.reps };
    var v = hint(x, i, prev); return { kg: s.kg === null ? v.kg : s.kg, reps: s.reps === null ? v.reps : s.reps };
  }
  function best(list) {
    var b = null;
    list.forEach(function (t) { t.sets.forEach(function (s) { var k = s.kg || 0; if (!b || k > (b.kg || 0) || (k === (b.kg || 0) && s.reps > b.reps)) b = { kg: s.kg, reps: s.reps, date: t.date }; }); });
    return b;
  }
  function setCount(g) { return g.ex.reduce(function (n, x) { return n + x.sets.length; }, 0); }
  /** Macht aus dem laufenden Training den fertigen Eintrag. Nur abgehakte Sätze zählen. */
  function gymOf(a) {
    return { name: a.name, ex: a.ex.map(function (x) { return { ex: x.ex, sets: x.sets.filter(function (s) { return s.done; }).map(function (s) { return { kg: s.kg || null, reps: s.reps }; }) }; }).filter(function (x) { return x.sets.length; }) };
  }
  /** Dauer in Minuten. Wer das Beenden vergisst, bekommt die Zeit bis zum letzten Satz. */
  function trained(a, now) { if (!a.start) return a.min || 0; var end = a.last && now - a.last > 30 * 60000 ? a.last : now; return Math.max(0, Math.round((end - a.start) / 60000)); }

  // ---------- Übergabe an den Kurzbefehl ----------
  function clock(d) { return iso(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function plusMinutes(d, t, m) { var x = date(d), p = t.split(':'); x.setHours(+p[0], +p[1] + m, 0, 0); return clock(x); }
  function minutes(t) { var p = t.split(':'); return +p[0] * 60 + +p[1]; }
  /** Eine Zeile je Termin: Art|Beginn|Ende|Titel. T = Training (Erinnerung 1 Stunde vorher), M = Hinweis am Morgen. */
  function auftrag(plans, morning, now) {
    var out = [], days = {}, jetzt = clock(now || new Date());
    plans.slice().sort(function (a, b) { return a.date + a.time < b.date + b.time ? -1 : 1; }).forEach(function (p) {
      out.push(['T', p.date + ' ' + p.time, plusMinutes(p.date, p.time, 60), sport(p.sport).name].join('|'));
      // Morgens nur erinnern, wenn das früher ist als die Erinnerung eine Stunde vorher.
      if (minutes(p.time) - minutes(morning) > 60 && p.date + ' ' + morning > jetzt) (days[p.date] = days[p.date] || []).push(sport(p.sport).name + ' um ' + p.time);
    });
    Object.keys(days).sort().forEach(function (d) { out.push(['M', d + ' ' + morning, plusMinutes(d, morning, 5), 'Heute: ' + days[d].join(', ')].join('|')); });
    return out.join('\n');
  }
  function auftragUrl(text) { return 'shortcuts://run-shortcut?name=Fitnessplan&input=text&text=' + encodeURIComponent(text); }

  // ---------- Daten ----------
  function empty() { return { v: 1, days: {}, plans: [], favs: [], exercises: [], templates: [], active: null, settings: { morning: '08:00', sunday: '20:00', lastBackup: null, installHint: true, kurzbefehl: false } }; }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function num(x) { return typeof x === 'number' && isFinite(x) && x >= 0 ? x : 0; }
  function str(x, n) { return typeof x === 'string' ? x.slice(0, n || 300) : ''; }
  function opt(x) { return typeof x === 'number' && isFinite(x) && x >= 0 ? x : null; }
  function list(x) { return Array.isArray(x) ? x.filter(isObj) : []; }
  var D = /^\d{4}-\d{2}-\d{2}$/, H = /^([01]\d|2[0-3]):[0-5]\d$/;
  /** Prüft eine Sicherung und übernimmt nur bekannte Felder. Wirft einen Fehler, wenn sie nicht passt. */
  function restore(o) {
    if (!isObj(o) || o.app !== 'fitnessalltag' || !isObj(o.data) || o.data.v !== 1 || !isObj(o.data.days) || !Array.isArray(o.data.plans) || !Array.isArray(o.data.favs)) throw new Error('Das ist keine Sicherung dieser App.');
    var s = empty(), d = o.data, seen = {};
    // Gym kam mit Version 3 dazu und fehlt in älteren Ständen.
    s.exercises = list(d.exercises).map(function (x) { return { id: str(x.id, 40), name: str(x.name, 60), gone: !!x.gone }; }).filter(function (x) { return x.id && x.name.trim() && !seen['_' + x.id] && (seen['_' + x.id] = true); });
    function known(x) { return !!seen['_' + str(x, 40)]; }
    function exs(a, map) { return list(a).filter(function (x) { return known(x.ex); }).map(function (x) { return { ex: str(x.ex, 40), sets: list(x.sets).map(map) }; }); }
    function doneSet(y) { return { kg: opt(y.kg) || null, reps: Math.round(num(y.reps)) }; }
    function openSet(y) { var r = opt(y.reps); return { kg: opt(y.kg), reps: r === null ? null : Math.round(r), done: !!y.done && !!r }; }
    s.templates = list(d.templates).map(function (t) { return { id: str(t.id, 40) || uid(), name: str(t.name, 60), ex: (Array.isArray(t.ex) ? t.ex : []).filter(known) }; }).filter(function (t) { return t.name.trim() && t.ex.length; });
    if (isObj(d.active) && D.test(d.active.date)) {
      var a = d.active;
      s.active = { id: str(a.id, 40) || uid(), date: a.date, start: num(a.start), last: num(a.last), name: str(a.name, 60), tpl: str(a.tpl, 40), edit: str(a.edit, 40), min: num(a.min), ex: exs(a.ex, openSet) };
    }
    Object.keys(d.days).forEach(function (k) {
      var x = d.days[k]; if (!D.test(k) || !isObj(x)) return;
      s.days[k] = {
        meals: (x.meals || []).filter(isObj).map(function (m) {
          return { id: str(m.id, 40) || uid(), time: H.test(m.time) ? m.time : '12:00', text: str(m.text, 2000), items: (m.items || []).filter(isObj).map(function (i) {
            return { name: str(i.name), p: i.p === null ? null : num(i.p), grams: num(i.grams), protein: num(i.protein), est: !!i.est, unsure: !!i.unsure, unknown: !!i.unknown, fav: !!i.fav };
          }) };
        }),
        habits: { morgen: !!(x.habits || {}).morgen, dehnen: !!(x.habits || {}).dehnen },
        sports: (x.sports || []).filter(function (e) { return isObj(e) && sport(e.sport); }).map(function (e) { 
          var r = { id: str(e.id, 40) || uid(), sport: e.sport, min: num(e.min), km: num(e.km) };
          if (e.sport === 'gym' && isObj(e.gym)) { r.gym = { name: str(e.gym.name, 60), ex: exs(e.gym.ex, doneSet) }; r.gym.ex.forEach(function (x) { x.sets = x.sets.filter(function (y) { return y.reps > 0; }); }); }
          return r;
        })
      };
    });
    s.plans = d.plans.filter(function (p) { return isObj(p) && D.test(p.date) && H.test(p.time) && sport(p.sport); }).map(function (p) { return { id: str(p.id, 40) || uid(), date: p.date, time: p.time, sport: p.sport, exported: !!p.exported }; });
    s.favs = d.favs.filter(function (f) { return isObj(f) && str(f.name); }).map(function (f) { return { id: str(f.id, 40) || uid(), name: str(f.name, 80), protein: num(f.protein) }; });
    var t = isObj(d.settings) ? d.settings : {};
    if (H.test(t.morning)) s.settings.morning = t.morning;
    if (H.test(t.sunday)) s.settings.sunday = t.sunday;
    if (D.test(t.lastBackup)) s.settings.lastBackup = t.lastBackup;
    s.settings.installHint = t.installHint !== false;
    s.settings.kurzbefehl = t.kurzbefehl === true;
    return s;
  }
  function backup(st) { return JSON.stringify({ app: 'fitnessalltag', exported: new Date().toISOString(), data: st }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  return { SPORTS: SPORTS, sport: sport, iso: iso, date: date, add: add, weekday: weekday, monday: monday, week: week, monthDays: monthDays, day: day, protein: protein, plansOn: plansOn,
    planStates: planStates, status: status, streak: streak, longest: longest, stats: stats, period: period, auftrag: auftrag, auftragUrl: auftragUrl,
    key: key, exercise: exercise, addExercise: addExercise, dropExercise: dropExercise, sessions: sessions, lastTime: lastTime, hint: hint, effective: effective, best: best, setCount: setCount, gymOf: gymOf, trained: trained, empty: empty, restore: restore, backup: backup, uid: uid };
})();
