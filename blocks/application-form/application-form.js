/* ============================================================
   ФОРМА ЗАЯВКИ — часть 2, скрипт механики.
   Файл-источник: blocks/application-form/application-form.html
   Вставляется в «HTML-код перед </body>» (или в T123, в конец поля).

   Что делает этот скрипт:
     • две панели внутри окна: основная (rip-app__main) и согласие
       (rip-app__consent); перелёт влево/вправо, на телефоне — замена
       панели с запоминанием, куда возвращаться;
     • высоту окна и артборда ведёт замером по активной панели;
     • ставит role/aria, переводит фокус и заголовок панели;
     • сообщает о смене панели через CustomEvent('rip-app:panel').

   Чего скрипт НЕ делает: не рисует поля и не знает о согласии и
   дипломе — это следующие модули (fields, consent, validation),
   они подключаются к window.RipApp в конце файла.

   API: window.RipApp = { show(panelId), panel, block, events }
   ============================================================ */
(function () {
  'use strict';

  if (window.RipApp) return;

  var VERSION = '1.0.0';
  var CFG = {
    block: '.uc-rip-app, .rip-app',
    panel: '.rip-app__panel',
    viewport: '.rip-app__viewport',
    log: false
  };

  function log() {
    if (CFG.log && window.console) console.log.apply(console, ['[rip-app]'].concat([].slice.call(arguments)));
  }

  /* ------------------------------------------------------------- DOM --- */
  function up(el, sel) {
    var root = el && el.closest ? el.closest(sel) : null;
    return root;
  }

  function artboardOf(block) {
    return block.querySelector('.t396__artboard') || block;
  }

  /* ------------------------------------------------------ measuring --- */
  /* Высота панели в её СОБСТВЕННОЙ системе координат.
     Нельзя брать getBoundingClientRect: у уезжающей панели он со сдвигом,
     а у скрытой — 0. Поэтому offsetHeight — он не зависит от transform.
     Но offsetHeight бывает 0, если у группы нет собственной раскладки:
     тогда мерим по молекуле. */
  function panelHeight(panel) {
    var h = panel.offsetHeight;
    if (h) return h;
    var mol = panel.querySelector(':scope > .tn-molecule');
    return mol ? mol.offsetHeight : 0;
  }

  /* Содержимое панели — нижний край детей плюс padding молекулы.
     scrollHeight не годится: после сдвига панели он не меняется, а у
     элемента с overflow: hidden никогда не меньше высоты (грабли
     аккордеона — «защёлка на рост»). */
  function contentHeight(panel) {
    var mol = panel.querySelector(':scope > .tn-molecule') || panel;
    var cs = window.getComputedStyle(mol);
    var padT = parseFloat(cs.paddingTop) || 0;
    var padB = parseFloat(cs.paddingBottom) || 0;
    var bottom = 0;
    for (var i = 0; i < mol.children.length; i++) {
      var child = mol.children[i];
      var r = child.getBoundingClientRect ? child.getBoundingClientRect() : null;
      if (r && r.height) {
        /* низ ребёнка в координатах панели = (его низ) − (верх панели) */
        var pr = panel.getBoundingClientRect();
        bottom = Math.max(bottom, r.bottom - pr.top);
      } else {
        bottom = Math.max(bottom, child.offsetTop + child.offsetHeight);
      }
    }
    return Math.ceil(Math.max(bottom, panelHeight(panel)) + padT + padB);
  }

  /* -------------------------------------------------------- instance --- */
  function Instance(block) {
    this.block = block;
    this.art = artboardOf(block);
    this.viewport = block.querySelector(CFG.viewport);
    this.panels = [].slice.call(block.querySelectorAll(CFG.panel));
    this.active = null;
    this.busy = false;
    this.timer = null;
    this.afterTimer = null;
    this.onResize = this.schedule.bind(this);
    this.onEnd = this.afterTransition.bind(this);

    if (!this.viewport || !this.panels.length) {
      log('нет окна или панелей — блок настроен не до конца');
      return;
    }

    /* разметка: номера панелей и роли */
    this.panels.forEach(function (p, i) {
      p.setAttribute('data-rip-app-panel', String(i + 1));
      p.setAttribute('role', 'group');
      if (!p.id) p.id = 'rip-app-panel-' + (i + 1);
    });

    this.viewport.addEventListener('transitionend', this.onEnd);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    if (window.ResizeObserver) {
      /* панель меняет высоту (ошибка под полем, «Загружаем…») — окно
         должно подтянуться, иначе появится обрезка или пустая дыра */
      this.ro = new ResizeObserver(this.schedule.bind(this));
      this.panels.forEach(function (p) { this.ro.observe(p); }, this);
    }

    this.show(this.panels[0], true);
  }

  /* ----------------------------------------------------------- run --- */
  /* Следующий кадр, когда «до» уже отрисовано. rAF — начало кадра, но
     стили применяются к кадру позже; getBoundingClientRect после rAF
     заставляет браузер довести стили и зафиксировать «до». */
  function nextFrame(fn) {
    var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
    raf(fn);
  }

  /* «Лямбда»: докрутить layout у всех панелей (readonly-чтение геометрии) */
  function readLambda(nodes) {
    for (var i = 0; i < nodes.length; i++) nodes[i].getBoundingClientRect();
  }

  /* --------------------------------------------------------- measure --- */
  Instance.prototype.schedule = function () {
    var self = this;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { self.measure(); }, 60);
  };

  /* высота окна = высоте активной панели; артборду не даём высоту из
     редактора — у Тильды в инлайне число от числа строк, которое уже
     неверно, как только панели поменялись местами */
  Instance.prototype.measure = function () {
    if (!this.active) return;
    var h = contentHeight(this.active);
    if (!h) return;
    this.block.style.setProperty('--rip-app-h', h + 'px');
    this.viewport.style.setProperty('--rip-app-h', h + 'px');
    if (this.art !== this.block) this.art.style.setProperty('height', h + 'px', 'important');
  };

  Instance.prototype.afterTransition = function (e) {
    if (e.target !== this.viewport && e.target.parentNode !== this.viewport) return;
    if (e.propertyName !== 'transform') return;
    this.measure();
  };

  /* ------------------------------------------------------------ show --- */
  /* ГРАБЛИ (поймано тестом, цифрами в кадрах): если поставить is-active и
     снять rip-app-no-anim в одном тике, браузер НЕ запускает переход —
     панели «телепортируются» (в кадрах видно, что уже на втором кадре обе
     стоят на конечных местах). Поэтому:
       1) ставим начальное положение (без переходов) и МЕРЯЕМ высоту окна
          обычной арифметикой — никакого чтения layout, оно сбросит
          ближайшее изменение и окно прыгнет без анимации;
       2) пропускаем кадр (rAF → setTimeout: double-rAF в фоне может не
          прийтись, одиночный — надёжнее);
       3) только тогда переключаем классы — переход начинает играть. */
  Instance.prototype.show = function (panel, silent) {
    if (typeof panel === 'string') panel = this.panelById(panel);
    if (!panel || panel === this.active) return;
    if (this.panels.indexOf(panel) === -1) return;

    var self = this;
    var prev = this.active;
    var forward = !prev || this.panels.indexOf(panel) > this.panels.indexOf(prev);

    var source = document.activeElement;
    var keepFocus = !!(source && this.block.contains(source));

    this.block.classList.add('rip-app-no-anim');
    /* Начальные точки. У первой панели движения нет: она просто появляется
       на месте, иначе блок «въезжает» при каждой загрузке страницы. */
    this.block.style.setProperty('--rip-app-from', prev ? (forward ? '100%' : '-100%') : '0%');
    this.block.style.setProperty('--rip-app-away', forward ? '-100%' : '100%');

    this.panels.forEach(function (p) {
      /* ГРАБЛИ: уезжающую панель НЕЛЬЗЯ оставлять без класса is-active
         до кадра перехода. Без него она падает в базовое состояние с
         --rip-app-from (+100%) и стартует из-за ПРАВОГО края, то есть
         пролетает через всю карточку. Её классы меняются в кадре. */
      if (p !== prev) p.classList.remove('is-active', 'is-leaving');
      if (p !== panel) p.setAttribute('aria-hidden', 'true');
      else p.removeAttribute('aria-hidden');
    });

    this.active = panel;
    this.measure();

    var id = panel.getAttribute('data-rip-app-panel');

    /* Подтверждённый кадр: «до» уже отрисовано. Без этого браузер сливает
       старое и новое в один стиль — перехода нет, панели телепортируются. */
    nextFrame(function () {
      readLambda(self.panels);
      if (prev && prev !== panel) {
        prev.classList.add('is-leaving');
        prev.classList.remove('is-active');
      }
      panel.classList.add('is-active');
      self.block.classList.remove('rip-app-no-anim');

      self.block.dispatchEvent(new CustomEvent('rip-app:panel', {
        bubbles: true,
        detail: { instance: self, panel: panel, previous: prev, id: id, first: !prev }
      }));

      /* фокус: человек нажал кнопку — фокус не должен остаться на кнопке
         с уехавшей панели */
      if (keepFocus && !silent) {
        var title = panel.querySelector('.rip-app__title');
        if (title) {
          if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
          try { title.focus({ preventScroll: true }); } catch (err) { title.focus(); }
        }
      }

      log('панель', id, forward ? 'вперёд' : 'назад');

      /* после перехода (и после resize от Тильды) сверить высоту ещё раз */
      clearTimeout(self.afterTimer);
      self.afterTimer = setTimeout(function () { self.measure(); }, 520);
    });
  };

  Instance.prototype.panelById = function (id) {
    for (var i = 0; i < this.panels.length; i++) {
      if (this.panels[i].getAttribute('data-rip-app-panel') === String(id)) return this.panels[i];
    }
    return null;
  };

  /* ---------------------------------------------------------- mount --- */
  var instances = [];

  function mount(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var list = [];
    if (scope.matches && scope.matches(CFG.block)) list.push(scope);
    [].forEach.call(scope.querySelectorAll(CFG.block), function (b) { list.push(b); });
    var added = [];
    list.forEach(function (block) {
      if (block.__ripApp) return;
      var inst = new Instance(block);
      if (!inst.active) return;
      block.__ripApp = inst;
      instances.push(inst);
      added.push(inst);
    });
    return added;
  }

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  ready(function () { mount(document); });

  window.RipApp = {
    version: VERSION,
    cfg: CFG,
    mount: mount,
    instances: instances,
    first: function () { return instances[0] || null; },
    show: function (id) {
      var inst = this.first();
      if (inst) inst.show(id);
    }
  };
})();

/* =====================================================================
   РЕЗЕРВНЫЙ СПИСОК ПРОГРАММ — сгенерирован из потока «Программы».
   Не править руками: пересобрать командой
     node tools/extract-programs.mjs
   Источник: https://slav-institut.ru/price-data
   Снимок: 2026-12-02 · программ 62 · вариантов часов 84

   Формат: { n: 'название программы', h: [{ v: 'часы', l: 'подпись в списке' }] }
   Форма берёт список из потока на лету; этот файл — только аварийный,
   если поток не открылся.
   ===================================================================== */
window.RIP_APP_PROGRAMS = [{"n":"Специалист, ответственный за обеспечение безопасности дорожного движения","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"48","l":"48 ч — Повышение квалификации"}]},{"n":"Контролер технического состояния транспортных средств автомобильного транспорта","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Эксперт по техническому контролю и диагностике автомототранспортных средств","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Обучение водителей по перевозке опасных грузов (ДОПОГ)","h":[{"v":"28","l":"28 ч — Профессиональное обучение · Базовый курс"},{"v":"16","l":"16 ч — Профессиональное обучение · Цистерны"},{"v":"44","l":"44 ч — Профессиональное обучение · Базовый курс + цистерны"}]},{"n":"Диспетчер автомобильного и городского наземного электрического транспорта","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Консультант по вопросам безопасности перевозки опасных грузов автомобильным транспортом в области международных автомобильных перевозок","h":[{"v":"268","l":"268 ч — Профессиональная переподготовка"},{"v":"78","l":"78 ч — Повышение квалификации"}]},{"n":"Водитель-наставник","h":[{"v":"32","l":"32 ч — Общеразвивающая программа"}]},{"n":"Специалист по логистике на транспорте","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Складская логистика","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Агрономия","h":[{"v":"320","l":"320 ч — Профессиональная переподготовка"}]},{"n":"Агрохимия и агропочвоведение","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Экспертиза и оценка качества сельскохозяйственной продукции","h":[{"v":"280","l":"280 ч — Профессиональная переподготовка"}]},{"n":"Служебная кинология","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Монтаж и эксплуатация оборудования и систем газоснабжения","h":[{"v":"76","l":"76 ч — Повышение квалификации"},{"v":"514","l":"514 ч — Профессиональная переподготовка"}]},{"n":"Специалист по эксплуатации лифтового оборудования","h":[{"v":"74","l":"74 ч — Повышение квалификации"},{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Эксплуатация газового оборудования жилых и общественных зданий (внутридомового и внутриквартирного газового оборудования)","h":[{"v":"77","l":"77 ч — Повышение квалификации"},{"v":"520","l":"520 ч — Профессиональная переподготовка"}]},{"n":"Товароведение","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"HR-менеджмент","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Специалист по организационному и документационному обеспечению управления организацией","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Кадровое делопроизводство","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Социальный работник","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Специалист по подбору персонала (рекрутер)","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Юриспруденция","h":[{"v":"120","l":"120 ч — Повышение квалификации"},{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Специалист по операциям с недвижимостью (риелтор)","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Юрист по авторскому праву","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Экскурсовод (гид)","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Инновационные процессы в деятельности экскурсовода (гида)","h":[{"v":"76","l":"76 ч — Повышение квалификации"}]},{"n":"Администратор гостиничного сервиса","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Управление в сфере гостиничного дела","h":[{"v":"320","l":"320 ч — Профессиональная переподготовка"}]},{"n":"Управление ресторанным бизнесом","h":[{"v":"400","l":"400 ч — Профессиональная переподготовка"}]},{"n":"Специалист библиотечно-информационной деятельности","h":[{"v":"520","l":"520 ч — Профессиональная переподготовка"},{"v":"78","l":"78 ч — Повышение квалификации"}]},{"n":"Менеджер по культурно-массовому досугу","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Художественный руководитель","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Художественный руководитель сельского дома культуры","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Психология управления","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Тренер-преподаватель по адаптивной физической культуре","h":[{"v":"512","l":"512 ч — Профессиональная переподготовка"}]},{"n":"Обращение с твердыми коммунальными (бытовыми) отходами","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"78","l":"78 ч — Повышение квалификации"}]},{"n":"Обращение с отходами производства и потребления","h":[{"v":"516","l":"516 ч — Профессиональная переподготовка"},{"v":"78","l":"78 ч — Повышение квалификации"}]},{"n":"Обеспечение экологической безопасности руководителями и специалистами общехозяйственных систем управления","h":[{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Обращение с медицинскими отходами","h":[{"v":"76","l":"76 ч — Повышение квалификации"}]},{"n":"Сбор, транспортирование, обработка, утилизация, обезвреживание, размещение отходов I-IV классов опасности","h":[{"v":"112","l":"112 ч — Повышение квалификации"}]},{"n":"Профессиональная подготовка лиц на право работы с опасными отходами","h":[{"v":"112","l":"112 ч — Профессиональное обучение"}]},{"n":"Государственное и муниципальное управление","h":[{"v":"512","l":"512 ч — Профессиональная переподготовка"}]},{"n":"Государственное и муниципальное управление в сфере образования","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"}]},{"n":"Управление многоквартирными домами","h":[{"v":"518","l":"518 ч — Профессиональная переподготовка"},{"v":"76","l":"76 ч — Повышение квалификации"}]},{"n":"Управление качеством: теория и практика","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Менеджмент в здравоохранении","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"512","l":"512 ч — Профессиональная переподготовка"}]},{"n":"Менеджмент в образовании","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"512","l":"512 ч — Профессиональная переподготовка"}]},{"n":"Ежегодные занятия с водителями автотранспортных организаций","h":[{"v":"20","l":"20 ч — Повышение квалификации"}]},{"n":"Преподаватель по обучению водителей автотранспортных средств","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Мастер производственного обучения вождению транспортных средств соответствующих категорий и подкатегорий","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Педагог профессионального обучения, среднего профессионального образования","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Инструктор (преподаватель) по оказанию первой помощи","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Педагог профессионального обучения, профессионального образования и дополнительного профессионального образования","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Преподаватель по пожарной безопасности","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Преподаватель по охране труда","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Преподаватель по безопасности дорожного движения","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Специалист по охране труда","h":[{"v":"256","l":"256 ч — Профессиональная переподготовка"}]},{"n":"Антитеррористическая защищенность гостиниц и иных средств размещения","h":[{"v":"260","l":"260 ч — Профессиональная переподготовка"},{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Антитеррористическая защищенность объектов (территорий) образовательной организации","h":[{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Профилактика и предупреждение терроризма и национального экстремизма","h":[{"v":"72","l":"72 ч — Повышение квалификации"}]},{"n":"Безопасный город","h":[{"v":"76","l":"76 ч — Повышение квалификации"}]}];

/* ============================================================
   ФОРМА ЗАЯВКИ — часть 2, модуль полей.
   Файл-источник: blocks/application-form/application-form-fields.js

   Что делает:
     • «Наименование программы» — свой выпадающий список с поиском;
       список берётся из потока «Программы» (/price-data), а если поток
       не открылся — из резервного снимка window.RIP_APP_PROGRAMS;
     • «Время обучения» — список, который собирается под выбранную
       программу; одна пара часов подставляется сама;
     • маски и форматы: телефон, дата, СНИЛС, серия/номер паспорта;
     • предзаполнение: ?program=<название>&hours=<часы> в адресе или
       data-program / data-hours на самом блоке;
     • базовая проверка полей и метка ошибки (подробная проверка
       всей формы — в модуле проверки).

   API (всё поверх window.RipApp):
     RipApp.fields.programs()      // загруженный список
     RipApp.fields.values()        // что введено
     RipApp.fields.setProgram(name)
     RipApp.fields.validate()      // { ok, errors }
     RipApp.masks.*                // маски для повторного использования
   ============================================================ */
(function () {
  'use strict';

  var App = window.RipApp;
  if (!App || App.fields) return;

  var CFG = {
    feedUrl: '/price-data',
    feedTimeout: 9000,
    program: 'program',
    hours: 'hours',
    maxList: 260,          /* максимальная высота списка, px */
    log: false
  };

  function log() {
    if (CFG.log && window.console) console.log.apply(console, ['[rip-app-fields]'].concat([].slice.call(arguments)));
  }

  /* ---------------------------------------------------------- утилиты --- */
  /* «Складывание» строки для поиска: регистр, ё→е, лишние пробелы */
  function fold(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  /* Подсветка совпадения в найденной строке */
  function mark(text, query) {
    if (!query) return esc(text);
    var t = fold(text);
    var q = fold(query);
    var i = t.indexOf(q);
    if (i === -1) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.substr(i, q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }

  function digits(s) { return String(s || '').replace(/\D+/g, ''); }

  /* ----------------------------------------------------------- маски --- */
  /* Телефон: +7 (999) 999-99-99. Восьмёрка в начале считается как +7. */
  function maskPhone(value) {
    var d = digits(value);
    if (!d) return '';
    if (d[0] === '8') d = '7' + d.slice(1);
    if (d[0] !== '7') d = '7' + d;
    d = d.slice(0, 11);
    var out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ') ' + d.slice(4, 7);
    if (d.length >= 7) out += '-' + d.slice(7, 9);
    if (d.length >= 9) out += '-' + d.slice(9, 11);
    return out;
  }

  /* Дата: ДД.ММ.ГГГГ — точки ставятся сами, лишние цифры отбрасываются */
  function maskDate(value) {
    var d = digits(value).slice(0, 8);
    var out = d.slice(0, 2);
    if (d.length > 2) out += '.' + d.slice(2, 4);
    if (d.length > 4) out += '.' + d.slice(4, 8);
    return out;
  }

  /* СНИЛС: 123-456-789 00 */
  function maskSnils(value) {
    var d = digits(value).slice(0, 11);
    var out = d.slice(0, 3);
    if (d.length > 3) out += '-' + d.slice(3, 6);
    if (d.length > 6) out += '-' + d.slice(6, 9);
    if (d.length > 9) out += ' ' + d.slice(9, 11);
    return out;
  }

  /* Серия паспорта: 4 цифры, двумя группами */
  function maskPassSeries(value) {
    var d = digits(value).slice(0, 4);
    return d.length > 2 ? d.slice(0, 2) + ' ' + d.slice(2) : d;
  }

  /* Номер паспорта: 6 цифр */
  function maskPassNumber(value) {
    return digits(value).slice(0, 6);
  }

  /* ------------------------------------------------- проверка форматов --- */
  var RE_EMAIL = /^[^\s@]+@[^\s@]+\.[a-zа-я]{2,}$/i;

  function isPhone(v) { var d = digits(v); return d.length === 11 && d[0] === '7'; }
  function isEmail(v) { return RE_EMAIL.test(String(v || '').trim()); }

  /* Дата ДД.ММ.ГГГГ: существует, не в будущем, человеку ≥ 14 лет */
  function checkDate(v, minAge) {
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(v || '').trim());
    if (!m) return { ok: false, why: 'Введите дату в виде ДД.ММ.ГГГГ' };
    var d = +m[1], mo = +m[2], y = +m[3];
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
      return { ok: false, why: 'Такой даты не существует' };
    }
    var now = new Date();
    if (dt > now) return { ok: false, why: 'Дата не может быть в будущем' };
    if (minAge) {
      var age = now.getFullYear() - y - ((now.getMonth() < mo - 1 || (now.getMonth() === mo - 1 && now.getDate() < d)) ? 1 : 0);
      if (age < minAge) return { ok: false, why: 'Возраст должен быть не меньше ' + minAge + ' лет' };
    }
    return { ok: true, date: dt };
  }

  function checkSnils(v) {
    var d = digits(v);
    if (d.length !== 11) return { ok: false, why: 'СНИЛС — 11 цифр' };
    /* контрольное число */
    var sum = 0;
    for (var i = 0; i < 9; i++) sum += (+d[i]) * (9 - i);
    var ctrl = sum > 101 ? sum % 101 : sum;
    if (ctrl === 100 || ctrl === 101) ctrl = 0;
    if (ctrl !== +d.slice(9, 11)) return { ok: false, why: 'Проверьте номер СНИЛС' };
    return { ok: true };
  }

  /* ------------------------------------------------------- состояние --- */
  var state = {
    programs: [],
    program: null,
    hours: '',
    loaded: false
  };
  var listeners = [];

  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (e) { /* не роняем форму из-за подписчика */ }
    }
  }

  /* --------------------------------------------------- поток программ --- */
  function textIn(root, sel) {
    var el = root && root.querySelector ? root.querySelector(sel) : null;
    if (!el) return '';
    return String(el.textContent || '').replace(/feeds:\S*/gi, ' ').replace(/\s+/g, ' ').trim();
  }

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

  /* Разбор страницы потока: посты → { n: название, h: [{v,l}] } */
  function parseFeed(html) {
    var doc;
    try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html'); }
    catch (e) { return []; }

    var posts = doc.querySelectorAll('[data-fe-role="post"]');
    if (!posts.length) posts = doc.querySelectorAll('[data-fe-post-field="title"]');

    var byKey = {}, out = [];
    for (var i = 0; i < posts.length; i++) {
      var post = posts[i];
      var name = textIn(post, '[data-fe-post-field="title"], .rip-feed__title');
      if (!name) continue;
      var type = textIn(post, '[data-fe-post-field="rip-programm-type"]');
      var key = fold(name);
      var item = byKey[key];
      if (!item) {
        item = { n: name, h: [] };
        byKey[key] = item;
        out.push(item);
      }
      for (var k = 0; k < HOURS_SEL.length; k++) {
        var m = textIn(post, HOURS_SEL[k]).match(/\d+/);
        if (!m) continue;
        var v = String(parseInt(m[0], 10));
        if (item.h.some(function (x) { return x.v === v; })) continue;
        var addon = textIn(post, ADDON_SEL[k]);
        item.h.push({ v: v, l: v + ' ч' + (type ? ' — ' + type : '') + (addon ? ' · ' + addon : '') });
      }
    }
    return out;
  }

  function fallbackPrograms() {
    var src = window.RIP_APP_PROGRAMS || [];
    return src.map(function (p) {
      return {
        n: p.n,
        h: (p.h || []).map(function (x) { return { v: String(x.v), l: x.l || (x.v + ' ч') }; })
      };
    });
  }

  function loadPrograms(done) {
    var start = Date.now();
    var fallback = fallbackPrograms();

    function useFallback(why) {
      state.programs = fallback;
      state.loaded = true;
      log('список программ: резервный снимок (' + why + '), ' + fallback.length + ' шт.');
      done();
    }

    if (!window.XMLHttpRequest || !window.DOMParser) return useFallback('нет XHR/DOMParser');

    var req = new XMLHttpRequest();
    req.open('GET', CFG.feedUrl + (CFG.feedUrl.indexOf('?') === -1 ? '?' : '&') + '_=' + Date.now(), true);
    req.timeout = CFG.feedTimeout;

    req.onload = function () {
      if (req.status < 200 || req.status >= 300) return useFallback('HTTP ' + req.status);
      var list = [];
      try { list = parseFeed(req.responseText); } catch (e) { list = []; }
      if (!list.length) return useFallback('поток без программ');
      state.programs = list;
      state.loaded = true;
      log('список программ: поток, ' + list.length + ' шт. за ' + (Date.now() - start) + ' мс');
      done();
    };
    req.onerror = req.ontimeout = function () { useFallback('сеть'); };
    try { req.send(); } catch (e) { useFallback('исключение'); }
  }

  /* -------------------------------------------------- выпадающий список --- */
  function Combo(input, field) {
    this.input = input;
    this.field = field;
    this.active = -1;
    this.items = [];
    this.query = '';
    this.open = false;

    var wrap = document.createElement('div');
    wrap.className = 'rip-combo';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    var list = document.createElement('div');
    list.className = 'rip-combo__list';
    list.setAttribute('role', 'listbox');
    list.id = 'rip-combo-list';
    wrap.appendChild(list);

    this.wrap = wrap;
    this.list = list;

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', 'rip-combo-list');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');

    var self = this;
    input.addEventListener('focus', function () { self.render(true); });
    input.addEventListener('click', function () { self.render(true); });
    input.addEventListener('input', function () {
      self.query = input.value;
      state.program = null;          /* пока не выбрали из списка — программа не выбрана */
      syncHours();
      self.render(true);
      markField();
    });
    input.addEventListener('keydown', function (e) { self.key(e); });
    document.addEventListener('mousedown', function (e) {
      if (!wrap.contains(e.target)) self.close();
    });
    input.addEventListener('blur', function () {
      /* закрываем с задержкой: иначе клик по варианту не успевает */
      setTimeout(function () { if (!wrap.contains(document.activeElement)) self.close(); }, 120);
      /* если человек ввёл текст, но не выбрал — подставляем точное совпадение */
      if (!state.program && input.value.trim()) {
        var hit = findByText(input.value);
        if (hit) pickProgram(hit);
      }
      markField();
    });
  }

  Combo.prototype.render = function (show) {
    var self = this;
    var q = fold(this.input.value);
    var list = state.programs;

    if (!state.loaded) {
      this.list.innerHTML = '<div class="rip-combo__state">Загружаем список программ…</div>';
    } else if (!list.length) {
      this.list.innerHTML = '<div class="rip-combo__state">Список программ не загрузился. Обновите страницу.</div>';
    } else {
      var found = list.filter(function (p) { return !q || fold(p.n).indexOf(q) !== -1; });
      this.items = found.slice(0, 60);
      if (!found.length) {
        this.list.innerHTML = '<div class="rip-combo__state">Ничего не найдено</div>';
      } else {
        this.list.innerHTML = this.items.map(function (p, i) {
          var hours = p.h.map(function (x) { return x.v; }).filter(Boolean).join(', ');
          return '<div class="rip-combo__opt" role="option" data-i="' + i + '">' +
            '<span class="rip-combo__name">' + mark(p.n, self.input.value) + '</span>' +
            (hours ? '<span class="rip-combo__hours">' + esc(hours) + ' ч</span>' : '') +
            '</div>';
        }).join('');
      }
      if (this.active >= this.items.length) this.active = this.items.length - 1;
    }

    this.list.querySelectorAll('.rip-combo__opt').forEach(function (el) {
      el.addEventListener('mousedown', function (e) {
        e.preventDefault();               /* не отпускаем фокус из поля */
        self.pick(+el.getAttribute('data-i'));
      });
    });

    if (show) this.show();
  };

  Combo.prototype.show = function () {
    this.open = true;
    this.wrap.classList.add('is-open');
    this.input.setAttribute('aria-expanded', 'true');
    this.sizeList();
  };

  Combo.prototype.close = function () {
    this.open = false;
    this.wrap.classList.remove('is-open');
    this.input.setAttribute('aria-expanded', 'false');
    this.active = -1;
    this.list.querySelectorAll('.rip-combo__opt.is-active').forEach(function (el) { el.classList.remove('is-active'); });
  };

  /* Открытый список не должен уезжать за край экрана: если места снизу
     мало — открываем вверх */
  Combo.prototype.sizeList = function () {
    var r = this.input.getBoundingClientRect();
    var below = window.innerHeight - r.bottom;
    var up = below < Math.min(CFG.maxList, 240) && r.top > below;
    this.wrap.classList.toggle('rip-combo_up', up);
    var max = Math.max(140, Math.min(CFG.maxList, (up ? r.top : below) - 24));
    this.list.style.maxHeight = max + 'px';
  };

  Combo.prototype.highlight = function () {
    var self = this;
    this.list.querySelectorAll('.rip-combo__opt').forEach(function (el, i) {
      var on = i === self.active;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) {
        var lt = self.list.scrollTop, lb = lt + self.list.clientHeight;
        if (el.offsetTop < lt) self.list.scrollTop = el.offsetTop;
        else if (el.offsetTop + el.offsetHeight > lb) self.list.scrollTop = el.offsetTop + el.offsetHeight - self.list.clientHeight;
      }
    });
    if (this.active >= 0 && this.items[this.active]) {
      this.input.setAttribute('aria-activedescendant', '');
    }
  };

  Combo.prototype.key = function (e) {
    var n = this.items.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!this.open) return this.render(true);
      this.active = n ? (this.active + 1) % n : -1;
      this.highlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.open) return this.render(true);
      this.active = n ? (this.active <= 0 ? n - 1 : this.active - 1) : -1;
      this.highlight();
    } else if (e.key === 'Enter') {
      if (this.open && this.active >= 0) {
        e.preventDefault();
        this.pick(this.active);
      }
    } else if (e.key === 'Escape') {
      if (this.open) { e.preventDefault(); this.close(); }
    } else if (e.key === 'Tab') {
      this.close();
    }
  };

  Combo.prototype.pick = function (i) {
    var item = this.items[i];
    if (!item) return;
    pickProgram(item);
    this.close();
  };

  /* --------------------------------------------------- выбор программы --- */
  function findByText(text) {
    var q = fold(text);
    if (!q) return null;
    var exact = null, starts = null, part = null;
    for (var i = 0; i < state.programs.length; i++) {
      var p = state.programs[i];
      var f = fold(p.n);
      if (f === q) { exact = p; break; }
      if (!starts && f.indexOf(q) === 0) starts = p;
      if (!part && f.indexOf(q) !== -1) part = p;
    }
    return exact || starts || part;
  }

  function pickProgram(item) {
    state.program = item;
    var input = programInput;
    if (input) input.value = item.n;
    syncHours(item);
    markField();
    emit();
  }

  function clearProgram() {
    state.program = null;
    state.hours = '';
    if (hoursSelect) {
      hoursSelect.innerHTML = '<option value="">Сначала выберите программу</option>';
      hoursSelect.disabled = true;
      hoursSelect.classList.add('is-empty');
    }
    emit();
  }

  /* Часы под выбранную программу */
  function syncHours(item) {
    if (!hoursSelect) return;
    var prog = item || state.program;
    if (!prog || !prog.h.length) return clearProgram();

    var prev = state.hours;
    hoursSelect.innerHTML = '<option value="">' + (prog.h.length > 1 ? 'Выберите часы' : 'Часы обучения') + '</option>' +
      prog.h.map(function (h) {
        return '<option value="' + esc(h.v) + '">' + esc(h.l) + '</option>';
      }).join('');
    hoursSelect.disabled = false;
    hoursSelect.classList.toggle('is-empty', !prev);

    if (prog.h.length === 1) {
      hoursSelect.value = prog.h[0].v;
      state.hours = prog.h[0].v;
      hoursSelect.classList.remove('is-empty');
    } else if (prev && prog.h.some(function (h) { return h.v === prev; })) {
      hoursSelect.value = prev;
    } else {
      hoursSelect.value = '';
      state.hours = '';
    }
    emit();
  }

  /* --------------------------------------------------------- разметка --- */
  var programInput = null;
  var hoursSelect = null;
  var combo = null;
  var form = null;

  function fieldOf(el) {
    return el && el.closest ? el.closest('.rip-field') : null;
  }

  function markField(el) {
    if (!el) return;
    var field = fieldOf(el);
    if (!field) return;
    var v = String(el.value || '').trim();
    field.classList.toggle('is-error', false);
  }

  function setError(el, message) {
    var field = fieldOf(el);
    if (!field) return;
    field.classList.add('is-error');
    var box = field.querySelector('.rip-field__err');
    if (!box) {
      box = document.createElement('span');
      box.className = 'rip-field__err';
      field.appendChild(box);
    }
    box.textContent = message;
  }

  function clearError(el) {
    var field = fieldOf(el);
    if (!field) return;
    field.classList.remove('is-error');
    var box = field.querySelector('.rip-field__err');
    if (box) box.textContent = '';
  }

  /* ------------------------------------------------------------ маски --- */
  /* Маска применяется на каждый ввод. Флаг «только что применили» не нужен и
     вреден: присваивание input.value внутри обработчика не порождает нового
     события input, а цикл флага съедал первый ввод после программной смены
     значения (номер оставался неотформатированным). */
  function bindMask(input, fn) {
    if (!input) return;
    input.addEventListener('input', function () {
      var next = fn(input.value);
      if (next !== input.value) input.value = next;
    });
    if (input.value) input.value = fn(input.value);
  }

  /* -------------------------------------------------- предзаполнение --- */
  function prefillFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var name = params.get('program') || params.get('programma');
    if (!name) return;
    var item = findByText(name);
    if (item) pickProgram(item);
    else if (programInput) { programInput.value = name; }
    var h = params.get('hours');
    if (h && hoursSelect && !hoursSelect.disabled) {
      hoursSelect.value = String(h);
      state.hours = hoursSelect.value;
      hoursSelect.classList.toggle('is-empty', !hoursSelect.value);
    }
  }

  /* --------------------------------------------------------- проверка --- */
  function values() {
    var out = {};
    if (!form) return out;
    ['lastname', 'firstname', 'middlename', 'phone', 'email'].forEach(function (n) {
      var el = form.querySelector('[name="' + n + '"]');
      out[n] = el ? String(el.value || '').trim() : '';
    });
    out.program = state.program ? state.program.n : (programInput ? programInput.value.trim() : '');
    out.programHours = state.hours;
    return out;
  }

  function validate(only) {
    var errors = [];
    var v = values();

    function need(name, msg, ok) {
      if (only && only.indexOf(name) === -1) return;
      var el = form.querySelector('[name="' + name + '"]');
      if (!ok) { errors.push({ name: name, message: msg }); if (el) setError(el, msg); }
      else if (el) clearError(el);
    }

    need('lastname', 'Укажите фамилию', v.lastname.length >= 2);
    need('firstname', 'Укажите имя', v.firstname.length >= 2);
    need('middlename', 'Укажите отчество', v.middlename.length >= 2);
    need('phone', 'Введите телефон полностью', isPhone(v.phone));
    need('email', 'Проверьте адрес почты', isEmail(v.email));

    /* программа и часы */
    if (!only || only.indexOf('program') !== -1) {
      if (programInput) {
        if (!state.program) { errors.push({ name: 'program', message: 'Выберите программу из списка' }); setError(programInput, 'Выберите программу из списка'); }
        else clearError(programInput);
      }
    }
    if (!only || only.indexOf('hours') !== -1) {
      if (hoursSelect) {
        if (!state.hours) { errors.push({ name: 'hours', message: 'Выберите время обучения' }); setError(hoursSelect, 'Выберите время обучения'); }
        else clearError(hoursSelect);
      }
    }

    return { ok: errors.length === 0, errors: errors };
  }

  /* ------------------------------------------------------------ запуск --- */
  function init() {
    var block = (App.first() || {}).block || document.querySelector('.uc-rip-app');
    if (!block) return;
    form = block.querySelector('form');
    if (!form) return;

    programInput = form.querySelector('[name="' + CFG.program + '"]');
    hoursSelect = form.querySelector('[name="' + CFG.hours + '"]');

    var phone = form.querySelector('[name="phone"]');
    bindMask(phone, maskPhone);
    if (phone) phone.setAttribute('inputmode', 'tel');

    var email = form.querySelector('[name="email"]');
    if (email) {
      email.addEventListener('blur', function () {
        email.value = String(email.value || '').trim().toLowerCase();
      });
    }

    /* ФИО: первая буква заглавная, лишние пробелы убираются */
    ['lastname', 'firstname', 'middlename'].forEach(function (n) {
      var el = form.querySelector('[name="' + n + '"]');
      if (!el) return;
      el.addEventListener('blur', function () {
        var s = String(el.value || '').replace(/\s+/g, ' ').trim();
        if (s) s = s.charAt(0).toUpperCase() + s.slice(1);
        el.value = s;
      });
    });

    if (programInput) {
      combo = new Combo(programInput, fieldOf(programInput));
      programInput.value = '';
    }
    if (hoursSelect) {
      hoursSelect.innerHTML = '<option value="">Сначала выберите программу</option>';
      hoursSelect.disabled = true;
      hoursSelect.addEventListener('change', function () {
        state.hours = hoursSelect.value;
        hoursSelect.classList.toggle('is-empty', !hoursSelect.value);
        clearError(hoursSelect);
        emit();
      });
    }

    /* аварийный список нужен сразу: пока поток грузится, форма должна
       показывать хоть что-то, а не «Загружаем…» навсегда */
    state.programs = fallbackPrograms();
    loadPrograms(function () { if (combo) combo.render(false); prefillFromUrl(); });

    if (hoursSelect) hoursSelect.disabled = true;
  }

  App.fields = {
    state: state,
    programs: function () { return state.programs; },
    values: values,
    validate: validate,
    setProgram: function (name) { var it = findByText(name); if (it) pickProgram(it); return !!it; },
    reload: function () { state.loaded = false; loadPrograms(function () { if (combo) combo.render(false); }); },
    on: function (fn) { listeners.push(fn); }
  };

  App.masks = {
    phone: maskPhone, date: maskDate, snils: maskSnils,
    passSeries: maskPassSeries, passNumber: maskPassNumber,
    digits: digits, isPhone: isPhone, isEmail: isEmail,
    checkDate: checkDate, checkSnils: checkSnils
  };

  /* поля нужны после того, как каркас панелей построен */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    setTimeout(init, 0);
  }
})();