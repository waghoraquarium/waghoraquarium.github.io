/**
 * Waghor Aquarium Centralized SSO — Client Auth SDK
 * Supports browser global (`window.WaghorAuth`) and CommonJS (`module.exports`).
 * Zero external dependencies, CSP-safe (no innerHTML, no inline <style>),
 * XSS-safe (`textContent` + `createElement`/`createElementNS`), iOS PWA resilient.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'waghor_sso_session';
  var PASSKEY_STORAGE_KEY = 'waghor_sso_passkey';
  var DEFAULT_HUB_URL = '../WaghorHub/';
  var DEFAULT_LOGO_SUBPATH = 'icons/Logo.png?v=5';
  var SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) ? document.currentScript.src : '';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var THAI_MESSAGES = {
    AUTH_MISSING: 'ไม่พบเซสชัน กรุณาเข้าสู่ระบบ',
    AUTH_INVALID: 'เซสชันหมดอายุหรือมีการเปลี่ยน PIN กรุณาเข้าสู่ระบบใหม่',
    AUTH_EXPIRED: 'เซสชันหมดอายุหรือมีการเปลี่ยน PIN กรุณาเข้าสู่ระบบใหม่',
    SESSION_REVOKED: 'เซสชันหมดอายุหรือมีการเปลี่ยน PIN กรุณาเข้าสู่ระบบใหม่',
    ACCOUNT_INACTIVE: 'บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน',
    INVALID_CREDENTIALS: 'รหัสพนักงานหรือรหัส PIN ไม่ถูกต้อง',
    BAD_REQUEST: 'กรุณากรอกรหัสพนักงานและรหัส PIN ให้ครบถ้วน',
    NETWORK_ERROR: 'ไม่สามารถเชื่อมต่อระบบยืนยันตัวตนได้ กรุณาลองใหม่อีกครั้ง',
    UNAUTHORIZED_TITLE: 'ไม่มีสิทธิ์เข้าถึงแอปนี้',
    INVALID_CURRENT_PIN: 'PIN เดิมไม่ถูกต้อง',
    INVALID_PIN_FORMAT: 'PIN ใหม่ต้องเป็นตัวเลข 4–8 หลักเท่านั้น',
    PIN_SAME_AS_OLD: 'PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม',
    PIN_MISMATCH: 'ยืนยัน PIN ใหม่ไม่ตรงกัน',
    RATE_LIMITED: 'กรอก PIN เดิมผิดหลายครั้ง กรุณารอ 5 นาทีแล้วลองใหม่อีกครั้ง'
  };

  var state = {
    config: createDefaultConfig(),
    activeSession: null,
    memorySession: null,
    storageFallbackActive: false,
    inFlightInitPromise: null,
    inFlightLogoutPromise: null,
    pendingAuthWaiters: [],
    authEpoch: 0,
    resetGeneration: 0,
    isSubmitting: false,
    initReadyFired: false,
    awaitingUiMode: null,
    lastLoginReason: '',
    lastUnauthProfile: null,
    skipNextAutoBiometric: false,
    badgeEl: null,
    changePinFocusTrapRelease: null,
    toastTimer: null,
    keydownHandler: null,
    keydownDoc: null,
    liquidCleanup: null,
    loginFocusTrapRelease: null,
    unauthFocusTrapRelease: null,
    confirmFocusTrapRelease: null
  };

  function createDefaultConfig() {
    return {
      authUrl: '',
      appKey: null,
      requireLogin: true,
      hubUrl: DEFAULT_HUB_URL,
      badgeContainer: null,
      onReady: null,
      onAuthenticated: null,
      onLogout: null,
      fetchFn: null,
      optimisticSession: false,
      revalidateIntervalMs: 0,
      confirmLogout: true,
      showChangePin: false
    };
  }

  function getGlobal() {
    if (typeof globalThis !== 'undefined') return globalThis;
    if (typeof window !== 'undefined') return window;
    return root || {};
  }

  function getDoc() {
    var g = getGlobal();
    if (g.window && g.window.document) return g.window.document;
    if (g.document) return g.document;
    return null;
  }

  function getNav() {
    var g = getGlobal();
    if (g.window && g.window.navigator) return g.window.navigator;
    if (g.navigator) return g.navigator;
    return null;
  }

  function getUserAgent() {
    try {
      var nav = getNav();
      return nav && nav.userAgent ? String(nav.userAgent).slice(0, 255) : '';
    } catch (_) {
      return '';
    }
  }

  function resolveFetch(overrideFn) {
    if (typeof overrideFn === 'function') return overrideFn;
    var g = getGlobal();
    if (typeof g.fetch === 'function') {
      return function (url, opts) {
        return g.fetch.call(g, url, opts);
      };
    }
    if (g.window && typeof g.window.fetch === 'function') {
      return function (url, opts) {
        return g.window.fetch.call(g.window, url, opts);
      };
    }
    return null;
  }

  function getLocalStorageHandle() {
    try {
      var g = getGlobal();
      var ls = g.window ? g.window.localStorage : g.localStorage;
      if (
        ls &&
        typeof ls.getItem === 'function' &&
        typeof ls.setItem === 'function' &&
        typeof ls.removeItem === 'function'
      ) {
        return ls;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function cloneProfile(profile) {
    if (!profile || typeof profile !== 'object') return null;
    var permsCopy = {};
    if (profile.permissions && typeof profile.permissions === 'object') {
      var REPAIR_CANONICAL = {
        staff: 'STAFF',
        technician: 'technician',
        building: 'building',
        support_head: 'support_head'
      };
      var keys = Object.keys(profile.permissions);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var rawPerm = profile.permissions[k];
        if (typeof rawPerm === 'string') {
          var trimmedPerm = rawPerm.trim();
          var upPerm = trimmedPerm.toUpperCase();
          var lowPerm = trimmedPerm.toLowerCase();
          if (!trimmedPerm || upPerm === 'NONE' || upPerm === 'FALSE' || upPerm === '0' || upPerm === 'NO') {
            permsCopy[k] = false;
          } else if (upPerm === 'VIEW' || upPerm === 'EDIT' || upPerm === 'ADMIN') {
            permsCopy[k] = upPerm;
          } else if (k === 'Perm_Repair' && Object.prototype.hasOwnProperty.call(REPAIR_CANONICAL, lowPerm)) {
            permsCopy[k] = REPAIR_CANONICAL[lowPerm];
          } else if (upPerm === 'TRUE' || upPerm === '1' || upPerm === 'YES') {
            permsCopy[k] = true;
          } else {
            permsCopy[k] = false;
          }
        } else {
          permsCopy[k] = Boolean(rawPerm);
        }
      }
    }
    return {
      staffId: profile.staffId !== undefined && profile.staffId !== null ? String(profile.staffId) : '',
      fullName: profile.fullName !== undefined && profile.fullName !== null ? String(profile.fullName) : '',
      role: profile.role !== undefined && profile.role !== null ? String(profile.role) : '',
      department: profile.department !== undefined && profile.department !== null ? String(profile.department) : '',
      permissions: permsCopy,
      pushGroups: profile.pushGroups !== undefined && profile.pushGroups !== null ? String(profile.pushGroups) : ''
    };
  }

  function normalizeSessionObject(rawObj) {
    if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return null;
    var token = typeof rawObj.token === 'string' ? rawObj.token.trim() : '';
    if (!token) return null;
    var profile = cloneProfile(rawObj.profile);
    if (!profile) return null;
    return {
      token: token,
      profile: profile,
      expiresAt: rawObj.expiresAt !== undefined && rawObj.expiresAt !== null ? String(rawObj.expiresAt) : null,
      savedAt: rawObj.savedAt !== undefined && rawObj.savedAt !== null ? String(rawObj.savedAt) : new Date().toISOString()
    };
  }

  var safeStorage = {
    read: function () {
      var raw = null;
      var ls = getLocalStorageHandle();
      if (ls && !state.storageFallbackActive) {
        try {
          raw = ls.getItem(STORAGE_KEY);
        } catch (_) {
          state.storageFallbackActive = true;
          raw = state.memorySession;
        }
      } else {
        raw = state.memorySession;
      }

      if (!raw || typeof raw !== 'string') {
        return null;
      }

      var parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        safeStorage.clear();
        return null;
      }

      var normalized = normalizeSessionObject(parsed);
      if (!normalized) {
        safeStorage.clear();
        return null;
      }
      return normalized;
    },

    write: function (sessionObj) {
      var normalized = normalizeSessionObject(sessionObj);
      if (!normalized) return null;
      var serialized = JSON.stringify(normalized);
      state.activeSession = normalized;

      var ls = getLocalStorageHandle();
      if (ls) {
        try {
          ls.setItem(STORAGE_KEY, serialized);
          state.storageFallbackActive = false;
          state.memorySession = null;
          return normalized;
        } catch (_) {
          // Safari Private Mode / QuotaExceededError -> fallback to in-memory
        }
      }
      state.storageFallbackActive = true;
      state.memorySession = serialized;
      return normalized;
    },

    clear: function () {
      state.activeSession = null;
      state.memorySession = null;
      state.storageFallbackActive = false;
      var ls = getLocalStorageHandle();
      if (ls) {
        try {
          ls.removeItem(STORAGE_KEY);
        } catch (_) {
          // Ignore storage removal errors in restricted environments
        }
      }
    }
  };


  function isBiometricSupported() {
    var g = getGlobal();
    var nav = getNav();
    var win = g.window || g;
    if (!win || !win.PublicKeyCredential || !nav || !nav.credentials) return false;
    if (win.isSecureContext === false) return false;
    return typeof nav.credentials.create === 'function' && typeof nav.credentials.get === 'function';
  }

  function bioBufToBase64Url(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    var b64 = (typeof btoa === 'function') ? btoa(binary) : '';
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function bioBase64UrlToBuf(base64url) {
    var padded = String(base64url || '').replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) padded += '=';
    var binary = (typeof atob === 'function') ? atob(padded) : '';
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function bioRandomBytes(len) {
    var arr = new Uint8Array(len);
    var g = getGlobal();
    if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
      g.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  }

  function bioRandomHex(byteLen) {
    var bytes = bioRandomBytes(byteLen || 32);
    var hex = '';
    for (var i = 0; i < bytes.length; i++) {
      var h = bytes[i].toString(16);
      hex += (h.length === 1 ? '0' + h : h);
    }
    return hex;
  }

  function readStoredPasskey() {
    var ls = getLocalStorageHandle();
    if (!ls) return null;
    try {
      var raw = ls.getItem(PASSKEY_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.credentialId !== 'string' || !parsed.credentialId.trim()) return null;
      return {
        credentialId: parsed.credentialId.trim(),
        passkeySecret: parsed.passkeySecret ? String(parsed.passkeySecret).trim() : '',
        staffId: parsed.staffId ? String(parsed.staffId).trim() : '',
        fullName: parsed.fullName ? String(parsed.fullName).trim() : ''
      };
    } catch (_) {
      return null;
    }
  }

  function writeStoredPasskey(rec) {
    var ls = getLocalStorageHandle();
    if (!ls || !rec || !rec.credentialId) return false;
    try {
      ls.setItem(PASSKEY_STORAGE_KEY, JSON.stringify({
        credentialId: String(rec.credentialId).trim(),
        passkeySecret: rec.passkeySecret ? String(rec.passkeySecret).trim() : '',
        staffId: String(rec.staffId || '').trim(),
        fullName: String(rec.fullName || '').trim(),
        savedAt: new Date().toISOString()
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function clearStoredPasskey() {
    var ls = getLocalStorageHandle();
    if (!ls) return;
    try {
      ls.removeItem(PASSKEY_STORAGE_KEY);
    } catch (_) {
      // ignore
    }
  }

  function isSessionExpired(session) {
    if (!session || !session.token || !session.profile) return true;
    if (
      session.expiresAt === undefined ||
      session.expiresAt === null ||
      String(session.expiresAt).trim() === ''
    ) {
      return true;
    }
    var expMs = Date.parse(String(session.expiresAt));
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      return true;
    }
    return false;
  }

  function shouldBackgroundRevalidate(session) {
    if (!session || !session.savedAt) return true;
    var interval = typeof state.config.revalidateIntervalMs === 'number' && state.config.revalidateIntervalMs >= 0
      ? state.config.revalidateIntervalMs
      : 5 * 60 * 1000;
    if (interval === 0) return true;
    var savedMs = Date.parse(session.savedAt);
    if (isNaN(savedMs)) return true;
    return (Date.now() - savedMs) >= interval;
  }

  function hasAppPermission(profile, appKey) {
    if (!appKey) return true;
    if (!profile) return false;
    if (String(profile.role || '').trim().toUpperCase() === 'ADMIN') return true;
    if (!profile.permissions) return false;
    var val = profile.permissions[appKey];
    if (val === true) return true;
    var norm = String(val === null || val === undefined ? '' : val).trim().toUpperCase();
    return (
      norm === 'TRUE' ||
      norm === '1' ||
      norm === 'YES' ||
      norm === 'VIEW' ||
      norm === 'EDIT' ||
      norm === 'ADMIN' ||
      norm === 'STAFF' ||
      norm === 'TECHNICIAN' ||
      norm === 'BUILDING' ||
      norm === 'SUPPORT_HEAD'
    );
  }

  function sanitizeHubUrl(url) {
    if (typeof url !== 'string') return DEFAULT_HUB_URL;
    var trimmed = url.trim();
    if (!trimmed) return DEFAULT_HUB_URL;
    // Reject C0/C1 control characters (including NEL \u0085)
    if (/[\u0000-\u001F\u007F-\u009F]/.test(trimmed)) {
      return DEFAULT_HUB_URL;
    }
    // Allow explicit http/https URLs
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    // Reject protocol-relative (//), backslash-leading (\, \\, /\), or backslashes before query/hash
    var beforeQueryHash = trimmed.split(/[?#]/)[0];
    if (
      /^\/[\/\\]/.test(trimmed) ||
      trimmed.indexOf('\\') === 0 ||
      beforeQueryHash.indexOf('\\') !== -1
    ) {
      return DEFAULT_HUB_URL;
    }
    // Allow safe relative paths
    if (trimmed.indexOf('./') === 0 || trimmed.indexOf('../') === 0 || trimmed.indexOf('/') === 0) {
      return trimmed;
    }
    // Allow plain relative paths without a scheme (no colon before first slash)
    var slashIdx = beforeQueryHash.indexOf('/');
    var colonIdx = beforeQueryHash.indexOf(':');
    if (colonIdx === -1 || (slashIdx !== -1 && colonIdx > slashIdx)) {
      return trimmed;
    }
    return DEFAULT_HUB_URL;
  }

  function mapErrorMessage(code, serverError) {
    if (typeof serverError === 'string' && serverError.trim() !== '') {
      return serverError.trim();
    }
    if (code && THAI_MESSAGES[code]) {
      return THAI_MESSAGES[code];
    }
    return THAI_MESSAGES.NETWORK_ERROR;
  }

  function resolveSessionInvalidReason(code, serverError) {
    if (code === 'ACCOUNT_INACTIVE') {
      return mapErrorMessage(code, serverError);
    }
    if (code === 'AUTH_INVALID' || code === 'AUTH_EXPIRED' || code === 'AUTH_MISSING' || code === 'SESSION_REVOKED') {
      return THAI_MESSAGES.SESSION_REVOKED;
    }
    return mapErrorMessage(code || 'SESSION_REVOKED', serverError);
  }

  function authPost(payload) {
    var authUrl = state.config && state.config.authUrl ? String(state.config.authUrl).trim() : '';
    if (!authUrl) {
      return Promise.reject(new Error('authUrl is required'));
    }
    var fetchImpl = resolveFetch(state.config.fetchFn);
    if (!fetchImpl) {
      return Promise.reject(new Error('fetch API is unavailable'));
    }

    try {
      return Promise.resolve(
        fetchImpl(authUrl, {
          method: 'POST',
          credentials: 'omit',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8'
          },
          redirect: 'follow',
          cache: 'no-store',
          body: JSON.stringify(payload),
          __waghorAuthInternal: true
        })
      ).then(function (res) {
        if (!res) {
          throw new Error('HTTP unknown');
        }
        if (res.status === 401) {
          return Promise.resolve().then(function () { return res.json(); }).catch(function () { return null; }).then(function (data) {
            return {
              ok: false,
              status: 401,
              code: (data && data.code) ? data.code : 'AUTH_INVALID',
              error: (data && data.error) ? data.error : THAI_MESSAGES.SESSION_REVOKED
            };
          });
        }
        if (!res.ok) {
          var status = typeof res.status !== 'undefined' ? res.status : 'unknown';
          throw new Error('HTTP ' + status);
        }
        return res.json();
      });
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function setClassFlag(el, className, active) {
    if (!el) return;
    if (el.classList && typeof el.classList.add === 'function' && typeof el.classList.remove === 'function') {
      if (active) {
        el.classList.add(className);
      } else {
        el.classList.remove(className);
      }
      return;
    }
    var current = typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean) : [];
    var idx = current.indexOf(className);
    if (active && idx === -1) {
      current.push(className);
    } else if (!active && idx !== -1) {
      current.splice(idx, 1);
    }
    el.className = current.join(' ');
  }

  function lockBodyScroll() {
    var doc = getDoc();
    if (doc && doc.body) {
      setClassFlag(doc.body, 'waghor-auth-locked', true);
    }
    attachEscapeBlocker();
  }

  function unlockBodyScrollIfClear() {
    var doc = getDoc();
    if (!doc) return;
    var hasLogin = Boolean(findNode(doc, 'waghor-auth-login-overlay', 'data-waghor-auth-modal'));
    var hasUnauth = Boolean(findNode(doc, 'waghor-auth-unauth-overlay', 'data-waghor-auth-unauth'));
    if (!hasLogin && !hasUnauth) {
      if (doc.body) {
        setClassFlag(doc.body, 'waghor-auth-locked', false);
      }
      detachEscapeBlocker();
    }
  }

  function attachEscapeBlocker() {
    var doc = getDoc();
    if (!doc || typeof doc.addEventListener !== 'function') return;
    if (state.keydownHandler) return;

    state.keydownHandler = function (e) {
      if (!e) return;
      if (e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27 || e.which === 27) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
      }
    };
    state.keydownDoc = doc;
    doc.addEventListener('keydown', state.keydownHandler, true);
  }

  function detachEscapeBlocker() {
    if (state.keydownHandler && state.keydownDoc && typeof state.keydownDoc.removeEventListener === 'function') {
      state.keydownDoc.removeEventListener('keydown', state.keydownHandler, true);
    }
    state.keydownHandler = null;
    state.keydownDoc = null;
  }

  var FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(', ');

  function getVisibleFocusableElements(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    var nodes = container.querySelectorAll(FOCUSABLE_SELECTOR);
    var result = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el) continue;
      if (el.hidden || el.getAttribute('aria-hidden') === 'true') continue;
      if (typeof el.closest === 'function' && el.closest('.waghor-auth-hidden, [hidden], [inert]')) continue;
      if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) continue;
      if (typeof el.getBoundingClientRect === 'function') {
        var rect = el.getBoundingClientRect();
        if (rect && rect.width === 0 && rect.height === 0 && typeof el.offsetParent !== 'undefined' && el.offsetParent === null) {
          continue;
        }
      }
      result.push(el);
    }
    return result;
  }

  var WaghorUI = {
    trapFocus: function (modalEl, onClose) {
      var doc = (modalEl && modalEl.ownerDocument) ? modalEl.ownerDocument : getDoc();
      if (!modalEl || !doc || typeof doc.addEventListener !== 'function') {
        return function () {};
      }
      var previouslyFocused = doc.activeElement || null;
      var released = false;

      function handleKeydown(e) {
        if (released || !e) return;
        if (e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27) {
          if (typeof onClose === 'function') {
            if (typeof e.preventDefault === 'function') e.preventDefault();
            onClose();
          }
          return;
        }
        if (e.key !== 'Tab' && e.keyCode !== 9) return;
        var focusables = getVisibleFocusableElements(modalEl);
        if (!focusables.length) {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        var active = doc.activeElement;
        var inside = (typeof modalEl.contains === 'function') ? modalEl.contains(active) : false;

        if (e.shiftKey) {
          if (!inside || active === first) {
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (typeof last.focus === 'function') last.focus();
          }
        } else {
          if (!inside || active === last) {
            if (typeof e.preventDefault === 'function') e.preventDefault();
            if (typeof first.focus === 'function') first.focus();
          }
        }
      }

      doc.addEventListener('keydown', handleKeydown, false);

      return function releaseFocusTrap(skipRestore) {
        if (released) return;
        released = true;
        if (typeof doc.removeEventListener === 'function') {
          doc.removeEventListener('keydown', handleKeydown, false);
        }
        if (!skipRestore && previouslyFocused && typeof previouslyFocused.focus === 'function') {
          if (isNodeConnected(previouslyFocused, doc)) {
            try {
              previouslyFocused.focus();
            } catch (_) {
              // Ignore focus restoration errors
            }
          }
        }
      };
    },

    syncTheme: function (opts) {
      var cfg = (opts && typeof opts === 'object') ? opts : {};
      var THEME_KEY = 'waghor_theme';
      var doc = getDoc();
      var g = getGlobal();
      var ls = getLocalStorageHandle();

      function readStoredTheme() {
        var val = null;
        if (ls) {
          try {
            val = ls.getItem(THEME_KEY);
          } catch (_) {
            val = null;
          }
          if (val !== 'dark' && val !== 'light' && Array.isArray(cfg.legacyKeys)) {
            for (var i = 0; i < cfg.legacyKeys.length; i++) {
              try {
                var legacyVal = ls.getItem(cfg.legacyKeys[i]);
                if (legacyVal === 'dark' || legacyVal === 'light') {
                  val = legacyVal;
                  try { ls.setItem(THEME_KEY, val); } catch (_) {}
                  break;
                }
              } catch (_) {}
            }
          }
        }
        if (val === 'dark' || val === 'light') return val;
        if (cfg.defaultTheme === 'dark' || cfg.defaultTheme === 'light') return cfg.defaultTheme;
        try {
          if (g && typeof g.matchMedia === 'function' && g.matchMedia('(prefers-color-scheme: dark)').matches) {
            return 'dark';
          }
        } catch (_) {}
        return 'light';
      }

      function updateToggleButtons(theme) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return;
        var isDark = theme === 'dark';
        var btns = doc.querySelectorAll('[data-waghor-theme-toggle]');
        for (var i = 0; i < btns.length; i++) {
          var btn = btns[i];
          btn.setAttribute('aria-checked', String(isDark));
          if (btn.hasAttribute('aria-pressed')) {
            btn.removeAttribute('aria-pressed');
          }
        }
      }

      function applyTheme(theme, persist) {
        var next = theme === 'dark' ? 'dark' : 'light';
        if (doc && doc.documentElement) {
          doc.documentElement.dataset.theme = next;
        }
        if (persist && ls) {
          try {
            ls.setItem(THEME_KEY, next);
          } catch (_) {}
        }
        updateToggleButtons(next);
        if (typeof cfg.onChange === 'function') {
          try {
            cfg.onChange(next);
          } catch (_) {}
        }
        return next;
      }

      function getTheme() {
        if (doc && doc.documentElement && (doc.documentElement.dataset.theme === 'dark' || doc.documentElement.dataset.theme === 'light')) {
          return doc.documentElement.dataset.theme;
        }
        return readStoredTheme();
      }

      function toggle() {
        return applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
      }

      function onStorage(e) {
        if (!e || e.key !== THEME_KEY) return;
        if (e.newValue === 'dark' || e.newValue === 'light') {
          applyTheme(e.newValue, false);
        }
      }

      if (g && typeof g.addEventListener === 'function') {
        g.addEventListener('storage', onStorage);
      }

      if (doc && typeof doc.querySelectorAll === 'function') {
        var initBtns = doc.querySelectorAll('[data-waghor-theme-toggle]');
        for (var b = 0; b < initBtns.length; b++) {
          if (!initBtns[b].getAttribute('data-waghor-theme-bound')) {
            initBtns[b].setAttribute('data-waghor-theme-bound', 'true');
            initBtns[b].addEventListener('click', function () {
              toggle();
            });
          }
        }
      }

      applyTheme(readStoredTheme(), false);

      return {
        getTheme: getTheme,
        setTheme: function (t) { return applyTheme(t, true); },
        toggle: toggle,
        destroy: function () {
          if (g && typeof g.removeEventListener === 'function') {
            g.removeEventListener('storage', onStorage);
          }
        }
      };
    }
  };

  function isNodeConnected(node, doc) {
    if (!node || !doc) return false;
    if (node.ownerDocument && node.ownerDocument !== doc) return false;
    if (typeof node.isConnected === 'boolean') {
      return node.isConnected;
    }
    if (doc.body && typeof doc.body.contains === 'function') {
      if (doc.body === node || doc.body.contains(node)) return true;
    }
    if (doc.documentElement && typeof doc.documentElement.contains === 'function') {
      if (doc.documentElement === node || doc.documentElement.contains(node)) return true;
    }
    var cur = node;
    var guard = 0;
    while (cur && guard < 1000) {
      if (cur === doc.body || cur === doc.documentElement || cur === doc) {
        return true;
      }
      cur = cur.parentNode;
      guard += 1;
    }
    return false;
  }

  function hasActiveAuthOverlay(doc) {
    if (!doc) return false;
    return Boolean(
      findNode(doc, 'waghor-auth-login-overlay', 'data-waghor-auth-modal') ||
      findNode(doc, 'waghor-auth-unauth-overlay', 'data-waghor-auth-unauth')
    );
  }

  function waitForBody(doc) {
    if (!doc) {
      return Promise.reject(new Error('Document is unavailable'));
    }
    if (doc.body) {
      return Promise.resolve(doc.body);
    }
    if (typeof doc.addEventListener !== 'function') {
      return Promise.reject(new Error('Document body is unavailable'));
    }
    return new Promise(function (resolve, reject) {
      var settled = false;
      function cleanup() {
        if (typeof doc.removeEventListener === 'function') {
          try {
            doc.removeEventListener('DOMContentLoaded', onDomReady);
          } catch (_) {
            // Ignore cleanup errors
          }
        }
      }
      function onDomReady() {
        if (settled) return;
        settled = true;
        cleanup();
        if (doc.body) {
          resolve(doc.body);
        } else {
          reject(new Error('Document body is unavailable after DOMContentLoaded'));
        }
      }
      doc.addEventListener('DOMContentLoaded', onDomReady);
      if (doc.body) {
        onDomReady();
      }
    });
  }

  function findNode(doc, id, dataAttr) {
    if (!doc) return null;
    if (typeof doc.getElementById === 'function' && id) {
      var byId = doc.getElementById(id);
      if (byId) return byId;
    }
    if (typeof doc.querySelector === 'function' && dataAttr) {
      try {
        return doc.querySelector('[' + dataAttr + '="true"]');
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  function removeElementNode(node) {
    if (!node) return;
    if (typeof node.remove === 'function') {
      node.remove();
    } else if (node.parentNode && typeof node.parentNode.removeChild === 'function') {
      node.parentNode.removeChild(node);
    }
  }

  function removeLogoutConfirmDialog() {
    if (typeof state.confirmFocusTrapRelease === 'function') {
      try {
        state.confirmFocusTrapRelease();
      } catch (_) {}
      state.confirmFocusTrapRelease = null;
    }
    var doc = getDoc();
    if (!doc) return;
    removeElementNode(findNode(doc, 'waghor-auth-confirm-backdrop', 'data-waghor-auth-confirm'));
  }

  function removeLoginModal() {
    if (typeof state.liquidCleanup === 'function') {
      try {
        state.liquidCleanup();
      } catch (_) {
        // Ignore animation cleanup errors
      }
      state.liquidCleanup = null;
    }
    if (typeof state.loginFocusTrapRelease === 'function') {
      try {
        state.loginFocusTrapRelease();
      } catch (_) {}
      state.loginFocusTrapRelease = null;
    }
    var doc = getDoc();
    if (!doc) return;
    removeElementNode(findNode(doc, 'waghor-auth-login-overlay', 'data-waghor-auth-modal'));
    unlockBodyScrollIfClear();
  }

  function removeUnauthOverlay() {
    if (typeof state.unauthFocusTrapRelease === 'function') {
      try {
        state.unauthFocusTrapRelease();
      } catch (_) {}
      state.unauthFocusTrapRelease = null;
    }
    var doc = getDoc();
    if (!doc) return;
    removeElementNode(findNode(doc, 'waghor-auth-unauth-overlay', 'data-waghor-auth-unauth'));
    unlockBodyScrollIfClear();
  }

  function removeBadge() {
    if (state.badgeEl) {
      removeElementNode(state.badgeEl);
      state.badgeEl = null;
    }
    var doc = getDoc();
    if (!doc) return;
    if (typeof doc.querySelectorAll === 'function') {
      try {
        var badges = doc.querySelectorAll('[data-waghor-auth-badge="true"]');
        for (var i = 0; i < badges.length; i++) {
          removeElementNode(badges[i]);
        }
      } catch (_) {
        // Fallback to single-node lookup
      }
    }
    removeElementNode(findNode(doc, 'waghor-auth-badge-root', 'data-waghor-auth-badge'));
  }

  function createSvgShield(doc) {
    if (!doc || typeof doc.createElementNS !== 'function') return null;
    var svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    var path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z');
    svg.appendChild(path);

    var lockRect = doc.createElementNS(SVG_NS, 'rect');
    lockRect.setAttribute('x', '9');
    lockRect.setAttribute('y', '11');
    lockRect.setAttribute('width', '6');
    lockRect.setAttribute('height', '5');
    lockRect.setAttribute('rx', '1');
    svg.appendChild(lockRect);

    var lockArc = doc.createElementNS(SVG_NS, 'path');
    lockArc.setAttribute('d', 'M10 11V9a2 2 0 0 1 4 0v2');
    svg.appendChild(lockArc);

    return svg;
  }

  function resolveBrandLogoUrl() {
    if (SCRIPT_SRC && typeof URL === 'function') {
      try {
        return new URL('../../WaghorHub/' + DEFAULT_LOGO_SUBPATH, SCRIPT_SRC).href;
      } catch (e) {
        // Fallback to relative hubUrl path
      }
    }
    var base = (state.config && state.config.hubUrl) ? String(state.config.hubUrl) : DEFAULT_HUB_URL;
    if (base.charAt(base.length - 1) !== '/') base += '/';
    return base + DEFAULT_LOGO_SUBPATH;
  }

  function createBrandIcon(doc) {
    var iconBox = doc.createElement('div');
    iconBox.className = 'waghor-auth-brand-icon waghor-auth-brand-icon--logo';

    var img = doc.createElement('img');
    img.className = 'waghor-auth-brand-logo';
    img.setAttribute('alt', 'Waghor Hub');
    img.setAttribute('width', '42');
    img.setAttribute('height', '42');
    img.setAttribute('decoding', 'async');
    img.addEventListener('error', function () {
      if (img.parentNode === iconBox) {
        iconBox.removeChild(img);
      }
      iconBox.className = 'waghor-auth-brand-icon';
      var fallbackSvg = createSvgShield(doc);
      if (fallbackSvg) iconBox.appendChild(fallbackSvg);
    });
    img.src = resolveBrandLogoUrl();
    iconBox.appendChild(img);
    return iconBox;
  }

  function createSvgFaceId(doc) {
    if (!doc || typeof doc.createElementNS !== 'function') return null;
    var svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '32');
    svg.setAttribute('height', '32');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var paths = [
      'M4 8V6a2 2 0 0 1 2-2h2',
      'M16 4h2a2 2 0 0 1 2 2v2',
      'M20 16v2a2 2 0 0 1-2 2h-2',
      'M8 20H6a2 2 0 0 1-2-2v-2',
      'M9 9v1.5',
      'M15 9v1.5',
      'M12 9v3.5a1 1 0 0 1-1 1',
      'M9.5 15.5a3.5 3.5 0 0 0 5 0'
    ];
    for (var i = 0; i < paths.length; i++) {
      var p = doc.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', paths[i]);
      svg.appendChild(p);
    }
    return svg;
  }

  function createSvgAlert(doc) {
    if (!doc || typeof doc.createElementNS !== 'function') return null;
    var svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    var circle = doc.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '10');
    svg.appendChild(circle);

    var line = doc.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', '4.93');
    line.setAttribute('y1', '4.93');
    line.setAttribute('x2', '19.07');
    line.setAttribute('y2', '19.07');
    svg.appendChild(line);

    return svg;
  }

  function resolveWaiters(profile) {
    var waiters = state.pendingAuthWaiters.slice();
    state.pendingAuthWaiters = [];
    for (var i = 0; i < waiters.length; i++) {
      try {
        waiters[i].resolve(cloneProfile(profile));
      } catch (_) {
        // Ignore consumer errors
      }
    }
  }

  function queueAuthWaiter() {
    return new Promise(function (resolve, reject) {
      state.pendingAuthWaiters.push({ resolve: resolve, reject: reject });
    });
  }

  function renderBadge(profile) {
    var doc = getDoc();
    if (!doc || !doc.body || !profile) return;

    removeBadge();

    var mountTarget = null;
    var isFloating = false;
    var containerOpt = state.config.badgeContainer;

    if (containerOpt && typeof containerOpt === 'object' && typeof containerOpt.appendChild === 'function') {
      if (isNodeConnected(containerOpt, doc)) {
        mountTarget = containerOpt;
      }
    } else if (typeof containerOpt === 'string' && containerOpt.trim() !== '' && typeof doc.querySelector === 'function') {
      try {
        var queried = doc.querySelector(containerOpt.trim());
        if (queried && isNodeConnected(queried, doc)) {
          mountTarget = queried;
        }
      } catch (_) {
        mountTarget = null;
      }
    }

    if (!mountTarget) {
      isFloating = true;
      mountTarget = doc.body;
    }

    var badge = doc.createElement('div');
    badge.className = 'waghor-auth-badge';

    var info = doc.createElement('div');
    info.className = 'waghor-auth-badge-info';

    var nameEl = doc.createElement('span');
    nameEl.className = 'waghor-auth-badge-name';
    nameEl.textContent = profile.fullName || profile.staffId || '';
    info.appendChild(nameEl);

    if (profile.role) {
      var roleEl = doc.createElement('span');
      roleEl.className = 'waghor-auth-badge-role';
      roleEl.textContent = profile.role;
      info.appendChild(roleEl);
    }

    var logoutBtn = doc.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.id = 'waghor-auth-logout-btn';
    logoutBtn.className = 'waghor-auth-badge-logout';
    logoutBtn.textContent = 'ออกจากระบบ';
    logoutBtn.addEventListener('click', function () {
      WaghorAuth.logout({ confirm: state.config.confirmLogout !== false });
    });

    badge.appendChild(info);
    if (isBiometricSupported()) {
      var storedPk = readStoredPasskey();
      var isBoundForMe = !!(storedPk && storedPk.staffId && profile.staffId && storedPk.staffId.toUpperCase() === String(profile.staffId).toUpperCase());
      var bioBtn = doc.createElement('button');
      bioBtn.type = 'button';
      bioBtn.id = 'waghor-auth-bio-bind-btn';
      bioBtn.className = isBoundForMe ? 'waghor-auth-badge-bio waghor-auth-badge-bio-active' : 'waghor-auth-badge-bio';
      bioBtn.textContent = isBoundForMe ? 'Face ID ✓' : 'เปิด Face ID';
      bioBtn.setAttribute('title', isBoundForMe ? 'ผูกสแกนหน้า/นิ้วบนเครื่องนี้แล้ว (กดเพื่อผูกใหม่)' : 'เปิดใช้สแกนหน้า / สแกนนิ้วบนเครื่องนี้');
      bioBtn.addEventListener('click', function () {
        bioBtn.disabled = true;
        bioBtn.textContent = 'กำลังสแกน...';
        WaghorAuth.registerBiometric().then(function () {
          bioBtn.disabled = false;
          bioBtn.className = 'waghor-auth-badge-bio waghor-auth-badge-bio-active';
          bioBtn.textContent = 'Face ID ✓';
        }).catch(function () {
          bioBtn.disabled = false;
          bioBtn.textContent = isBoundForMe ? 'Face ID ✓' : 'เปิด Face ID';
        });
      });
      badge.appendChild(bioBtn);
    }
    if (state.config && state.config.showChangePin === true) {
      var pinBtn = doc.createElement('button');
      pinBtn.type = 'button';
      pinBtn.id = 'waghor-auth-change-pin-btn';
      pinBtn.className = 'waghor-auth-badge-pin';
      pinBtn.textContent = 'เปลี่ยน PIN';
      pinBtn.setAttribute('title', 'เปลี่ยนรหัส PIN ของคุณ');
      pinBtn.addEventListener('click', function () {
        WaghorAuth.openChangePinModal();
      });
      badge.appendChild(pinBtn);
    }
    badge.appendChild(logoutBtn);

    if (isFloating) {
      var floatingWrap = doc.createElement('div');
      floatingWrap.id = 'waghor-auth-badge-root';
      floatingWrap.className = 'waghor-auth-floating';
      floatingWrap.setAttribute('data-waghor-auth-badge', 'true');
      floatingWrap.appendChild(badge);
      mountTarget.appendChild(floatingWrap);
      state.badgeEl = floatingWrap;
    } else {
      badge.id = 'waghor-auth-badge-root';
      badge.setAttribute('data-waghor-auth-badge', 'true');
      mountTarget.appendChild(badge);
      state.badgeEl = badge;
    }
  }

  function renderUnauthorizedScreen(profile) {
    var doc = getDoc();
    if (!doc || !doc.body) return;

    removeLoginModal();
    removeBadge();
    removeUnauthOverlay();

    state.awaitingUiMode = 'unauthorized';
    state.lastLoginReason = '';
    state.lastUnauthProfile = cloneProfile(profile);

    var overlay = doc.createElement('div');
    overlay.id = 'waghor-auth-unauth-overlay';
    overlay.className = 'waghor-auth-overlay';
    overlay.setAttribute('data-waghor-auth-unauth', 'true');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'waghor-auth-unauth-title');

    // Backdrop click is explicitly ignored (unclosable)
    overlay.addEventListener('click', function (e) {
      if (e && e.target === overlay && typeof e.stopPropagation === 'function') {
        e.stopPropagation();
      }
    });

    var card = doc.createElement('div');
    card.className = 'waghor-auth-card';

    var header = doc.createElement('div');
    header.className = 'waghor-auth-header';
    var brandRow = doc.createElement('div');
    brandRow.className = 'waghor-auth-brand-row';
    var iconBox = createBrandIcon(doc);
    var titleWrap = doc.createElement('div');
    var hTitle = doc.createElement('h2');
    hTitle.className = 'waghor-auth-title';
    hTitle.textContent = 'ระบบยืนยันตัวตนกลาง';
    var hSub = doc.createElement('p');
    hSub.className = 'waghor-auth-subtitle';
    hSub.textContent = 'พิพิธภัณฑ์สัตว์น้ำหว้ากอ (Waghor SSO)';
    titleWrap.appendChild(hTitle);
    titleWrap.appendChild(hSub);
    brandRow.appendChild(iconBox);
    brandRow.appendChild(titleWrap);
    header.appendChild(brandRow);

    var body = doc.createElement('div');
    body.className = 'waghor-auth-body';

    var unauthBox = doc.createElement('div');
    unauthBox.className = 'waghor-auth-unauth-box';

    var alertIcon = doc.createElement('div');
    alertIcon.className = 'waghor-auth-brand-icon waghor-auth-brand-icon--danger';
    var alertSvg = createSvgAlert(doc);
    if (alertSvg) alertIcon.appendChild(alertSvg);
    unauthBox.appendChild(alertIcon);

    var heading = doc.createElement('h3');
    heading.id = 'waghor-auth-unauth-title';
    heading.className = 'waghor-auth-unauth-heading';
    heading.textContent = THAI_MESSAGES.UNAUTHORIZED_TITLE;
    unauthBox.appendChild(heading);

    var desc = doc.createElement('p');
    desc.className = 'waghor-auth-unauth-desc';
    desc.textContent = state.config.appKey
      ? 'บัญชีของคุณยังไม่ได้รับสิทธิ์ (' + state.config.appKey + ') สำหรับใช้งานระบบนี้'
      : 'บัญชีของคุณไม่มีสิทธิ์ใช้งานระบบนี้';
    unauthBox.appendChild(desc);

    var summary = doc.createElement('div');
    summary.className = 'waghor-auth-user-summary';
    var sumName = doc.createElement('p');
    sumName.className = 'waghor-auth-user-summary-name';
    sumName.textContent = (profile && profile.fullName) ? profile.fullName : (profile && profile.staffId ? profile.staffId : '');
    var sumMeta = doc.createElement('p');
    sumMeta.className = 'waghor-auth-user-summary-meta';
    sumMeta.textContent = [profile && profile.staffId, profile && profile.role].filter(Boolean).join(' • ');
    summary.appendChild(sumName);
    summary.appendChild(sumMeta);
    unauthBox.appendChild(summary);

    var actions = doc.createElement('div');
    actions.className = 'waghor-auth-actions';

    var hubLink = doc.createElement('a');
    hubLink.id = 'waghor-auth-hub-link';
    hubLink.className = 'waghor-auth-btn waghor-auth-btn--secondary';
    hubLink.setAttribute('href', sanitizeHubUrl(state.config.hubUrl));
    hubLink.textContent = 'กลับไป WaghorHub';
    actions.appendChild(hubLink);

    var switchBtn = doc.createElement('button');
    switchBtn.type = 'button';
    switchBtn.id = 'waghor-auth-switch-btn';
    switchBtn.className = 'waghor-auth-btn waghor-auth-btn--primary';
    switchBtn.textContent = 'สลับบัญชี';
    switchBtn.addEventListener('click', function () {
      WaghorAuth.forceRelogin('กรุณาเข้าสู่ระบบด้วยบัญชีที่มีสิทธิ์ใช้งาน');
    });
    actions.appendChild(switchBtn);

    unauthBox.appendChild(actions);
    body.appendChild(unauthBox);
    card.appendChild(header);
    card.appendChild(body);
    overlay.appendChild(card);

    doc.body.appendChild(overlay);
    lockBodyScroll();
    state.unauthFocusTrapRelease = WaghorUI.trapFocus(overlay, null);
    if (typeof switchBtn.focus === 'function') {
      try { switchBtn.focus(); } catch (_) {}
    }
  }

  function completeAuthenticatedSession(session) {
    var profile = cloneProfile(session.profile);
    if (!hasAppPermission(profile, state.config.appKey)) {
      renderUnauthorizedScreen(profile);
      return queueAuthWaiter();
    }

    state.awaitingUiMode = null;
    state.lastLoginReason = '';
    state.lastUnauthProfile = null;
    state.inFlightLogoutPromise = null;
    removeLoginModal();
    removeUnauthOverlay();
    renderBadge(profile);

    if (typeof state.config.onAuthenticated === 'function') {
      try {
        state.config.onAuthenticated(cloneProfile(profile));
      } catch (_) {
        // Do not break auth resolution on callback errors
      }
    }

    if (!state.initReadyFired && typeof state.config.onReady === 'function') {
      state.initReadyFired = true;
      try {
        state.config.onReady(cloneProfile(profile));
      } catch (_) {
        // Do not break auth resolution on callback errors
      }
    }

    resolveWaiters(profile);
    return Promise.resolve(cloneProfile(profile));
  }

  function resolveHubAssetUrl(subpath) {
    if (SCRIPT_SRC && typeof URL === 'function') {
      try {
        return new URL('../../WaghorHub/' + subpath, SCRIPT_SRC).href;
      } catch (_) {
        // Fallback to relative hubUrl path
      }
    }
    var base = (state.config && state.config.hubUrl) ? String(state.config.hubUrl) : DEFAULT_HUB_URL;
    if (base.charAt(base.length - 1) !== '/') base += '/';
    return base + subpath;
  }


  /* ==========================================================================
   * 5-Stage Face ID Verification Motion Engine (Production Live WebAuthn)
   * Silent mode, Sculpted 3D Human Head, 2.5s Solid Opaque Deep Navy Splash
   * ========================================================================== */
  var _waghorBioMotion = null;

  function ensureWaghorBioMotion(doc) {
    if (_waghorBioMotion) return _waghorBioMotion;
    if (!doc || !doc.body) return null;

    var existingScrim = doc.getElementById('wgBioScrim');
    if (!existingScrim) {
      var splashUrl = resolveHubAssetUrl('icons/splash-dolphin-emblem.webp');
      var bioMarkup = "<div id=\"wgBioScrim\" class=\"wg-bio-scrim\" role=\"dialog\" aria-modal=\"true\" aria-label=\"Waghor Face ID Verification\">\n    <div id=\"wgBioCard\" class=\"wg-bio-card\">\n      <div class=\"wg-bio-stage\">\n        <div id=\"wgBioIntroIcon\" class=\"wg-bio-intro-icon\">\n          <svg width=\"64\" height=\"64\" viewBox=\"0 0 64 64\" fill=\"none\">\n            <path d=\"M18 8 H12 C9.8 8 8 9.8 8 12 V18\" stroke=\"#34f5a8\" stroke-width=\"3.6\" stroke-linecap=\"round\"/>\n            <path d=\"M46 8 H52 C54.2 8 56 9.8 56 12 V18\" stroke=\"#34f5a8\" stroke-width=\"3.6\" stroke-linecap=\"round\"/>\n            <path d=\"M18 56 H12 C9.8 56 8 54.2 8 52 V46\" stroke=\"#34f5a8\" stroke-width=\"3.6\" stroke-linecap=\"round\"/>\n            <path d=\"M46 56 H52 C54.2 56 56 54.2 56 52 V46\" stroke=\"#34f5a8\" stroke-width=\"3.6\" stroke-linecap=\"round\"/>\n            <path d=\"M23 23 V29\" stroke=\"#ffffff\" stroke-width=\"3.2\" stroke-linecap=\"round\"/>\n            <path d=\"M41 23 V29\" stroke=\"#ffffff\" stroke-width=\"3.2\" stroke-linecap=\"round\"/>\n            <path d=\"M32 23 V35 H29.5\" stroke=\"#ffffff\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n            <path d=\"M23.5 41.5 C26 45 30 46 32 46 C34 46 38 45 40.5 41.5\" stroke=\"#34f5a8\" stroke-width=\"3.4\" stroke-linecap=\"round\"/>\n          </svg>\n        </div>\n        <canvas id=\"wgBioCanvas\" width=\"352\" height=\"352\"></canvas>\n      </div>\n      <div id=\"wgBioText\" class=\"wg-bio-text collapsed\">\n        <p id=\"wgBioTitle\" class=\"wg-bio-title\">\u0e01\u0e33\u0e25\u0e31\u0e07\u0e2a\u0e41\u0e01\u0e19</p>\n        <div class=\"wg-bio-actions\">\n          <button id=\"wgBioRetry\" type=\"button\" class=\"wg-bio-retry\">\u0e25\u0e2d\u0e07\u0e43\u0e2b\u0e21\u0e48</button>\n          <button id=\"wgBioCancel\" type=\"button\" class=\"wg-bio-cancel\">\u0e22\u0e01\u0e40\u0e25\u0e34\u0e01</button>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div id=\"wgBioTransStage\" class=\"wg-bio-transition\">\n    <canvas id=\"wgBioTransCanvas\"></canvas>\n    <div id=\"wgBioSplashFg\" class=\"wg-bio-splash-fg\">\n      <img class=\"wg-bio-splash-dolphin\" alt=\"Waghor Aquarium Dolphin Emblem\" />\n      <h2 class=\"wg-bio-splash-th\">\u0e1e\u0e34\u0e1e\u0e34\u0e18\u0e20\u0e31\u0e13\u0e11\u0e4c\u0e2a\u0e31\u0e15\u0e27\u0e4c\u0e19\u0e49\u0e33\u0e2b\u0e27\u0e49\u0e32\u0e01\u0e2d</h2>\n      <p class=\"wg-bio-splash-en\">WAGHOR AQUARIUM</p>\n      <div class=\"wg-bio-splash-badge\">\n        <svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polyline points=\"20 6 9 17 4 12\"/></svg>\n        <span id=\"wgBioSplashUserLabel\">\u0e1b\u0e25\u0e14\u0e25\u0e47\u0e2d\u0e01\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08</span>\n      </div>\n    </div>\n  </div>\n\n  <div id=\"wgBioFloatCheck\" class=\"wg-bio-float-check\">\n    <div class=\"wg-bio-check-ring\">\n      <svg width=\"46\" height=\"46\" viewBox=\"0 0 52 52\" fill=\"none\">\n        <path d=\"M13 27.5 L22 36.5 L39 17.5\" stroke=\"#34f5a8\" stroke-width=\"4.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n      </svg>\n    </div>\n  </div>\n\n  <!-- 5-STAGE FACE ID MOTION ENGINE -->";
      var parsedBio = (typeof DOMParser !== 'undefined') ? new DOMParser().parseFromString(bioMarkup, 'text/html') : null;
      var bioRoot = parsedBio && parsedBio.body;
      if (bioRoot) {
        var bioNode = bioRoot.firstChild;
        while (bioNode) {
          var nextBioNode = bioNode.nextSibling;
          doc.body.appendChild(doc.importNode(bioNode, true));
          bioNode = nextBioNode;
        }
      }
      var dolphinImg = doc.querySelector('#wgBioTransStage .wg-bio-splash-dolphin');
      if (dolphinImg) {
        dolphinImg.src = splashUrl;
        dolphinImg.addEventListener('error', function () {
          if (dolphinImg.dataset.fallbackApplied) return;
          dolphinImg.dataset.fallbackApplied = '1';
          dolphinImg.src = resolveBrandLogoUrl();
        });
      }
    }

    var motion = {
      speed: 1,
      shouldPass: true,
      phase: 'idle',
      phaseStart: 0,
      timers: [],
      bioRaf: null,
      transRaf: null,
      callbacks: null
    };

    var scrim = doc.getElementById('wgBioScrim');
    var card = doc.getElementById('wgBioCard');
    var introIcon = doc.getElementById('wgBioIntroIcon');
    var bioCanvas = doc.getElementById('wgBioCanvas');
    var bioCtx = bioCanvas ? bioCanvas.getContext('2d') : null;
    var textBox = doc.getElementById('wgBioText');
    var titleEl = doc.getElementById('wgBioTitle');
    var cancelBtn = doc.getElementById('wgBioCancel');
    var retryBtn = doc.getElementById('wgBioRetry');
    var transStage = doc.getElementById('wgBioTransStage');
    var transCanvas = doc.getElementById('wgBioTransCanvas');
    var transCtx = transCanvas ? transCanvas.getContext('2d') : null;
    var floatCheck = doc.getElementById('wgBioFloatCheck');
    var splashFg = doc.getElementById('wgBioSplashFg');

    if (!scrim || !card || !bioCanvas || !bioCtx || !transStage || !transCanvas || !transCtx) return null;

    // Sculpted Low-Poly 3D Human Head Topology (Natural Loomis Proportions)
      function buildMesh() {
        var center = {
          top:       [0.00, -0.96, 0.08],
          hairline:  [0.00, -0.74, 0.34],
          fore_mid:  [0.00, -0.48, 0.46],
          glabella:  [0.00, -0.22, 0.48],
          nasion:    [0.00, -0.09, 0.44],
          nose_mid:  [0.00,  0.08, 0.56],
          nose_tip:  [0.00,  0.22, 0.67],
          subnasale: [0.00,  0.30, 0.50],
          philtrum:  [0.00,  0.39, 0.52],
          lip_top:   [0.00,  0.44, 0.55],
          mouth_mid: [0.00,  0.48, 0.50],
          lip_bot:   [0.00,  0.54, 0.54],
          mentolab:  [0.00,  0.64, 0.46],
          chin_tip:  [0.00,  0.80, 0.50],
          chin_bot:  [0.00,  0.90, 0.34]
        };

        var half = {
          top_1:      [0.30, -0.92, 0.04],
          top_2:      [0.55, -0.78, -0.06],
          hair_1:     [0.28, -0.71, 0.30],
          hair_2:     [0.53, -0.58, 0.14],
          temple_up:  [0.68, -0.43, -0.06],
          fore_1:     [0.24, -0.46, 0.44],
          fore_2:     [0.49, -0.40, 0.28],
          temple_mid: [0.69, -0.17, 0.01],

          brow_in:    [0.14, -0.22, 0.48],
          brow_mid:   [0.32, -0.25, 0.44],
          brow_out:   [0.50, -0.20, 0.30],

          eye_in:     [0.15, -0.07, 0.40],
          eye_top:    [0.31, -0.12, 0.42],
          eye_out:    [0.47, -0.08, 0.31],
          eye_bot:    [0.31, -0.02, 0.41],

          under_in:   [0.18,  0.07, 0.44],
          cheek_hi:   [0.44,  0.07, 0.38],
          cheek_out:  [0.65,  0.06, 0.07],
          cheek_mid:  [0.38,  0.25, 0.40],
          cheek_low:  [0.57,  0.28, 0.13],

          nose_side1: [0.09,  0.06, 0.48],
          nose_wing:  [0.14,  0.22, 0.48],
          nose_base:  [0.12,  0.30, 0.46],

          lip_cupid:  [0.08,  0.42, 0.55],
          mouth_cor:  [0.24,  0.48, 0.42],
          lip_bot_1:  [0.10,  0.53, 0.52],

          jaw_up:     [0.61,  0.32, -0.04],
          jaw_angle:  [0.53,  0.54,  0.03],
          jaw_mid:    [0.36,  0.72,  0.22],
          chin_side:  [0.17,  0.83,  0.42],
          chin_low:   [0.18,  0.88,  0.28],
          mouth_jaw:  [0.38,  0.52,  0.28]
        };

        var verts = [];
        var map = {};
        function addVert(name, x, y, z) {
          map[name] = verts.length;
          verts.push({ x: x, y: y, z: z, valid: true });
        }
        Object.keys(center).forEach(function (k) {
          var v = center[k];
          addVert(k, v[0], v[1], v[2]);
        });
        Object.keys(half).forEach(function (k) {
          var v = half[k];
          addVert('R_' + k, v[0], v[1], v[2]);
          addVert('L_' + k, -v[0], v[1], v[2]);
        });

        var halfEdges = [
          ['top','hairline'], ['hairline','fore_mid'], ['fore_mid','glabella'],
          ['glabella','nasion'], ['nasion','nose_mid'], ['nose_mid','nose_tip'],
          ['nose_tip','subnasale'], ['subnasale','philtrum'], ['philtrum','lip_top'],
          ['lip_top','mouth_mid'], ['mouth_mid','lip_bot'], ['lip_bot','mentolab'],
          ['mentolab','chin_tip'], ['chin_tip','chin_bot'],

          ['top','top_1'], ['top_1','top_2'], ['top_2','temple_up'],
          ['hairline','hair_1'], ['hair_1','hair_2'], ['hair_2','temple_up'],
          ['fore_mid','fore_1'], ['fore_1','fore_2'], ['fore_2','temple_mid'],
          ['top_1','hair_1'], ['top_2','hair_2'],
          ['hair_1','fore_1'], ['hair_2','fore_2'], ['temple_up','temple_mid'],

          ['glabella','brow_in'], ['brow_in','brow_mid'], ['brow_mid','brow_out'], ['brow_out','temple_mid'],
          ['fore_1','brow_in'], ['fore_1','brow_mid'], ['fore_2','brow_mid'], ['fore_2','brow_out'],

          ['eye_in','eye_top'], ['eye_top','eye_out'], ['eye_out','eye_bot'], ['eye_bot','eye_in'],
          ['brow_in','eye_in'], ['brow_mid','eye_top'], ['brow_out','eye_out'],
          ['nasion','eye_in'], ['glabella','eye_in'],
          ['eye_out','cheek_hi'], ['eye_out','temple_mid'],

          ['nasion','nose_side1'], ['nose_mid','nose_side1'], ['nose_tip','nose_side1'],
          ['nose_side1','nose_wing'], ['nose_tip','nose_wing'], ['nose_wing','nose_base'],
          ['subnasale','nose_base'], ['eye_in','nose_side1'],

          ['eye_in','under_in'], ['eye_bot','under_in'], ['eye_bot','cheek_hi'],
          ['under_in','cheek_hi'], ['cheek_hi','cheek_out'], ['temple_mid','cheek_out'],
          ['nose_side1','under_in'], ['nose_wing','cheek_mid'], ['under_in','cheek_mid'],
          ['cheek_hi','cheek_mid'], ['cheek_hi','cheek_low'], ['cheek_out','cheek_low'],
          ['cheek_out','jaw_up'], ['cheek_low','jaw_up'], ['cheek_mid','cheek_low'],

          ['nose_base','lip_cupid'], ['philtrum','lip_cupid'], ['lip_top','lip_cupid'],
          ['lip_cupid','mouth_cor'], ['mouth_mid','mouth_cor'], ['lip_bot','lip_bot_1'],
          ['lip_bot_1','mouth_cor'], ['nose_wing','mouth_cor'], ['cheek_mid','mouth_cor'],

          ['jaw_up','jaw_angle'], ['cheek_low','jaw_angle'], ['cheek_mid','mouth_jaw'],
          ['cheek_low','mouth_jaw'], ['jaw_angle','mouth_jaw'], ['mouth_cor','mouth_jaw'],
          ['jaw_angle','jaw_mid'], ['mouth_jaw','jaw_mid'], ['mouth_cor','jaw_mid'],
          ['lip_bot_1','mentolab'], ['lip_bot_1','chin_side'], ['mentolab','chin_side'],
          ['chin_tip','chin_side'], ['chin_bot','chin_low'], ['chin_side','chin_low'],
          ['jaw_mid','chin_side'], ['jaw_mid','chin_low'], ['mouth_cor','chin_side']
        ];

        var edges = [];
        var seen = {};
        function pushEdge(aName, bName) {
          var ia = map[aName], ib = map[bName];
          var key = ia < ib ? (ia + '_' + ib) : (ib + '_' + ia);
          if (!seen[key]) {
            seen[key] = true;
            edges.push([ia, ib]);
          }
        }
        halfEdges.forEach(function (pair) {
          var a = pair[0], b = pair[1];
          pushEdge(center[a] ? a : 'R_' + a, center[b] ? b : 'R_' + b);
          pushEdge(center[a] ? a : 'L_' + a, center[b] ? b : 'L_' + b);
        });

        // Accent feature edges (eyes, brows, nose ridge, mouth) for subtle crisp highlight
        var accentPairs = [
          ['brow_in','brow_mid'], ['brow_mid','brow_out'],
          ['eye_in','eye_top'], ['eye_top','eye_out'], ['eye_out','eye_bot'], ['eye_bot','eye_in'],
          ['nasion','nose_mid'], ['nose_mid','nose_tip'], ['nose_tip','nose_wing'],
          ['lip_top','lip_cupid'], ['lip_cupid','mouth_cor'], ['mouth_mid','mouth_cor'],
          ['lip_bot','lip_bot_1'], ['lip_bot_1','mouth_cor']
        ];
        var accentSet = {};
        accentPairs.forEach(function (pair) {
          ['R_', 'L_'].forEach(function (side) {
            var ia = map[center[pair[0]] ? pair[0] : side + pair[0]];
            var ib = map[center[pair[1]] ? pair[1] : side + pair[1]];
            accentSet[ia < ib ? (ia + '_' + ib) : (ib + '_' + ia)] = true;
          });
        });

        return { verts: verts, edges: edges, accentSet: accentSet };
      }
      var mesh = buildMesh();

      function drawBrackets(ctx, w, h, color) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
        var p = 34, l = 38, r = 20;
        ctx.beginPath(); ctx.moveTo(p, p + l); ctx.lineTo(p, p + r); ctx.quadraticCurveTo(p, p, p + r, p); ctx.lineTo(p + l, p); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w - p - l, p); ctx.lineTo(w - p - r, p); ctx.quadraticCurveTo(w - p, p, w - p, p + r); ctx.lineTo(w - p, p + l); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p, h - p - l); ctx.lineTo(p, h - p - r); ctx.quadraticCurveTo(p, h - p, p + r, h - p); ctx.lineTo(p + l, h - p); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w - p - l, h - p); ctx.lineTo(w - p - r, h - p); ctx.quadraticCurveTo(w - p, h - p, w - p, h - p - r); ctx.lineTo(w - p, h - p - l); ctx.stroke();
        ctx.restore();
      }

      function renderBio(now) {
        var w = bioCanvas.width, h = bioCanvas.height, cx = w / 2, cy = h / 2;
        bioCtx.clearRect(0, 0, w, h);
        var elapsed = ((now - motion.phaseStart) / 1000) * motion.speed;

        if (motion.phase === 'scanning' || motion.phase === 'failed') {
          var isFail = motion.phase === 'failed';
          drawBrackets(bioCtx, w, h, isFail ? '#fb7185' : '#34f5a8');
          var yaw = isFail ? 0 : Math.sin(elapsed * 2.1) * 0.34;
          var pitch = isFail ? 0 : Math.cos(elapsed * 1.5) * 0.12;
          var cosY = Math.cos(yaw), sinY = Math.sin(yaw);
          var cosX = Math.cos(pitch), sinX = Math.sin(pitch);

          var proj = mesh.verts.map(function (v) {
            if (!v.valid) return null;
            var x1 = v.x * cosY + v.z * sinY;
            var z1 = -v.x * sinY + v.z * cosY;
            var y2 = v.y * cosX - z1 * sinX;
            var z2 = v.y * sinX + z1 * cosX;
            var p = 3.1 / (3.1 - z2);
            return { sx: cx + x1 * 102 * p, sy: cy + y2 * 106 * p, z: z2 };
          });

          var scanY = cy - 122 + Math.min(1, elapsed / 1.5) * 244;
          bioCtx.save();

          // Subtle volumetric emerald aura behind the scanned head
          if (!isFail) {
            var faceGlow = bioCtx.createRadialGradient(cx, cy - 4, 14, cx, cy, 122);
            faceGlow.addColorStop(0, 'rgba(52, 245, 168, 0.16)');
            faceGlow.addColorStop(0.58, 'rgba(56, 189, 248, 0.06)');
            faceGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            bioCtx.fillStyle = faceGlow;
            bioCtx.beginPath();
            bioCtx.arc(cx, cy, 122, 0, Math.PI * 2);
            bioCtx.fill();
          }

          // Sculpted low-poly wireframe edges with depth & accent hierarchy
          bioCtx.lineCap = 'round';
          for (var i = 0; i < mesh.edges.length; i++) {
            var ia = mesh.edges[i][0], ib = mesh.edges[i][1];
            var pa = proj[ia], pb = proj[ib];
            if (!pa || !pb) continue;
            var key = ia < ib ? (ia + '_' + ib) : (ib + '_' + ia);
            var isAccent = Boolean(mesh.accentSet[key]);
            var midY = (pa.sy + pb.sy) * 0.5;
            var depth = Math.max(0.20, Math.min(1, (pa.z + pb.z) * 0.55 + 0.52));

            bioCtx.lineWidth = isAccent ? 1.85 : 1.15;
            if (isFail) {
              bioCtx.strokeStyle = 'rgba(251, 113, 133, ' + (depth * (isAccent ? 0.92 : 0.62)) + ')';
              bioCtx.shadowBlur = 0;
            } else if (midY <= scanY) {
              var near = Math.max(0, 1 - Math.abs(midY - scanY) / 36);
              var baseA = isAccent ? 0.94 : 0.66;
              bioCtx.strokeStyle = 'rgba(52, 245, 168, ' + Math.min(1, depth * baseA + near * 0.35) + ')';
              bioCtx.shadowColor = '#34f5a8';
              bioCtx.shadowBlur = (near > 0.22 || isAccent) ? 9 : 2;
            } else {
              var preA = isAccent ? 0.58 : 0.32;
              bioCtx.strokeStyle = 'rgba(224, 242, 254, ' + (depth * preA) + ')';
              bioCtx.shadowBlur = 0;
            }
            bioCtx.beginPath(); bioCtx.moveTo(pa.sx, pa.sy); bioCtx.lineTo(pb.sx, pb.sy); bioCtx.stroke();
          }

          // Delicate biometric vertex nodes
          bioCtx.shadowBlur = 0;
          for (var k = 0; k < proj.length; k++) {
            var pk = proj[k];
            if (!pk) continue;
            var kd = Math.max(0.25, Math.min(1, pk.z * 0.65 + 0.52));
            if (isFail) {
              bioCtx.fillStyle = 'rgba(251, 113, 133, ' + (kd * 0.8) + ')';
              bioCtx.beginPath(); bioCtx.arc(pk.sx, pk.sy, 1.4, 0, Math.PI * 2); bioCtx.fill();
            } else if (pk.sy <= scanY) {
              var kn = Math.max(0, 1 - Math.abs(pk.sy - scanY) / 30);
              bioCtx.fillStyle = kn > 0.35 ? '#ecfdf5' : 'rgba(167, 243, 208, ' + (kd * 0.85) + ')';
              bioCtx.beginPath(); bioCtx.arc(pk.sx, pk.sy, kn > 0.35 ? 2.1 : 1.25, 0, Math.PI * 2); bioCtx.fill();
            } else {
              bioCtx.fillStyle = 'rgba(224, 242, 254, ' + (kd * 0.38) + ')';
              bioCtx.beginPath(); bioCtx.arc(pk.sx, pk.sy, 1.05, 0, Math.PI * 2); bioCtx.fill();
            }
          }

          // Horizontal laser scan bar + soft trailing light curtain
          if (!isFail) {
            var trail = bioCtx.createLinearGradient(0, scanY - 38, 0, scanY);
            trail.addColorStop(0, 'rgba(52, 245, 168, 0)');
            trail.addColorStop(1, 'rgba(52, 245, 168, 0.24)');
            bioCtx.fillStyle = trail;
            bioCtx.shadowBlur = 0;
            bioCtx.fillRect(cx - 98, scanY - 38, 196, 38);

            var beam = bioCtx.createLinearGradient(cx - 108, scanY, cx + 108, scanY);
            beam.addColorStop(0, 'rgba(52,245,168,0)');
            beam.addColorStop(0.18, 'rgba(52,245,168,0.9)');
            beam.addColorStop(0.5, '#ecfdf5');
            beam.addColorStop(0.82, 'rgba(52,245,168,0.9)');
            beam.addColorStop(1, 'rgba(52,245,168,0)');
            bioCtx.strokeStyle = beam;
            bioCtx.lineWidth = 3.2;
            bioCtx.shadowColor = '#34f5a8';
            bioCtx.shadowBlur = 18;
            bioCtx.beginPath(); bioCtx.moveTo(cx - 106, scanY); bioCtx.lineTo(cx + 106, scanY); bioCtx.stroke();
          }
          bioCtx.restore();
        } else if (motion.phase === 'processing') {
          var enterT = Math.min(1, elapsed / 0.28);
          var enterEase = 1 - Math.pow(1 - enterT, 3);
          var radius = 104 * (0.86 + 0.14 * enterEase);
          bioCtx.save();
          bioCtx.globalAlpha = enterEase;
          bioCtx.beginPath(); bioCtx.arc(cx, cy, radius, 0, Math.PI * 2);
          bioCtx.fillStyle = '#040a14'; bioCtx.fill(); bioCtx.clip();

          var aura = bioCtx.createRadialGradient(cx, cy, 18, cx, cy, radius);
          aura.addColorStop(0, 'rgba(16,185,129,0.06)');
          aura.addColorStop(0.75, 'rgba(52,245,168,0.16)');
          aura.addColorStop(1, 'rgba(56,189,248,0.38)');
          bioCtx.fillStyle = aura;
          bioCtx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

          bioCtx.globalCompositeOperation = 'lighter';
          var ribbons = [
            { amp: 32, freq: 0.022, spd: 4.5, ph: 0, w: 34, c: 'rgba(52,245,168,0.36)', y: -4 },
            { amp: 26, freq: 0.028, spd: -3.7, ph: 1.7, w: 22, c: 'rgba(56,189,248,0.42)', y: 6 },
            { amp: 38, freq: 0.018, spd: 5.2, ph: 3.1, w: 14, c: 'rgba(209,250,229,0.66)', y: -2 }
          ];
          ribbons.forEach(function (rb) {
            bioCtx.beginPath();
            for (var x = cx - radius - 10; x <= cx + radius + 10; x += 4) {
              var dx = (x - cx) / radius;
              var env = Math.cos(dx * Math.PI * 0.48);
              var y = cy + rb.y + Math.sin(x * rb.freq + elapsed * rb.spd + rb.ph) * rb.amp * env;
              if (x === cx - radius - 10) bioCtx.moveTo(x, y); else bioCtx.lineTo(x, y);
            }
            bioCtx.strokeStyle = rb.c;
            bioCtx.lineWidth = rb.w;
            bioCtx.lineCap = 'round';
            bioCtx.filter = 'blur(4px)';
            bioCtx.stroke();
          });
          bioCtx.filter = 'none';
          bioCtx.restore();

          bioCtx.save();
          bioCtx.beginPath(); bioCtx.arc(cx, cy, radius, 0, Math.PI * 2);
          bioCtx.strokeStyle = '#34f5a8'; bioCtx.lineWidth = 6;
          bioCtx.shadowColor = '#34f5a8'; bioCtx.shadowBlur = 28; bioCtx.stroke();
          bioCtx.beginPath(); bioCtx.arc(cx, cy, radius, 0, Math.PI * 2);
          bioCtx.strokeStyle = '#d1fae5'; bioCtx.lineWidth = 2.2; bioCtx.shadowBlur = 0; bioCtx.stroke();
          bioCtx.restore();
        } else if (motion.phase === 'unlocked' || motion.phase === 'shrunk') {
          var rad = 104, p = Math.min(1, elapsed / 0.36);
          bioCtx.save();
          bioCtx.beginPath(); bioCtx.arc(cx, cy, rad, 0, Math.PI * 2);
          bioCtx.fillStyle = '#050b16'; bioCtx.fill();
          bioCtx.strokeStyle = '#34f5a8'; bioCtx.lineWidth = 6.5;
          bioCtx.shadowColor = '#34f5a8'; bioCtx.shadowBlur = 30; bioCtx.stroke();

          var p0 = { x: cx - 42, y: cy + 4 }, p1 = { x: cx - 12, y: cy + 34 }, p2 = { x: cx + 44, y: cy - 30 };
          bioCtx.beginPath();
          bioCtx.strokeStyle = '#34f5a8'; bioCtx.lineWidth = 11;
          bioCtx.lineCap = 'round'; bioCtx.lineJoin = 'round';
          bioCtx.shadowColor = '#34f5a8'; bioCtx.shadowBlur = 18;
          if (p <= 0.42) {
            var t1 = p / 0.42;
            bioCtx.moveTo(p0.x, p0.y); bioCtx.lineTo(p0.x + (p1.x - p0.x) * t1, p0.y + (p1.y - p0.y) * t1);
          } else {
            var t2 = (p - 0.42) / 0.58;
            bioCtx.moveTo(p0.x, p0.y); bioCtx.lineTo(p1.x, p1.y);
            bioCtx.lineTo(p1.x + (p2.x - p1.x) * t2, p1.y + (p2.y - p1.y) * t2);
          }
          bioCtx.stroke();
          bioCtx.restore();
        }

        if (motion.phase !== 'idle' && motion.phase !== 'liquid-fill' && motion.phase !== 'liquid-reveal') {
          motion.bioRaf = requestAnimationFrame(renderBio);
        }
      }

      function resizeTrans() {
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        transCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
        transCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      }

      var bubbles = [];
      function seedBubbles(w, h) {
        bubbles = [];
        for (var i = 0; i < 28; i++) {
          bubbles.push({
            x: Math.random() * w,
            y: h * (0.35 + Math.random() * 0.75),
            r: 2.5 + Math.random() * 6.5,
            spd: 55 + Math.random() * 110,
            drift: (Math.random() - 0.5) * 24,
            alpha: 0.16 + Math.random() * 0.34,
            phase: Math.random() * Math.PI * 2
          });
        }
      }

      function renderTrans(now) {
        var w = transCanvas.width, h = transCanvas.height;
        var elapsed = ((now - motion.phaseStart) / 1000) * motion.speed;
        transCtx.clearRect(0, 0, w, h);

        if (motion.phase === 'liquid-fill') {
          var dur = 2.5;
          var t = Math.min(1, elapsed / dur);
          // Smooth 2.5-second rise from 106% -> -14%
          var ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          var baseLevel = h * (1.06 - ease * 1.22);
          var waveAmp = Math.sin(t * Math.PI) * 24 + 10;

          // Back Solid Opaque Ocean Wave Layer (#0284C7 -> #0369A1)
          var backGrad = transCtx.createLinearGradient(0, Math.max(0, baseLevel - 36), 0, h);
          backGrad.addColorStop(0, '#0284c7');
          backGrad.addColorStop(0.45, '#0369a1');
          backGrad.addColorStop(1, '#075985');

          transCtx.beginPath();
          transCtx.moveTo(0, h);
          for (var x1 = 0; x1 <= w; x1 += 14) {
            var nx1 = x1 / w;
            var y1 =
              baseLevel - 18 +
              Math.sin(nx1 * Math.PI * 2.4 - elapsed * 3.2 + 1.1) * waveAmp * 0.85 +
              Math.sin(nx1 * Math.PI * 4.8 + elapsed * 2.4) * (waveAmp * 0.30);
            transCtx.lineTo(x1, y1);
          }
          transCtx.lineTo(w, h);
          transCtx.closePath();
          transCtx.fillStyle = backGrad;
          transCtx.fill();

          // Front Solid Opaque Deep Waghor Wave Layer (#0369A1 -> #075985 -> #06182C)
          var frontGrad = transCtx.createLinearGradient(0, Math.max(0, baseLevel - 16), 0, h);
          frontGrad.addColorStop(0, '#0369a1');
          frontGrad.addColorStop(0.38, '#075985');
          frontGrad.addColorStop(1, '#06182c');

          transCtx.beginPath();
          transCtx.moveTo(0, h);
          for (var x2 = 0; x2 <= w; x2 += 12) {
            var nx2 = x2 / w;
            var y2 =
              baseLevel +
              Math.sin(nx2 * Math.PI * 2.1 + elapsed * 4.8) * waveAmp +
              Math.sin(nx2 * Math.PI * 4.3 - elapsed * 3.6) * (waveAmp * 0.35);
            transCtx.lineTo(x2, y2);
          }
          transCtx.lineTo(w, h);
          transCtx.closePath();
          transCtx.fillStyle = frontGrad;
          transCtx.fill();

          // Bioluminescent crest highlight along front wave
          transCtx.save();
          transCtx.beginPath();
          for (var x3 = 0; x3 <= w; x3 += 12) {
            var nx3 = x3 / w;
            var y3 =
              baseLevel +
              Math.sin(nx3 * Math.PI * 2.1 + elapsed * 4.8) * waveAmp +
              Math.sin(nx3 * Math.PI * 4.3 - elapsed * 3.6) * (waveAmp * 0.35);
            if (x3 === 0) transCtx.moveTo(x3, y3); else transCtx.lineTo(x3, y3);
          }
          transCtx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
          transCtx.lineWidth = 3;
          transCtx.shadowColor = '#38bdf8';
          transCtx.shadowBlur = 14;
          transCtx.stroke();
          transCtx.restore();

          // Gentle rising bubbles strictly inside the filled water region
          transCtx.save();
          for (var b = 0; b < bubbles.length; b++) {
            var bb = bubbles[b];
            var by = bb.y - elapsed * bb.spd * 1.35;
            if (by < baseLevel + 18) continue;
            var bx = bb.x + Math.sin(elapsed * 3.2 + bb.phase) * bb.drift;
            transCtx.beginPath();
            transCtx.arc(bx, by, bb.r, 0, Math.PI * 2);
            transCtx.fillStyle = 'rgba(186, 230, 253, ' + bb.alpha + ')';
            transCtx.fill();
          }
          transCtx.restore();
        } else if (motion.phase === 'liquid-reveal') {
          var rt = Math.min(1, elapsed / 0.52);
          var alpha = 1 - (rt * rt);
          var fillGrad = transCtx.createLinearGradient(0, 0, 0, h);
          fillGrad.addColorStop(0, 'rgba(6, 24, 44, ' + alpha + ')');
          fillGrad.addColorStop(0.5, 'rgba(11, 37, 69, ' + alpha + ')');
          fillGrad.addColorStop(1, 'rgba(6, 24, 44, ' + alpha + ')');
          transCtx.fillStyle = fillGrad;
          transCtx.fillRect(0, 0, w, h);
        }

        if (motion.phase === 'liquid-fill' || motion.phase === 'liquid-reveal') {
          motion.transRaf = requestAnimationFrame(renderTrans);
        }
      }

      function clearAll() {
        motion.timers.forEach(function (id) { clearTimeout(id); });
        motion.timers = [];
        if (motion.bioRaf) cancelAnimationFrame(motion.bioRaf);
        if (motion.transRaf) cancelAnimationFrame(motion.transRaf);
        motion.bioRaf = null; motion.transRaf = null;
      }

      function sched(fn, ms) {
        motion.timers.push(setTimeout(fn, ms / motion.speed));
      }

      function resetUI() {
        clearAll();
        motion.phase = 'idle';
        scrim.classList.remove('visible', 'fading');
        card.className = 'wg-bio-card';
        introIcon.classList.remove('show');
        bioCanvas.classList.remove('show');
        textBox.classList.add('collapsed');
        retryBtn.classList.remove('show');
        cancelBtn.style.display = 'inline-block';
        transStage.classList.remove('visible', 'exiting');
        
        floatCheck.classList.remove('visible', 'fade-out');
        splashFg.classList.remove('visible');
      }

      

    function beginLiveScan(callbacks) {
      resetUI();
      resizeTrans();
      motion.callbacks = callbacks || {};
      motion.shouldPass = true;
      motion.phase = 'intro';
      motion.phaseStart = performance.now();

      scrim.classList.add('visible');
      card.classList.add('state-intro');
      introIcon.classList.add('show');

      // Stage 2: Expand -> Sculpted 3D Wireframe Human Head ("กำลังสแกน")
      sched(function () {
        if (motion.phase !== 'intro') return;
        motion.phase = 'scanning';
        motion.phaseStart = performance.now();
        introIcon.classList.remove('show');
        card.classList.remove('state-intro');
        card.classList.add('state-expanded');
        bioCanvas.classList.add('show');
        titleEl.textContent = 'กำลังสแกน';
        textBox.classList.remove('collapsed');
        motion.bioRaf = requestAnimationFrame(renderBio);
      }, 380);
    }

    function finishLiveSuccess(onComplete) {
      clearAll();
      motion.shouldPass = true;
      var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        resetUI();
        if (typeof onComplete === 'function') onComplete();
        return;
      }

      resizeTrans();
      scrim.classList.add('visible');
      introIcon.classList.remove('show');
      card.classList.remove('state-intro', 'shake');
      card.classList.add('state-expanded');
      bioCanvas.classList.add('show');
      textBox.classList.remove('collapsed');

      // Stage 3: Processing Glowing Wave Ring
      motion.phase = 'processing';
      motion.phaseStart = performance.now();
      titleEl.textContent = 'กำลังตรวจสอบสิทธิ์';
      cancelBtn.style.display = 'none';
      if (!motion.bioRaf) motion.bioRaf = requestAnimationFrame(renderBio);

      // Stage 4a: Unlocked + Mint Checkmark
      sched(function () {
        motion.phase = 'unlocked';
        motion.phaseStart = performance.now();
        titleEl.textContent = 'ปลดล็อกสำเร็จ';
      }, 850);

      // Stage 4b: Card Shrink + Scrim Fade
      sched(function () {
        motion.phase = 'shrunk';
        textBox.classList.add('collapsed');
        card.classList.remove('state-expanded');
        card.classList.add('state-shrunk');
        scrim.classList.add('fading');
      }, 1580);

      // Stage 5a: 2.5s Solid Opaque Waghor Deep Navy Full-Screen Liquid Splash
      sched(function () {
        motion.phase = 'liquid-fill';
        motion.phaseStart = performance.now();
        seedBubbles(transCanvas.width, transCanvas.height);
        card.classList.remove('state-shrunk');
        card.classList.add('state-vanish');
        transStage.classList.remove('exiting');
        transStage.classList.add('visible');
        sched(function () { if (splashFg) splashFg.classList.add('visible'); }, 110);
        motion.transRaf = requestAnimationFrame(renderTrans);
      }, 2000);

      // Stage 5b: Silently unmount Login Modal behind 100%-filled Splash (2500ms fill), then dissolve
      sched(function () {
        scrim.classList.remove('visible', 'fading');
        if (typeof onComplete === 'function') onComplete();
        requestAnimationFrame(function () {
          if (splashFg) splashFg.classList.remove('visible');
          transStage.classList.remove('visible');
          transStage.classList.add('exiting');
        });
      }, 4500);

      // Clean finish
      sched(function () {
        transStage.classList.remove('exiting');
        motion.phase = 'idle';
        if (motion.bioRaf) { cancelAnimationFrame(motion.bioRaf); motion.bioRaf = null; }
        if (motion.transRaf) { cancelAnimationFrame(motion.transRaf); motion.transRaf = null; }
      }, 5250);
    }

    function finishLiveFailure(errMsg, isSilent) {
      if (isSilent) {
        resetUI();
        return;
      }
      clearAll();
      motion.shouldPass = false;
      motion.phase = 'failed';
      motion.phaseStart = performance.now();
      scrim.classList.add('visible');
      introIcon.classList.remove('show');
      card.classList.remove('state-intro');
      card.classList.add('state-expanded', 'shake');
      bioCanvas.classList.add('show');
      textBox.classList.remove('collapsed');
      titleEl.textContent = 'สแกนไม่ผ่าน';
      retryBtn.classList.add('show');
      cancelBtn.style.display = '';
      if (!motion.bioRaf) motion.bioRaf = requestAnimationFrame(renderBio);
    }

    cancelBtn.addEventListener('click', function () {
      var cbs = motion.callbacks;
      resetUI();
      if (cbs && typeof cbs.onCancel === 'function') cbs.onCancel();
    });

    retryBtn.addEventListener('click', function () {
      var cbs = motion.callbacks;
      resetUI();
      if (cbs && typeof cbs.onRetry === 'function') cbs.onRetry();
    });

    window.addEventListener('resize', resizeTrans);

    _waghorBioMotion = {
      beginLiveScan: beginLiveScan,
      finishLiveSuccess: finishLiveSuccess,
      finishLiveFailure: finishLiveFailure,
      abortSilent: resetUI
    };
    return _waghorBioMotion;
  }


  function createWaghorEcosystemOrbit(doc) {
    var wrap = doc.createElement('div');
    wrap.className = 'waghor-auth-orbit';
    wrap.setAttribute('aria-hidden', 'true');

    var outerRing = doc.createElement('div');
    outerRing.className = 'waghor-auth-orbit-ring waghor-auth-orbit-ring--outer';
    var innerRing = doc.createElement('div');
    innerRing.className = 'waghor-auth-orbit-ring waghor-auth-orbit-ring--inner';
    wrap.appendChild(outerRing);
    wrap.appendChild(innerRing);

    // Center WaghorHub Logo Medallion
    var hub = doc.createElement('div');
    hub.className = 'waghor-auth-orbit-hub';
    var hubImg = doc.createElement('img');
    hubImg.className = 'waghor-auth-orbit-hub-img';
    hubImg.setAttribute('alt', 'Waghor Hub');
    hubImg.setAttribute('width', '70');
    hubImg.setAttribute('height', '70');
    hubImg.loading = 'lazy';
    hubImg.decoding = 'async';
    hubImg.addEventListener('error', function () {
      if (hubImg.parentNode === hub) hub.removeChild(hubImg);
      var fallback = createSvgShield(doc);
      if (fallback) hub.appendChild(fallback);
    });
    hubImg.src = resolveBrandLogoUrl();
    hub.appendChild(hubImg);
    wrap.appendChild(hub);

    // 6 Core Waghor App Icons orbiting evenly around the hub
    var apps = [
      { label: 'AquaLog', subpath: 'icons/app-fish-manager.png?v=1', angle: -90 },
      { label: 'AquaCare', subpath: 'icons/app-aqua-care.png?v=2', angle: -30 },
      { label: 'AquaBreed', subpath: 'icons/app-aqua-breed.png?v=2', angle: 30 },
      { label: 'AquaCheck', subpath: 'icons/app-daily-check.png?v=5', angle: 90 },
      { label: 'AquaSchedule', subpath: 'icons/app-schedule.png?v=5', angle: 150 },
      { label: 'AquaTag', subpath: 'icons/app-aqua-tag.png?v=1', angle: 210 }
    ];

    var radius = 109;
    for (var i = 0; i < apps.length; i++) {
      var app = apps[i];
      var rad = (app.angle * Math.PI) / 180;
      var dx = Math.round(Math.cos(rad) * radius);
      var dy = Math.round(Math.sin(rad) * radius);

      var node = doc.createElement('div');
      node.className = 'waghor-auth-orbit-node';
      node.setAttribute('title', app.label);
      node.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';

      var inner = doc.createElement('div');
      inner.className = 'waghor-auth-orbit-node-inner';
      inner.style.animationDelay = (i * 0.45).toFixed(2) + 's';

      var img = doc.createElement('img');
      img.className = 'waghor-auth-orbit-node-img';
      img.setAttribute('alt', app.label);
      img.setAttribute('width', '36');
      img.setAttribute('height', '36');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = resolveHubAssetUrl(app.subpath);
      (function (n) {
        img.addEventListener('error', function () {
          n.style.display = 'none';
        });
      })(node);

      inner.appendChild(img);
      node.appendChild(inner);
      wrap.appendChild(node);
    }

    return wrap;
  }

  function createLiquidSvgOverlay(doc) {
    if (!doc || typeof doc.createElementNS !== 'function') return null;

    function el(tag, attrs, parent) {
      var node = doc.createElementNS(SVG_NS, tag);
      if (attrs) {
        var keys = Object.keys(attrs);
        for (var i = 0; i < keys.length; i++) {
          node.setAttribute(keys[i], String(attrs[keys[i]]));
        }
      }
      if (parent) parent.appendChild(node);
      return node;
    }

    var svg = el('svg', {
      'class': 'waghor-auth-liquid-svg',
      viewBox: '0 0 1000 600',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true'
    });

    var defs = el('defs', null, svg);
    var whiteGrad = el('linearGradient', { id: 'waghorLiquidWhite', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#ffffff' }, whiteGrad);
    el('stop', { offset: '60%', 'stop-color': '#f5faff' }, whiteGrad);
    el('stop', { offset: '100%', 'stop-color': '#e0f2fe' }, whiteGrad);

    var echoGrad = el('linearGradient', { id: 'waghorLiquidEcho', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#38bdf8', 'stop-opacity': '0.32' }, echoGrad);
    el('stop', { offset: '100%', 'stop-color': '#1d4ed8', 'stop-opacity': '0.18' }, echoGrad);

    var echoPath = el('path', { fill: 'url(#waghorLiquidEcho)' }, svg);
    var mainPath = el('path', { fill: 'url(#waghorLiquidWhite)' }, svg);

    return {
      svg: svg,
      mainPath: mainPath,
      echoPath: echoPath
    };
  }

  function attachLiquidWaveEngine(card, brandPane, liquidParts) {
    var g = getGlobal();
    var reducedMotion = false;
    try {
      if (g && typeof g.matchMedia === 'function') {
        reducedMotion = g.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }
    } catch (_) {
      reducedMotion = false;
    }

    var isSwapped = false;
    var anim = null;
    var rafId = null;
    var destroyed = false;
    var startTime = (g && g.performance && typeof g.performance.now === 'function')
      ? g.performance.now()
      : Date.now();

    function nowMs() {
      return (g && g.performance && typeof g.performance.now === 'function')
        ? g.performance.now()
        : Date.now();
    }

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function isMobileViewport() {
      if (card && card.clientWidth && card.clientWidth > 0) {
        return card.clientWidth < 680;
      }
      return Boolean(g && g.innerWidth && g.innerWidth < 720);
    }

    // 2-harmonic sine row offsets (inspired by the liquid morphing wave algorithm)
    function rowOffset(normY, tSec, phaseA, phaseB, amp) {
      var w1 = Math.sin(normY * Math.PI * 2.1 + tSec * 1.9 + phaseA);
      var w2 = Math.sin(normY * Math.PI * 4.3 - tSec * 1.25 + phaseB) * 0.45;
      var belly = Math.sin(normY * Math.PI) * 0.65 + 0.35;
      return (w1 + w2) * amp * belly;
    }

    function buildDesktopPath(leftBase, rightBase, tSec, amp, phaseOffset) {
      var W = 1000;
      var H = 600;
      var steps = 28;
      var d = '';
      var i, normY, y, x;

      // Top-left to bottom-left along leftBase (if > 0, apply wave)
      var leftWave = leftBase > 1 && leftBase < W - 1;
      var rightWave = rightBase > 1 && rightBase < W - 1;

      var x0 = leftWave
        ? Math.max(0, Math.min(W, leftBase + rowOffset(0, tSec, phaseOffset, phaseOffset * 1.4, amp)))
        : leftBase;
      d += 'M ' + x0.toFixed(1) + ' 0 ';

      var xr0 = rightWave
        ? Math.max(0, Math.min(W, rightBase + rowOffset(0, tSec, phaseOffset + 0.9, phaseOffset * 1.7, amp)))
        : rightBase;
      d += 'L ' + xr0.toFixed(1) + ' 0 ';

      if (rightWave) {
        for (i = 1; i <= steps; i++) {
          normY = i / steps;
          y = normY * H;
          x = Math.max(0, Math.min(W, rightBase + rowOffset(normY, tSec, phaseOffset + 0.9, phaseOffset * 1.7, amp)));
          d += 'L ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
        }
      } else {
        d += 'L ' + rightBase.toFixed(1) + ' ' + H + ' ';
      }

      if (leftWave) {
        for (i = steps; i >= 0; i--) {
          normY = i / steps;
          y = normY * H;
          x = Math.max(0, Math.min(W, leftBase + rowOffset(normY, tSec, phaseOffset, phaseOffset * 1.4, amp)));
          d += 'L ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
        }
      } else {
        d += 'L ' + leftBase.toFixed(1) + ' ' + H + ' ';
      }

      d += 'Z';
      return d;
    }

    function buildMobilePath(splitY, tSec, amp, phaseOffset) {
      var W = 1000;
      var steps = 24;
      var d = 'M 0 0 L ' + W + ' 0 ';
      var i, normX, x, y;
      for (i = steps; i >= 0; i--) {
        normX = i / steps;
        x = normX * W;
        var w1 = Math.sin(normX * Math.PI * 2.2 + tSec * 2.1 + phaseOffset);
        var w2 = Math.sin(normX * Math.PI * 4.0 - tSec * 1.4 + phaseOffset * 1.5) * 0.4;
        y = Math.max(40, Math.min(585, splitY + (w1 + w2) * amp));
        d += 'L ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
      }
      d += 'Z';
      return d;
    }

    function renderFrame(ts) {
      if (destroyed) return;
      var tSec = (ts - startTime) / 1000;
      var mobile = isMobileViewport();

      var morphProgress = 0;
      var morphActive = false;

      if (anim) {
        var elapsed = ts - anim.startTs;
        var rawP = Math.max(0, Math.min(1, elapsed / anim.duration));
        morphProgress = rawP;
        morphActive = true;

        if (!anim.swappedMidway && rawP >= 0.48) {
          anim.swappedMidway = true;
          isSwapped = anim.targetSwapped;
          setClassFlag(card, 'waghor-auth-swapped', isSwapped);
          if (typeof anim.onMidpoint === 'function') {
            anim.onMidpoint();
          }
        }

        if (rawP >= 0.72 && anim.morphClassActive) {
          anim.morphClassActive = false;
          setClassFlag(card, 'waghor-auth-morphing', false);
        }

        if (rawP >= 1) {
          anim = null;
          morphActive = false;
        }
      }

      if (mobile) {
        var cardH = (card && card.clientHeight) ? card.clientHeight : 600;
        var brandH = (brandPane && brandPane.offsetHeight) ? brandPane.offsetHeight : 210;
        var baseSplitY = Math.max(115, Math.min(320, (brandH / cardH) * 600 - 22));
        var pulse = morphActive ? Math.sin(morphProgress * Math.PI) : 0;
        var currentSplitY = baseSplitY + pulse * 190;
        var mAmp = reducedMotion ? 6 : (8.5 + pulse * 24);

        liquidParts.mainPath.setAttribute('d', buildMobilePath(currentSplitY, tSec, mAmp, 0));
        liquidParts.echoPath.setAttribute('d', buildMobilePath(currentSplitY + 11 + pulse * 20, tSec + 0.45, mAmp * 1.08, 1.3));
      } else {
        var leftEdge, rightEdge, amp, echoLeft, echoRight;
        if (!morphActive) {
          amp = reducedMotion ? 10 : 14;
          if (!isSwapped) {
            leftEdge = 0;
            rightEdge = 485;
            echoLeft = 0;
            echoRight = 508;
          } else {
            leftEdge = 515;
            rightEdge = 1000;
            echoLeft = 492;
            echoRight = 1000;
          }
        } else {
          var bell = Math.sin(morphProgress * Math.PI);
          amp = 16 + bell * 56;
          var goingRight = anim && anim.targetSwapped;
          if (goingRight) {
            if (morphProgress < 0.5) {
              var p1 = easeInOutCubic(morphProgress / 0.5);
              leftEdge = 0;
              rightEdge = 485 + p1 * 565;
              echoLeft = 0;
              echoRight = Math.min(1000, rightEdge + 36);
            } else {
              var p2 = easeInOutCubic((morphProgress - 0.5) / 0.5);
              leftEdge = -40 + p2 * 555;
              rightEdge = 1000;
              echoLeft = Math.max(0, leftEdge - 36);
              echoRight = 1000;
            }
          } else {
            if (morphProgress < 0.5) {
              var q1 = easeInOutCubic(morphProgress / 0.5);
              leftEdge = 515 - q1 * 565;
              rightEdge = 1000;
              echoLeft = Math.max(0, leftEdge - 36);
              echoRight = 1000;
            } else {
              var q2 = easeInOutCubic((morphProgress - 0.5) / 0.5);
              leftEdge = 0;
              rightEdge = 1040 - q2 * 555;
              echoLeft = 0;
              echoRight = Math.min(1000, rightEdge + 36);
            }
          }
          leftEdge = Math.max(0, Math.min(1000, leftEdge));
          rightEdge = Math.max(0, Math.min(1000, rightEdge));
        }

        liquidParts.mainPath.setAttribute('d', buildDesktopPath(leftEdge, rightEdge, tSec, amp, 0));
        liquidParts.echoPath.setAttribute('d', buildDesktopPath(echoLeft, echoRight, tSec + 0.5, amp * 1.15, 1.25));
      }

      if (!reducedMotion && g && typeof g.requestAnimationFrame === 'function') {
        rafId = g.requestAnimationFrame(renderFrame);
      } else if (morphActive && g && typeof g.requestAnimationFrame === 'function') {
        rafId = g.requestAnimationFrame(renderFrame);
      } else {
        rafId = null;
      }
    }

    function morphTo(targetSwapped, onMidpoint) {
      if (reducedMotion || !g || typeof g.requestAnimationFrame !== 'function') {
        isSwapped = Boolean(targetSwapped);
        setClassFlag(card, 'waghor-auth-swapped', isSwapped);
        if (typeof onMidpoint === 'function') onMidpoint();
        renderFrame(nowMs());
        return;
      }

      setClassFlag(card, 'waghor-auth-morphing', true);
      anim = {
        startTs: nowMs(),
        duration: 740,
        targetSwapped: Boolean(targetSwapped),
        onMidpoint: onMidpoint,
        swappedMidway: false,
        morphClassActive: true
      };
      if (!rafId) {
        rafId = g.requestAnimationFrame(renderFrame);
      }
    }

    function onResize() {
      if (destroyed) return;
      renderFrame(nowMs());
    }

    if (g && typeof g.addEventListener === 'function') {
      g.addEventListener('resize', onResize);
    }

    // Kick off initial render
    renderFrame(nowMs());

    return {
      morphTo: morphTo,
      isSwapped: function () { return isSwapped; },
      destroy: function () {
        destroyed = true;
        if (rafId && g && typeof g.cancelAnimationFrame === 'function') {
          g.cancelAnimationFrame(rafId);
        }
        rafId = null;
        if (g && typeof g.removeEventListener === 'function') {
          g.removeEventListener('resize', onResize);
        }
      }
    };
  }

  function renderLoginModal(reason, options) {
    var doc = getDoc();
    state.isSubmitting = false;
    state.awaitingUiMode = 'login';
    state.lastLoginReason = reason ? String(reason) : '';
    state.lastUnauthProfile = null;
    var modalOpts = (options && typeof options === 'object') ? options : {};

    if (!doc) return;
    if (!doc.body) {
      var deferredEpoch = state.authEpoch;
      var deferredResetGen = state.resetGeneration;
      waitForBody(doc).then(
        function () {
          var readyDoc = getDoc();
          if (
            deferredResetGen === state.resetGeneration &&
            deferredEpoch === state.authEpoch &&
            state.awaitingUiMode === 'login' &&
            readyDoc &&
            readyDoc.body &&
            !findNode(readyDoc, 'waghor-auth-login-overlay', 'data-waghor-auth-modal')
          ) {
            renderLoginModal(state.lastLoginReason);
          }
        },
        function () {
          // Ignore waitForBody rejection when document lacks addEventListener/body
        }
      );
      return;
    }

    removeUnauthOverlay();
    removeLoginModal();

    var overlay = doc.createElement('div');
    overlay.id = 'waghor-auth-login-overlay';
    overlay.className = 'waghor-auth-overlay';
    overlay.setAttribute('data-waghor-auth-modal', 'true');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'waghor-auth-login-title');

    // Backdrop click MUST NOT dismiss mandatory login modal
    overlay.addEventListener('click', function (e) {
      if (e && e.target === overlay && typeof e.stopPropagation === 'function') {
        e.stopPropagation();
      }
    });

    var card = doc.createElement('div');
    card.className = 'waghor-auth-card waghor-auth-card--liquid';

    var liquidParts = createLiquidSvgOverlay(doc);
    if (liquidParts && liquidParts.svg) {
      card.appendChild(liquidParts.svg);
    }

    var splitGrid = doc.createElement('div');
    splitGrid.className = 'waghor-auth-split-grid';

    // =========================================================================
    // BRAND / ILLUSTRATION PANE (White Liquid Side)
    // =========================================================================
    var brandPane = doc.createElement('div');
    brandPane.className = 'waghor-auth-brand-pane';

    var brandTop = doc.createElement('div');
    brandTop.className = 'waghor-auth-liquid-brand';
    var iconBox = createBrandIcon(doc);
    var brandTextWrap = doc.createElement('div');
    var brandName = doc.createElement('p');
    brandName.className = 'waghor-auth-liquid-brand-name';
    brandName.textContent = 'พิพิธภัณฑ์สัตว์น้ำหว้ากอ';
    var brandSub = doc.createElement('p');
    brandSub.className = 'waghor-auth-liquid-brand-sub';
    brandSub.textContent = 'Waghor Central SSO';
    brandTextWrap.appendChild(brandName);
    brandTextWrap.appendChild(brandSub);
    brandTop.appendChild(iconBox);
    brandTop.appendChild(brandTextWrap);
    brandPane.appendChild(brandTop);

    var sceneWrap = doc.createElement('div');
    sceneWrap.className = 'waghor-auth-scene-wrap';
    var orbitEl = createWaghorEcosystemOrbit(doc);
    if (orbitEl) sceneWrap.appendChild(orbitEl);

    var scenePill = doc.createElement('div');
    scenePill.className = 'waghor-auth-scene-pill';
    var sceneDot = doc.createElement('span');
    sceneDot.className = 'waghor-auth-scene-dot';
    var scenePillText = doc.createElement('span');
    scenePillText.textContent = 'ยืนยันตัวตนครั้งเดียว ใช้งานได้ทุกแอป';
    scenePill.appendChild(sceneDot);
    scenePill.appendChild(scenePillText);
    sceneWrap.appendChild(scenePill);
    brandPane.appendChild(sceneWrap);

    var brandFoot = doc.createElement('p');
    brandFoot.className = 'waghor-auth-brand-foot';
    var brandFootTitle = doc.createElement('strong');
    brandFootTitle.textContent = 'อุทยานวิทยาศาสตร์พระจอมเกล้า ณ หว้ากอ จังหวัดประจวบคีรีขันธ์';
    brandFoot.appendChild(brandFootTitle);
    brandPane.appendChild(brandFoot);

    // =========================================================================
    // FORM / AUTH PANE (Deep Navy Side)
    // =========================================================================
    var formPane = doc.createElement('div');
    formPane.className = 'waghor-auth-form-pane';

    var formHead = doc.createElement('div');
    formHead.className = 'waghor-auth-form-head';
    var title = doc.createElement('h2');
    title.id = 'waghor-auth-login-title';
    title.className = 'waghor-auth-title';
    title.textContent = 'เข้าสู่ระบบ';
    var subtitle = doc.createElement('p');
    subtitle.className = 'waghor-auth-subtitle';
    subtitle.textContent = 'ระบบยืนยันตัวตนกลาง พิพิธภัณฑ์สัตว์น้ำหว้ากอ';
    formHead.appendChild(title);
    formHead.appendChild(subtitle);
    formPane.appendChild(formHead);

    var reasonEl = doc.createElement('div');
    reasonEl.id = 'waghor-auth-reason';
    reasonEl.className = reason ? 'waghor-auth-reason' : 'waghor-auth-reason waghor-auth-hidden';
    reasonEl.textContent = reason ? String(reason) : '';
    formPane.appendChild(reasonEl);

    var errorEl = doc.createElement('div');
    errorEl.id = 'waghor-auth-error';
    errorEl.className = 'waghor-auth-error waghor-auth-hidden';
    errorEl.setAttribute('role', 'alert');
    errorEl.setAttribute('aria-live', 'assertive');
    formPane.appendChild(errorEl);

    var savedPk = isBiometricSupported() ? readStoredPasskey() : null;
    var hasBiometric = Boolean(savedPk && savedPk.credentialId);
    var shouldAutoPrompt = hasBiometric && !state.skipNextAutoBiometric && !modalOpts.skipAutoPrompt;
    state.skipNextAutoBiometric = false;

    var bioWrap = null;
    var bioLoginBtn = null;
    var bioSubEl = null;
    var bioLabel = 'สแกน Face ID / สแกนนิ้ว';
    var switchToPinBtn = null;
    var switchToBioBtn = null;
    var liquidEngine = null;

    function showError(message) {
      errorEl.textContent = message || THAI_MESSAGES.NETWORK_ERROR;
      setClassFlag(errorEl, 'waghor-auth-hidden', false);
    }

    function clearError() {
      errorEl.textContent = '';
      setClassFlag(errorEl, 'waghor-auth-hidden', true);
    }

    function updateHeadCopy(mode) {
      if (mode === 'bio') {
        title.textContent = 'สแกนยืนยันตัวตน';
        subtitle.textContent = 'เข้าสู่ระบบอย่างรวดเร็วด้วย Face ID หรือสแกนนิ้ว';
      } else if (mode === 'help') {
        title.textContent = 'ช่วยเหลือการเข้าใช้งาน';
        subtitle.textContent = 'วิธีเข้าสู่ระบบและติดต่อขอรับรหัส PIN';
      } else {
        title.textContent = 'เข้าสู่ระบบ';
        subtitle.textContent = 'กรอกชื่อหรือรหัสพนักงานพร้อมรหัส PIN';
      }
    }

    function triggerBiometricLogin(isAuto) {
      if (!bioLoginBtn || state.isSubmitting) return;
      state.isSubmitting = true;
      bioLoginBtn.disabled = true;
      bioLoginBtn.textContent = 'กำลังสแกนยืนยันตัวตน...';
      if (switchToPinBtn) switchToPinBtn.disabled = true;
      clearError();
      var loginEpoch = state.authEpoch;
      var loginResetGen = state.resetGeneration;
      var bioAbortCtrl = (typeof AbortController === 'function') ? new AbortController() : null;
      var bioPromise = WaghorAuth.loginWithBiometric(bioAbortCtrl ? { signal: bioAbortCtrl.signal } : undefined);
      var bioMotion = ensureWaghorBioMotion(doc);
      if (bioMotion && !isAuto) {
        bioMotion.beginLiveScan({
          onRetry: function () { triggerBiometricLogin(false); },
          onCancel: function () {
            if (bioAbortCtrl) { try { bioAbortCtrl.abort(); } catch (_) {} }
            state.isSubmitting = false;
            bioLoginBtn.disabled = false;
            bioLoginBtn.textContent = bioLabel;
            if (switchToPinBtn) switchToPinBtn.disabled = false;
          }
        });
      }

      bioPromise.then(function (session) {
        state.isSubmitting = false;
        if (loginEpoch !== state.authEpoch || loginResetGen !== state.resetGeneration) {
          if (bioMotion) bioMotion.abortSilent();
          return;
        }
        if (bioMotion) {
          bioMotion.finishLiveSuccess(function () {
            if (loginEpoch !== state.authEpoch || loginResetGen !== state.resetGeneration) return;
            completeAuthenticatedSession(session);
          });
        } else {
          completeAuthenticatedSession(session);
        }
      }).catch(function (err) {
        state.isSubmitting = false;
        bioLoginBtn.disabled = false;
        bioLoginBtn.textContent = bioLabel;
        if (switchToPinBtn) switchToPinBtn.disabled = false;
        if (loginEpoch !== state.authEpoch || loginResetGen !== state.resetGeneration) {
          if (bioMotion) bioMotion.abortSilent();
          return;
        }

        var errName = err && err.name ? String(err.name) : '';
        var isSilentAutoCancel = (errName === 'AbortError') || (isAuto && (
          errName === 'NotAllowedError' ||
          errName === 'SecurityError'
        ));
        if (isSilentAutoCancel) {
          if (bioMotion) bioMotion.abortSilent();
          if (bioSubEl) {
            bioSubEl.textContent = 'แตะปุ่มด้านล่างเพื่อสแกน Face ID / สแกนนิ้ว';
          }
          return;
        }

        var failMsg = (err && err.message) ? err.message : 'สแกนไม่ผ่าน กรุณาลองใหม่หรือใช้รหัส PIN';
        if (bioMotion) bioMotion.finishLiveFailure(failMsg, false);
        showError(failMsg);

        // If passkey was revoked/cleared by server, switch to PIN form automatically
        if (!readStoredPasskey() && bioWrap && form) {
          setClassFlag(bioWrap, 'waghor-auth-hidden', true);
          setClassFlag(form, 'waghor-auth-hidden', false);
          if (switchToBioBtn) setClassFlag(switchToBioBtn, 'waghor-auth-hidden', true);
          updateHeadCopy('pin');
        }
      });
    }

    if (hasBiometric) {
      updateHeadCopy('bio');
      bioWrap = doc.createElement('div');
      bioWrap.id = 'waghor-auth-bio-panel';
      bioWrap.className = 'waghor-auth-bio-wrap waghor-auth-bio-panel';

      var bioHeroIcon = doc.createElement('div');
      bioHeroIcon.className = 'waghor-auth-bio-hero-icon';
      var faceSvg = createSvgFaceId(doc);
      if (faceSvg) bioHeroIcon.appendChild(faceSvg);
      bioWrap.appendChild(bioHeroIcon);

      if (savedPk.fullName) {
        var bioAccountEl = doc.createElement('p');
        bioAccountEl.className = 'waghor-auth-bio-account';
        bioAccountEl.textContent = savedPk.fullName;
        bioWrap.appendChild(bioAccountEl);
      }

      bioSubEl = doc.createElement('p');
      bioSubEl.className = 'waghor-auth-bio-sub';
      bioSubEl.textContent = shouldAutoPrompt
        ? 'กำลังเปิดระบบสแกน Face ID / สแกนนิ้ว...'
        : 'แตะปุ่มด้านล่างเพื่อสแกน Face ID / สแกนนิ้ว';
      bioWrap.appendChild(bioSubEl);

      bioLoginBtn = doc.createElement('button');
      bioLoginBtn.type = 'button';
      bioLoginBtn.id = 'waghor-auth-biometric-btn';
      bioLoginBtn.className = 'waghor-auth-bio-btn waghor-auth-bio-btn--primary';
      bioLoginBtn.textContent = bioLabel;
      bioLoginBtn.addEventListener('click', function () {
        triggerBiometricLogin(false);
      });
      bioWrap.appendChild(bioLoginBtn);

      switchToPinBtn = doc.createElement('button');
      switchToPinBtn.type = 'button';
      switchToPinBtn.id = 'waghor-auth-use-pin-btn';
      switchToPinBtn.className = 'waghor-auth-mode-switch-btn';
      switchToPinBtn.textContent = 'เข้าสู่ระบบด้วยรหัสพนักงาน / PIN';
      bioWrap.appendChild(switchToPinBtn);

      formPane.appendChild(bioWrap);
    } else {
      updateHeadCopy('pin');
    }

    // =========================================================================
    // PIN LOGIN FORM
    // =========================================================================
    var form = doc.createElement('form');
    form.id = 'waghor-auth-login-form';
    form.className = 'waghor-auth-form';
    form.setAttribute('novalidate', 'novalidate');

    // Staff ID field
    var staffField = doc.createElement('div');
    staffField.className = 'waghor-auth-field';
    var staffLabel = doc.createElement('label');
    staffLabel.className = 'waghor-auth-label';
    staffLabel.setAttribute('for', 'waghor-auth-staff-id');
    staffLabel.textContent = 'ชื่อ หรือ รหัสพนักงาน';
    var staffInput = doc.createElement('input');
    staffInput.id = 'waghor-auth-staff-id';
    staffInput.className = 'waghor-auth-input';
    staffInput.type = 'text';
    staffInput.setAttribute('name', 'staffId');
    staffInput.setAttribute('autocomplete', 'username');
    staffInput.setAttribute('autocapitalize', 'characters');
    staffInput.setAttribute('spellcheck', 'false');
    staffInput.setAttribute('placeholder', 'เช่น นราธิป หรือ STF002');
    staffInput.setAttribute('required', 'required');
    staffField.appendChild(staffLabel);
    staffField.appendChild(staffInput);

    // PIN field + Show/Hide toggle
    var pinField = doc.createElement('div');
    pinField.className = 'waghor-auth-field';
    var pinLabel = doc.createElement('label');
    pinLabel.className = 'waghor-auth-label';
    pinLabel.setAttribute('for', 'waghor-auth-pin');
    pinLabel.textContent = 'รหัส PIN';
    var pinWrap = doc.createElement('div');
    pinWrap.className = 'waghor-auth-pin-wrap';
    var pinInput = doc.createElement('input');
    pinInput.id = 'waghor-auth-pin';
    pinInput.className = 'waghor-auth-input';
    pinInput.type = 'password';
    pinInput.setAttribute('name', 'pin');
    pinInput.setAttribute('inputmode', 'numeric');
    pinInput.setAttribute('autocomplete', 'current-password');
    pinInput.setAttribute('placeholder', 'กรอกรหัส PIN');
    pinInput.setAttribute('required', 'required');

    var pinToggle = doc.createElement('button');
    pinToggle.type = 'button';
    pinToggle.id = 'waghor-auth-pin-toggle';
    pinToggle.className = 'waghor-auth-pin-toggle';
    pinToggle.setAttribute('aria-label', 'แสดงรหัส PIN');
    pinToggle.textContent = 'แสดง';
    pinToggle.addEventListener('click', function () {
      var show = pinInput.type === 'password';
      pinInput.type = show ? 'text' : 'password';
      pinToggle.textContent = show ? 'ซ่อน' : 'แสดง';
      pinToggle.setAttribute('aria-label', show ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN');
    });

    pinWrap.appendChild(pinInput);
    pinWrap.appendChild(pinToggle);
    pinField.appendChild(pinLabel);
    pinField.appendChild(pinWrap);

    var helpLinkRow = doc.createElement('div');
    helpLinkRow.className = 'waghor-auth-inline-row';
    var openHelpBtn = doc.createElement('button');
    openHelpBtn.type = 'button';
    openHelpBtn.id = 'waghor-auth-open-help-btn';
    openHelpBtn.className = 'waghor-auth-text-link';
    openHelpBtn.textContent = 'ลืมรหัส PIN หรือวิธีใช้งาน?';
    helpLinkRow.appendChild(openHelpBtn);

    var actions = doc.createElement('div');
    actions.className = 'waghor-auth-actions waghor-auth-runaway-arena';
    var submitBtn = doc.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.id = 'waghor-auth-submit';
    submitBtn.className = 'waghor-auth-btn waghor-auth-btn--primary';
    submitBtn.textContent = 'เข้าสู่ระบบ';
    actions.appendChild(submitBtn);

    var runawayPos = { x: 0, y: 0 };
    var lastDodgeAt = 0;

    function isRunawayReducedMotion() {
      try {
        var g = getGlobal();
        if (g && typeof g.matchMedia === 'function') {
          return Boolean(g.matchMedia('(prefers-reduced-motion: reduce)').matches);
        }
      } catch (_) {}
      return false;
    }

    function isLoginReady() {
      var idOk = String(staffInput.value || '').trim().length >= 2;
      var pinOk = String(pinInput.value || '').trim().length >= 4;
      return idOk && pinOk;
    }

    function resetSubmitPosition() {
      runawayPos.x = 0;
      runawayPos.y = 0;
      if (submitBtn.style) {
        submitBtn.style.transform = '';
      }
    }

    function syncRunawayState() {
      var ready = isLoginReady();
      setClassFlag(submitBtn, 'waghor-auth-btn--ready', ready);
      if (ready) resetSubmitPosition();
      return ready;
    }

    function dodgeSubmitBtn() {
      if (state.isSubmitting || isRunawayReducedMotion() || syncRunawayState()) return;
      var now = Date.now();
      if (now - lastDodgeAt < 120) return;
      lastDodgeAt = now;

      // Local playful zone around the button's natural position
      var minX = -68;
      var maxX = 68;
      var minY = -28;
      var maxY = 34;

      // Clamp safely inside card/viewport so the button never clips off-screen on mobile
      if (typeof submitBtn.getBoundingClientRect === 'function') {
        var btnRect = submitBtn.getBoundingClientRect();
        var boundsEl = (card && typeof card.getBoundingClientRect === 'function') ? card : formPane;
        if (boundsEl && typeof boundsEl.getBoundingClientRect === 'function') {
          var bRect = boundsEl.getBoundingClientRect();
          var baseLeft = btnRect.left - runawayPos.x;
          var baseTop = btnRect.top - runawayPos.y;
          var btnW = btnRect.width || submitBtn.offsetWidth || 152;
          var btnH = btnRect.height || submitBtn.offsetHeight || 46;
          var pad = 12;

          var safeMinX = (bRect.left + pad) - baseLeft;
          var safeMaxX = (bRect.right - pad - btnW) - baseLeft;
          var safeMinY = (bRect.top + pad) - baseTop;
          var safeMaxY = (bRect.bottom - pad - btnH) - baseTop;

          if (safeMinX <= safeMaxX) {
            minX = Math.max(minX, safeMinX);
            maxX = Math.min(maxX, safeMaxX);
          }
          if (safeMinY <= safeMaxY) {
            minY = Math.max(minY, safeMinY);
            maxY = Math.min(maxY, safeMaxY);
          }
        }
      }

      if (minX > maxX) { minX = -24; maxX = 24; }
      if (minY > maxY) { minY = -20; maxY = 24; }

      var span = Math.sqrt(Math.pow(maxX - minX, 2) + Math.pow(maxY - minY, 2));
      var minJump = Math.min(54, Math.max(22, span * 0.42));
      var nx = 0;
      var ny = 0;

      for (var attempt = 0; attempt < 14; attempt++) {
        nx = minX + Math.random() * (maxX - minX);
        ny = minY + Math.random() * (maxY - minY);
        var dx = nx - runawayPos.x;
        var dy = ny - runawayPos.y;
        if (Math.sqrt(dx * dx + dy * dy) >= minJump) {
          break;
        }
      }

      runawayPos.x = nx;
      runawayPos.y = ny;
      var tilt = (Math.random() * 6 - 3).toFixed(1);
      if (submitBtn.style) {
        submitBtn.style.transform =
          'translate(' + nx.toFixed(1) + 'px, ' + ny.toFixed(1) + 'px) rotate(' + tilt + 'deg)';
      }
    }

    submitBtn.addEventListener('mouseenter', dodgeSubmitBtn);
    submitBtn.addEventListener('touchstart', function (e) {
      if (!state.isSubmitting && !isRunawayReducedMotion() && !isLoginReady()) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        dodgeSubmitBtn();
      }
    }, { passive: false });
    staffInput.addEventListener('input', syncRunawayState);
    staffInput.addEventListener('change', syncRunawayState);
    pinInput.addEventListener('input', syncRunawayState);
    pinInput.addEventListener('change', syncRunawayState);
    syncRunawayState();

    form.appendChild(staffField);
    form.appendChild(pinField);
    form.appendChild(helpLinkRow);
    form.appendChild(actions);

    // =========================================================================
    // HELP / SUPPORT PANEL (Liquid Morph Alternate Panel)
    // =========================================================================
    var helpPanel = doc.createElement('div');
    helpPanel.id = 'waghor-auth-help-panel';
    helpPanel.className = 'waghor-auth-help-panel waghor-auth-hidden';

    var helpList = doc.createElement('ul');
    helpList.className = 'waghor-auth-help-list';

    var helpItems = [
      ['1', 'ชื่อผู้ใช้: ', 'กรอกชื่อจริงภาษาไทย (ไม่ต้องใส่คำนำหน้า) เช่น นราธิป หรือรหัสพนักงาน เช่น STF002'],
      ['2', 'เปิดใช้ Face ID / สแกนนิ้ว: ', 'เมื่อเข้าสู่ระบบสำเร็จ สามารถผูก Passkey ได้จากปุ่มบนหน้าจอ WaghorHub เพื่อสแกนเข้าใช้ครั้งถัดไปได้ทันที'],
      ['3', 'ลืมรหัส PIN / ขอสิทธิ์แอปเพิ่ม: ', 'ติดต่อ งานส่งเสริมวิชาการ และพัฒนาสื่อ กลุ่มพิพิธภัณฑ์สัตว์น้ำ เพื่อรีเซ็ตรหัส PIN หรือปรับสิทธิ์']
    ];
    for (var hi = 0; hi < helpItems.length; hi++) {
      var li = doc.createElement('li');
      li.className = 'waghor-auth-help-item';
      var num = doc.createElement('span');
      num.className = 'waghor-auth-help-num';
      num.textContent = helpItems[hi][0];
      var txt = doc.createElement('div');
      var strong = doc.createElement('strong');
      strong.textContent = helpItems[hi][1];
      txt.appendChild(strong);
      txt.appendChild(doc.createTextNode(helpItems[hi][2]));
      li.appendChild(num);
      li.appendChild(txt);
      helpList.appendChild(li);
    }
    helpPanel.appendChild(helpList);

    var backFromHelpBtn = doc.createElement('button');
    backFromHelpBtn.type = 'button';
    backFromHelpBtn.id = 'waghor-auth-help-back-btn';
    backFromHelpBtn.className = 'waghor-auth-mode-switch-btn';
    backFromHelpBtn.textContent = 'กลับไปหน้าเข้าสู่ระบบ';
    helpPanel.appendChild(backFromHelpBtn);

    function setLoading(loading) {
      state.isSubmitting = loading;
      staffInput.disabled = loading;
      pinInput.disabled = loading;
      pinToggle.disabled = loading;
      submitBtn.disabled = loading;
      openHelpBtn.disabled = loading;
      if (switchToBioBtn) switchToBioBtn.disabled = loading;
      if (loading) resetSubmitPosition();
      submitBtn.textContent = loading ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ';
    }

    form.addEventListener('submit', function (e) {
      if (e && typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      if (state.isSubmitting) return;

      var staffIdVal = String(staffInput.value || '').trim();
      var pinVal = String(pinInput.value || '').trim();

      if (!staffIdVal || !pinVal) {
        dodgeSubmitBtn();
        showError(THAI_MESSAGES.BAD_REQUEST);
        return;
      }

      clearError();
      setLoading(true);
      var submitEpoch = state.authEpoch;
      var submitResetGen = state.resetGeneration;

      authPost({
        action: 'login',
        staffId: staffIdVal,
        pin: pinVal,
        userAgent: getUserAgent()
      }).then(function (res) {
        if (submitResetGen !== state.resetGeneration || submitEpoch !== state.authEpoch) {
          return;
        }
        setLoading(false);
        if (res && res.ok === true && res.token && res.profile) {
          var candidate = normalizeSessionObject({
            token: res.token,
            profile: res.profile,
            expiresAt: res.expiresAt !== undefined ? res.expiresAt : null,
            savedAt: new Date().toISOString()
          });
          if (!candidate || isSessionExpired(candidate)) {
            safeStorage.clear();
            state.activeSession = null;
            showError(THAI_MESSAGES.AUTH_EXPIRED);
            pinInput.value = '';
            return;
          }
          var saved = safeStorage.write(candidate);
          if (!saved || isSessionExpired(saved)) {
            safeStorage.clear();
            state.activeSession = null;
            showError(THAI_MESSAGES.AUTH_EXPIRED);
            pinInput.value = '';
            return;
          }
          completeAuthenticatedSession(saved);
          return;
        }
        var code = res && res.code ? res.code : 'INVALID_CREDENTIALS';
        showError(mapErrorMessage(code, res && res.error));
        pinInput.value = '';
        syncRunawayState();
      }).catch(function () {
        if (submitResetGen !== state.resetGeneration || submitEpoch !== state.authEpoch) {
          return;
        }
        setLoading(false);
        showError(THAI_MESSAGES.NETWORK_ERROR);
      });
    });

    function switchModeWithLiquid(targetMode, targetSwapped, focusEl) {
      if (state.isSubmitting) return;
      clearError();
      resetSubmitPosition();
      function applyView() {
        if (bioWrap) setClassFlag(bioWrap, 'waghor-auth-hidden', targetMode !== 'bio');
        setClassFlag(form, 'waghor-auth-hidden', targetMode !== 'pin');
        setClassFlag(helpPanel, 'waghor-auth-hidden', targetMode !== 'help');
        updateHeadCopy(targetMode);
        if (focusEl && typeof focusEl.focus === 'function') {
          try {
            focusEl.focus();
          } catch (_) {
            // Ignore focus errors in mock/headless DOM
          }
        }
      }
      if (liquidEngine) {
        liquidEngine.morphTo(targetSwapped, applyView);
      } else {
        applyView();
      }
    }

    if (hasBiometric) {
      setClassFlag(form, 'waghor-auth-hidden', true);

      switchToBioBtn = doc.createElement('button');
      switchToBioBtn.type = 'button';
      switchToBioBtn.id = 'waghor-auth-use-bio-btn';
      switchToBioBtn.className = 'waghor-auth-mode-switch-btn waghor-auth-mode-switch-btn--back';
      switchToBioBtn.textContent = 'กลับไปสแกน Face ID / สแกนนิ้ว';
      switchToBioBtn.addEventListener('click', function () {
        switchModeWithLiquid('bio', false, null);
      });
      form.appendChild(switchToBioBtn);

      if (switchToPinBtn) {
        switchToPinBtn.addEventListener('click', function () {
          switchModeWithLiquid('pin', true, staffInput);
        });
      }
    }

    openHelpBtn.addEventListener('click', function () {
      var nextSwapped = liquidEngine ? !liquidEngine.isSwapped() : true;
      switchModeWithLiquid('help', nextSwapped, null);
    });

    backFromHelpBtn.addEventListener('click', function () {
      var returnMode = hasBiometric ? 'pin' : 'pin';
      var returnSwapped = hasBiometric ? true : false;
      if (liquidEngine && liquidEngine.isSwapped() === returnSwapped) {
        returnSwapped = !returnSwapped;
      }
      switchModeWithLiquid(returnMode, returnSwapped, staffInput);
    });

    var footerNote = doc.createElement('p');
    footerNote.className = 'waghor-auth-footer-note';
    footerNote.textContent = 'กรุณาเข้าสู่ระบบเพื่อใช้งานแอปพลิเคชันภายในพิพิธภัณฑ์สัตว์น้ำหว้ากอ';

    formPane.appendChild(form);
    formPane.appendChild(helpPanel);
    formPane.appendChild(footerNote);

    splitGrid.appendChild(brandPane);
    splitGrid.appendChild(formPane);
    card.appendChild(splitGrid);
    overlay.appendChild(card);

    doc.body.appendChild(overlay);
    lockBodyScroll();
    state.loginFocusTrapRelease = WaghorUI.trapFocus(overlay, null);

    if (liquidParts && liquidParts.mainPath && liquidParts.echoPath) {
      liquidEngine = attachLiquidWaveEngine(card, brandPane, liquidParts);
      state.liquidCleanup = function () {
        if (liquidEngine) {
          liquidEngine.destroy();
          liquidEngine = null;
        }
      };
    }

    if (!hasBiometric && typeof staffInput.focus === 'function') {
      try {
        staffInput.focus();
      } catch (_) {
        // Ignore focus errors in mock/headless DOM
      }
    } else if (hasBiometric && bioLoginBtn && typeof bioLoginBtn.focus === 'function') {
      try {
        bioLoginBtn.focus();
      } catch (_) {
        // Ignore focus errors in mock/headless DOM
      }
    }

    if (shouldAutoPrompt) {
      var autoEpoch = state.authEpoch;
      var autoResetGen = state.resetGeneration;
      setTimeout(function () {
        if (autoEpoch !== state.authEpoch || autoResetGen !== state.resetGeneration) return;
        if (!bioWrap || !doc.body || !doc.body.contains(overlay)) return;
        if (bioWrap.className && String(bioWrap.className).indexOf('waghor-auth-hidden') !== -1) return;
        triggerBiometricLogin(true);
      }, 180);
    }
  }

  function handleStaleInitOutcome() {
    var doc = getDoc();
    if (
      !state.awaitingUiMode &&
      !hasActiveAuthOverlay(doc) &&
      state.activeSession &&
      !isSessionExpired(state.activeSession) &&
      hasAppPermission(state.activeSession.profile, state.config.appKey)
    ) {
      return { resolved: true, profile: cloneProfile(state.activeSession.profile) };
    }
    if (state.awaitingUiMode === 'login' || state.config.requireLogin !== false) {
      if (!hasActiveAuthOverlay(doc) && doc && doc.body) {
        renderLoginModal(state.lastLoginReason || '');
      }
    }
    if (state.config.requireLogin !== false || hasActiveAuthOverlay(getDoc()) || state.awaitingUiMode === 'login') {
      return { resolved: false, waiter: queueAuthWaiter() };
    }
    return { resolved: true, profile: null };
  }

  function executeInitFlow(opEpoch, opResetGen) {
    if (opResetGen !== state.resetGeneration) {
      return Promise.resolve(null);
    }
    if (opEpoch !== state.authEpoch) {
      var earlyStale = handleStaleInitOutcome();
      return earlyStale.resolved ? Promise.resolve(earlyStale.profile) : earlyStale.waiter;
    }

    var stored = safeStorage.read();
    var reason = '';

    var sessionCheckPromise;
    if (stored) {
      if (isSessionExpired(stored)) {
        safeStorage.clear();
        reason = THAI_MESSAGES.AUTH_EXPIRED;
        sessionCheckPromise = Promise.resolve(null);
      } else if (state.config.authUrl && state.config.optimisticSession === true) {
        // Opt-in Stale-While-Revalidate: unlock app immediately and revalidate in background
        state.activeSession = stored;
        sessionCheckPromise = Promise.resolve(stored);

        if (shouldBackgroundRevalidate(stored)) {
          authPost({
            action: 'validate',
            sessionToken: stored.token
          }).then(function (res) {
            if (opResetGen !== state.resetGeneration || opEpoch !== state.authEpoch) {
              return;
            }
            if (res && res.ok === true && res.profile) {
              var refreshedCandidate = normalizeSessionObject({
                token: res.token || stored.token,
                profile: res.profile,
                expiresAt: res.expiresAt !== undefined && res.expiresAt !== null && String(res.expiresAt).trim() !== ''
                  ? res.expiresAt
                  : stored.expiresAt,
                savedAt: new Date().toISOString()
              });
              if (!refreshedCandidate || isSessionExpired(refreshedCandidate)) {
                handleSessionExpiredOrRevoked(THAI_MESSAGES.SESSION_REVOKED);
                return;
              }
              var prevProfileJson = '';
              var nextProfileJson = '';
              try {
                prevProfileJson = JSON.stringify(stored.profile || null);
                nextProfileJson = JSON.stringify(refreshedCandidate.profile || null);
              } catch (_) {
                // Fallback to treating as changed if serialization fails
              }
              safeStorage.write(refreshedCandidate);
              if (!hasAppPermission(refreshedCandidate.profile, state.config.appKey)) {
                renderUnauthorizedScreen(refreshedCandidate.profile);
              } else {
                renderBadge(refreshedCandidate.profile);
                if (prevProfileJson !== nextProfileJson && typeof state.config.onAuthenticated === 'function') {
                  try {
                    state.config.onAuthenticated(cloneProfile(refreshedCandidate.profile));
                  } catch (_) {
                    // Ignore consumer errors
                  }
                }
              }
              return;
            }
            if (res && (res.status === 401 || res.ok === false)) {
              handleSessionExpiredOrRevoked(resolveSessionInvalidReason(res.code, res.error));
            }
          }).catch(function (err) {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[WaghorAuth] Background session validation skipped (offline):', err && err.message ? err.message : err);
            }
          });
        }
      } else if (state.config.authUrl) {
        sessionCheckPromise = authPost({
          action: 'validate',
          sessionToken: stored.token
        }).then(function (res) {
          if (opResetGen !== state.resetGeneration || opEpoch !== state.authEpoch) {
            return { __waghorStale: true };
          }
          if (res && res.ok === true && res.profile) {
            var refreshedCandidate = normalizeSessionObject({
              token: res.token || stored.token,
              profile: res.profile,
              expiresAt: res.expiresAt !== undefined && res.expiresAt !== null && String(res.expiresAt).trim() !== ''
                ? res.expiresAt
                : stored.expiresAt,
              savedAt: new Date().toISOString()
            });
            if (!refreshedCandidate || isSessionExpired(refreshedCandidate)) {
              safeStorage.clear();
              reason = THAI_MESSAGES.SESSION_REVOKED;
              return null;
            }
            return safeStorage.write(refreshedCandidate);
          }
          if (res && (res.status === 401 || res.ok === false)) {
            safeStorage.clear();
            reason = resolveSessionInvalidReason(res.code, res.error);
            return null;
          }
          state.activeSession = stored;
          return stored;
        }).catch(function (err) {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('[WaghorAuth] Session validation fallback (offline):', err && err.message ? err.message : err);
          }
          if (opResetGen !== state.resetGeneration || opEpoch !== state.authEpoch) {
            return { __waghorStale: true };
          }
          state.activeSession = stored;
          return stored;
        });
      } else {
        state.activeSession = stored;
        sessionCheckPromise = Promise.resolve(stored);
      }
    } else {
      sessionCheckPromise = Promise.resolve(null);
    }

    return sessionCheckPromise.then(function (validSession) {
      if (opResetGen !== state.resetGeneration) {
        return null;
      }
      if (opEpoch !== state.authEpoch || (validSession && validSession.__waghorStale)) {
        var lateStale = handleStaleInitOutcome();
        return lateStale.resolved ? lateStale.profile : lateStale.waiter;
      }

      if (validSession) {
        return completeAuthenticatedSession(validSession);
      }

      if (state.config.requireLogin === false) {
        state.awaitingUiMode = null;
        state.lastLoginReason = '';
        state.lastUnauthProfile = null;
        removeBadge();
        removeLoginModal();
        removeUnauthOverlay();
        unlockBodyScrollIfClear();
        if (!state.initReadyFired && typeof state.config.onReady === 'function') {
          state.initReadyFired = true;
          try {
            state.config.onReady(null);
          } catch (_) {
            // Ignore callback error
          }
        }
        return null;
      }

      renderLoginModal(reason);
      return queueAuthWaiter();
    });
  }

  function runInitFlow(opEpoch, opResetGen) {
    var doc = getDoc();
    if (doc && doc.body) {
      return executeInitFlow(opEpoch, opResetGen);
    }
    return waitForBody(doc).then(function () {
      return executeInitFlow(opEpoch, opResetGen);
    });
  }

  function applySafeConfigUpdates(opts) {
    if (!opts || typeof opts !== 'object') return;
    if (opts.authUrl) {
      state.config.authUrl = String(opts.authUrl).trim();
    }
    if (opts.appKey !== undefined) {
      state.config.appKey = opts.appKey ? String(opts.appKey).trim() : null;
    }
    if (opts.hubUrl) {
      state.config.hubUrl = String(opts.hubUrl).trim();
    }
    if (opts.badgeContainer !== undefined) {
      state.config.badgeContainer = opts.badgeContainer;
    }
    if (typeof opts.onReady === 'function') {
      state.config.onReady = opts.onReady;
    }
    if (typeof opts.onAuthenticated === 'function') {
      state.config.onAuthenticated = opts.onAuthenticated;
    }
    if (typeof opts.onLogout === 'function') {
      state.config.onLogout = opts.onLogout;
    }
    if (typeof opts.fetchFn === 'function') {
      state.config.fetchFn = opts.fetchFn;
    }
    if (opts.optimisticSession !== undefined) {
      state.config.optimisticSession = opts.optimisticSession === true;
    }
    if (typeof opts.revalidateIntervalMs === 'number' && opts.revalidateIntervalMs >= 0) {
      state.config.revalidateIntervalMs = opts.revalidateIntervalMs;
    }
    if (opts.confirmLogout !== undefined) {
      state.config.confirmLogout = opts.confirmLogout !== false;
    }
    if (opts.showChangePin !== undefined) {
      state.config.showChangePin = opts.showChangePin === true;
    }
  }

  function resolveChangePinUrl() {
    var base = state.config && state.config.authUrl ? String(state.config.authUrl).trim().replace(/\/+$/, '') : '';
    if (!base) return '';
    if (/\/api\/sso$/i.test(base)) return base + '/change-pin';
    return base;
  }

  function removeChangePinModal() {
    var doc = getDoc();
    if (state.changePinFocusTrapRelease) {
      try { state.changePinFocusTrapRelease(); } catch (_) {}
      state.changePinFocusTrapRelease = null;
    }
    if (doc) {
      removeElementNode(doc.getElementById('waghor-auth-changepin-backdrop'));
    }
  }

  function removeAuthToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    var doc = getDoc();
    if (doc) {
      removeElementNode(doc.getElementById('waghor-auth-toast'));
    }
  }

  function showAuthToast(message, type) {
    var doc = getDoc();
    if (!doc || !doc.body || !message) return;
    removeAuthToast();
    var toast = doc.createElement('div');
    toast.id = 'waghor-auth-toast';
    toast.className = 'waghor-auth-toast ' + (type === 'error' ? 'waghor-auth-toast--error' : 'waghor-auth-toast--success');
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.textContent = String(message);
    doc.body.appendChild(toast);
    setTimeout(function () {
      setClassFlag(toast, 'is-visible', true);
    }, 16);
    state.toastTimer = setTimeout(function () {
      setClassFlag(toast, 'is-visible', false);
      setTimeout(function () { removeElementNode(toast); }, 260);
      state.toastTimer = null;
    }, 3400);
  }

  function postChangePinRequest(currentPin, newPin) {
    var url = resolveChangePinUrl();
    var token = WaghorAuth.getToken();
    var fetchImpl = resolveFetch(state.config.fetchFn);
    if (!url || !fetchImpl) {
      return Promise.resolve({ ok: false, code: 'NETWORK_ERROR', error: THAI_MESSAGES.NETWORK_ERROR });
    }
    if (!token) {
      return Promise.resolve({ ok: false, code: 'AUTH_MISSING', error: THAI_MESSAGES.AUTH_MISSING });
    }
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timeoutId = null;
    var fetchOpts = {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        'Authorization': 'Bearer ' + token
      },
      body: JSON.stringify({
        action: 'changePin',
        current_pin: currentPin,
        new_pin: newPin,
        token: token
      })
    };
    if (controller) {
      fetchOpts.signal = controller.signal;
    }
    var reqPromise = Promise.resolve().then(function () {
      return fetchImpl(url, fetchOpts);
    }).then(function (res) {
      return res.text().then(function (raw) {
        var data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = null; }
        if (data && typeof data === 'object') {
          if (res.ok && data.ok !== false) return data;
          return {
            ok: false,
            code: data.code || ('HTTP_' + res.status),
            error: mapErrorMessage(data.code, data.error)
          };
        }
        return {
          ok: false,
          code: 'HTTP_' + res.status,
          error: THAI_MESSAGES.NETWORK_ERROR
        };
      });
    }).catch(function () {
      return { ok: false, code: 'NETWORK_ERROR', error: THAI_MESSAGES.NETWORK_ERROR };
    });

    var timeoutPromise = new Promise(function (resolveTimeout) {
      timeoutId = setTimeout(function () {
        if (controller) {
          try { controller.abort(); } catch (_) {}
        }
        resolveTimeout({ ok: false, code: 'NETWORK_ERROR', error: 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง' });
      }, 15000);
    });

    return Promise.race([reqPromise, timeoutPromise]).then(function (result) {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      return result;
    });
  }

  function handleSessionExpiredOrRevoked(reason) {
    var reasonText = (typeof reason === 'string' && reason.trim() !== '')
      ? reason.trim()
      : THAI_MESSAGES.SESSION_REVOKED;
    var hadSession = Boolean(state.activeSession || safeStorage.read());
    if (!hadSession && state.awaitingUiMode === 'login') {
      return;
    }
    state.authEpoch += 1;
    state.inFlightLogoutPromise = null;
    safeStorage.clear();
    removeLogoutConfirmDialog();
    removeChangePinModal();
    removeBadge();
    removeUnauthOverlay();

    if (typeof state.config.onLogout === 'function') {
      try {
        state.config.onLogout();
      } catch (_) {
        // Ignore consumer errors
      }
    }

    if (state.config.requireLogin !== false) {
      state.skipNextAutoBiometric = true;
      renderLoginModal(reasonText, { skipAutoPrompt: true });
    } else {
      state.awaitingUiMode = null;
      state.lastLoginReason = '';
      state.lastUnauthProfile = null;
      removeLoginModal();
      unlockBodyScrollIfClear();
      showAuthToast(reasonText, 'error');
    }
  }

  function extractFetchUrl(input) {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    return '';
  }

  function isWaghorGatewayApiUrl(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return false;
    try {
      var g = getGlobal();
      var baseOrigin = (g.location && g.location.origin) ? g.location.origin : 'https://waghor-api-gateway.waghoraquarium.workers.dev';
      var parsed = new URL(urlStr, baseOrigin);
      var authOrigin = '';
      if (state.config && state.config.authUrl) {
        try {
          authOrigin = new URL(state.config.authUrl, baseOrigin).origin;
        } catch (_) {}
      }
      var isGatewayHost = parsed.hostname === 'waghor-api-gateway.waghoraquarium.workers.dev' || (authOrigin && parsed.origin === authOrigin);
      if (!isGatewayHost) return false;
      return /^\/api(\/|$)/i.test(parsed.pathname || '');
    } catch (_) {
      return false;
    }
  }

  function shouldSkip401AutoLogout(urlStr, init) {
    if (init && init.__waghorAuthInternal) return true;
    if (/\/api\/sso\/?(\?.*)?$/i.test(urlStr)) {
      try {
        var rawBody = init && typeof init.body === 'string' ? init.body : '';
        if (rawBody) {
          var parsedBody = JSON.parse(rawBody);
          var act = parsedBody && parsedBody.action ? String(parsedBody.action).trim() : '';
          if (act === 'login' || act === 'passkeyLogin' || act === 'logout' || act === 'ping') {
            return true;
          }
        }
      } catch (_) {
        // Proceed with 401 check
      }
    }
    return false;
  }

  function installGlobal401Interceptor() {
    var g = getGlobal();
    var target = (g.window && typeof g.window.fetch === 'function') ? g.window : g;
    if (!target || typeof target.fetch !== 'function') return;
    if (target.fetch.__waghor401Wrapped) return;

    var nativeFetch = target.fetch;
    var wrappedFetch = function (input, init) {
      var reqUrl = extractFetchUrl(input);
      var promise = nativeFetch.apply(this, arguments);
      if (!promise || typeof promise.then !== 'function') return promise;
      if (!isWaghorGatewayApiUrl(reqUrl) || shouldSkip401AutoLogout(reqUrl, init)) {
        return promise;
      }
      return promise.then(function (res) {
        if (res && res.status === 401) {
          if (state.activeSession || safeStorage.read()) {
            handleSessionExpiredOrRevoked(THAI_MESSAGES.SESSION_REVOKED);
          }
        }
        return res;
      });
    };
    wrappedFetch.__waghor401Wrapped = true;
    wrappedFetch.__waghorOriginalFetch = nativeFetch;
    try {
      target.fetch = wrappedFetch;
    } catch (_) {
      // Ignore read-only fetch environments
    }
  }

  var WaghorAuth = {
    STORAGE_KEY: STORAGE_KEY,

    init: function (options) {
      var opts = options && typeof options === 'object' ? options : {};
      var doc = getDoc();
      var activeLoginModal = findNode(doc, 'waghor-auth-login-overlay', 'data-waghor-auth-modal');

      if (state.inFlightInitPromise) {
        if (doc && doc.body && state.awaitingUiMode) {
          var hasLogin = Boolean(activeLoginModal);
          var hasUnauth = Boolean(findNode(doc, 'waghor-auth-unauth-overlay', 'data-waghor-auth-unauth'));
          if (!hasLogin && !hasUnauth) {
            if (state.awaitingUiMode === 'unauthorized' && state.lastUnauthProfile) {
              renderUnauthorizedScreen(state.lastUnauthProfile);
            } else {
              renderLoginModal(state.lastLoginReason || '');
            }
          } else {
            lockBodyScroll();
          }
        }
        return state.inFlightInitPromise;
      }

      if (
        state.awaitingUiMode === 'login' &&
        activeLoginModal &&
        opts.requireLogin !== false &&
        state.config.requireLogin !== false
      ) {
        applySafeConfigUpdates(opts);
        lockBodyScroll();
        return queueAuthWaiter();
      }

      state.config = {
        authUrl: opts.authUrl ? String(opts.authUrl).trim() : '',
        appKey: opts.appKey ? String(opts.appKey).trim() : null,
        requireLogin: opts.requireLogin !== false,
        hubUrl: opts.hubUrl ? String(opts.hubUrl).trim() : DEFAULT_HUB_URL,
        badgeContainer: opts.badgeContainer !== undefined ? opts.badgeContainer : null,
        onReady: typeof opts.onReady === 'function' ? opts.onReady : null,
        onAuthenticated: typeof opts.onAuthenticated === 'function' ? opts.onAuthenticated : null,
        onLogout: typeof opts.onLogout === 'function' ? opts.onLogout : null,
        fetchFn: typeof opts.fetchFn === 'function' ? opts.fetchFn : null,
        optimisticSession: opts.optimisticSession === true,
        revalidateIntervalMs: (typeof opts.revalidateIntervalMs === 'number' && opts.revalidateIntervalMs >= 0)
          ? opts.revalidateIntervalMs
          : 0,
        confirmLogout: opts.confirmLogout !== false,
        showChangePin: opts.showChangePin === true
      };
      installGlobal401Interceptor();
      state.initReadyFired = false;
      state.awaitingUiMode = null;
      state.lastLoginReason = '';
      state.lastUnauthProfile = null;
      state.authEpoch += 1;
      var opEpoch = state.authEpoch;
      var opResetGen = state.resetGeneration;

      var promise = runInitFlow(opEpoch, opResetGen).then(
        function (result) {
          if (state.inFlightInitPromise === promise) {
            state.inFlightInitPromise = null;
          }
          return result;
        },
        function (err) {
          if (state.inFlightInitPromise === promise) {
            state.inFlightInitPromise = null;
          }
          throw err;
        }
      );

      state.inFlightInitPromise = promise;
      return promise;
    },

    getToken: function () {
      var session = safeStorage.read();
      if (!session || isSessionExpired(session)) {
        if (session) safeStorage.clear();
        state.activeSession = null;
        return null;
      }
      state.activeSession = session;
      return session.token;
    },

    getUser: function () {
      var session = safeStorage.read();
      if (!session || isSessionExpired(session)) {
        if (session) safeStorage.clear();
        state.activeSession = null;
        return null;
      }
      state.activeSession = session;
      return cloneProfile(session.profile);
    },

    forceRelogin: function (reason) {
      state.authEpoch += 1;
      state.inFlightLogoutPromise = null;
      safeStorage.clear();
      removeBadge();
      removeUnauthOverlay();
      var reasonText = (reason !== undefined && reason !== null && String(reason).trim() !== '')
        ? String(reason).trim()
        : '';
      renderLoginModal(reasonText);
      return queueAuthWaiter();
    },

    handleUnauthorized: function (reason) {
      handleSessionExpiredOrRevoked(reason || THAI_MESSAGES.SESSION_REVOKED);
    },

    apiFetch: function (url, options) {
      var fetchImpl = resolveFetch(state.config.fetchFn);
      if (!fetchImpl) {
        return Promise.reject(new Error('fetch API is unavailable'));
      }
      var opts = options && typeof options === 'object' ? Object.assign({}, options) : {};
      var token = WaghorAuth.getToken();
      if (token) {
        var headers = Object.assign({}, opts.headers || {});
        if (!headers.Authorization && !headers.authorization) {
          headers.Authorization = 'Bearer ' + token;
        }
        opts.headers = headers;
      }
      return Promise.resolve(fetchImpl(url, opts)).then(function (res) {
        if (res && res.status === 401 && (state.activeSession || safeStorage.read())) {
          handleSessionExpiredOrRevoked(THAI_MESSAGES.SESSION_REVOKED);
        }
        return res;
      });
    },

    logout: function (options) {
      var logoutOpts = (options && typeof options === 'object') ? options : {};
      if (logoutOpts.confirm === true && !logoutOpts.skipConfirm) {
        var doc = getDoc();
        if (doc && doc.body) {
          return new Promise(function (resolve) {
            removeLogoutConfirmDialog();
            var backdrop = doc.createElement('div');
            backdrop.id = 'waghor-auth-confirm-backdrop';
            backdrop.className = 'waghor-auth-confirm-backdrop';
            backdrop.setAttribute('data-waghor-auth-confirm', 'true');
            backdrop.setAttribute('role', 'dialog');
            backdrop.setAttribute('aria-modal', 'true');
            backdrop.setAttribute('aria-labelledby', 'waghor-auth-confirm-title');

            var card = doc.createElement('div');
            card.className = 'waghor-auth-confirm-card';

            var h = doc.createElement('h3');
            h.id = 'waghor-auth-confirm-title';
            h.className = 'waghor-auth-confirm-title';
            h.textContent = 'ยืนยันออกจากระบบ';

            var p = doc.createElement('p');
            p.className = 'waghor-auth-confirm-desc';
            var activeProfile = (state && state.activeSession && state.activeSession.profile) ? state.activeSession.profile : null;
            var activeUser = (activeProfile && (activeProfile.fullName || activeProfile.staffId)) ? (' (' + (activeProfile.fullName || activeProfile.staffId) + ')') : '';
            p.textContent = 'ต้องการออกจากระบบกลางพิพิธภัณฑ์สัตว์น้ำหว้ากอ' + activeUser + ' ใช่หรือไม่?';

            var actions = doc.createElement('div');
            actions.className = 'waghor-auth-confirm-actions';

            var cancelBtn = doc.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'waghor-auth-btn waghor-auth-btn--secondary';
            cancelBtn.textContent = 'ยกเลิก';

            var okBtn = doc.createElement('button');
            okBtn.type = 'button';
            okBtn.className = 'waghor-auth-btn waghor-auth-btn--danger';
            okBtn.textContent = 'ออกจากระบบ';

            function closeDialog() {
              removeLogoutConfirmDialog();
              resolve(false);
            }

            cancelBtn.addEventListener('click', closeDialog);
            backdrop.addEventListener('click', function (e) {
              if (e && e.target === backdrop) closeDialog();
            });
            okBtn.addEventListener('click', function () {
              removeLogoutConfirmDialog();
              WaghorAuth.logout({
                skipConfirm: true,
                clearPasskey: logoutOpts.clearPasskey === true
              }).then(function () { resolve(true); });
            });

            actions.appendChild(cancelBtn);
            actions.appendChild(okBtn);
            card.appendChild(h);
            card.appendChild(p);
            card.appendChild(actions);
            backdrop.appendChild(card);
            doc.body.appendChild(backdrop);
            state.confirmFocusTrapRelease = WaghorUI.trapFocus(backdrop, closeDialog);
            if (typeof cancelBtn.focus === 'function') {
              try { cancelBtn.focus(); } catch (_) {}
            }
          });
        }
      }
      removeLogoutConfirmDialog();
      removeChangePinModal();
      if (state.inFlightLogoutPromise) {
        return state.inFlightLogoutPromise;
      }

      state.authEpoch += 1;
      var token = WaghorAuth.getToken();
      safeStorage.clear();
      if (logoutOpts.keepPasskey !== true) {
        clearStoredPasskey();
      }
      removeBadge();
      removeUnauthOverlay();

      if (state.config.requireLogin !== false) {
        state.skipNextAutoBiometric = true;
        renderLoginModal('', { skipAutoPrompt: true });
      } else {
        state.awaitingUiMode = null;
        state.lastLoginReason = '';
        state.lastUnauthProfile = null;
        removeLoginModal();
        unlockBodyScrollIfClear();
      }

      if (typeof state.config.onLogout === 'function') {
        try {
          state.config.onLogout();
        } catch (_) {
          // Ignore consumer errors
        }
      }

      var networkPromise = Promise.resolve();
      if (token && state.config.authUrl && resolveFetch(state.config.fetchFn)) {
        networkPromise = authPost({
          action: 'logout',
          sessionToken: token,
          userAgent: getUserAgent()
        }).catch(function () {
          // Best-effort network logout; client session already cleared
        });
      }

      var logoutPromise = networkPromise.then(
        function () {
          if (state.inFlightLogoutPromise === logoutPromise) {
            state.inFlightLogoutPromise = null;
          }
        },
        function () {
          if (state.inFlightLogoutPromise === logoutPromise) {
            state.inFlightLogoutPromise = null;
          }
        }
      );

      state.inFlightLogoutPromise = logoutPromise;
      return logoutPromise;
    },

    isBiometricSupported: function () {
      return isBiometricSupported();
    },

    registerBiometric: function () {
      if (!isBiometricSupported()) {
        return Promise.reject(new Error('อุปกรณ์นี้ไม่รองรับการสแกนหน้า / สแกนนิ้ว'));
      }
      var token = WaghorAuth.getToken();
      var user = WaghorAuth.getUser();
      if (!token || !user || !user.staffId) {
        return Promise.reject(new Error('กรุณาเข้าสู่ระบบก่อนลงทะเบียนสแกนหน้า / สแกนนิ้ว'));
      }
      var g = getGlobal();
      var nav = getNav();
      var rpId = (g.location && g.location.hostname) ? g.location.hostname : undefined;
      var userBytes = (typeof TextEncoder !== 'undefined')
        ? new TextEncoder().encode(String(user.staffId))
        : bioRandomBytes(16);

      return nav.credentials.create({
        publicKey: {
          challenge: bioRandomBytes(32),
          rp: { name: 'Waghor Aquarium SSO', id: rpId },
          user: {
            id: userBytes,
            name: String(user.staffId) + '@waghor.local',
            displayName: String(user.fullName || user.staffId)
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 }
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'preferred'
          },
          timeout: 60000,
          attestation: 'none'
        }
      }).then(function (cred) {
        var credId = bioBufToBase64Url(cred.rawId);
        var passkeySecret = bioRandomHex(32);
        return authPost({
          action: 'registerPasskey',
          sessionToken: token,
          credentialId: credId,
          passkeySecret: passkeySecret,
          deviceLabel: getUserAgent().slice(0, 80),
          userAgent: getUserAgent()
        }).then(function (res) {
          if (!res || res.ok !== true) {
            throw new Error(mapErrorMessage(res && res.code, res && res.error));
          }
          var savedSecret = (res && res.passkeySecret) ? String(res.passkeySecret).trim() : passkeySecret;
          writeStoredPasskey({
            credentialId: credId,
            passkeySecret: savedSecret,
            staffId: user.staffId,
            fullName: user.fullName || user.staffId
          });
          return res;
        });
      });
    },

    loginWithBiometric: function (opts) {
      if (!isBiometricSupported()) {
        return Promise.reject(new Error('อุปกรณ์นี้ไม่รองรับการสแกนหน้า / สแกนนิ้ว'));
      }
      var saved = readStoredPasskey();
      if (!saved || !saved.credentialId) {
        return Promise.reject(new Error('ยังไม่ได้ลงทะเบียนสแกนหน้า / สแกนนิ้วบนเครื่องนี้'));
      }
      var nav = getNav();
      var getReq = {
        publicKey: {
          challenge: bioRandomBytes(32),
          allowCredentials: [
            {
              type: 'public-key',
              id: bioBase64UrlToBuf(saved.credentialId),
              transports: ['internal']
            }
          ],
          userVerification: 'required',
          timeout: 60000
        }
      };
      if (opts && opts.signal) {
        getReq.signal = opts.signal;
      }
      return nav.credentials.get(getReq).then(function (assertion) {
        var credId = bioBufToBase64Url(assertion.rawId) || saved.credentialId;
        return authPost({
          action: 'passkeyLogin',
          credentialId: credId,
          passkeySecret: saved.passkeySecret || '',
          userAgent: getUserAgent()
        }).then(function (res) {
          if (!res || res.ok !== true) {
            if (res && res.code === 'AUTH_INVALID') {
              clearStoredPasskey();
            }
            throw new Error(mapErrorMessage(res && res.code, res && res.error));
          }
          var session = normalizeSessionObject({
            token: res.token,
            profile: res.profile,
            expiresAt: res.expiresAt,
            savedAt: new Date().toISOString()
          });
          if (!session || isSessionExpired(session)) {
            throw new Error('ข้อมูลเซสชันจากเซิร์ฟเวอร์ไม่ถูกต้อง');
          }
          var savedSession = safeStorage.write(session);
          if (!savedSession || isSessionExpired(savedSession)) {
            safeStorage.clear();
            state.activeSession = null;
            throw new Error('ข้อมูลเซสชันจากเซิร์ฟเวอร์ไม่ถูกต้อง');
          }
          return savedSession;
        });
      });
    },

    revokePasskey: function (credentialIdOpt) {
      var saved = readStoredPasskey();
      var credId = (credentialIdOpt !== undefined && credentialIdOpt !== null && String(credentialIdOpt).trim() !== '')
        ? String(credentialIdOpt).trim()
        : (saved && saved.credentialId ? saved.credentialId : '');
      var token = WaghorAuth.getToken();
      if (!saved || !credId || credId === saved.credentialId) {
        clearStoredPasskey();
      }
      if (!token || !credId || !state.config.authUrl || !resolveFetch(state.config.fetchFn)) {
        return Promise.resolve({ ok: true, revoked: false });
      }
      return authPost({
        action: 'revokePasskey',
        sessionToken: token,
        credentialId: credId,
        userAgent: getUserAgent()
      }).then(function (res) {
        if (saved && credId === saved.credentialId) {
          clearStoredPasskey();
        }
        return res;
      });
    },

    changePin: function (currentPin, newPin) {
      return postChangePinRequest(String(currentPin || '').trim(), String(newPin || '').trim());
    },

    openChangePinModal: function () {
      var doc = getDoc();
      if (!doc || !doc.body) return Promise.resolve(false);
      removeChangePinModal();

      return new Promise(function (resolve) {
        var isBusy = false;

        var backdrop = doc.createElement('div');
        backdrop.id = 'waghor-auth-changepin-backdrop';
        backdrop.className = 'waghor-auth-confirm-backdrop';
        backdrop.setAttribute('data-waghor-auth-changepin', 'true');
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-labelledby', 'waghor-auth-changepin-title');

        var card = doc.createElement('div');
        card.className = 'waghor-auth-confirm-card waghor-auth-pin-modal';

        var title = doc.createElement('h3');
        title.id = 'waghor-auth-changepin-title';
        title.className = 'waghor-auth-confirm-title';
        title.textContent = 'เปลี่ยนรหัส PIN';

        var desc = doc.createElement('p');
        desc.className = 'waghor-auth-confirm-desc';
        desc.textContent = 'PIN นี้ใช้เข้าสู่ระบบร่วมกันทุกแอปในเครือ WaghorHub เมื่อเปลี่ยนแล้วอุปกรณ์อื่นที่ล็อกอินอยู่จะถูกออกจากระบบทันที';

        var form = doc.createElement('form');
        form.setAttribute('novalidate', 'novalidate');

        function buildPinField(id, labelText, autoComplete) {
          var wrap = doc.createElement('div');
          wrap.className = 'waghor-auth-pin-field';
          var lbl = doc.createElement('label');
          lbl.className = 'waghor-auth-pin-label';
          lbl.setAttribute('for', id);
          lbl.textContent = labelText;
          var inp = doc.createElement('input');
          inp.id = id;
          inp.type = 'password';
          inp.className = 'waghor-auth-pin-input';
          inp.setAttribute('inputmode', 'numeric');
          inp.setAttribute('pattern', '[0-9]*');
          inp.setAttribute('maxlength', '8');
          inp.setAttribute('autocomplete', autoComplete);
          inp.setAttribute('placeholder', 'ตัวเลข 4–8 หลัก');
          wrap.appendChild(lbl);
          wrap.appendChild(inp);
          form.appendChild(wrap);
          return inp;
        }

        var currentInp = buildPinField('waghor-pin-current', 'PIN เดิม', 'current-password');
        var newInp = buildPinField('waghor-pin-new', 'PIN ใหม่', 'new-password');
        var confirmInp = buildPinField('waghor-pin-confirm', 'ยืนยัน PIN ใหม่', 'new-password');

        var errorBox = doc.createElement('div');
        errorBox.className = 'waghor-auth-pin-error';
        errorBox.setAttribute('role', 'alert');
        errorBox.style.display = 'none';
        form.appendChild(errorBox);

        var actions = doc.createElement('div');
        actions.className = 'waghor-auth-confirm-actions';

        var cancelBtn = doc.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'waghor-auth-btn waghor-auth-btn--secondary';
        cancelBtn.textContent = 'ยกเลิก';

        var submitBtn = doc.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'waghor-auth-btn waghor-auth-btn--primary';
        submitBtn.textContent = 'บันทึก PIN ใหม่';

        actions.appendChild(cancelBtn);
        actions.appendChild(submitBtn);
        form.appendChild(actions);

        function clearInputs() {
          currentInp.value = '';
          newInp.value = '';
          confirmInp.value = '';
        }

        function showModalError(msg) {
          errorBox.textContent = msg || THAI_MESSAGES.NETWORK_ERROR;
          errorBox.style.display = 'block';
        }

        function hideModalError() {
          errorBox.textContent = '';
          errorBox.style.display = 'none';
        }

        function closeDialog(result) {
          if (isBusy) return;
          clearInputs();
          removeChangePinModal();
          resolve(Boolean(result));
        }

        cancelBtn.addEventListener('click', function () { closeDialog(false); });
        backdrop.addEventListener('click', function (e) {
          if (e && e.target === backdrop) closeDialog(false);
        });

        form.addEventListener('submit', function (e) {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          if (isBusy) return;
          hideModalError();

          var cur = String(currentInp.value || '').trim();
          var nxt = String(newInp.value || '').trim();
          var cfm = String(confirmInp.value || '').trim();

          if (!cur || !nxt || !cfm) {
            showModalError('กรุณากรอกข้อมูลให้ครบทั้ง 3 ช่อง');
            return;
          }
          if (!/^\d{4,8}$/.test(nxt)) {
            showModalError(THAI_MESSAGES.INVALID_PIN_FORMAT);
            return;
          }
          if (nxt !== cfm) {
            showModalError(THAI_MESSAGES.PIN_MISMATCH);
            return;
          }
          if (nxt === cur) {
            showModalError(THAI_MESSAGES.PIN_SAME_AS_OLD);
            return;
          }

          isBusy = true;
          submitBtn.disabled = true;
          cancelBtn.disabled = true;
          submitBtn.textContent = 'กำลังบันทึก...';

          Promise.resolve().then(function () {
            return postChangePinRequest(cur, nxt);
          }).catch(function () {
            return { ok: false, code: 'NETWORK_ERROR', error: THAI_MESSAGES.NETWORK_ERROR };
          }).then(function (res) {
            isBusy = false;
            submitBtn.disabled = false;
            cancelBtn.disabled = false;
            submitBtn.textContent = 'บันทึก PIN ใหม่';

            if (res && res.ok) {
              clearInputs();
              removeChangePinModal();
              showAuthToast(res.message || 'เปลี่ยนรหัส PIN เรียบร้อยแล้ว', 'success');
              resolve(true);
              return;
            }
            currentInp.value = '';
            showModalError(mapErrorMessage(res && res.code, res && res.error));
          });
        });

        card.appendChild(title);
        card.appendChild(desc);
        card.appendChild(form);
        backdrop.appendChild(card);
        doc.body.appendChild(backdrop);

        state.changePinFocusTrapRelease = WaghorUI.trapFocus(backdrop, function () {
          closeDialog(false);
        });
        if (typeof currentInp.focus === 'function') {
          try { currentInp.focus(); } catch (_) {}
        }
      });
    },

        _resetForTesting: function () {
      state.authEpoch += 1;
      state.resetGeneration += 1;
      state.inFlightLogoutPromise = null;
      state.awaitingUiMode = null;
      state.lastLoginReason = '';
      state.lastUnauthProfile = null;
      state.skipNextAutoBiometric = false;
      removeLogoutConfirmDialog();
      removeChangePinModal();
      removeAuthToast();
      removeLoginModal();
      removeUnauthOverlay();
      removeBadge();
      detachEscapeBlocker();
      var doc = getDoc();
      if (doc && doc.body) {
        setClassFlag(doc.body, 'waghor-auth-locked', false);
      }
      state.config = createDefaultConfig();
      state.activeSession = null;
      state.memorySession = null;
      state.storageFallbackActive = false;
      state.inFlightInitPromise = null;
      state.pendingAuthWaiters = [];
      state.isSubmitting = false;
      state.initReadyFired = false;
      state.badgeEl = null;
    }
  };

  WaghorAuth.hasAppPermission = hasAppPermission;
  WaghorAuth.UI = WaghorUI;

  installGlobal401Interceptor();

  var g = getGlobal();
  if (g.window && typeof g.window === 'object') {
    g.window.WaghorAuth = WaghorAuth;
    g.window.WaghorUI = WaghorUI;
  } else if (typeof window !== 'undefined' && typeof window === 'object') {
    window.WaghorAuth = WaghorAuth;
    window.WaghorUI = WaghorUI;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = WaghorAuth;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);