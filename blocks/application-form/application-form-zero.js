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
    "X-Amz-Date": "20261202T145540Z",
    "policy": "eyJleHBpcmF0aW9uIjoiMjAzMS0xMi0wMVQxNDo1NTo0MC4xMjJaIiwiY29uZGl0aW9ucyI6W3siYnVja2V0IjoicmlwLWRvY3VtZW50cyJ9LFsic3RhcnRzLXdpdGgiLCIka2V5Iiwi0JfQsNGP0LLQutC4LyJdLHsiYWNsIjoicHVibGljLXJlYWQifSx7IlgtQW16LUFsZ29yaXRobSI6IkFXUzQtSE1BQy1TSEEyNTYifSx7IlgtQW16LUNyZWRlbnRpYWwiOiJZQ0FKRUtyZDBUcmJMUzZCTGdSQ09aN0NpLzIwMjYxMjAyL3J1LWNlbnRyYWwxL3MzL2F3czRfcmVxdWVzdCJ9LHsiWC1BbXotRGF0ZSI6IjIwMjYxMjAyVDE0NTU0MFoifSxbInN0YXJ0cy13aXRoIiwiJENvbnRlbnQtVHlwZSIsIiJdLHsic3VjY2Vzc19hY3Rpb25fc3RhdHVzIjoiMjAxIn0sWyJjb250ZW50LWxlbmd0aC1yYW5nZSIsMSwxMDQ4NTc2MF1dfQ==",
    "X-Amz-Signature": "0602d0d9b5d6eb7d59b73c3d858004a3060a8bc2d9b0192d737c11b995b05022",
    "acl": "public-read",
    "success_action_status": "201"
  }
};

/* =====================================================================
   DOCX без зависимостей — работает и в Node (облачная функция),
   и в браузере (форма).

   .docx — это обычный ZIP с XML внутри. Собираем его сами: не нужны
   библиотеки, установка пакетов и шрифты. Сжатие не используем (STORE) —
   документ весит единицы килобайт.

   Использование:
     makeDocx([{ text: 'Заголовок', size: 16, bold: true, align: 'center' }])
     → Uint8Array с готовым .docx
   ===================================================================== */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RipAppDocx = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------- CRC32 --- */
  var CRC_TABLE = (function () {
    var t = new Int32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })();

  function crc32(buf) {
    var c = -1;
    for (var i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  /* ----------------------------------------------------------- байты --- */
  var enc = new TextEncoder();

  function bytes(s) {
    return typeof s === 'string' ? enc.encode(s) : s;
  }

  function w16(a, off, v) {
    a[off] = v & 0xff;
    a[off + 1] = (v >>> 8) & 0xff;
  }

  function w32(a, off, v) {
    a[off] = v & 0xff;
    a[off + 1] = (v >>> 8) & 0xff;
    a[off + 2] = (v >>> 16) & 0xff;
    a[off + 3] = (v >>> 24) & 0xff;
  }

  function concat(list) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i].length;
    var out = new Uint8Array(total);
    var at = 0;
    for (i = 0; i < list.length; i++) { out.set(list[i], at); at += list[i].length; }
    return out;
  }

  /* ------------------------------------------------------ ZIP (STORE) --- */
  function zip(files) {
    var parts = [], central = [], offset = 0;

    files.forEach(function (pair) {
      var name = bytes(pair[0]);
      var data = bytes(pair[1]);
      var crc = crc32(data);

      var head = new Uint8Array(30);
      /* Раскладка локального заголовка строго по спецификации:
         crc — с 14, размеры — с 18 и 22, имя — с 26.
         Сдвиг на 2 байта извлекатели прощают, а Word считает файл битым. */
      w32(head, 0, 0x04034b50);
      w16(head, 4, 20);            /* версия */
      w16(head, 6, 0x0800);        /* имена UTF-8 */
      w16(head, 8, 0);             /* метод: STORE */
      w16(head, 10, 0);            /* время */
      w16(head, 12, 0);            /* дата */
      w32(head, 14, crc);
      w32(head, 18, data.length);
      w32(head, 22, data.length);
      w16(head, 26, name.length);
      w16(head, 28, 0);            /* extra */

      parts.push(head, name, data);

      /* Центральный каталог: crc с 16, размеры 20/24, имя 28.
         Сдвиг хотя бы на 4 байта делает zip нечитаемым. */
      var c = new Uint8Array(46);
      w32(c, 0, 0x02014b50);
      w16(c, 4, 20);
      w16(c, 6, 20);
      w16(c, 8, 0x0800);
      w16(c, 10, 0);
      w16(c, 12, 0);               /* время */
      w16(c, 14, 0);               /* дата */
      w32(c, 16, crc);
      w32(c, 20, data.length);
      w32(c, 24, data.length);
      w16(c, 28, name.length);
      w32(c, 42, offset);
      central.push(c, name);

      offset += head.length + name.length + data.length;
    });

    var centralBuf = concat(central);
    var end = new Uint8Array(22);
    w32(end, 0, 0x06054b50);
    w16(end, 8, files.length);
    w16(end, 10, files.length);
    w32(end, 12, centralBuf.length);
    w32(end, 16, offset);

    return concat(parts.concat([centralBuf, end]));
  }

  /* -------------------------------------------------------------- XML --- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function paragraph(b) {
    var size = Math.round((b.size || 11) * 2);      /* половинные пункты */
    var pPr = b.align === 'center' ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : '';
    var rPr = (b.bold ? '<w:b/>' : '') + '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/>' +
      (b.color ? '<w:color w:val="' + String(b.color).replace('#', '') + '"/>' : '');
    return '<w:p>' + pPr + '<w:r><w:rPr>' + rPr + '</w:rPr>' +
      '<w:t xml:space="preserve">' + esc(b.text) + '</w:t></w:r></w:p>';
  }

  var CONTENT_TYPES =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  /* Служебные части пакета. Word (и проверка OPC) считает файл
     повреждённым, если нет свойств документа и связей основной части. */
  var CORE =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:title>Согласие на обработку персональных данных</dc:title>' +
    '<dc:creator>АНО ДПО «РИПП»</dc:creator>' +
    '</cp:coreProperties>';

  var APP =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
    '<Application>rip-consent-pdf</Application>' +
    '</Properties>';

  var DOC_RELS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';
  var RELS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  function makeDocx(blocks) {
    var body = blocks.map(paragraph).join('');

    var document =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>' +
      '</w:body></w:document>';

    return zip([
      ['[Content_Types].xml', CONTENT_TYPES],
      ['_rels/.rels', RELS],
      ['docProps/core.xml', CORE],
      ['docProps/app.xml', APP],
      ['word/_rels/document.xml.rels', DOC_RELS],
      ['word/document.xml', document]
    ]);
  }

  return { makeDocx: makeDocx, zip: zip, crc32: crc32 };
});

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

  /* Сколько ждём облачную функцию, собирающую согласие. Если не ответила —
     документ собирается в браузере. */
  var CONSENT_API_TIMEOUT = 10000;

  /* Сколько ждём хранилище при загрузке файла. Скан может быть крупным,
     поэтому запас большой — полторы минуты. */
  var UPLOAD_TIMEOUT = 90000;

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

  /* ------------------------------------------------- попап Тильды ---
     Попап центрирует содержимое по вертикали (класс t-valign_middle).
     Форма выше окна, поэтому верх уезжал за край, а внизу оставался
     хвост из отступов артборда. Прижимаем попап к верху и убираем
     отступы, добавленные для обычной страницы. */
  function fixPopupLayout() {
    if (!block) return;
    var popup = block.closest('.t-popup');
    if (!popup || !popup.classList.contains('t-popup_show')) return;

    /* Тильда центрует карточку попапа по вертикали: контейнер абсолютный
       и сдвинут вверх на половину своей высоты. Форма выше окна, поэтому
       верх уезжает в минус. Прижимаем карточку к верху — попап и так
       прокручивается (overflow-y: auto). */
    var cont = popup.querySelector('.t-popup__container');
    if (cont) {
      /* 24 px воздуха сверху: карточка не липнет к краю окна */
      cont.style.setProperty('top', '24px', 'important');
      cont.style.setProperty('transform', 'none', 'important');
      cont.style.setProperty('-webkit-transform', 'none', 'important');
      cont.style.setProperty('margin-top', '0', 'important');
      cont.style.setProperty('margin-bottom', '0', 'important');
      /* воздух снизу: margin у абсолютной карточки в зону прокрутки не входит,
         поэтому добавляем отступ внутри неё — тогда он честно продлевает
         прокрутку и карточка не упирается в нижний край */
      cont.style.setProperty('padding-bottom', '48px', 'important');
      cont.style.setProperty('vertical-align', 'top', 'important');
      cont.style.setProperty('align-self', 'flex-start', 'important');
    }

    /* и 40 px снизу — чтобы карточка не упиралась в нижний край при прокрутке */
    popup.style.setProperty('align-items', 'flex-start', 'important');
    popup.style.setProperty('padding', '0 0 40px 0', 'important');

    /* отступы артборда рассчитаны на обычную страницу: в попапе они дают
       пустой хвост под карточкой */
    var art = block.querySelector('.t396__artboard');
    if (art) {
      art.style.setProperty('padding-top', '0', 'important');
      art.style.setProperty('padding-bottom', '0', 'important');
      art.style.setProperty('height', 'auto', 'important');
    }

    /* Тильда при открытии попапа возвращает сохранённую высоту блока
       (в ней обе панели) — из-за неё под карточкой остаётся прокручиваемая
       пустота. Гасим её на самом блоке и на его обёртке. */
    block.style.setProperty('height', 'auto', 'important');
    var shell = block.querySelector('.t396');
    if (shell) shell.style.setProperty('height', 'auto', 'important');

    /* Слои Zero Block carrier и filter держат сохранённую высоту артборда
       отдельно от него — это и была «пустота снизу» в попапе. */
    ['.t396__carrier', '.t396__filter'].forEach(function (sel) {
      var el = block.querySelector(sel);
      if (el) el.style.setProperty('height', 'auto', 'important');
    });
  }

  /* ------------------------------------------------- прокрутка к форме ---
     При переходе между панелями человека уводит вниз: согласие длинное,
     и верх формы остаётся за экраном. Поднимаем к началу окна: в попапе
     прокручиваем сам попап, на обычной странице — страницу. */
  function scrollFormIntoView() {
    if (!block) return;
    var popup = block.closest('.t-popup');
    if (popup && popup.classList.contains('t-popup_show')) {
      if (popup.scrollTo) popup.scrollTo({ top: 0, behavior: 'smooth' });
      else popup.scrollTop = 0;
      return;
    }
    var top = block.getBoundingClientRect().top + (window.pageYOffset || 0) - 16;
    if (top < 0) top = 0;
    if (window.scrollTo) window.scrollTo({ top: top, behavior: 'smooth' });
    else window.scrollTo(0, top);
  }

  function measure() {
    if (!active) return;
    fixPopupLayout();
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

    /* сразу после смены панели возвращаем человека к началу формы,
       иначе он оказывается в середине длинного согласия */
    scrollFormIntoView();
    setTimeout(scrollFormIntoView, 260);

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
    setNextState(false);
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

  /* Базовая часть заявки: без неё согласие бессмысленно — в документе
     не будет ни ФИО, ни программы. Возвращает список незаполненного. */
  /* Есть ли у выбранной программы варианты часов вообще. У части программ
     вариант один — он подставляется сам, а бывает и пустой список: тогда
     требовать часы нельзя, иначе «Сохранить» не срабатывает. */
  function hoursAvailable() {
    if (!hoursSel) return false;
    var opts = hoursSel.querySelectorAll('option');
    for (var i = 0; i < opts.length; i++) {
      if (!opts[i].disabled && String(opts[i].value || '').trim()) return true;
    }
    return false;
  }

  /* --------------------------------------------------- имена полей-дат ---
     У полей типа «дата» Тильда ставит в DOM имя, равное подписи поля
     («Дата рождения», «Дата выдачи»), а не наш c_birth / c_pass_date.
     Из-за этого согласие не сохранялось: код искал c_birth, не находил
     и считал поле пустым. Приводим имена к нашим — форма согласия
     никуда не отправляется, поэтому переименование безопасно. */
  var DATE_ALIASES = [['c_birth', 'Дата рождения'], ['c_pass_date', 'Дата выдачи']];

  function fixDateNames() {
    if (!formB) return;
    DATE_ALIASES.forEach(function (pair) {
      var want = pair[0], title = pair[1];
      if (formB.querySelector('[name="' + want + '"]')) return;
      var el = null;
      [].forEach.call(formB.querySelectorAll('input'), function (i) {
        if (!el && (i.name === title || i.getAttribute('data-rip-alt') === title)) el = i;
      });
      if (el) {
        el.setAttribute('data-rip-alt', title);
        el.name = want;
      }
    });
  }

  /* ------------------------------------------------------ ссылка #close ---
     В Zero Block у крестиков стоит ссылка #close — так делает сама Тильда.
     Её обработчик срабатывает не всегда (например, если попап открыт не
     родной кнопкой), поэтому дублируем закрытие в одну строку. */
  document.addEventListener('click', function (e) {
    var link = e.target && e.target.closest ? e.target.closest('a[href="#closepopup"], a[href="#close"]') : null;
    if (!link) return;
    var popup = link.closest('.t-popup');
    if (!popup) return;
    popup.classList.remove('t-popup_show');
    popup.style.setProperty('display', 'none', 'important');
    document.body.style.removeProperty('overflow');
    document.body.classList.remove('t-body_scroll-off');
  });
  /* ------------------------------------------------ экран «отправлено» ---
     Тильда после отправки показывает свою зелёную плашку, а под ней
     остаются загрузка файла и кнопка — выглядит как поломка. Прячем её
     плашку и показываем свою карточку, а форму убираем совсем. */
  var SENT_CHECK =
    '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">' +
    '<path d="M20 6L9 17l-5-5" fill="none" stroke="#ffffff" stroke-width="2.4" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var sentState = { active: false, timer: null, hidden: [] };

  /* После успешной отправки Тильда показывает своё сообщение — оставляем его.
     Но под ним остаются шаг «документ об образовании», поле загрузки и две
     кнопки, из-за чего окно выглядит недоделанным. Прячем их. */
  var SENT_HIDE_SELECTORS = ['.rip-app-drop', '.rip-app-next', '.rip-app-submit'];

  function showSuccess() {
    sentState.active = true;
    applySent();
    startSentGuard();
  }

  function applySent() {
    if (!sentState.active) return;

    document.documentElement.classList.add('rip-app-is-sent');
    var vpNow = document.querySelector('.rip-app__viewport');
    if (vpNow) {
      var bNow = vpNow.closest('.t-rec');
      if (bNow) bNow.classList.add('is-sent');
    }

    /* заголовок шага «4 · Документ об образовании» лежит отдельным текстом */
    [].forEach.call(document.querySelectorAll('.rip-app__viewport .tn-atom, .rip-app__viewport .t-text'), function (el) {
      var t = (el.textContent || '').trim();
      if ((/^4\s*[·.]/.test(t) || /^Для заключения/i.test(t) || /^Нажимая кнопку/i.test(t)) &&
          el.style.display !== 'none') {
        el.setAttribute('data-rip-sent-hidden', '1');
        el.style.setProperty('display', 'none', 'important');
        sentState.hidden.push(el);
      }
    });

    /* элементы исчезли — окно должно стать ниже, иначе снизу пустота */
    measure();
    setTimeout(measure, 120);
    setTimeout(measure, 400);
  }

  function startSentGuard() {
    if (sentState.timer) return;
    sentState.timer = setInterval(function () {
      if (!sentState.active) {
        clearInterval(sentState.timer);
        sentState.timer = null;
        return;
      }
      applySent();
    }, 350);
  }

  function resetAfterSend() {
    sentState.active = false;
    if (sentState.timer) { clearInterval(sentState.timer); sentState.timer = null; }
    document.documentElement.classList.remove('rip-app-is-sent');
    [].forEach.call(document.querySelectorAll('.is-sent, .rip-app-sent-on'), function (el) {
      el.classList.remove('is-sent', 'rip-app-sent-on');
    });
    /* возвращаем спрятанный заголовок шага */
    [].forEach.call(document.querySelectorAll('[data-rip-sent-hidden]'), function (el) {
      el.style.removeProperty('display');
      el.removeAttribute('data-rip-sent-hidden');
    });
    sentState.hidden = [];
    if (formA) {
      formA.reset();
      [].forEach.call(formA.querySelectorAll('input[type="hidden"]'), function (el) { el.value = ''; });
    }
    setNextState(false);
    resetHours();
    show(0);
    measure();
  }
  /* следим, когда Тильда покажет свою плашку успеха.

     ВАЖНО: ссылку на плашку хранить нельзя — после отправки Тильда
     пересобирает форму, элемент подменяется, и сохранённая ссылка
     «мертвеет»: и наблюдатель, и проверка держались за старый узел,
     поэтому наш экран не появлялся. Ищем заново на каждом шаге. */
  function watchSuccess() {
    /* Тильда после успешной отправки кидает своё событие — ловим его
       напрямую: иногда плашку она не рисует, а событие есть всегда. */
    ['tildaform:after:sendsuccess', 'tilda-sendform-success'].forEach(function (name) {
      document.addEventListener(name, function () { showSuccess(); });
    });

    /* Мгновенная реакция: как только Тильда показывает плашку, прячем лишнее
       в том же кадре. Опрос ниже остаётся страховкой. */
    if (window.MutationObserver) {
      new MutationObserver(function () {
        if (sentState.active || !document.body) return;
        var boxes = document.querySelectorAll('.js-successbox, .t-form__successbox');
        for (var i = 0; i < boxes.length; i++) {
          var b = boxes[i];
          if (b.offsetParent !== null && b.offsetHeight > 0 && b.textContent.trim()) {
            showSuccess();
            return;
          }
        }
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style', 'class'], childList: true });
    }

    var wasShown = null;
    var timer = setInterval(function () {
      if (!document.body) return;

      var popupShown = !!document.querySelector('.t-popup_show');

      /* Сбрасываем только на переходе «попап был закрыт → открылся»:
         сразу после успеха попап ещё открыт, и если считать это повторным
         открытием, элементы прятались и тут же возвращались — мигание. */
      if (sentState.active) {
        if (wasShown === false && popupShown) {
          wasShown = true;
          resetAfterSend();
          clearTildaSuccess();
          return;
        }
        wasShown = popupShown;
        return;
      }
      wasShown = popupShown;
      var boxes = document.querySelectorAll('.js-successbox, .t-form__successbox');
      for (var i = 0; i < boxes.length; i++) {
        var b = boxes[i];
        var shown = b.offsetParent !== null && b.offsetHeight > 0;
        if (shown && b.textContent.trim()) { showSuccess(); return; }
      }
    }, 300);
    window.addEventListener('pagehide', function () { clearInterval(timer); });
  }

  function baseMissing() {
    var miss = [];
    [['lastname', 'Укажите фамилию'], ['firstname', 'Укажите имя'], ['middlename', 'Укажите отчество']]
      .forEach(function (pair) {
        if (!val(formA, pair[0])) miss.push({ el: formA.querySelector('[name="' + pair[0] + '"]'), msg: pair[1] });
      });
    /* Смотрим на то, что видит человек, а не на внутренние флаги:
       программу могли вписать руками, а не выбрать из списка — раньше
       из-за этого «Сохранить» молча не срабатывала. */
    if (!progInput || !String(progInput.value || '').trim()) {
      miss.push({ el: progInput, msg: 'Выберите программу из списка' });
    }
    if (hoursAvailable() && !String(hoursSel.value || '').trim()) {
      miss.push({ el: hoursSel, msg: 'Выберите время обучения' });
    }
    return miss;
  }
  function saveConsent() {
    fixDateNames();
    /* Проверяем ТОЛЬКО поля согласия. Человек стоит на этой панели, и
       перебрасывать его на заявку из-за пустого ФИО нельзя: пусть видит
       ошибки здесь. Основную заявку проверит кнопка «Отправить». */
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
    markConsentAttention(false);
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
    /* Без таймаута зависшее соединение оставляет промис неразрешённым:
       кнопка замирает в «Готовим документ…» навсегда. */
    xhr.timeout = UPLOAD_TIMEOUT;
    xhr.onload = function () {
      if (xhr.status >= 200 && xhr.status < 300) {
        cb(cfgU.endpoint + '/' + cfgU.bucket + '/' + key.split('/').map(encodeURIComponent).join('/'), xhr.status);
      } else {
        cb(null, xhr.status);
      }
    };
    xhr.onerror = function () { cb(null, 0); };
    xhr.ontimeout = function () { cb(null, 'timeout'); };
    try { xhr.send(fd); } catch (e) { cb(null, 0); }
  }

  /* ---------------- PDF согласия ----------------
     Собирается из полей согласия и уезжает в хранилище отдельным файлом
     (скан диплома остаётся своим файлом — склеивать не нужно). */
  function buildConsentPdf() {
    return new Promise(function (resolve) {
      if (!formB) return resolve(null);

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
        /* Таймаут обязателен: если соединение «зависло» (мобильная сеть,
           прокси, блокировщик), fetch без signal не завершится никогда, и
           кнопка навсегда останется в «Готовим документ…». Через 10 секунд
           прекращаем ждать и собираем документ в браузере. */
        var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, CONSENT_API_TIMEOUT);
        var stopTimer = function () { clearTimeout(timer); };

        fetch(api, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: v, format: 'docx' }),
          signal: ctrl ? ctrl.signal : undefined
        })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            stopTimer();
            if (!data || !data.pdf) throw new Error('пустой ответ');
            var fmt = 'docx';
            var bin = atob(data.pdf);
            var arr = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            uploadPdf(new Blob([arr], { type: fmt === 'docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/pdf' }), resolve, fmt);
          })
          .catch(function (e) {
            stopTimer();
            if (window.console) console.warn('[rip-app] функция недоступна, собираю документ в браузере: ' + e.message);
            localDocx(v, resolve);
          });
        return;
      }
      localDocx(v, resolve);
    });
  }

  /* Формуляция документа: одни и те же строки для функции и браузера */
  function docxBlocks(v) {
    var d = new Date();
    var p2 = function (n) { return String(n).length < 2 ? '0' + n : String(n); };
    var today = p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear();
    var fio = [v.lastname, v.firstname, v.middlename].filter(Boolean).join(' ');
    var dash = function (s) { return s || '____________________'; };

    return [
      { text: 'Согласие на обработку персональных данных', size: 16, bold: true, align: 'center' },
      { text: 'АНО ДПО «Региональный институт профессиональной переподготовки»', size: 10, color: '#555555', align: 'center' },
      { text: 'Я, ' + dash(fio) + ', дата рождения ' + dash(v.birthdate) + ', зарегистрирован(а) по адресу: ' + dash(v.address) + '.' },
      { text: 'Документ, удостоверяющий личность: паспорт серия ' + dash(v.pass_series) + ' № ' + dash(v.pass_number) + ', выдан ' + dash(v.pass_issued) + ' ' + dash(v.pass_date) + ' г. Номер СНИЛС: ' + dash(v.snils) + '.' },
      { text: 'Даю свое согласие на обработку в АНО ДПО «РИПП» моих персональных данных, относящихся исключительно к перечисленным ниже категориям персональных данных: фамилия, имя, отчество; дата рождения; адрес регистрации по месту жительства; тип документа, удостоверяющего личность; данные документа, удостоверяющего личность; номер СНИЛС.' },
      { text: 'Настоящее согласие предоставляется мной на осуществление действий в отношении моих персональных данных, включая (без ограничения) сбор, систематизацию, накопление, хранение, уточнение (обновление, изменение), использование, передачу третьим лицам для осуществления действий по обмену информацией, обезличивание, блокирование персональных данных, а также осуществление любых иных действий, предусмотренных действующим законодательством Российской Федерации.' },
      { text: 'Я проинформирован, что Автономная некоммерческая организация дополнительного профессионального образования «Региональный институт профессиональной переподготовки» (АНО ДПО «РИПП») гарантирует обработку моих персональных данных в соответствии с действующим законодательством Российской Федерации как неавтоматизированным, так и автоматизированным способами.' },
      { text: 'Данное согласие действует до достижения целей обработки персональных данных или в течение срока хранения информации.' },
      { text: 'Данное согласие может быть отозвано в любой момент по моему письменному заявлению.' },
      { text: 'Я подтверждаю, что, давая согласие на обработку персональных данных, я действую по собственной воле и в своих интересах.' },
      { text: 'Дата: ' + today },
      { text: 'Программа обучения: ' + dash(v.program), size: 10, color: '#555555' },
      { text: 'Время обучения: ' + (v.hours ? v.hours + ' ч' : '________'), size: 10, color: '#555555' },
      { text: 'Заявка подана через сайт slav-institut.ru', size: 9, color: '#777777' }
    ];
  }

  /* Если функция недоступна — собираем тот же DOCX в браузере */
  function localDocx(v, resolve) {
    if (!window.RipAppDocx) return resolve(null);
    var bytes;
    try { bytes = window.RipAppDocx.makeDocx(docxBlocks(v)); }
    catch (e) { if (window.console) console.error('[rip-app] DOCX: ' + e.message); return resolve(null); }
    uploadPdf(new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    }), resolve, 'docx');
  }

  function uploadPdf(blob, resolve, fmt) {
    var ext = fmt === 'docx' ? 'docx' : 'pdf';
    if (!uploadStamp) uploadStamp = stampNow();
    var key = window.RIP_APP_UPLOAD.folder + '/' + uploadStamp + '/согласие.' + ext;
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
    /* Таймаут и здесь: иначе «Загружаем…» висит бесконечно. */
    xhr.timeout = UPLOAD_TIMEOUT;
    xhr.ontimeout = function () {
      uploading = false;
      drop.classList.remove('is-busy');
      dropFail('Хранилище не ответило. Попробуйте ещё раз');
    };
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

/* ------------------------------------------------ сообщение о сбое ---
     Показываем, если документ не собрался или хранилище не ответило.
     Живёт поверх страницы, поэтому от вёрстки блока не зависит. */
  function showNotice(text) {
    var el = document.querySelector('.rip-app-notice');
    if (!el) {
      el = document.createElement('div');
      el.className = 'rip-app-notice';
      el.setAttribute('role', 'alert');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('is-visible');
    clearTimeout(showNotice.timer);
    showNotice.timer = setTimeout(hideNotice, 12000);
  }

  function hideNotice() {
    var el = document.querySelector('.rip-app-notice');
    if (el) el.classList.remove('is-visible');
  }

  /* Красная подсветка кнопки согласия: заявку нельзя отправить, пока
     согласие не заполнено, но и уводить человека на другую панель нельзя. */
  function markConsentAttention(on) {
    var btn = block && block.querySelector('.rip-app-next');
    if (!btn) return;
    btn.classList.toggle('is-attention', !!on);
    btn.setAttribute('data-consent-attention', on ? '1' : '0');
    if (on) {
      btn.classList.remove('rip-app-shake');
      btn.getBoundingClientRect();
      btn.classList.add('rip-app-shake');
      setTimeout(function () { btn.classList.remove('rip-app-shake'); }, 600);
    }
    measure();
  }
  /* ------------------------------------------------- кнопка «согласие» ---
     Пока согласие не заполнено — «Заполнить согласие (обязательно)».
     После сохранения это уже не обязательный шаг, а правка: подпись
     меняется, а кнопка гаснет, чтобы не спорить с главной «Отправить». */
  var NEXT_DEFAULT = 'Заполнить согласие на обработку данных';
  var NEXT_DONE = 'Изменить согласие на обработку персональных данных';

  function setNextState(done) {
    var btn = block && block.querySelector('.rip-app-next');
    if (!btn) return;
    var label = btn.querySelector('.tn-atom__button-text') || btn.querySelector('.tn-atom');
    if (label) label.textContent = done ? NEXT_DONE : NEXT_DEFAULT;
    btn.classList.toggle('is-done', !!done);
    btn.setAttribute('data-consent', done ? 'done' : 'empty');
    measure();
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
      /* Не тащим человека на панель согласия: подсвечиваем кнопку, которая
         туда ведёт. Он сам решит, когда её заполнить. */
      markConsentAttention(true);
      scrollFormIntoView();
      return;
    }
    markConsentAttention(false);

    /* Документ собираем ЗДЕСЬ: к этому моменту все данные окончательные.
       Иначе, если человек сохранил согласие раньше и потом поправил ФИО,
       в документе остались бы старые данные. */
    if (submitting) return;
    submitting = true;
    setSubmitBusy(true);
    hideNotice();

    /* Страховка: что бы ни стряслось с сетью, через 110 секунд кнопка снова
       рабочая — иначе человек остаётся с заблокированной формой. */
    var guard = setTimeout(function () {
      if (!submitting) return;
      submitting = false;
      setSubmitBusy(false);
      showNotice('Подготовка документа заняла слишком долго. Нажмите «Отправить заявку» ещё раз.');
    }, 110000);

    buildConsentPdf().then(function (url) {
      clearTimeout(guard);
      submitting = false;
      setSubmitBusy(false);

      /* Без документа не отправляем: согласие — обязательная часть заявки.
         Но и молчать нельзя — говорим, что случилось, и оставляем кнопку живой. */
      if (!url) {
        if (window.console) console.warn('[rip-app] документ согласия не собрался, отправка отменена');
        showNotice('Не удалось подготовить документ согласия. Проверьте соединение и попробуйте ещё раз.');
        return;
      }

      hideNotice();
      var native = formA.querySelector('.t-submit') || formA.querySelector('button[type=submit]');
      if (native) native.click();
      else if (formA.requestSubmit) formA.requestSubmit();
    });
  }

  /* Пока собирается документ, кнопка честно говорит, что происходит */
  var submitting = false;

  function setSubmitBusy(on) {
    var btn = block && block.querySelector('.rip-app-submit');
    if (!btn) return;
    var label = btn.querySelector('.tn-atom__button-text') || btn.querySelector('.tn-atom');
    btn.classList.toggle('is-busy', !!on);
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
    if (label) {
      if (on) {
        if (!btn.getAttribute('data-caption')) btn.setAttribute('data-caption', label.textContent.trim());
        label.textContent = 'Готовим документ…';
      } else {
        var cap = btn.getAttribute('data-caption');
        if (cap) label.textContent = cap;
      }
    }
    measure();
  }

  /* ------------------------------------------------------------ запуск --- */
  function init() {
    if (document.querySelector('.t-rec[data-rip-inited="1"]')) return;
    /* Блок ищем не по id записи, а по классу группы окна: если форму
       скопировали в попап или на другую страницу, id уже другой, а классы
       групп остаются. Это и чинит «панели друг под другом» в попапе:
       без найденного блока наш CSS не применялся, и обе панели стояли
       в потоке — контейнер считал высоту обеих. */
    var anyViewport = document.querySelector('.rip-app__viewport');
    if (!anyViewport) {
      init.tries = (init.tries || 0) + 1;
      if (init.tries < 80) setTimeout(init, 100);
      return;
    }

    block = anyViewport.closest('.t-rec') || anyViewport.parentElement;
    if (!block) return;

    /* Помечаем блок своим классом: на него завязаны все стили механики.
       В исходном блоке класс задан в редакторе, у копии его может не быть. */
    block.classList.add('uc-rip-app');

    /* Тильда рисует Zero Block асинхронно: ждём панели и поле программы */
    var ready = block.querySelector('.rip-app-p1') && block.querySelector('[name="program"]');
    if (!ready) {
      init.tries = (init.tries || 0) + 1;
      if (init.tries < 80) setTimeout(init, 100);
      return;
    }
    viewport = block.querySelector('.rip-app__viewport');

    /* Если форма в попапе, при загрузке она скрыта: высоту из редактора
       (в ней учтены обе панели) надо снять сразу, иначе попап открывается
       с огромным пустым хвостом внизу. Настоящая высота приедет замером,
       как только попап покажется. */
    var artForced = block.querySelector('.t396__artboard');
    if (artForced && block.closest('.t-popup')) {
      artForced.style.setProperty('height', 'auto', 'important');
    }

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
    fixDateNames();
    watchSuccess();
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

      /* Форма может жить в попапе: пока он закрыт, высота посчитать нельзя
         (элемент display:none). Ловим открытие попапа Тильды и меряем заново,
         иначе окно остаётся с высотой от закрытого состояния — «сверху
         обрезано, снизу пусто». */
      if (window.MutationObserver) {
        var popupWatch = new MutationObserver(function () {
          if (!document.querySelector('.t-popup_show')) return;
          setTimeout(measure, 60);
          setTimeout(measure, 250);
          setTimeout(measure, 600);
        });
        popupWatch.observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
      }

      /* Страховка на случай, если попап открывается не классом, а display:
         раз в 400 мс сверяем высоту артборда с высотой активной панели.
         Это же лечит ситуацию, когда форма уже открыта, а размеры ещё не
         посчитаны (шрифт, картинки, поворот экрана). */
      var guard = setInterval(function () {
        if (!viewport || !active) return;
        if (!viewport.offsetWidth || !active.offsetHeight) return;   /* попап закрыт */
        var want = Math.ceil(active.offsetHeight);
        var art = block.querySelector('.t396__artboard');
        var have = art ? Math.round(art.getBoundingClientRect().height) : 0;
        if (Math.abs(have - want) > 2) measure();
      }, 400);
      window.addEventListener('pagehide', function () { clearInterval(guard); });
    }

    buildCombo();
    buildHoursCombo();
    initUpload();
    block.setAttribute('data-rip-inited', '1');

    /* сразу приводим часы в исходное состояние: без этого в списке остаются
       родные варианты Тильды («Выберите часы», заглушка из редактора) */
    resetHours();
    syncHoursUI();
    setNextState(false);

    /* поток: сразу резерв, потом живой список */
    loadFeed(function () { if (combo) render(false); });

    block.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('.rip-app-next')) { e.preventDefault(); show(1); }
      else if (t.closest && t.closest('.rip-app-back')) { e.preventDefault(); show(0); }
      else if (t.closest && t.closest('.rip-app-save')) { e.preventDefault(); if (saveConsent()) { setNextState(true); show(0); } }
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
    setNextState: setNextState,
    pdf: buildConsentPdf,
    submit: submitMain,
    measure: measure
  };

  /* Попап Тильда собирает при первом открытии: блок появляется в DOM уже
     после загрузки страницы, и одной попытки инициализации мало. Следим за
     появлением формы и запускаем инициализацию, когда она возникает. */
  function watchFormAppear() {
    setInterval(function () {
      var vp = document.querySelector('.rip-app__viewport');
      if (!vp) return;
      var blk = vp.closest('.t-rec') || vp.parentElement;
      if (blk && blk.getAttribute('data-rip-inited') === '1') return;
      init.tries = 0;
      init();
    }, 600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); watchFormAppear(); }, { once: true });
  } else {
    setTimeout(function () { init(); watchFormAppear(); }, 0);
  }
})();