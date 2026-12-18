/*
 * bridge.js — الجسر بين الصفحة وأندرويد.
 *
 * 1) تخزين دائم: بيسترجع نسخة البيانات من ملف التطبيق لو localStorage اتمسح،
 *    وبيبعت نسخة للاندرويد بعد كل حفظ (native.saveState).
 * 2) نسخة احتياطية: زرارين جوه شاشة "الإعدادات" (حفظ نسخة / استرجاع نسخة).
 * 3) زرار "مشاركة PDF": بيوفر window.claude.use('downloads') اللي الصفحة بتدور عليه.
 * 4) زرار الرجوع في الموبايل: window.__androidBack.
 *
 * مفيش أي اتصال بالشبكة هنا.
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

  function mirror() {
    try {
      if (!native || !native.saveState) return;
      var raw = localStorage.getItem(currentKey());
      if (raw) native.saveState(raw);
    } catch (e) { /* مش هنوقف التطبيق */ }
  }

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

      if (typeof lineArch !== 'undefined' && lineArch) { lineArch = false; window.pendingAnim = 'back'; render(); return true; }

      if (typeof menuOpen !== 'undefined' && menuOpen) { menuOpen = false; window.pendingAnim = 'back'; render(); return true; }

      if (typeof tab !== 'undefined' && tab !== 'home' && tab !== 'profit' &&
          typeof cur !== 'undefined' && cur) { cur = 0; window.pendingAnim = 'back'; render(); return true; }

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
      localStorage.setItem(currentKey(), json);
      mirror();
      location.reload();
      return true;
    } catch (e) {
      return false;
    }
  };

  function exportBackup() {
    try {
      if (!native || !native.exportBackup) return;
      var raw = localStorage.getItem(currentKey());
      if (!raw) return;
      native.exportBackup(raw);
    } catch (e) { /* ignore */ }
  }

  // (2أ) زرارين النسخ الاحتياطي جوه شاشة الإعدادات.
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
        '</div>';

      var err = form.querySelector('.err');
      form.insertBefore(row, err || null);

      var exp = row.querySelector('#bkexp');
      var imp = row.querySelector('#bkimp');
      if (exp) exp.addEventListener('click', exportBackup);
      if (imp) imp.addEventListener('click', function () {
        try { if (native && native.importBackup) native.importBackup(); } catch (e) { /* ignore */ }
      });
    } catch (e) { /* ignore */ }
  }

  function onReady() {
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

    // الزرار اللي بيفتح الإعدادات: نضيف الزرارين بعد ما الشيت يترسم.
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
