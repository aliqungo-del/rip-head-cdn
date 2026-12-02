/* =====================================================================
   ПОДПИСЬ НА ЗАГРУЗКУ СКАНА ДИПЛОМА — сгенерировано, руками не править.
   Пересобрать: node tools/sign-application-upload.mjs
   Папка в хранилище: Заявки/   ·   срок подписи до 2031-12-01
   В файл уезжает только подпись; секретный ключ остаётся в upload-form/.secrets.json.
   ===================================================================== */
window.RIP_APP_UPLOAD = {
  "endpoint": "https://storage.yandexcloud.net",
  "bucket": "rip-documents",
  "folder": "Заявки",
  "maxBytes": 10485760,
  "allowed": [
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/heic",
    "image/heif",
    "image/webp"
  ],
  "fields": {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": "YCAJEKrd0TrbLS6BLgRCOZ7Ci/20261202/ru-central1/s3/aws4_request",
    "X-Amz-Date": "20261202T111808Z",
    "policy": "eyJleHBpcmF0aW9uIjoiMjAzMS0xMi0wMVQxMToxODowOC40MDhaIiwiY29uZGl0aW9ucyI6W3siYnVja2V0IjoicmlwLWRvY3VtZW50cyJ9LFsic3RhcnRzLXdpdGgiLCIka2V5Iiwi0JfQsNGP0LLQutC4LyJdLHsiYWNsIjoicHVibGljLXJlYWQifSx7IlgtQW16LUFsZ29yaXRobSI6IkFXUzQtSE1BQy1TSEEyNTYifSx7IlgtQW16LUNyZWRlbnRpYWwiOiJZQ0FKRUtyZDBUcmJMUzZCTGdSQ09aN0NpLzIwMjYxMjAyL3J1LWNlbnRyYWwxL3MzL2F3czRfcmVxdWVzdCJ9LHsiWC1BbXotRGF0ZSI6IjIwMjYxMjAyVDExMTgwOFoifSxbInN0YXJ0cy13aXRoIiwiJENvbnRlbnQtVHlwZSIsIiJdLHsic3VjY2Vzc19hY3Rpb25fc3RhdHVzIjoiMjAxIn0sWyJjb250ZW50LWxlbmd0aC1yYW5nZSIsMSwxMDQ4NTc2MF1dfQ==",
    "X-Amz-Signature": "b27245ef26065dba44fcb41fc0d430bf3353a3bfbb08fa29c6824c1e9a7091b2",
    "acl": "public-read",
    "success_action_status": "201"
  }
};

/* ============================================================
   ФОРМА ЗАЯВКИ — PDF согласия.
   Файл-источник: blocks/application-form/application-form-pdf.js

   Что делает: собирает документ «Согласие на обработку персональных
   данных» из введённых полей и отдаёт его файлом PDF.

   Почему в браузере, а не функцией Облака: функции проекта публикуются
   в консоли руками, инструментов деплоя в репозитории нет. Здесь PDF
   собирается на месте и заливается в хранилище той же подписью, что и
   скан диплома. Ссылка уходит в скрытое поле consent_pdf.

   Как собирается: текст рисуется на canvas (поэтому кириллица работает
   без встраивания шрифта), страницы упаковываются в PDF как изображения
   A4. Для документа-подписи этого достаточно; при желании PDF можно
   перевести на серверную сборку с текстовым слоем.
   ============================================================ */
(function () {
  'use strict';

  var A4 = { w: 595.28, h: 841.89 };      /* размер страницы в пунктах */
  var DPI = 150;
  var PAGE_W = Math.round(A4.w / 72 * DPI);
  var PAGE_H = Math.round(A4.h / 72 * DPI);
  var MARGIN = Math.round(20 / 25.4 * DPI);   /* 20 мм */

  function fmtDate(d) {
    var p = function (n) { return String(n).length < 2 ? '0' + n : String(n); };
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  /* Разбивка текста на строки по ширине с учётом слов */
  function wrap(ctx, text, maxW) {
    var words = String(text).split(/\s+/);
    var lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width <= maxW || !line) line = test;
      else { lines.push(line); line = words[i]; }
    }
    if (line) lines.push(line);
    return lines;
  }

  /* Основная сборка: массив блоков { text, size, bold, align, gap } */
  function renderPages(blocks) {
    var pages = [];
    var canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    var ctx = canvas.getContext('2d');

    var y = MARGIN;
    var contentW = PAGE_W - MARGIN * 2;

    function newPage() {
      pages.push(canvas);
      canvas = document.createElement('canvas');
      canvas.width = PAGE_W;
      canvas.height = PAGE_H;
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAGE_W, PAGE_H);
      y = MARGIN;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';

    blocks.forEach(function (b) {
      var size = b.size || 24;
      var weight = b.bold ? '600' : '400';
      ctx.font = weight + ' ' + size + 'px "Tilda Sans", Arial, sans-serif';
      ctx.fillStyle = b.color || '#000000';

      var lineH = Math.round(size * 1.45);
      var lines = wrap(ctx, b.text, contentW);

      lines.forEach(function (ln) {
        if (y + lineH > PAGE_H - MARGIN) newPage();
        var x = MARGIN;
        if (b.align === 'center') x = Math.round((PAGE_W - ctx.measureText(ln).width) / 2);
        ctx.font = weight + ' ' + size + 'px "Tilda Sans", Arial, sans-serif';
        ctx.fillStyle = b.color || '#000000';
        ctx.fillText(ln, x, y);
        y += lineH;
      });
      y += b.gap == null ? Math.round(size * 0.55) : b.gap;
    });

    pages.push(canvas);
    return pages;
  }

  /* --- минимальный PDF: страницы как JPEG-картинки A4 --- */
  function dataUrlToBytes(dataUrl) {
    var bin = atob(dataUrl.split(',')[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function buildPdf(pages, title) {
    var enc = new TextEncoder();
    var chunks = [];
    var offsets = [];
    var size = 0;

    function push(part) {
      var bytes = typeof part === 'string' ? enc.encode(part) : part;
      chunks.push(bytes);
      size += bytes.length;
    }

    var objs = [];
    var images = pages.map(function (cv) { return cv.toDataURL('image/jpeg', 0.92); });

    /* нумерация объектов:
       1 каталог, 2 страницы, затем на каждую страницу: Page + Contents + Image */
    var pageIds = [];
    var nextId = 3;

    images.forEach(function () {
      pageIds.push({ page: nextId, content: nextId + 1, image: nextId + 2 });
      nextId += 3;
    });

    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = '<< /Type /Pages /Count ' + images.length + ' /Kids [' +
      pageIds.map(function (p) { return p.page + ' 0 R'; }).join(' ') + '] >>';

    var pdfPages = [];
    images.forEach(function (dataUrl, i) {
      var id = pageIds[i];
      var bytes = dataUrlToBytes(dataUrl);
      objs[id.page] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + A4.w + ' ' + A4.h + '] ' +
        '/Resources << /XObject << /Im' + i + ' ' + id.image + ' 0 R >> >> /Contents ' + id.content + ' 0 R >>';
      var content = 'q ' + A4.w + ' 0 0 ' + A4.h + ' 0 0 cm /Im' + i + ' Do Q';
      objs[id.content] = '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
      pdfPages.push({ id: id.image, bytes: bytes, index: i });
    });

    push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');

    var maxId = nextId - 1;
    for (var n = 1; n <= maxId; n++) {
      if (objs[n] === undefined) continue;
      offsets[n] = size;
      push(n + ' 0 obj\n' + objs[n] + '\nendobj\n');
      /* картинки дописываем сразу после их объекта */
      var img = pdfPages.filter(function (p) { return p.id === n; })[0];
      if (img) {
        offsets[n] = offsets[n];
      }
    }

    /* Изображения — отдельными объектами (нужно потоковые данные) */
    pdfPages.forEach(function (p) {
      offsets[p.id] = size;
      push(p.id + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + PAGE_W +
        ' /Height ' + PAGE_H + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 ' +
        '/Filter /DCTDecode /Length ' + p.bytes.length + ' >>\nstream\n');
      push(p.bytes);
      push('\nendstream\nendobj\n');
    });

    /* информация о документе */
    var infoId = maxId + 1;
    offsets[infoId] = size;
    push(infoId + ' 0 obj\n<< /Title (' + (title || 'Consent') + ') /Producer (RIPP form) >>\nendobj\n');

    var xrefStart = size;
    var count = infoId + 1;
    var xref = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
    for (var k = 1; k < count; k++) {
      var off = offsets[k] === undefined ? 0 : offsets[k];
      xref += ('0000000000' + off).slice(-10) + ' 00000 n \n';
    }
    push(xref);
    push('trailer\n<< /Size ' + count + ' /Root 1 0 R /Info ' + infoId + ' 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n');

    var total = new Uint8Array(size);
    var at = 0;
    chunks.forEach(function (c) { total.set(c, at); at += c.length; });
    return total;
  }

  /* --- текст согласия из данных формы --- */
  function consentBlocks(v) {
    var today = fmtDate(new Date());
    var fio = [v.lastname, v.firstname, v.middlename].filter(Boolean).join(' ');
    return [
      { text: 'Согласие на обработку персональных данных', size: 30, bold: true, align: 'center', gap: 18 },
      { text: 'АНО ДПО «Региональный институт профессиональной переподготовки»', size: 20, color: '#555555', align: 'center', gap: 26 },

      { text: 'Я, ' + (fio || '____________________') + ', дата рождения ' + (v.birthdate || '________') +
        ', зарегистрирован(а) по адресу: ' + (v.address || '____________________') + '.', size: 22, gap: 14 },

      { text: 'Документ, удостоверяющий личность: паспорт серия ' + (v.pass_series || '____') +
        ' № ' + (v.pass_number || '______') + ', выдан ' + (v.pass_issued || '____________________') +
        ' ' + (v.pass_date || '________') + ' г. Номер СНИЛС: ' + (v.snils || '___________').trim() + '.', size: 22, gap: 18 },

      { text: 'Даю свое согласие на обработку в АНО ДПО «РИПП» моих персональных данных, относящихся исключительно к перечисленным ниже категориям персональных данных: фамилия, имя, отчество; дата рождения; адрес регистрации по месту жительства; тип документа, удостоверяющего личность; данные документа, удостоверяющего личность; номер СНИЛС.', size: 22, gap: 14 },

      { text: 'Настоящее согласие предоставляется мной на осуществление действий в отношении моих персональных данных, включая (без ограничения) сбор, систематизацию, накопление, хранение, уточнение (обновление, изменение), использование, передачу третьим лицам для осуществления действий по обмену информацией, обезличивание, блокирование персональных данных, а также осуществление любых иных действий, предусмотренных действующим законодательством Российской Федерации.', size: 22, gap: 14 },

      { text: 'Я проинформирован, что Автономная некоммерческая организация дополнительного профессионального образования «Региональный институт профессиональной переподготовки» (АНО ДПО «РИПП») гарантирует обработку моих персональных данных в соответствии с действующим законодательством Российской Федерации как неавтоматизированным, так и автоматизированным способами.', size: 22, gap: 14 },

      { text: 'Данное согласие действует до достижения целей обработки персональных данных или в течение срока хранения информации.', size: 22, gap: 14 },
      { text: 'Данное согласие может быть отозвано в любой момент по моему письменному заявлению.', size: 22, gap: 26 },

      { text: 'Я подтверждаю, что, давая согласие на обработку персональных данных, я действую по собственной воле и в своих интересах.', size: 22, gap: 34 },

      { text: 'Дата: ' + today + '                                        Подпись: ______________________', size: 22, gap: 10 },
      { text: 'Программа обучения: ' + (v.program || '____________________'), size: 20, color: '#555555', gap: 6 },
      { text: 'Время обучения: ' + (v.hours ? v.hours + ' ч' : '________'), size: 20, color: '#555555', gap: 6 },
      { text: 'Заявка подана через сайт slav-institut.ru', size: 18, color: '#777777', gap: 0 }
    ];
  }

  function makeConsentPdf(values) {
    var pages = renderPages(consentBlocks(values));
    return buildPdf(pages, 'Consent');
  }

  window.RipAppPdf = {
    make: makeConsentPdf,
    blocks: consentBlocks,
    pageSize: { w: PAGE_W, h: PAGE_H }
  };
})();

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
    syncHoursUI();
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
    /* Подсказка-заглушка не должна быть выбираемой: disabled + hidden
       убирают её из раскрытого списка, но оставляют текстом в поле. */
    hoursSel.innerHTML = '<option value="" disabled hidden>' +
        (item.h.length > 1 ? 'Выберите часы' : 'Часы обучения') + '</option>' +
      item.h.map(function (h) { return '<option value="' + esc(h.v) + '">' + esc(h.l) + '</option>'; }).join('');

    /* ГРАБЛИ: до выбора программы поле заблокировано. Если забыть снять
       атрибут, список часов выглядит живым, но не открывается. */
    hoursSel.disabled = false;
    hoursSel.removeAttribute('disabled');
    hoursSel.classList.remove('is-empty');

    if (item.h.length === 1) {
      hoursSel.value = item.h[0].v;
      hoursSel.classList.remove('is-empty');
    } else {
      hoursSel.value = '';
      hoursSel.classList.add('is-empty');
    }
    hoursSel.dispatchEvent(new Event('change', { bubbles: true }));
    syncHoursUI();
    if (hoursWrap && hoursWrap.classList.contains('is-open')) renderHours();
    measure();
  }

  /* программа стёрта — часы снова нечего предлагать */
  function resetHours() {
    if (!hoursSel) return;
    hoursSel.innerHTML = '<option value="" selected>Сначала выберите программу</option>';
    hoursSel.disabled = true;
    hoursSel.setAttribute('disabled', 'disabled');
    hoursSel.classList.add('is-empty');
    syncHoursUI();
    closeHours();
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

  /* ---------------------------------- свой список часов ---
     Родной <select> прячем: он остаётся в форме (значение уходит в заявку),
     а человек видит такой же список, как у выбора программы. */
  var hoursWrap = null, hoursBtn = null, hoursList = null;

  function buildHoursCombo() {
    if (!hoursSel || hoursWrap) return;

    hoursWrap = document.createElement('div');
    hoursWrap.className = 'rip-combo rip-hours';

    hoursBtn = document.createElement('button');
    hoursBtn.type = 'button';
    hoursBtn.className = 'rip-hours__control is-empty';
    hoursBtn.setAttribute('aria-haspopup', 'listbox');
    hoursBtn.setAttribute('aria-expanded', 'false');
    hoursBtn.innerHTML = '<span class="rip-hours__text">Сначала выберите программу</span>' +
      '<svg class="rip-hours__arrow" width="12" height="7" viewBox="0 0 12 7" aria-hidden="true">' +
      '<path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round"/></svg>';

    hoursList = document.createElement('div');
    hoursList.className = 'rip-combo__list';
    hoursList.setAttribute('role', 'listbox');

    hoursWrap.appendChild(hoursBtn);
    hoursWrap.appendChild(hoursList);

    /* ГРАБЛИ: у Тильды select живёт внутри .t-select__wrapper, который сам
       рисует рамку и свою стрелку. Когда мы переносим select к себе, пустая
       обёртка остаётся и даёт прямоугольник поверх нашей стрелки. Поэтому
       ставим свой блок СНАРУЖИ обёртки, а обёртку прячем. */
    var tilda = hoursSel.closest ? hoursSel.closest('.t-select__wrapper') : null;
    var host = tilda ? tilda.parentNode : hoursSel.parentNode;
    host.insertBefore(hoursWrap, tilda || hoursSel);
    if (tilda) tilda.style.display = 'none';

    hoursWrap.appendChild(hoursSel);
    hoursSel.classList.add('rip-hours__native');

    hoursBtn.addEventListener('click', function (e) {
      e.preventDefault();
      if (hoursBtn.disabled) return;
      if (hoursWrap.classList.contains('is-open')) closeHours();
      else openHours();
    });
    hoursBtn.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeHours(); return; }
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!hoursWrap.classList.contains('is-open')) openHours();
      }
    });
    document.addEventListener('mousedown', function (e) {
      if (hoursWrap && !hoursWrap.contains(e.target)) closeHours();
    });
  }

  function openHours() {
    if (!hoursWrap) return;
    renderHours();
    hoursWrap.classList.add('is-open');
    hoursBtn.setAttribute('aria-expanded', 'true');
    var r = hoursBtn.getBoundingClientRect();
    var below = window.innerHeight - r.bottom;
    var up = below < 220 && r.top > below;
    hoursWrap.classList.toggle('rip-combo_up', up);
    hoursList.style.maxHeight = Math.max(120, Math.min(260, (up ? r.top : below) - 24)) + 'px';
  }

  function closeHours() {
    if (!hoursWrap) return;
    hoursWrap.classList.remove('is-open');
    hoursBtn.setAttribute('aria-expanded', 'false');
  }

  function renderHours() {
    if (!hoursList || !hoursSel) return;
    var opts = [].filter.call(hoursSel.options, function (o) { return !o.disabled; });
    hoursList.innerHTML = opts.length
      ? opts.map(function (o) {
        var on = o.value === hoursSel.value;
        return '<div class="rip-combo__opt' + (on ? ' is-active' : '') + '" role="option" data-v="' +
          esc(o.value) + '"><span class="rip-combo__name">' + esc(o.textContent.trim()) + '</span></div>';
      }).join('')
      : '<div class="rip-combo__state">Сначала выберите программу</div>';

    hoursList.querySelectorAll('.rip-combo__opt').forEach(function (el) {
      el.addEventListener('mousedown', function (e) {
        e.preventDefault();
        hoursSel.value = el.getAttribute('data-v');
        hoursSel.dispatchEvent(new Event('change', { bubbles: true }));
        syncHoursUI();
        closeHours();
        measure();
      });
    });
  }

  /* текст на кнопке и её состояние */
  function syncHoursUI() {
    if (!hoursBtn) return;
    var empty = !hoursSel.value;
    var label = 'Часы обучения';
    if (!empty) {
      for (var i = 0; i < hoursSel.options.length; i++) {
        if (hoursSel.options[i].value === hoursSel.value) { label = hoursSel.options[i].textContent.trim(); break; }
      }
    } else if (hoursSel.options.length && hoursSel.options[0].disabled) {
      label = 'Выберите часы';
    } else if (hoursSel.options.length) {
      label = hoursSel.options[0].textContent.trim();
    }
    hoursBtn.querySelector('.rip-hours__text').textContent = label;
    hoursBtn.classList.toggle('is-empty', empty);
    hoursBtn.disabled = !!hoursSel.disabled;
    hoursBtn.classList.toggle('is-disabled', !!hoursSel.disabled);
  }
  /* ---------------- общий помощник загрузки в хранилище ----------------
     Один и тот же путь для скана диплома и для PDF согласия. */
  function stampNow() {
    var d = new Date();
    var pad = function (n) { return String(n).length < 2 ? '0' + n : String(n); };
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() +
           ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function postToStorage(blob, key, cb) {
    var cfgU = window.RIP_APP_UPLOAD;
    if (!cfgU || !blob) return cb(null, 0);
    var fd = new FormData();
    Object.keys(cfgU.fields).forEach(function (k) { fd.append(k, cfgU.fields[k]); });
    fd.append('key', key);
    fd.append('Content-Type', blob.type || 'application/octet-stream');
    fd.append('file', blob, key.split('/').pop());

    var xhr = new XMLHttpRequest();
    xhr.open('POST', cfgU.endpoint + '/' + cfgU.bucket, true);
    xhr.onload = function () {
      if (xhr.status >= 200 && xhr.status < 300) {
        cb(cfgU.endpoint + '/' + cfgU.bucket + '/' + key.split('/').map(encodeURIComponent).join('/'), xhr.status);
      } else {
        cb(null, xhr.status);
      }
    };
    xhr.onerror = function () { cb(null, 0); };
    try { xhr.send(fd); } catch (e) { cb(null, 0); }
  }

  /* ---------------- PDF согласия ----------------
     Собирается из полей согласия и уезжает в хранилище отдельным файлом
     (скан диплома остаётся своим файлом — склеивать не нужно). */
  function buildConsentPdf() {
    return new Promise(function (resolve) {
      if (!window.RipAppPdf || !formB) return resolve(null);

      var v = {
        lastname: val(formA, 'lastname'), firstname: val(formA, 'firstname'), middlename: val(formA, 'middlename'),
        program: val(formA, 'program'), hours: val(formA, 'hours'),
        birthdate: val(formB, 'c_birth'), address: val(formB, 'c_address'),
        pass_series: val(formB, 'c_pass_series'), pass_number: val(formB, 'c_pass_number'),
        pass_issued: val(formB, 'c_pass_issued'), pass_date: val(formB, 'c_pass_date'),
        snils: val(formB, 'c_snils')
      };

      /* Если в <head> страницы указан адрес облачной функции — PDF собирает
         она (текст в документе будет настоящий, с текстовым слоем).
         Если адреса нет или функция не ответила — собираем в браузере. */
      var api = window.RIP_APP_CONSENT_API || '';
      if (api) {
        fetch(api, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: v, format: window.RIP_APP_CONSENT_FORMAT || 'pdf' })
        })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !data.pdf) throw new Error('пустой ответ');
            var fmt = data.format === 'docx' ? 'docx' : 'pdf';
            var bin = atob(data.pdf);
            var arr = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            uploadPdf(new Blob([arr], { type: fmt === 'docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/pdf' }), resolve, fmt);
          })
          .catch(function (e) {
            if (window.console) console.warn('[rip-app] функция PDF недоступна, собираю в браузере: ' + e.message);
            localPdf(v, resolve);
          });
        return;
      }
      localPdf(v, resolve);
    });
  }

  function localPdf(v, resolve) {
    var bytes;
    try { bytes = window.RipAppPdf.make(v); }
    catch (e) { if (window.console) console.error('[rip-app] PDF: ' + e.message); return resolve(null); }
    uploadPdf(new Blob([bytes], { type: 'application/pdf' }), resolve, 'pdf');
  }

  function uploadPdf(blob, resolve, fmt) {
    var ext = fmt === 'docx' ? 'docx' : 'pdf';
    if (!uploadStamp) uploadStamp = stampNow();
    var key = window.RIP_APP_UPLOAD.folder + '/' + uploadStamp + '/согласие.' + ext;
    var key = window.RIP_APP_UPLOAD.folder + '/' + uploadStamp + '/согласие.pdf';
    postToStorage(blob, key, function (url, status) {
      var field = formA && formA.querySelector('[name="consent_pdf"]');
      if (url && field) field.value = url;
      if (!url && window.console) console.error('[rip-app] PDF не загрузился, статус ' + status);
      resolve(url);
    });
  }
  /* ------------------------------------------------- загрузка скана --- */
  /* Файл идёт из браузера прямо в Object Storage подписью: на сервер сайта
     ничего не попадает. В заявку уезжает только ссылка — в скрытое поле
     diploma основной формы. */
  var drop = null, fileInput = null, dropTitle = null, dropHint = null, uploading = false;
  /* папка и имя файла фиксируются на первой загрузке — замена идёт в тот же объект */
  var uploadStamp = '', uploadName = '';

  function uid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  function dropTitleReset() {
    if (dropTitle) dropTitle.textContent = 'Выбрать файл';
    if (dropHint) dropHint.textContent = 'PDF, JPG или PNG, до 10 МБ';
  }

  function dropFail(msg) {
    uploading = false;
    drop.classList.remove('is-busy');
    drop.classList.add('is-error');
    if (dropHint) dropHint.textContent = msg;
    if (dropTitle) dropTitle.textContent = 'Выбрать файл';
  }

  function uploadFile(file) {
    var cfgU = window.RIP_APP_UPLOAD;
    if (!cfgU || uploading || !file) return;

    var okType = (cfgU.allowed || []).indexOf(file.type) !== -1 ||
                 /\.(pdf|jpe?g|png|heic|heif|webp)$/i.test(file.name);
    if (!okType) return dropFail('Можно PDF, JPG или PNG');
    if (file.size > cfgU.maxBytes) return dropFail('Файл больше 10 МБ');

    uploading = true;
    drop.classList.remove('is-error');
    drop.classList.add('is-busy');
    if (dropTitle) dropTitle.textContent = 'Загружаем…';
    if (dropHint) dropHint.textContent = 'Подождите немного';

    var m = file.name.match(/\.([a-z0-9]+)$/i);
    var ext = (m ? m[1] : 'bin').toLowerCase();

    /* Каждая заявка — своя папка с точным временем первой загрузки:
         Заявки/02.12.2026 14:39/скан.pdf
       Время фиксируется на первой загрузке и НЕ меняется при замене файла:
       иначе замена создавала бы вторую папку и второй файл. */
    if (!uploadStamp) {
      var d = new Date();
      var pad = function (n) { return String(n).length < 2 ? '0' + n : String(n); };
      uploadStamp = pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() +
                    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
    var surname = formA && formA.querySelector('[name="lastname"]');
    surname = surname ? String(surname.value || '').trim().replace(/[\\/:*?"<>|]+/g, '').slice(0, 40) : '';

    /* Имя файла тоже постоянное: замена перезаписывает тот же объект,
       поэтому в хранилище не копится мусор. */
    if (!uploadName) uploadName = (surname || 'документ');

    var key = cfgU.folder + '/' + uploadStamp + '/' + uploadName + '.' + ext;

    var fd = new FormData();
    Object.keys(cfgU.fields).forEach(function (k) { fd.append(k, cfgU.fields[k]); });
    fd.append('key', key);
    fd.append('Content-Type', file.type || 'application/octet-stream');
    fd.append('file', file);

    var xhr = new XMLHttpRequest();
    xhr.open('POST', cfgU.endpoint + '/' + cfgU.bucket, true);
    xhr.onload = function () {
      uploading = false;
      drop.classList.remove('is-busy');
      if (xhr.status >= 200 && xhr.status < 300) {
        var url = cfgU.endpoint + '/' + cfgU.bucket + '/' +
                  key.split('/').map(encodeURIComponent).join('/');
        var field = formA && formA.querySelector('[name="diploma"]');
        if (field) field.value = url;
        drop.classList.add('is-filled');
        drop.classList.remove('is-error');
        if (dropTitle) dropTitle.textContent = file.name.length > 44 ? file.name.slice(0, 41) + '…' : file.name;
        if (dropHint) dropHint.textContent = 'Файл загружен · нажмите, чтобы заменить';
        measure();
      } else {
        dropFail('Не удалось загрузить (' + xhr.status + '). Попробуйте ещё раз');
      }
    };
    xhr.onerror = function () { dropFail('Нет связи с хранилищем'); };
    xhr.send(fd);
  }

  function initUpload() {
    drop = block.querySelector('.rip-app-drop');
    if (!drop) return;
    dropTitle = drop.querySelector('.rip-app-drop-title');
    dropHint = drop.querySelector('.rip-app-drop-hint');
    if (!window.RIP_APP_UPLOAD) {
      if (dropHint) dropHint.textContent = 'Загрузка недоступна — обновите страницу';
      return;
    }

    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.pdf,.jpg,.jpeg,.png,.heic,.heif,.webp';
    fileInput.style.display = 'none';
    drop.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) uploadFile(fileInput.files[0]);
    });

    drop.addEventListener('click', function (e) {
      /* ГРАБЛИ: клик по скрытому input всплывает обратно в зону и вызывает
         этот же обработчик — получается рекурсия, и браузер молча глушит
         диалог выбора файла (drag&drop при этом работает). Поэтому клик,
         пришедший от самого input, игнорируем. */
      if (e.target === fileInput) return;
      e.preventDefault();
      if (!uploading) fileInput.click();
    });
    fileInput.addEventListener('click', function (e) { e.stopPropagation(); });
    ['dragenter', 'dragover'].forEach(function (t) {
      drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'dragend'].forEach(function (t) {
      drop.addEventListener(t, function () { drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      drop.classList.remove('is-drag');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) uploadFile(f);
    });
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

    /* скан диплома обязателен: без него заявка не уходит */
    var diploma = formA && formA.querySelector('[name="diploma"]');
    if (!diploma || !diploma.value) {
      if (drop) {
        drop.classList.add('is-error');
        if (dropHint) dropHint.textContent = 'Загрузите скан или фото документа';
        drop.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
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
    /* поле для ссылки на PDF согласия: добавляем в основную форму, чтобы
       ссылка уходила в заявку вместе с остальными данными */
    if (formA && !formA.querySelector('[name="consent_pdf"]')) {
      var cp = document.createElement('input');
      cp.type = 'hidden';
      cp.name = 'consent_pdf';
      cp.value = '';
      formA.appendChild(cp);
    }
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
    buildHoursCombo();
    initUpload();
    /* сразу приводим часы в исходное состояние: без этого в списке остаются
       родные варианты Тильды («Выберите часы», заглушка из редактора) */
    resetHours();
    syncHoursUI();

    /* поток: сразу резерв, потом живой список */
    loadFeed(function () { if (combo) render(false); });

    block.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('.rip-app-next')) { e.preventDefault(); show(1); }
      else if (t.closest && t.closest('.rip-app-back')) { e.preventDefault(); show(0); }
      else if (t.closest && t.closest('.rip-app-save')) { e.preventDefault(); if (saveConsent()) { show(0); buildConsentPdf(); } }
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
    upload: uploadFile,
    pdf: buildConsentPdf,
    submit: submitMain,
    measure: measure
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    setTimeout(init, 0);
  }
})();