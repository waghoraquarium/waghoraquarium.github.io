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
    AUTH_INVALID: 'เซสชันไม่ถูกต้องหรือถูกยกเลิกแล้ว กรุณาเข้าสู่ระบบใหม่',
    AUTH_EXPIRED: 'เซสชันหมดอายุแล้ว กรุณาเข้าสู่ระบบใหม่',
    ACCOUNT_INACTIVE: 'บัญชีผู้ใช้งานนี้ถูกระงับการใช้งาน',
    INVALID_CREDENTIALS: 'รหัสพนักงานหรือรหัส PIN ไม่ถูกต้อง',
    BAD_REQUEST: 'กรุณากรอกรหัสพนักงานและรหัส PIN ให้ครบถ้วน',
    NETWORK_ERROR: 'ไม่สามารถเชื่อมต่อระบบยืนยันตัวตนได้ กรุณาลองใหม่อีกครั้ง',
    UNAUTHORIZED_TITLE: 'ไม่มีสิทธิ์เข้าถึงแอปนี้'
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
    keydownHandler: null,
    keydownDoc: null,
    liquidCleanup: null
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
      optimisticSession: true,
      revalidateIntervalMs: 5 * 60 * 1000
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
      var keys = Object.keys(profile.permissions);
      for (var i = 0; i < keys.length; i++) {
        permsCopy[keys[i]] = Boolean(profile.permissions[keys[i]]);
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
    return Boolean(profile && profile.permissions && profile.permissions[appKey] === true);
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
          body: JSON.stringify(payload)
        })
      ).then(function (res) {
        if (!res || !res.ok) {
          var status = res && typeof res.status !== 'undefined' ? res.status : 'unknown';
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

  function removeLoginModal() {
    if (typeof state.liquidCleanup === 'function') {
      try {
        state.liquidCleanup();
      } catch (_) {
        // Ignore animation cleanup errors
      }
      state.liquidCleanup = null;
    }
    var doc = getDoc();
    if (!doc) return;
    removeElementNode(findNode(doc, 'waghor-auth-login-overlay', 'data-waghor-auth-modal'));
    unlockBodyScrollIfClear();
  }

  function removeUnauthOverlay() {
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
      WaghorAuth.logout();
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

  function createWaghorAquariumSceneSvg(doc) {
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
      'class': 'waghor-auth-scene-svg',
      viewBox: '0 0 280 220',
      fill: 'none',
      'aria-hidden': 'true'
    });

    var defs = el('defs', null, svg);

    var orbGrad = el('linearGradient', { id: 'waghorOrbGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#dbeafe' }, orbGrad);
    el('stop', { offset: '55%', 'stop-color': '#bae6fd' }, orbGrad);
    el('stop', { offset: '100%', 'stop-color': '#e0f2fe' }, orbGrad);

    var waterGrad = el('linearGradient', { id: 'waghorWaterGrad', x1: '0%', y1: '0%', x2: '0%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#0284c7' }, waterGrad);
    el('stop', { offset: '100%', 'stop-color': '#0b1f3a' }, waterGrad);

    var mantaGrad = el('linearGradient', { id: 'waghorMantaGrad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#1d4ed8' }, mantaGrad);
    el('stop', { offset: '100%', 'stop-color': '#0b1f3a' }, mantaGrad);

    var coralGrad = el('linearGradient', { id: 'waghorCoralGrad', x1: '0%', y1: '0%', x2: '0%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#38bdf8' }, coralGrad);
    el('stop', { offset: '100%', 'stop-color': '#1d4ed8' }, coralGrad);

    var clip = el('clipPath', { id: 'waghorDomeClip' }, defs);
    el('circle', { cx: '140', cy: '112', r: '88' }, clip);

    // Outer soft halo rings
    el('circle', { cx: '140', cy: '112', r: '96', fill: 'url(#waghorOrbGrad)', opacity: '0.55' }, svg);
    el('circle', { cx: '140', cy: '112', r: '88', fill: 'url(#waghorWaterGrad)' }, svg);

    // Clipped underwater aquarium dome
    var dome = el('g', { 'clip-path': 'url(#waghorDomeClip)' }, svg);

    // Light sunbeams from top
    el('polygon', { points: '96,20 132,20 112,188 64,188', fill: '#7dd3fc', opacity: '0.14' }, dome);
    el('polygon', { points: '150,20 184,20 202,188 158,188', fill: '#bae6fd', opacity: '0.12' }, dome);

    // Subtle curved background reef hills
    el('path', { d: 'M46 172 Q96 144 150 166 T240 162 L240 210 L46 210 Z', fill: '#071527', opacity: '0.68' }, dome);
    el('path', { d: 'M44 186 Q118 164 178 182 T240 176 L240 212 L44 212 Z', fill: '#061224', opacity: '0.92' }, dome);

    // Left & right stylized coral silhouettes
    el('path', {
      d: 'M78 186 C78 166 66 156 68 140 C69 132 76 132 77 140 C78 148 83 154 85 162 C87 150 94 140 99 144 C103 148 96 162 93 172 C98 166 105 164 107 169 C108 174 99 180 94 186 Z',
      fill: 'url(#waghorCoralGrad)',
      opacity: '0.9'
    }, dome);
    el('path', {
      d: 'M198 186 C196 168 188 158 192 146 C195 140 201 144 201 153 C201 158 204 162 206 166 C209 154 217 146 221 151 C224 156 216 168 213 186 Z',
      fill: '#0ea5e9',
      opacity: '0.78'
    }, dome);

    // Graceful swimming manta ray (floating group)
    var manta = el('g', { 'class': 'waghor-float-1' }, dome);
    el('path', {
      d: 'M102 104 C122 86 150 84 176 92 C164 102 162 114 176 122 C154 128 128 124 114 114 L92 128 L106 111 C99 109 98 106 102 104 Z',
      fill: '#ffffff',
      opacity: '0.95'
    }, manta);
    el('path', {
      d: 'M108 106 C125 93 148 91 168 96 C158 104 157 112 167 118 C149 122 128 119 116 111 Z',
      fill: 'url(#waghorMantaGrad)',
      opacity: '0.28'
    }, manta);

    // Small school of fishes
    var fishGroup = el('g', { 'class': 'waghor-float-2' }, dome);
    el('path', { d: 'M176 74 C182 70 190 70 194 74 C190 78 182 78 176 74 Z M193 74 L199 70 L199 78 Z', fill: '#fde047', opacity: '0.95' }, fishGroup);
    el('path', { d: 'M162 63 C166 60 172 60 175 63 C172 66 166 66 162 63 Z M174 63 L178 60 L178 66 Z', fill: '#7dd3fc', opacity: '0.9' }, fishGroup);
    el('path', { d: 'M82 82 C87 79 93 79 97 82 C93 85 87 85 82 82 Z M83 82 L78 79 L78 85 Z', fill: '#38bdf8', opacity: '0.9' }, fishGroup);

    // Rising glass bubbles inside dome
    var bubblesIn = el('g', { 'class': 'waghor-float-3' }, dome);
    el('circle', { cx: '104', cy: '142', r: '4.5', fill: '#e0f2fe', opacity: '0.75' }, bubblesIn);
    el('circle', { cx: '115', cy: '126', r: '3', fill: '#ffffff', opacity: '0.8' }, bubblesIn);
    el('circle', { cx: '184', cy: '132', r: '5', fill: '#bae6fd', opacity: '0.68' }, bubblesIn);
    el('circle', { cx: '175', cy: '112', r: '2.8', fill: '#ffffff', opacity: '0.75' }, bubblesIn);

    // Subtle glass dome rim highlight
    el('circle', { cx: '140', cy: '112', r: '88', stroke: '#ffffff', 'stroke-width': '3', opacity: '0.85' }, svg);
    el('path', { d: 'M82 66 A76 76 0 0 1 136 36', stroke: '#ffffff', 'stroke-width': '3.5', 'stroke-linecap': 'round', opacity: '0.55' }, svg);

    // Floating external bubbles (echoing floating accents in the reference animation)
    var extBubbles1 = el('g', { 'class': 'waghor-float-2' }, svg);
    el('circle', { cx: '42', cy: '66', r: '10', fill: '#e0f2fe', stroke: '#7dd3fc', 'stroke-width': '1.5' }, extBubbles1);
    el('circle', { cx: '39', cy: '63', r: '2.5', fill: '#ffffff' }, extBubbles1);
    el('circle', { cx: '238', cy: '158', r: '8', fill: '#dbeafe', stroke: '#93c5fd', 'stroke-width': '1.5' }, extBubbles1);

    var extBubbles2 = el('g', { 'class': 'waghor-float-3' }, svg);
    el('circle', { cx: '236', cy: '58', r: '12', fill: '#eff6ff', stroke: '#38bdf8', 'stroke-width': '1.5' }, extBubbles2);
    el('circle', { cx: '232', cy: '54', r: '3', fill: '#ffffff' }, extBubbles2);
    el('circle', { cx: '52', cy: '166', r: '6.5', fill: '#bae6fd', opacity: '0.9' }, extBubbles2);

    return svg;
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
        var baseSplitY = Math.max(150, Math.min(340, (brandH / cardH) * 600 - 12));
        var pulse = morphActive ? Math.sin(morphProgress * Math.PI) : 0;
        var currentSplitY = baseSplitY + pulse * 190;
        var mAmp = reducedMotion ? 8 : (11 + pulse * 26);

        liquidParts.mainPath.setAttribute('d', buildMobilePath(currentSplitY, tSec, mAmp, 0));
        liquidParts.echoPath.setAttribute('d', buildMobilePath(currentSplitY + 14 + pulse * 22, tSec + 0.45, mAmp * 1.12, 1.3));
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
    var sceneSvg = createWaghorAquariumSceneSvg(doc);
    if (sceneSvg) sceneWrap.appendChild(sceneSvg);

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
    brandFootTitle.textContent = 'อุทยานวิทยาศาสตร์พระจอมเกล้า ณ หว้ากอ';
    brandFoot.appendChild(brandFootTitle);
    brandFoot.appendChild(doc.createTextNode('Powered by Waghor Smart System'));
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

      WaghorAuth.loginWithBiometric().then(function (session) {
        state.isSubmitting = false;
        if (loginEpoch !== state.authEpoch || loginResetGen !== state.resetGeneration) return;
        completeAuthenticatedSession(session);
      }).catch(function (err) {
        state.isSubmitting = false;
        bioLoginBtn.disabled = false;
        bioLoginBtn.textContent = bioLabel;
        if (switchToPinBtn) switchToPinBtn.disabled = false;
        if (loginEpoch !== state.authEpoch || loginResetGen !== state.resetGeneration) return;

        var errName = err && err.name ? String(err.name) : '';
        var isSilentAutoCancel = isAuto && (
          errName === 'NotAllowedError' ||
          errName === 'AbortError' ||
          errName === 'SecurityError'
        );
        if (isSilentAutoCancel) {
          if (bioSubEl) {
            bioSubEl.textContent = 'แตะปุ่มด้านล่างเพื่อสแกน Face ID / สแกนนิ้ว';
          }
          return;
        }

        showError((err && err.message) ? err.message : 'สแกนไม่ผ่าน กรุณาลองใหม่หรือใช้รหัส PIN');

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
    actions.className = 'waghor-auth-actions';
    var submitBtn = doc.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.id = 'waghor-auth-submit';
    submitBtn.className = 'waghor-auth-btn waghor-auth-btn--primary';
    submitBtn.textContent = 'เข้าสู่ระบบ';
    actions.appendChild(submitBtn);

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
      } else if (state.config.authUrl && state.config.optimisticSession !== false) {
        // Stale-While-Revalidate: unlock app immediately (0 ms) and revalidate silently in background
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
                safeStorage.clear();
                state.authEpoch += 1;
                removeBadge();
                if (typeof state.config.onLogout === 'function') {
                  try {
                    state.config.onLogout();
                  } catch (_) {
                    // Ignore consumer errors
                  }
                }
                if (state.config.requireLogin !== false) {
                  renderLoginModal(THAI_MESSAGES.AUTH_EXPIRED);
                }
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
            if (res && res.ok === false) {
              safeStorage.clear();
              state.authEpoch += 1;
              removeBadge();
              if (typeof state.config.onLogout === 'function') {
                try {
                  state.config.onLogout();
                } catch (_) {
                  // Ignore consumer errors
                }
              }
              if (state.config.requireLogin !== false) {
                renderLoginModal(mapErrorMessage(res.code, res.error));
              }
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
              reason = THAI_MESSAGES.AUTH_EXPIRED;
              return null;
            }
            return safeStorage.write(refreshedCandidate);
          }
          if (res && res.ok === false) {
            safeStorage.clear();
            reason = mapErrorMessage(res.code, res.error);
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
      state.config.optimisticSession = opts.optimisticSession !== false;
    }
    if (typeof opts.revalidateIntervalMs === 'number' && opts.revalidateIntervalMs >= 0) {
      state.config.revalidateIntervalMs = opts.revalidateIntervalMs;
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
        optimisticSession: opts.optimisticSession !== false,
        revalidateIntervalMs: (typeof opts.revalidateIntervalMs === 'number' && opts.revalidateIntervalMs >= 0)
          ? opts.revalidateIntervalMs
          : 5 * 60 * 1000
      };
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

    logout: function () {
      if (state.inFlightLogoutPromise) {
        return state.inFlightLogoutPromise;
      }

      state.authEpoch += 1;
      var token = WaghorAuth.getToken();
      safeStorage.clear();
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
        return authPost({
          action: 'registerPasskey',
          sessionToken: token,
          credentialId: credId,
          deviceLabel: getUserAgent().slice(0, 80),
          userAgent: getUserAgent()
        }).then(function (res) {
          if (!res || res.ok !== true) {
            throw new Error(mapErrorMessage(res && res.code, res && res.error));
          }
          writeStoredPasskey({
            credentialId: credId,
            staffId: user.staffId,
            fullName: user.fullName || user.staffId
          });
          return res;
        });
      });
    },

    loginWithBiometric: function () {
      if (!isBiometricSupported()) {
        return Promise.reject(new Error('อุปกรณ์นี้ไม่รองรับการสแกนหน้า / สแกนนิ้ว'));
      }
      var saved = readStoredPasskey();
      if (!saved || !saved.credentialId) {
        return Promise.reject(new Error('ยังไม่ได้ลงทะเบียนสแกนหน้า / สแกนนิ้วบนเครื่องนี้'));
      }
      var nav = getNav();
      return nav.credentials.get({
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
      }).then(function (assertion) {
        var credId = bioBufToBase64Url(assertion.rawId) || saved.credentialId;
        return authPost({
          action: 'passkeyLogin',
          credentialId: credId,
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

        _resetForTesting: function () {
      state.authEpoch += 1;
      state.resetGeneration += 1;
      state.inFlightLogoutPromise = null;
      state.awaitingUiMode = null;
      state.lastLoginReason = '';
      state.lastUnauthProfile = null;
      state.skipNextAutoBiometric = false;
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

  var g = getGlobal();
  if (g.window && typeof g.window === 'object') {
    g.window.WaghorAuth = WaghorAuth;
  } else if (typeof window !== 'undefined' && typeof window === 'object') {
    window.WaghorAuth = WaghorAuth;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = WaghorAuth;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);