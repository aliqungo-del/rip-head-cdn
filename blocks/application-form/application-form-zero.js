/* ============================================================
   ФОРМА ЗАЯВКИ НА ZERO BLOCK — связка (часть 2 для страницы).
   Файл-источник: blocks/application-form/application-form-zero.js

   Здесь НЕТ разметки полей: их рисует сам Zero Block (элемент form).
   Скрипт делает только то, чего нативная форма не умеет:

     • две панели в одном окне (перелёт влево/вправо, высота окна);
     • «Наименование программы» — свой список с поиском из потока
       /price-data, значение пишется в РОДНОЕ поле program;
     • «Время обучения» — варианты собираются под программу в родной
       select hours;
     • «Сохранить» в согласии: проверяет поля согласия и перекладывает
       их в скрытые поля основной формы (birthdate, address, …), чтобы
       заявка ушла одним письмом через штатный приёмник Тильды;
     • «Отправить» — нажимает родную кнопку отправки формы.

   Родные поля остаются родными: маски, обязательность, приёмники и
   сообщение об успехе — на стороне Тильды.
   ============================================================ */
(function () {
  'use strict';

  if (window.RipAppZero) return;

  var CFG = {
    feedUrl: '/price-data',
    feedTimeout: 9000,
    log: false
  };

  function log() {
    if (CFG.log && window.console) console.log.apply(console, ['[rip-app-zero]'].concat([].slice.call(arguments)));
  }

  function fold(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function mark(text, q) {
    if (!q) return esc(text);
    var i = fold(text).indexOf(fold(q));
    if (i === -1) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.substr(i, q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }

  /* --------------------------------------------------- поток программ --- */
  var HOURS_SEL = [
    '[data-fe-post-field="rip-programm-hours"]',
    '[data-fe-post-field="rip-programm-hours2"]',
    '[data-fe-post-field="rip-programm-hours3"]'
  ];
  var ADDON_SEL = [
    '[data-fe-post-field="rip-programm-addon"]',
    '[data-fe-post-field="rip-programm-addon2"]',
    '[data-fe-post-field="rip-programm-addon3"]'
  ];

  function textIn(root, sel) {
    var el = root && root.querySelector ? root.querySelector(sel) : null;
    if (!el) return '';
    return String(el.textContent || '').replace(/feeds:\S*/gi, ' ').replace(/\s+/g, ' ').trim();
  }

  function parseFeed(html) {
    var doc;
    try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); }
    catch (e) { return []; }
    var posts = doc.querySelectorAll('[data-fe-role="post"]');
    var byKey = {}, out = [];
    for (var i = 0; i < posts.length; i++) {
      var name = textIn(posts[i], '[data-fe-post-field="title"], .rip-feed__title');
      if (!name) continue;
      var type = textIn(posts[i], '[data-fe-post-field="rip-programm-type"]');
      var key = fold(name);
      var item = byKey[key];
      if (!item) { item = { n: name, h: [] }; byKey[key] = item; out.push(item); }
      for (var k = 0; k < HOURS_SEL.length; k++) {
        var m = textIn(posts[i], HOURS_SEL[k]).match(/\d+/);
        if (!m) continue;
        var v = String(parseInt(m[0], 10));
        if (item.h.some(function (x) { return x.v === v; })) continue;
        var addon = textIn(posts[i], ADDON_SEL[k]);
        item.h.push({ v: v, l: v + ' ч' + (type ? ' — ' + type : '') + (addon ? ' · ' + addon : '') });
      }
    }
    return out;
  }

  function fallback() {
    return (window.RIP_APP_PROGRAMS || []).map(function (p) {
      return { n: p.n, h: (p.h || []).map(function (x) { return { v: String(x.v), l: x.l || (x.v + ' ч') }; }) };
    });
  }

  /* ---------------------------------------------------------- элементы --- */
  var block, viewport, panels = [], active = null;
  var formA, formB, progInput, hoursSel, comboList, combo = null;
  var programs = fallback();
  var picked = null;

  function panelIndex(el) { return panels.indexOf(el); }

  function measure() {
    if (!active) return;
    var h = Math.ceil(active.offsetHeight);
    if (!h) return;
    block.style.setProperty('--rip-app-h', h + 'px');
    if (viewport) viewport.style.setProperty('--rip-app-h', h + 'px');
  }

  function show(i) {
    var next = panels[i];
    if (!next || next === active) return;
    var prev = active;
    var forward = !prev || panelIndex(next) > panelIndex(prev);

    block.classList.add('rip-app-no-anim');
    block.style.setProperty('--rip-app-from', prev ? (forward ? '100%' : '-100%') : '0%');
    block.style.setProperty('--rip-app-away', forward ? '-100%' : '100%');

    panels.forEach(function (p) {
      if (p !== prev) p.classList.remove('is-active', 'is-leaving');
    });

    active = next;
    measure();

    requestAnimationFrame(function () {
      panels.forEach(function (p) { p.getBoundingClientRect(); });
      if (prev && prev !== next) { prev.classList.add('is-leaving'); prev.classList.remove('is-active'); }
      next.classList.add('is-active');
      block.classList.remove('rip-app-no-anim');
      setTimeout(measure, 60);
      setTimeout(measure, 520);
    });
  }

  /* ------------------------------------------------- выпадающий список --- */
  function buildCombo() {
    if (!progInput || combo) return;
    var wrap = document.createElement('div');
    wrap.className = 'rip-combo';
    progInput.parentNode.insertBefore(wrap, progInput);
    wrap.appendChild(progInput);

    comboList = document.createElement('div');
    comboList.className = 'rip-combo__list';
    comboList.setAttribute('role', 'listbox');
    wrap.appendChild(comboList);

    combo = { wrap: wrap, list: comboList, active: -1, items: [], open: false };

    progInput.setAttribute('autocomplete', 'off');
    progInput.setAttribute('role', 'combobox');
    progInput.addEventListener('focus', function () { render(true); });
    progInput.addEventListener('input', function () {
      picked = null;
      resetHours();
      render(true);
    });
    progInput.addEventListener('blur', function () {
      setTimeout(function () { if (!wrap.contains(document.activeElement)) close(); }, 120);
      if (!picked && progInput.value.trim()) {
        var hit = findByText(progInput.value);
        if (hit) pickItem(hit);
      }
    });
    progInput.addEventListener('keydown', function (e) { key(e); });
    document.addEventListener('mousedown', function (e) { if (!wrap.contains(e.target)) close(); });
  }

  function render(showIt) {
    if (!combo) return;
    var q = fold(progInput.value);
    var found = programs.filter(function (p) { return !q || fold(p.n).indexOf(q) !== -1; });
    combo.items = found.slice(0, 60);
    comboList.innerHTML = found.length
      ? combo.items.map(function (p, i) {
        var hours = p.h.map(function (x) { return x.v; }).filter(Boolean).join(', ');
        return '<div class="rip-combo__opt" role="option" data-i="' + i + '">' +
          '<span class="rip-combo__name">' + mark(p.n, progInput.value) + '</span>' +
          (hours ? '<span class="rip-combo__hours">' + esc(hours) + ' ч</span>' : '') + '</div>';
      }).join('')
      : '<div class="rip-combo__state">Ничего не найдено</div>';

    comboList.querySelectorAll('.rip-combo__opt').forEach(function (el) {
      el.addEventListener('mousedown', function (e) {
        e.preventDefault();
        var it = combo.items[+el.getAttribute('data-i')];
        if (it) { pickItem(it); close(); }
      });
    });
    if (showIt) open();
  }

  function open() {
    combo.open = true;
    combo.wrap.classList.add('is-open');
    var r = progInput.getBoundingClientRect();
    var below = window.innerHeight - r.bottom;
    var up = below < 260 && r.top > below;
    combo.wrap.classList.toggle('rip-combo_up', up);
    comboList.style.maxHeight = Math.max(140, Math.min(260, (up ? r.top : below) - 24)) + 'px';
  }
  function close() {
    combo.open = false;
    combo.active = -1;
    combo.wrap.classList.remove('is-open');
  }

  function key(e) {
    var n = combo.items.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!combo.open) return render(true); combo.active = n ? (combo.active + 1) % n : -1; hi(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (!combo.open) return render(true); combo.active = n ? (combo.active <= 0 ? n - 1 : combo.active - 1) : -1; hi(); }
    else if (e.key === 'Enter') { if (combo.open && combo.active >= 0) { e.preventDefault(); pickItem(combo.items[combo.active]); close(); } }
    else if (e.key === 'Escape') { if (combo.open) { e.preventDefault(); close(); } }
  }

  function hi() {
    comboList.querySelectorAll('.rip-combo__opt').forEach(function (el, i) {
      el.classList.toggle('is-active', i === combo.active);
    });
  }

  function findByText(text) {
    var q = fold(text);
    if (!q) return null;
    var starts = null, part = null;
    for (var i = 0; i < programs.length; i++) {
      var f = fold(programs[i].n);
      if (f === q) return programs[i];
      if (!starts && f.indexOf(q) === 0) starts = programs[i];
      if (!part && f.indexOf(q) !== -1) part = programs[i];
    }
    return starts || part;
  }

  function pickItem(item) {
    picked = item;
    progInput.value = item.n;
    fillHours(item);
    close();
  }

  function fillHours(item) {
    if (!hoursSel) return;
    hoursSel.innerHTML = '<option value="">' + (item.h.length > 1 ? 'Выберите часы' : 'Часы обучения') + '</option>' +
      item.h.map(function (h) { return '<option value="' + esc(h.v) + '">' + esc(h.l) + '</option>'; }).join('');
    /* ГРАБЛИ: до выбора программы поле заблокировано. Если забыть снять
       атрибут, список часов выглядит живым, но не открывается — клик
       просто ничего не делает. */
    hoursSel.disabled = false;
    hoursSel.removeAttribute('disabled');
    if (item.h.length === 1) hoursSel.value = item.h[0].v;
    hoursSel.dispatchEvent(new Event('change', { bubbles: true }));
    measure();
  }

  /* программа стёрта — часы снова нечего предлагать */
  function resetHours() {
    if (!hoursSel) return;
    hoursSel.innerHTML = '<option value="">Сначала выберите программу</option>';
    hoursSel.disabled = true;
    hoursSel.setAttribute('disabled', 'disabled');
    measure();
  }

  /* -------------------------------------------------------- согласие --- */
  /* Поля согласия называются c_*, а скрытые поля основной формы — без
     префикса (birthdate, address, …). Это соответствие обязательно: с
     префиксом значения не находятся, и заявка уходит без согласия. */
  var CONSENT_MAP = [
    ['c_birth', 'birthdate'],
    ['c_address', 'address'],
    ['c_pass_series', 'pass_series'],
    ['c_pass_number', 'pass_number'],
    ['c_pass_issued', 'pass_issued'],
    ['c_pass_date', 'pass_date'],
    ['c_snils', 'snils']
  ];

  function val(form, name) {
    var el = form && form.querySelector('[name="' + name + '"]');
    return el ? String(el.value || '').trim() : '';
  }

  function markError(name, on) {
    var el = formB && formB.querySelector('[name="' + name + '"]');
    var g = el && el.closest ? el.closest('.t-input-group') : null;
    if (g) g.classList.toggle('is-error', !!on);
  }

  function saveConsent() {
    var bad = [];
    CONSENT_MAP.forEach(function (pair) { if (!val(formB, pair[0])) bad.push(pair[0]); });
    var chk = formB && formB.querySelector('[name="c_confirm"]');
    var ok = chk && (chk.type === 'checkbox' ? chk.checked : !!chk.value);

    CONSENT_MAP.forEach(function (pair) { markError(pair[0], bad.indexOf(pair[0]) !== -1); });
    var chkGroup = chk && chk.closest ? chk.closest('.t-input-group') : null;
    if (chkGroup) chkGroup.classList.toggle('is-error', !ok);

    if (bad.length || !ok) {
      var first = formB && formB.querySelector('.is-error');
      if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return false;
    }

    /* перекладываем в скрытые поля основной формы (имя без префикса c_) */
    CONSENT_MAP.forEach(function (pair) {
      var target = formA.querySelector('[name="' + pair[1] + '"]');
      if (target) target.value = val(formB, pair[0]);
    });
    var consentField = formA.querySelector('[name="consent"]');
    if (consentField) consentField.value = '1';
    return true;
  }

  /* --------------------------------------------------------- отправка --- */
  /* Подсветка незаполненного поля: родная форма показывает свои ошибки
     только на своей кнопке, а у нас кнопка своя — значит и метки ставим сами */
  function markGroup(el, on) {
    var g = el && el.closest ? el.closest('.t-input-group') : null;
    if (g) g.classList.toggle('is-error', !!on);
  }

  function submitMain() {
    var missing = false;

    if (!picked) {
      markGroup(progInput, true);
      progInput.focus();
      if (!combo.open) render(true);
      missing = true;
    } else {
      markGroup(progInput, false);
    }

    if (!hoursSel || !hoursSel.value) {
      markGroup(hoursSel, true);
      if (!missing && hoursSel) hoursSel.focus();
      missing = true;
    } else {
      markGroup(hoursSel, false);
    }

    if (missing) {
      var firstBasic = formA.querySelector('.t-input-group.is-error');
      if (firstBasic) firstBasic.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    var consentField = formA.querySelector('[name="consent"]');
    if (!consentField || consentField.value !== '1') {
      show(1);
      return;
    }

    var native = formA.querySelector('.t-submit') || formA.querySelector('button[type=submit]');
    if (native) native.click();
    else if (formA.requestSubmit) formA.requestSubmit();
  }

  /* ------------------------------------------------------------ запуск --- */
  function init() {
    block = document.querySelector('#rec6450855901, .uc-rip-app');
    if (!block) return;
    /* Тильда рисует Zero Block асинхронно: ждём, пока появятся панели и
       родное поле программы, иначе связка встанет на пустой DOM */
    var ready = block.querySelector('.rip-app-p1') && block.querySelector('[name="program"]');
    if (!ready) {
      init.tries = (init.tries || 0) + 1;
      if (init.tries < 80) setTimeout(init, 100);
      return;
    }
    viewport = block.querySelector('.rip-app__viewport');
    /* порядок в DOM у Zero Block свой (по zindex), поэтому панели берём по классам */
    var p1 = block.querySelector('.rip-app-p1');
    var p2 = block.querySelector('.rip-app-p2');
    panels = [p1 || block.querySelector('.rip-app__panel'), p2].filter(Boolean);

    formA = panels[0] && panels[0].querySelector('form');
    formB = panels[1] && panels[1].querySelector('form');
    progInput = formA && formA.querySelector('[name="program"]');
    hoursSel = formA && formA.querySelector('[name="hours"]');

    /* родные кнопки отправки прячем: у нас свои */
    [].forEach.call(block.querySelectorAll('.tn-form__submit'), function (el) { el.style.display = 'none'; });

    if (panels.length > 1) {
      active = panels[0];
      panels[0].classList.add('is-active');
      measure();
      window.addEventListener('resize', measure);
      window.addEventListener('load', measure);
      /* поля дорисовываются, шрифт догружается — высота меняется */
      [0, 120, 400, 900, 1600].forEach(function (t) { setTimeout(measure, t); });
      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () { measure(); });
        panels.forEach(function (p) { ro.observe(p); });
      }
    }

    buildCombo();
    if (hoursSel) hoursSel.disabled = true;

    /* поток: сразу резерв, потом живой список */
    loadFeed(function () { if (combo) render(false); });

    block.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('.rip-app-next')) { e.preventDefault(); show(1); }
      else if (t.closest && t.closest('.rip-app-back')) { e.preventDefault(); show(0); }
      else if (t.closest && t.closest('.rip-app-save')) { e.preventDefault(); if (saveConsent()) show(0); }
      else if (t.closest && t.closest('.rip-app-submit')) { e.preventDefault(); submitMain(); }
    });

    /* предзаполнение ?program= */
    try {
      var q = new URLSearchParams(location.search).get('program');
      if (q) { var hit = findByText(q); if (hit) pickItem(hit); }
    } catch (err) { /* старые браузеры */ }
  }

  function loadFeed(done) {
    if (!window.XMLHttpRequest) { done(); return; }
    var req = new XMLHttpRequest();
    req.open('GET', CFG.feedUrl + (CFG.feedUrl.indexOf('?') === -1 ? '?' : '&') + '_=' + Date.now(), true);
    req.timeout = CFG.feedTimeout;
    req.onload = function () {
      if (req.status < 200 || req.status >= 300) { done(); return; }
      var list = [];
      try { list = parseFeed(req.responseText); } catch (e) { list = []; }
      if (list.length) { programs = list; log('поток: ' + list.length + ' программ'); }
      done();
    };
    req.onerror = req.ontimeout = function () { done(); };
    try { req.send(); } catch (e) { done(); }
  }

  window.RipAppZero = {
    show: show,
    programs: function () { return programs; },
    saveConsent: saveConsent,
    submit: submitMain,
    measure: measure
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    setTimeout(init, 0);
  }
})();