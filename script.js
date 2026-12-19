(function () {
  'use strict';

  var VALUES_KEY = 'boardcalc.values.v1';
  var HISTORY_KEY = 'boardcalc.history.v1';
  var MAX_HISTORY = 10;
  var MAX_VALUE = 100000;
  var FIELDS = ['floorW', 'floorL', 'boardW'];
  var NAMES = { floorW: 'ширину пола', floorL: 'длину пола', boardW: 'ширину доски' };

  /* ---------- Чистая логика (тестируется отдельно) ---------- */

  function parseNumber(str) {
    if (typeof str === 'number') return isFinite(str) ? str : NaN;
    if (typeof str !== 'string') return NaN;
    var s = str.trim().replace(/\s+/g, '').replace(',', '.');
    if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return NaN;
    return parseFloat(s);
  }

  function countBoards(floorW, boardW) {
    // Защита от ошибок плавающей точки (0.9 / 0.3 = 3.0000000000000004)
    var ratio = Math.round((floorW / boardW) * 1e9) / 1e9;
    return Math.ceil(ratio);
  }

  // Возвращает { ok: true, values, count } или { ok: false, field, message }
  function validateAndCalc(raw) {
    var v = {};
    for (var i = 0; i < FIELDS.length; i++) {
      var f = FIELDS[i];
      var text = (raw[f] == null ? '' : String(raw[f])).trim();
      if (text === '') {
        return { ok: false, field: f, message: 'Введите ' + NAMES[f] + '.' };
      }
      var n = parseNumber(text);
      if (isNaN(n)) {
        return { ok: false, field: f, message: 'Некорректное значение: ' + NAMES[f] + '. Используйте только цифры.' };
      }
      if (n <= 0) {
        return { ok: false, field: f, message: 'Значение «' + NAMES[f] + '» должно быть больше нуля.' };
      }
      if (n > MAX_VALUE) {
        return { ok: false, field: f, message: 'Слишком большое значение: ' + NAMES[f] + '. Максимум ' + MAX_VALUE + ' см.' };
      }
      v[f] = n;
    }
    return { ok: true, values: v, count: countBoards(v.floorW, v.boardW) };
  }

  function addToHistory(list, entry, max) {
    var out = [entry].concat(list);
    return out.slice(0, max || MAX_HISTORY);
  }

  function wordBoards(n) {
    // ДОСКА / ДОСКИ / ДОСОК
    var m100 = n % 100, m10 = n % 10;
    if (m100 >= 11 && m100 <= 14) return 'ДОСОК';
    if (m10 === 1) return 'ДОСКА';
    if (m10 >= 2 && m10 <= 4) return 'ДОСКИ';
    return 'ДОСОК';
  }

  function fmt(n) {
    return String(n).replace('.', ',');
  }

  var api = {
    parseNumber: parseNumber,
    countBoards: countBoards,
    validateAndCalc: validateAndCalc,
    addToHistory: addToHistory,
    wordBoards: wordBoards
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ---------- Хранилище ---------- */

  function load(key, fallback) {
    try {
      var s = localStorage.getItem(key);
      return s ? JSON.parse(s) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  /* ---------- DOM ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var inputs = {};
  FIELDS.forEach(function (f) { inputs[f] = $(f); });
  var screens = { main: $('screen-main'), result: $('screen-result'), history: $('screen-history') };
  var current = 'main';
  var previous = 'main';

  function go(name) {
    if (name === current) return;
    previous = current;
    Object.keys(screens).forEach(function (k) {
      var el = screens[k];
      if (k === name) {
        el.classList.remove('leave-left');
        el.classList.add('active');
      } else {
        el.classList.remove('active');
        if (k === current) el.classList.add('leave-left');
        else el.classList.remove('leave-left');
      }
    });
    current = name;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  /* ---------- Поля ввода ---------- */

  function sanitize(value) {
    // только цифры и один разделитель
    var s = value.replace(/[^\d.,]/g, '').replace(/\./g, ',');
    var i = s.indexOf(',');
    if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/,/g, '');
    return s.slice(0, 9);
  }

  function refreshCard(f) {
    var card = inputs[f].closest('.card');
    card.classList.toggle('has-value', inputs[f].value !== '');
    card.classList.remove('invalid');
  }

  function persistValues() {
    var v = {};
    FIELDS.forEach(function (f) { v[f] = inputs[f].value; });
    save(VALUES_KEY, v);
  }

  function setValues(v) {
    FIELDS.forEach(function (f) {
      inputs[f].value = v && v[f] != null ? fmt(v[f]) : '';
      refreshCard(f);
    });
    persistValues();
  }

  function showError(msg, field) {
    var e = $('error');
    e.textContent = msg;
    e.hidden = false;
    e.classList.remove('shake');
    void e.offsetWidth;
    e.classList.add('shake');
    FIELDS.forEach(function (f) { inputs[f].closest('.card').classList.toggle('invalid', f === field); });
    if (field) inputs[field].focus();
  }
  function hideError() {
    $('error').hidden = true;
    FIELDS.forEach(function (f) { inputs[f].closest('.card').classList.remove('invalid'); });
  }

  FIELDS.forEach(function (f, idx) {
    var inp = inputs[f];
    inp.addEventListener('input', function () {
      var clean = sanitize(inp.value);
      if (clean !== inp.value) inp.value = clean;
      refreshCard(f);
      hideError();
      persistValues();
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (idx < FIELDS.length - 1) inputs[FIELDS[idx + 1]].focus();
        else { inp.blur(); calculate(); }
      }
    });
    // тап по всей карточке ставит курсор в поле
    inp.closest('.card').addEventListener('click', function (e) {
      if (e.target.closest('.clear')) return;
      if (e.target !== inp) inp.focus();
    });
  });

  document.querySelectorAll('.clear').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var f = btn.getAttribute('data-clear');
      inputs[f].value = '';
      refreshCard(f);
      persistValues();
      hideError();
      inputs[f].focus();
    });
  });

  $('form').addEventListener('submit', function (e) { e.preventDefault(); });

  /* ---------- Расчёт и результат ---------- */

  function showResult(values, count) {
    $('r-number').textContent = count;
    $('r-word').textContent = wordBoards(count);
    $('r-dims').innerHTML =
      '<div class="chip">Ширина пола <b>' + fmt(values.floorW) + '</b> см</div>' +
      '<div class="chip">Длина пола <b>' + fmt(values.floorL) + '</b> см</div>' +
      '<div class="chip">Ширина доски <b>' + fmt(values.boardW) + '</b> см</div>';
    // перезапуск анимации
    var s = screens.result;
    s.classList.remove('active');
    void s.offsetWidth;
    go('result');
  }

  function calculate() {
    var raw = {};
    FIELDS.forEach(function (f) { raw[f] = inputs[f].value; });
    var res = validateAndCalc(raw);
    if (!res.ok) { showError(res.message, res.field); return; }
    hideError();
    var hist = load(HISTORY_KEY, []);
    var entry = {
      id: Date.now() + '-' + Math.floor(Math.random() * 1000),
      floorW: res.values.floorW,
      floorL: res.values.floorL,
      boardW: res.values.boardW,
      count: res.count,
      ts: Date.now()
    };
    save(HISTORY_KEY, addToHistory(hist, entry, MAX_HISTORY));
    persistValues();
    showResult(res.values, res.count);
  }

  $('btn-calc').addEventListener('click', calculate);
  $('btn-new').addEventListener('click', function () { go('main'); });

  /* ---------- История ---------- */

  function fmtDate(ts) {
    try {
      return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return new Date(ts).toString(); }
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function renderHistory() {
    var list = load(HISTORY_KEY, []);
    var box = $('history-list');
    $('btn-clear-all').disabled = list.length === 0;
    if (!list.length) {
      box.innerHTML = '<div class="empty"><span class="big">🕘</span>История пока пуста.<br>Здесь появятся ваши расчёты.</div>';
      return;
    }
    box.innerHTML = list.map(function (h, i) {
      return '<div class="h-item" style="animation-delay:' + (i * 40) + 'ms" data-id="' + esc(h.id) + '">' +
        '<div class="h-head"><div class="h-count">' + esc(h.count) + '<small>' + wordBoards(h.count).toLowerCase() + '</small></div>' +
        '<div class="h-date">' + esc(fmtDate(h.ts)) + '</div></div>' +
        '<div class="h-dims"><span>Ширина пола:</span> ' + fmt(h.floorW) + ' см<br>' +
        '<span>Длина пола:</span> ' + fmt(h.floorL) + ' см<br>' +
        '<span>Ширина доски:</span> ' + fmt(h.boardW) + ' см</div>' +
        '<div class="h-actions">' +
        '<button type="button" data-act="open">Открыть</button>' +
        '<button type="button" class="reuse" data-act="reuse">Использовать</button>' +
        '<button type="button" class="del" data-act="del" aria-label="Удалить">🗑</button>' +
        '</div></div>';
    }).join('');
  }

  $('history-list').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var id = btn.closest('.h-item').getAttribute('data-id');
    var list = load(HISTORY_KEY, []);
    var item = list.filter(function (h) { return h.id === id; })[0];
    if (!item) return;
    var act = btn.getAttribute('data-act');
    if (act === 'open') {
      showResult(item, item.count);
    } else if (act === 'reuse') {
      setValues(item);
      go('main');
      toast('Значения подставлены');
    } else if (act === 'del') {
      save(HISTORY_KEY, list.filter(function (h) { return h.id !== id; }));
      renderHistory();
    }
  });

  $('btn-history').addEventListener('click', function () { renderHistory(); go('history'); });
  $('btn-back').addEventListener('click', function () { go('main'); });

  /* модальное подтверждение очистки */
  $('btn-clear-all').addEventListener('click', function () {
    $('modal-text').textContent = 'Удалить всю историю расчётов?';
    $('modal').hidden = false;
  });
  $('modal-cancel').addEventListener('click', function () { $('modal').hidden = true; });
  $('modal-ok').addEventListener('click', function () {
    save(HISTORY_KEY, []);
    $('modal').hidden = true;
    renderHistory();
  });
  $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) $('modal').hidden = true; });

  /* ---------- Запуск ---------- */

  setValues(load(VALUES_KEY, {}));

  // Запрет двойного тапа/щипка-масштабирования в Safari
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  var lastTouch = 0;
  document.addEventListener('touchend', function (e) {
    var now = Date.now();
    if (now - lastTouch < 350 && !e.target.closest('input')) e.preventDefault();
    lastTouch = now;
  }, { passive: false });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('service-worker.js').catch(function () {});
    });
  }
})();
