/*
 * bridge.js — الجسر بين الصفحة وأندرويد.
 *
 * 1) تخزين دائم: بيسترجع نسخة البيانات من ملف التطبيق لو localStorage اتمسح،
 *    وبيبعت نسخة للاندرويد بعد كل حفظ (native.saveState).
 * 2) نسخة احتياطية: زرارين جوه شاشة "الإعدادات" (حفظ نسخة / استرجاع نسخة).
 * 3) زرار "مشاركة PDF": بيوفر window.claude.use('downloads') اللي الصفحة بتدور عليه.
 * 4) زرار الرجوع في الموبايل: window.__androidBack.
 * 5) تحديث التطبيق: بيقرأ ملف update.json من الريبو، يقارن النسخة، ينزّل الـAPK،
 *    يتأكد من الـsha256، وبعدها يفتح مثبّت أندرويد.
 *
 * الشبكة مستخدمة في حاجة واحدة بس: قراءة ملف التحديث وتنزيل الـAPK.
 */
(function () {
  'use strict';

  var native = window.Android || null;

  // نفس المفتاح اللي الصفحة بتستخدمه (var KEY='vcshop1'). لازم يكون ثابت هنا
  // لأن الملف ده بيتحمّل قبل سكريبت الصفحة، وبنجدد القراءة منه بعد التحميل.
  var KEY = 'vcshop1';

  // (1أ) استرجاع قبل ما الصفحة تشتغل: لو localStorage فاضي والملف المحلي موجود.
  try {
    if (native && native.loadState && !localStorage.getItem(KEY)) {
      var saved = native.loadState();
      if (saved) localStorage.setItem(KEY, saved);
    }
  } catch (e) { /* بنكمل عادي */ }

  function currentKey() {
    return (typeof window.KEY === 'string' && window.KEY) ? window.KEY : KEY;
  }

  // v95: حماية — عمرنا ما بنكتب حالة فاضية/افتراضية فوق ملف فيه بيانات حقيقية.
  function stateEmptyRaw(raw) {
    try {
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return true;
      var n = ((o.cust || []).length + (o.lines || []).length + (o.ops || []).length + (o.exp || []).length + ((o.profit && o.profit.e) || []).length);
      return n === 0 && !(+o.capital > 0) && !String(o.shop || '').trim();
    } catch (e) { return false; }
  }
  function mirror() {
    try {
      if (!native || !native.saveState) return;
      var raw = localStorage.getItem(currentKey());
      if (!raw) return;
      try {
        var old = native.loadState ? (native.loadState() || '') : '';
        if (old && old !== raw && stateEmptyRaw(raw) && !stateEmptyRaw(old)) {
          window.__stateGuardBlocked = 1;
          return;
        }
      } catch (e) { /* لو مقدرناش نقارن، بنكمل زي الأول */ }
      native.saveState(raw);
    } catch (e) { /* مش هنوقف التطبيق */ }
  }

  // النسخة المحلية بعد كل حفظ: الصفحة بتناديها بعد ما تكتب في localStorage.
  window.__mirrorNow = mirror;

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || '');
        var comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : '');
      };
      reader.onerror = function () { reject(new Error('blob_read_failed')); };
      reader.readAsDataURL(blob);
    });
  }

  // (3) نفس الواجهة اللي الصفحة بتستخدمها لحفظ/مشاركة الـPDF.
  if (!window.claude && native) {
    window.claude = {
      use: function () {
        return Promise.resolve({
          save: function (opts) {
            opts = opts || {};
            var name = opts.filename || 'statement.pdf';
            var data = opts.data;
            if (!data) return Promise.reject(new Error('no_data'));
            return blobToBase64(data).then(function (b64) {
              if (!b64) throw new Error('empty_data');
              native.savePdf(name, b64);
            });
          }
        });
      }
    };
  }

  // (4) زرار الرجوع: يقفل الشيت، أو يرجع من التفاصيل، أو يرجع للرئيسية.
  window.__androidBack = function () {
    try {
      var sheet = document.getElementById('sheet');
      if (sheet && sheet.innerHTML.trim() !== '') { sheet.innerHTML = ''; return true; }

      if (typeof pad !== 'undefined' && pad) { pad = null; window.pendingAnim = 'back'; render(); return true; }

      // v159: الأولويات من الأعمق للأعلى — تفاصيل معاملة، ثم شاشة تفاصيل، ثم أرشيف الخطوط.
      // الرجوع من خط مفتوح من الأرشيف بيرجع للأرشيف (مش لقايمة الخطوط).
      var _isProfit = (typeof cur !== 'undefined' && String(cur) === 'P');
      var _custLines = (!_isProfit && typeof tab !== 'undefined' && (tab === 'cust' || tab === 'lines'));
      if (_custLines && typeof curE !== 'undefined' && curE) {
        curE = 0;
        window.pendingAnim = 'back';
        render();
        return true;
      }
      if (_custLines && typeof cur !== 'undefined' && cur && typeof view !== 'undefined' && view === 'arch') {
        view = 'act';
        if (typeof selMode !== 'undefined') selMode = false;
        if (typeof sel !== 'undefined') sel = {};
        window.pendingAnim = 'back';
        render();
        return true;
      }
      if (_custLines && typeof cur !== 'undefined' && cur) {
        cur = 0;
        if (typeof selMode !== 'undefined') selMode = false;
        if (typeof sel !== 'undefined') sel = {};
        window.pendingAnim = 'back';
        render();
        return true;
      }
      if (typeof lineArch !== 'undefined' && lineArch) { lineArch = false; window.pendingAnim = 'back'; render(); return true; }

      if (typeof menuOpen !== 'undefined' && menuOpen) { menuOpen = false; window.pendingAnim = 'back'; render(); return true; }

      // شاشات الأرباح: الرجوع خطوة خطوة لحد الأرباح نفسها، مش للرئيسية
      if (typeof pStat !== 'undefined' && pStat) {
        pStat = null;
        if (typeof pStatFrom !== 'undefined' && pStatFrom === 'drill' && typeof pRangeDay !== 'undefined') { pRangeDay = null; }
        if (typeof pStatFrom !== 'undefined') { pStatFrom = ''; }
        window.pendingAnim = 'back';
        render();
        return true;
      }

      if (typeof dayInline !== 'undefined' && dayInline) {
        var _fromDays = (typeof pFromDays !== 'undefined' && pFromDays);
        var _dk = (typeof dayK !== 'undefined' && dayK) ? dayK : dkey(Date.now());
        var _touched = (typeof dayTouched !== 'undefined' && dayTouched);
        dayInline = false;
        if (typeof pFromDays !== 'undefined') pFromDays = false;
        if (typeof dayTouched !== 'undefined') dayTouched = false;
        if (typeof dayEdit !== 'undefined') dayEdit = null;
        if (_fromDays && typeof pSub !== 'undefined') pSub = 'days';
        window.pendingAnim = 'back';
        render();
        if (_touched) {
          try { var _tot = daySum(_dk); if (_tot > 0) showOk({kind: 'gave', a: _tot, ts: Date.now(), title: 'ربح اليوم', cat: dkeyLabel(_dk)}); } catch (e2) {}
        }
        return true;
      }

      if (typeof pRangeDay !== 'undefined' && pRangeDay) {
        pRangeDay = null;
        window.pendingAnim = 'back';
        render();
        return true;
      }

      // المصروفات بالصنف (v76): من صنف لشاشة المصروفات، ومنها للأرباح
      if (typeof pSub !== 'undefined' && pSub === 'expcat') {
        if (typeof xPick !== 'undefined' && xPick) { xPick = ''; if (typeof XCM !== 'undefined') { XCM = null; } window.pendingAnim = 'back'; render(); return true; }
        pSub = 'expcats';
        window.pendingAnim = 'back';
        render();
        return true;
      }

      if (typeof pSub !== 'undefined' && pSub) {
        pSub = '';
        if (typeof view !== 'undefined') view = 'act';
        if (typeof pDay !== 'undefined') pDay = null;
        if (typeof pQ !== 'undefined') pQ = '';
        if (typeof selMode !== 'undefined') selMode = false;
        if (typeof sel !== 'undefined') sel = {};
        window.pendingAnim = 'back';
        render();
        return true;
      }

      if ((typeof pDay !== 'undefined' && pDay) || (typeof pQ !== 'undefined' && pQ) ||
          (typeof selMode !== 'undefined' && selMode)) {
        if (typeof pDay !== 'undefined') pDay = null;
        if (typeof pQ !== 'undefined') pQ = '';
        if (typeof selMode !== 'undefined') selMode = false;
        if (typeof sel !== 'undefined') sel = {};
        window.pendingAnim = 'back';
        render();
        return true;
      }

      if (typeof tab !== 'undefined' && tab !== 'home') {
        tab = 'home';
        if (typeof cur !== 'undefined') { cur = 0; }
        window.pendingAnim = 'back';
        render();
        return true;
      }
    } catch (e) {
      // لو حصل أي خطأ، بنسيب الأندرويد يقفل التطبيق.
    }
    return false;
  };

  // (2ب) استرجاع نسخة اختيارية من الأندرويد.
  window.__importState = function (json) {
    try {
      JSON.parse(json);
      // v102: أي حفظ مؤجل بيتلغي قبل الكتابة، فمفيش حالة قديمة تكتب فوق النسخة المسترجعة.
      try { if (window.__cancelSave) window.__cancelSave(); } catch (e) { /* ignore */ }
      localStorage.setItem(currentKey(), json);
      mirror();
      location.reload();
      return true;
    } catch (e) {
      return false;
    }
  };

  // v92: تاريخ واضح للنسخة الاحتياطية — يوم/شهر/سنة + الساعة (أرقام لاتينية).
  function bkLabel(ts) {
    var d = new Date(ts), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var h = d.getHours(), mi = d.getMinutes(), h12 = h % 12; if (h12 === 0) h12 = 12;
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + p(h12) + ':' + p(mi) + ' ' + (h < 12 ? 'ص' : 'م');
  }
  function backupAt() { try { return +(localStorage.getItem('vcshop1.backupAt') || 0) || 0; } catch (e) { return 0; } }
  function paintBackupAt() {
    try {
      var el = document.getElementById('bklast');
      if (!el) return;
      var t = backupAt();
      el.textContent = t ? ('آخر نسخة: ' + bkLabel(t)) : 'لسه مفيش نسخة محفوظة على الموبايل.';
    } catch (e) { /* ignore */ }
  }
  function exportBackup() {
    try {
      if (!native || !native.exportBackup) return;
      // v102: بنحفظ المؤجل الأول، فالنسخة بتاعة «تصدير» فيها آخر تعديل مش اللي قبله.
      try { if (window.flushSave) window.flushSave(); } catch (e) { /* ignore */ }
      var raw = localStorage.getItem(currentKey());
      if (!raw) return;
      native.exportBackup(raw);
      try { localStorage.setItem('vcshop1.backupAt', String(Date.now())); } catch (e) { /* ignore */ }
      paintBackupAt();
    } catch (e) { /* ignore */ }
  }

  // =====================================================================
  // (5) تحديث التطبيق
  // =====================================================================

  var MANIFEST_URL = 'https://raw.githubusercontent.com/mahomed2010/cash-shop/main/dist/update.json';
  // نفس الملف من GitHub API: مش بيعدي على كاش الـCDN، فبيرجّع آخر نسخة فورًا.
  var API_MANIFEST_URL = 'https://api.github.com/repos/mahomed2010/cash-shop/contents/dist/update.json?ref=main';
  var CHECK_TIMEOUT = 15000;
  var DOWNLOAD_TIMEOUT = 180000;

  var upd = { state: 'idle', manifest: null, apk: null, timer: 0, version: null, readCode: 0, source: '' };

  function installed() {
    if (upd.version) return upd.version;
    var v = { code: 0, name: '' };
    try {
      if (native && native.appVersion) {
        var raw = native.appVersion();
        if (raw) {
          var o = JSON.parse(raw);
          v = { code: parseInt(o.code, 10) || 0, name: String(o.name || '') };
        }
      }
    } catch (e) { /* ignore */ }
    upd.version = v;
    return v;
  }

  function versionLabel() {
    var v = installed();
    return v.name ? ('v' + String(v.name).replace(/^v/i, '')) : '';
  }

  function mb(n) {
    n = Number(n) || 0;
    if (!n) return '';
    return (n / 1048576).toFixed(1) + ' ميجا';
  }

  function clearTimer() {
    if (upd.timer) { clearTimeout(upd.timer); upd.timer = 0; }
  }

  function sheetHtml(body) {
    return '<div class="sheet"><form id="updform"><h2 style="margin-top:0">تحديث التطبيق</h2>' +
      '<div id="updbody">' + body + '</div>' +
      '<div class="grid" style="margin-top:8px">' +
      '<button type="button" class="ghost" id="updclose">إغلاق</button>' +
      '</div></form></div>';
  }

  function bodyFor(state) {
    var m = upd.manifest || {};
    var v = installed();
    switch (state) {
      case 'checking':
        return '<div class="sub">بنتأكد من التحديث…</div>';
      case 'current':
        return '<div class="sub">عندك آخر نسخة' + (v.name ? ' (' + versionLabel() + ')' : '') + '.</div>' +
          '<div class="sub" style="margin-top:6px">الملف اللي اتقرا: ' + readLabel() + ' · ' + sourceLabel() + '</div>';
      case 'stale':
        return '<div class="sub" style="margin-bottom:6px">السيرفر رجّع نسخة أقدم من اللي عندك: ' + readLabel() + ' وانت على ' + versionLabel() + '.</div>' +
          '<div class="sub" style="margin-bottom:10px">يعني الكاش لسه قديم. ' + sourceLabel() + '. جرّب تاني بعد دقيقة.</div>' +
          '<button type="button" class="ghost" id="updretry" style="width:100%">جرّب تاني</button>';
      case 'available':
        return '<div style="font-weight:700;margin-bottom:4px">في نسخة جديدة ' + (m.versionName || ('v' + m.versionCode)) + '</div>' +
          (m.note ? '<div class="sub" style="margin-bottom:4px">' + escapeHtml(m.note) + '</div>' : '') +
          '<div class="sub">' + [versionLabel() ? 'عندك ' + versionLabel() : '', mb(m.size)].filter(Boolean).join(' · ') + '</div>' +
          '<div class="sub" style="margin-top:2px">' + readLabel() + ' · ' + sourceLabel() + '</div>' +
          '<button type="button" id="updgo" style="width:100%;margin-top:10px">تنزيل</button>';
      case 'downloading':
        return '<div class="sub">بننزّل التحديث… استنى شوية.</div>';
      case 'ready':
        return '<div class="sub" style="margin-bottom:10px">نزّل التحديث واتأكدنا منه. اضغط تثبيت وبعدها وافق على شاشة أندرويد.</div>' +
          '<button type="button" id="updinstall" style="width:100%">تثبيت</button>';
      case 'installer':
        return '<div class="sub">شاشة التثبيت اتفتحت. وافق عليها وبعد ما تخلص افتح التطبيق من جديد.</div>';
      case 'needperm':
        return '<div class="sub" style="margin-bottom:10px">أندرويد مانع التثبيت. افتح الإعدادات وفعّل «السماح من هذا المصدر» للتطبيق، وبعدين ارجع واضغط تثبيت.</div>' +
          '<button type="button" id="updperm" style="width:100%">افتح الإعدادات</button>';
      case 'neterr':
        return '<div class="sub" style="margin-bottom:10px">مفيش إنترنت أو السيرفر مش راد. جرّب تاني بعد شوية.</div>' +
          '<button type="button" class="ghost" id="updretry" style="width:100%">جرّب تاني</button>';
      case 'badsha':
        return '<div class="sub" style="margin-bottom:10px">الملف اللي نزل مش مطابق للأصلي، واتمسح. جرّب تاني.</div>' +
          '<button type="button" class="ghost" id="updretry" style="width:100%">جرّب تاني</button>';
      case 'downerr':
        return '<div class="sub" style="margin-bottom:10px">التحميل فشل. جرّب تاني.</div>' +
          '<button type="button" class="ghost" id="updretry" style="width:100%">جرّب تاني</button>';
      case 'noinstaller':
        return '<div class="sub">مفيش مثبّت تطبيقات على الجهاز يفتح الملف ده.</div>';
      default:
        return '<div class="sub">اضغط «تحديث التطبيق» للتأكد من النسخة.</div>';
    }
  }

  function readLabel() {
    return upd.readCode ? ('نسخة ' + upd.readCode) : 'نسخة مش معروفة';
  }

  function sourceLabel() {
    if (upd.source === 'api') return 'مقروء من GitHub API';
    if (upd.source === 'raw') return 'مقروء من raw.githubusercontent';
    return 'مصدر غير معروف';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function paint() {
    var body = document.getElementById('updbody');
    if (!body) return;
    body.innerHTML = bodyFor(upd.state);
    wire();
    var badge = document.getElementById('updver');
    if (badge) {
      if (upd.state === 'available') {
        badge.textContent = 'تحديث متاح';
        badge.style.color = 'var(--sky)';
        badge.style.fontWeight = '700';
      } else {
        badge.textContent = versionLabel();
        badge.style.color = 'var(--mute)';
        badge.style.fontWeight = '400';
      }
    }
  }

  function wire() {
    var close = document.getElementById('updclose');
    if (close) close.onclick = function () { clearTimer(); document.getElementById('sheet').innerHTML = ''; };

    var go = document.getElementById('updgo');
    if (go) go.onclick = startDownload;

    var inst = document.getElementById('updinstall');
    if (inst) inst.onclick = function () { openInstaller(); };

    var perm = document.getElementById('updperm');
    if (perm) perm.onclick = function () {
      try { if (native && native.openInstallSettings) native.openInstallSettings(); } catch (e) { /* ignore */ }
    };

    var retry = document.getElementById('updretry');
    if (retry) retry.onclick = runCheck;
  }

  function openSheet() {
    var host = document.getElementById('sheet');
    if (!host) return;
    host.innerHTML = sheetHtml(bodyFor(upd.state));
    wire();
  }

  function fail(state) {
    clearTimer();
    upd.state = state;
    paint();
  }

  function runCheck() {
    clearTimer();
    upd.manifest = null;
    upd.apk = null;
    upd.readCode = 0;
    upd.source = '';
    upd.state = 'checking';
    openSheet();
    paint();

    var v = installed();
    var done = false;
    var finish = function (state, manifest) {
      if (done) return;
      done = true;
      clearTimer();
      if (manifest) upd.manifest = manifest;
      upd.state = state;
      paint();
    };

    upd.timer = setTimeout(function () { finish('neterr'); }, CHECK_TIMEOUT);

    var ctrl = null;
    try { if (window.AbortController) ctrl = new AbortController(); } catch (e) { ctrl = null; }
    var opts = { cache: 'no-store', redirect: 'follow' };
    if (ctrl) opts.signal = ctrl.signal;

    var timerStop = function () { if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } } };

    if (!window.fetch) { finish('neterr'); return; }

    var valid = function (m) {
      if (!m) return false;
      var c = parseInt(m.versionCode, 10);
      if (!(c > 0)) return false;
      if (!/^https:\/\//.test(String(m.url || ''))) return false;
      if (!/^[0-9a-f]{64}$/i.test(String(m.sha256 || ''))) return false;
      return true;
    };

    var accept = function (m, src) {
      upd.readCode = parseInt(m.versionCode, 10) || 0;
      upd.source = src;
      if (upd.readCode > (v.code || 0)) finish('available', m);
      else if (upd.readCode < (v.code || 0)) finish('stale', m);
      else finish('current', m);
    };

    // 1) GitHub API الأول: مفيش كاش وسيط، فمستحيل يقول «عندك آخر نسخة» وهو مش آخر نسخة.
    var fromApi = function () {
      return fetch(API_MANIFEST_URL, { cache: 'no-store', redirect: 'follow', headers: { 'Accept': 'application/vnd.github.raw' } })
        .then(function (r) {
          if (!r.ok) throw new Error('http');
          return r.text();
        })
        .then(function (t) {
          var m = JSON.parse(t);
          if (!valid(m)) throw new Error('bad_manifest');
          return m;
        });
    };

    // 2) لو الـAPI فشل (شبكة أو حد المعدل): raw مع كسر كاش.
    var fromRaw = function () {
      return fetch(MANIFEST_URL + '?t=' + Date.now(), opts)
        .then(function (r) {
          if (!r.ok) throw new Error('http');
          return r.json();
        })
        .then(function (m) {
          if (!valid(m)) throw new Error('bad_manifest');
          return m;
        });
    };

    fromApi()
      .then(function (m) { accept(m, 'api'); })
      .catch(function () {
        return fromRaw().then(function (m) { accept(m, 'raw'); });
      })
      .catch(function () {
        timerStop();
        finish('neterr');
      });
  }

  function startDownload() {
    if (!upd.manifest) return;
    if (!native || !native.startUpdateDownload) {
      fail('noinstaller');
      return;
    }
    clearTimer();
    upd.state = 'downloading';
    paint();
    upd.timer = setTimeout(function () { if (upd.state === 'downloading') fail('downerr'); }, DOWNLOAD_TIMEOUT);
    try {
      native.startUpdateDownload(upd.manifest.url, upd.manifest.sha256);
    } catch (e) {
      fail('downerr');
    }
  }

  function openInstaller() {
    if (!upd.apk) return;
    try {
      if (native && native.installUpdate) native.installUpdate(upd.apk);
      else fail('noinstaller');
    } catch (e) {
      fail('noinstaller');
    }
  }

  // اللي الأندرويد بينده عليه بعد التنزيل أو التثبيت.
  window.__upd = {
    done: function (path, size) {
      clearTimer();
      upd.apk = String(path || '');
      upd.state = upd.apk ? 'ready' : 'downerr';
      paint();
    },
    fail: function (code) {
      var c = String(code || '');
      clearTimer();
      if (c === 'sha') upd.state = 'badsha';
      else if (c === 'no_installer') upd.state = 'noinstaller';
      else if (c === 'net' || c === 'http') upd.state = 'neterr';
      else upd.state = 'downerr';
      paint();
    },
    needPermission: function () { clearTimer(); upd.state = 'needperm'; paint(); },
    installerOpened: function () { clearTimer(); upd.state = 'installer'; paint(); }
  };

  // =====================================================================
  // شاشة الإعدادات: صفوف النسخة الاحتياطية والتحديث
  // =====================================================================

  function decorateSettings() {
    try {
      var form = document.querySelector('#sheet form');
      if (!form || form.querySelector('#bkrow')) return;

      var row = document.createElement('div');
      row.id = 'bkrow';
      row.style.cssText = 'margin-top:14px;padding-top:12px;border-top:1px solid var(--line)';
      row.innerHTML =
        '<div class="k" style="font-size:13px;color:var(--mute);margin-bottom:8px">النسخة الاحتياطية</div>' +
        '<div style="display:flex;gap:8px">' +
        '<button type="button" class="ghost" id="bkexp" style="flex:1;padding:10px">حفظ نسخة</button>' +
        '<button type="button" class="ghost" id="bkimp" style="flex:1;padding:10px">استرجاع نسخة</button>' +
        '</div>' +
        '<div class="sub" id="bklast" style="margin-top:6px"></div>' +
        '<div class="k" style="font-size:13px;color:var(--mute);margin:14px 0 8px">تحديث التطبيق</div>' +
        '<button type="button" class="ghost" id="updbtn" style="width:100%;padding:12px;display:flex;justify-content:space-between;align-items:center;gap:8px">' +
        '<span>تحديث التطبيق</span><span id="updver" style="color:var(--mute)">' + escapeHtml(versionLabel()) + '</span></button>';

      var err = form.querySelector('.err');
      form.insertBefore(row, err || null);

      var exp = row.querySelector('#bkexp');
      var imp = row.querySelector('#bkimp');
      var updBtn = row.querySelector('#updbtn');
      if (exp) exp.addEventListener('click', exportBackup);
      paintBackupAt();
      if (imp) imp.addEventListener('click', function () {
        try { if (native && native.importBackup) native.importBackup(); } catch (e) { /* ignore */ }
      });
      if (updBtn) updBtn.addEventListener('click', runCheck);
    } catch (e) { /* ignore */ }
  }

  function onReady() {
    // (3ب) رقم النسخة الحقيقي للصفحة: شاشة الإعدادات بتقراه بدل أي نص ثابت.
    try { window.__appVersionName = String((installed() || {}).name || ''); } catch (e) { /* ignore */ }

    // (1ب) بعد ما الصفحة تجهز: نلفّ دالة الحفظ الأصلية عشان تعمل نسخة محلية كل مرة.
    try {
      if (typeof window.save === 'function' && !window.save.__mirrored) {
        var original = window.save;
        var wrapped = function () {
          var out = original.apply(window, arguments);
          mirror();
          return out;
        };
        wrapped.__mirrored = true;
        window.save = wrapped;
      }
      mirror();
    } catch (e) { /* ignore */ }

    // الزرار اللي بيفتح الإعدادات: نضيف الصفوف بعد ما الشيت يترسم.
    try {
      var cap = document.getElementById('cap');
      if (cap) cap.addEventListener('click', function () { setTimeout(decorateSettings, 30); });
    } catch (e) { /* ignore */ }

    try {
      window.addEventListener('pagehide', mirror);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') mirror();
      });
    } catch (e) { /* ignore */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }
})();
