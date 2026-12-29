/* سيتي كاش 3 — الجسر بين الواجهة وأندرويد.
   كل حاجة بتمرق من هنا: الحفظ، التحميل، النسخة الاحتياطية، النسخة، التوست.
   على الموبايل: الحالة بتتكتب في مجلد التطبيق (ملف + نسخة احتياطية).
   في المتصفح (اختبار): بيرجع للتخزين المحلي. */
(function () {
  var KEY = 'cashshop3.state';

  function A() {
    try { return window.Android || null; } catch (e) { return null; }
  }

  window.BRIDGE = {
    available: function () { return !!A(); },

    /* الملف الأساسي على الجهاز */
    load: function () {
      var a = A();
      if (a && a.loadState) {
        try { return a.loadState() || ''; } catch (e) {}
      }
      return '';
    },

    /* آخر نسخة سليمة قبل آخر حفظ */
    backup: function () {
      var a = A();
      if (a && a.loadBackup) {
        try { return a.loadBackup() || ''; } catch (e) {}
      }
      return '';
    },

    /* نسخة المتصفح المحلية — آخر ملاذ لو الملفات باظت */
    loadLocal: function () {
      try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
    },

    save: function (json) {
      var ok = false, a = A();
      if (a && a.saveState) {
        try { ok = !!a.saveState(json); } catch (e) { ok = false; }
      }
      try { localStorage.setItem(KEY, json); ok = true; } catch (e) {}
      return ok;
    },

    /* فتح منتقي الملفات لاختيار نسخة احتياطية من التطبيق القديم */
    pickBackup: function () {
      var a = A();
      if (a && a.pickBackup) {
        try { a.pickBackup(); return true; } catch (e) {}
      }
      return false;
    },

    /* الملف اللي المستخدم اختاره (مرة واحدة بس) */
    takeImport: function () {
      var a = A();
      if (a && a.takeImport) {
        try { return a.takeImport() || ''; } catch (e) {}
      }
      return '';
    },

    /* نسخة احتياطية باسم واضح جوه مجلد التطبيق */
    saveCopy: function (name, json) {
      var a = A();
      if (a && a.saveCopy) {
        try { return !!a.saveCopy(name, json); } catch (e) {}
      }
      try { localStorage.setItem('cashshop3.' + name, json); return true; } catch (e) {}
      return false;
    },

    version: function () {
      var a = A();
      if (a && a.appVersion) {
        try { return a.appVersion(); } catch (e) {}
      }
      return '1.0-m1 (1)';
    },

    toast: function (msg) {
      var a = A();
      if (a && a.toast) {
        try { a.toast(msg); return true; } catch (e) {}
      }
      return false;
    }
  };
})();
