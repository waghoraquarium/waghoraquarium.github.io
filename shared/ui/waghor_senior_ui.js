/* ============================================================================
 * Waghor Senior-Friendly UI Controller (40+ Standard)
 * Shared across Waghor AquaLog & Waghor AquaBreed
 * - Font Scaler (ก- / ก / ก+: 16px / 18px / 20px) synced via localStorage
 * - Unified Light / Dark Mode synced via localStorage
 * - 5-Second Undo Toast with automatic commit on timeout
 * - 100% Thai Status & Jargon Badge Translator
 * - IndexedDB Photo Persistence Store (for monthly reports)
 * ============================================================================ */
(function (global) {
  'use strict';

  const KEY_FONT_SCALE = 'waghor_senior_font_scale';
  const KEY_THEME = 'waghor_theme';
  const LEGACY_THEME_KEYS = ['waghor_senior_theme', 'aquabreed_theme', 'aqualog_theme'];
  const VALID_SCALES = ['normal', 'large', 'xlarge'];
  let storageListenerBound = false;

  const THAI_BADGE_MAP = {
    IN: 'รับเข้า',
    OUT: 'ย้ายออก',
    TRANSFER: 'โอนย้าย',
    TRANSFER_OUT: 'ส่งออกโอนย้าย',
    TRANSFER_IN: 'รับเข้าโอนย้าย',
    HEALTH_OUT: 'ส่งรักษา',
    HEALTH_RETURN: 'รับคืนจากรักษา',
    DISPLAY_OUT: 'ส่งเข้าจัดแสดง',
    SOLD: 'จำหน่าย',
    COMPLETED: 'รับเข้าแล้ว',
    PENDING_RECEIVE: 'รอยืนยันรับเข้า',
    PENDING: 'รอดำเนินการ',
    REJECTED: 'ปฏิเสธรับเข้า',
    CANCELLED: 'ยกเลิกแล้ว',
    ACTIVE: 'ใช้งานอยู่',
    READY: 'พร้อมจัดแสดง',
    NURSERY: 'อนุบาล',
    BROODSTOCK: 'พ่อแม่พันธุ์',
    JUVENILE: 'ลูกพันธุ์',
    ADMIN: 'ผู้ดูแลระบบ',
    STAFF: 'เจ้าหน้าที่',
    FIFO: 'ตัดตามล็อตเก่าก่อน',
    'Stock Card': 'บัตรประวัติสัตว์น้ำ',
    Mass: 'เลี้ยงรวม',
    MASS: 'เลี้ยงรวม',
    LAB: 'ห้องปฏิบัติการ',
    FIELD: 'ภาคสนาม'
  };

  let activeUndoTimer = null;
  let activeUndoEl = null;
  let activeUndoCommit = null;

  function safeGet(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.warn('WaghorSeniorUI storage warning:', e);
    }
  }

  function getFontScale() {
    const saved = safeGet(KEY_FONT_SCALE, 'normal');
    return VALID_SCALES.includes(saved) ? saved : 'normal';
  }

  function setFontScale(scale) {
    const next = VALID_SCALES.includes(scale) ? scale : 'normal';
    document.documentElement.setAttribute('data-font-scale', next);
    safeSet(KEY_FONT_SCALE, next);
    syncFontButtons(next);
    return next;
  }

  function syncFontButtons(scale) {
    document.querySelectorAll('[data-wsu-font]').forEach((btn) => {
      const active = btn.getAttribute('data-wsu-font') === scale;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function getTheme() {
    let saved = safeGet(KEY_THEME, '');
    if (saved !== 'dark' && saved !== 'light') {
      for (let i = 0; i < LEGACY_THEME_KEYS.length; i++) {
        const legacy = safeGet(LEGACY_THEME_KEYS[i], '');
        if (legacy === 'dark' || legacy === 'light') {
          saved = legacy;
          safeSet(KEY_THEME, saved);
          break;
        }
      }
    }
    return saved === 'dark' ? 'dark' : 'light';
  }

  function setTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    safeSet(KEY_THEME, next);
    for (let i = 0; i < LEGACY_THEME_KEYS.length; i++) {
      safeSet(LEGACY_THEME_KEYS[i], next);
    }
    syncThemeButtons(next);
    return next;
  }

  function toggleTheme() {
    return setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }

  function syncThemeButtons(theme) {
    const isDark = theme === 'dark';
    const sun = document.getElementById('theme-icon-sun');
    const moon = document.getElementById('theme-icon-moon');
    if (sun) sun.classList.toggle('hidden', !isDark);
    if (moon) moon.classList.toggle('hidden', isDark);

    document.querySelectorAll('#btn-theme-toggle, [data-wsu-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      btn.setAttribute('title', isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด');
      const lbl = btn.querySelector('.wsu-theme-lbl');
      if (lbl) lbl.textContent = isDark ? 'สว่าง' : 'มืด';
    });
  }

  function buildFontControlsHtml() {
    return `
      <div class="wsu-ctrl-group" role="group" aria-label="ปรับขนาดตัวอักษร">
        <button type="button" class="wsu-font-btn" data-wsu-font="normal" title="ตัวอักษรขนาดปกติ (16px)" aria-label="ตัวอักษรขนาดปกติ">ก-</button>
        <button type="button" class="wsu-font-btn" data-wsu-font="large" title="ตัวอักษรขนาดใหญ่ (18px)" aria-label="ตัวอักษรขนาดใหญ่">ก</button>
        <button type="button" class="wsu-font-btn" data-wsu-font="xlarge" title="ตัวอักษรขนาดใหญ่มาก (20px)" aria-label="ตัวอักษรขนาดใหญ่มาก">ก+</button>
      </div>
    `;
  }

  function init(options = {}) {
    const app = options.app || document.documentElement.getAttribute('data-waghor-app') || 'aqualog';
    document.documentElement.setAttribute('data-waghor-app', app);

    const scale = getFontScale();
    const theme = getTheme();
    document.documentElement.setAttribute('data-font-scale', scale);
    document.documentElement.setAttribute('data-theme', theme);

    if (!storageListenerBound && typeof global.addEventListener === 'function') {
      storageListenerBound = true;
      global.addEventListener('storage', (event) => {
        if (event && event.key === KEY_THEME && (event.newValue === 'dark' || event.newValue === 'light')) {
          document.documentElement.setAttribute('data-theme', event.newValue);
          syncThemeButtons(event.newValue);
        }
      });
    }

    const mount = () => {
      const slot = options.mountSelector ? document.querySelector(options.mountSelector) : document.getElementById('wsu-font-controls');
      if (slot && !slot.dataset.wsuMounted) {
        slot.innerHTML = buildFontControlsHtml();
        slot.dataset.wsuMounted = '1';
      }

      document.querySelectorAll('[data-wsu-font]').forEach((btn) => {
        if (btn.dataset.wsuBound) return;
        btn.dataset.wsuBound = '1';
        btn.addEventListener('click', () => setFontScale(btn.getAttribute('data-wsu-font')));
      });

      document.querySelectorAll('[data-wsu-theme-toggle]').forEach((btn) => {
        if (btn.dataset.wsuBound) return;
        btn.dataset.wsuBound = '1';
        btn.addEventListener('click', () => toggleTheme());
      });

      syncFontButtons(getFontScale());
      syncThemeButtons(getTheme());
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mount, { once: true });
    } else {
      mount();
    }
  }

  function dismissUndoToast(runCommit) {
    if (activeUndoTimer) {
      clearTimeout(activeUndoTimer);
      activeUndoTimer = null;
    }
    if (activeUndoEl && activeUndoEl.parentNode) {
      activeUndoEl.parentNode.removeChild(activeUndoEl);
    }
    activeUndoEl = null;
    const commitFn = activeUndoCommit;
    activeUndoCommit = null;
    if (runCommit && typeof commitFn === 'function') {
      try { commitFn(); } catch (e) { console.error('Undo commit error:', e); }
    }
  }

  function showUndoToast(opts = {}) {
    // Flush any pending previous destructive action before starting a new toast
    dismissUndoToast(true);

    const message = String(opts.message || 'ลบรายการแล้ว');
    const undoLabel = String(opts.undoLabel || 'ยกเลิกการลบ');
    const durationMs = Number(opts.durationMs) > 0 ? Number(opts.durationMs) : 5000;
    const onUndo = typeof opts.onUndo === 'function' ? opts.onUndo : null;
    const onCommit = typeof opts.onCommit === 'function' ? opts.onCommit : null;

    const wrap = document.createElement('div');
    wrap.className = 'wsu-undo-toast no-print';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');

    const body = document.createElement('div');
    body.className = 'wsu-undo-body';

    const msgEl = document.createElement('div');
    msgEl.className = 'wsu-undo-msg';
    msgEl.textContent = message;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wsu-undo-btn';
    btn.textContent = undoLabel;

    body.appendChild(msgEl);
    body.appendChild(btn);

    const track = document.createElement('div');
    track.className = 'wsu-undo-track';
    const bar = document.createElement('div');
    bar.className = 'wsu-undo-bar';
    bar.style.transition = `transform ${durationMs}ms linear`;
    track.appendChild(bar);

    wrap.appendChild(body);
    wrap.appendChild(track);
    document.body.appendChild(wrap);

    activeUndoEl = wrap;
    activeUndoCommit = onCommit;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        bar.style.transform = 'scaleX(0)';
      });
    });

    btn.addEventListener('click', () => {
      dismissUndoToast(false);
      if (onUndo) {
        try { onUndo(); } catch (e) { console.error('Undo handler error:', e); }
      }
    });

    activeUndoTimer = setTimeout(() => {
      dismissUndoToast(true);
    }, durationMs);
  }

  function translateBadge(code, fallback) {
    const key = String(code ?? '').trim();
    if (!key) return fallback || '-';
    if (Object.prototype.hasOwnProperty.call(THAI_BADGE_MAP, key)) {
      return THAI_BADGE_MAP[key];
    }
    const upper = key.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(THAI_BADGE_MAP, upper)) {
      return THAI_BADGE_MAP[upper];
    }
    return fallback || key;
  }

  function createPhotoStore(dbName = 'WaghorReportPhotosDB', storeName = 'photos') {
    function openDb() {
      return new Promise((resolve, reject) => {
        if (!global.indexedDB) {
          reject(new Error('IndexedDB not supported'));
          return;
        }
        const req = global.indexedDB.open(dbName, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
      });
    }

    async function get(key) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    }

    async function set(key, value) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(value, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    }

    async function remove(key) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    }

    return { get, set, remove };
  }

  global.WaghorSeniorUI = {
    init,
    getFontScale,
    setFontScale,
    getTheme,
    setTheme,
    toggleTheme,
    showUndoToast,
    dismissUndoToast,
    translateBadge,
    THAI_BADGE_MAP,
    createPhotoStore
  };
})(window);