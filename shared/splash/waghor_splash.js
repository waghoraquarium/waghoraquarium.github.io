(function (global) {
  'use strict';

  var DEFAULTS = {
    appName: 'Waghor Aquarium',
    imageUrl: '/WaghorHub/icons/splash-waghor.webp',
    bootText: 'กำลังเปิดระบบ...',
    minDisplayMs: 450,
    slowHintMs: 4500,
    timeoutMs: 8000,
    fadeMs: 460,
    bootFallbackAfterDomMs: 2600,
    bootHardCapMs: 5500,
    slowText: 'กำลังเชื่อมต่อฐานข้อมูล กรุณารอสักครู่...',
    offlineSplashText: 'เชื่อมต่อไม่ได้ กำลังเข้าสู่โหมดออฟไลน์...',
    offlineBannerText: 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กำลังแสดงโหมดออฟไลน์'
  };

  var BOOT_CLASS = 'wg-splash-booting';

  var state = {
    active: false,
    settled: false,
    bootActive: false,
    bootStartedAt: 0,
    startedAt: 0,
    overlayEl: null,
    imgEl: null,
    dotEl: null,
    textEl: null,
    slowTimer: null,
    timeoutTimer: null,
    hideTimer: null,
    removeTimer: null,
    bootFallbackTimer: null,
    bootHardCapTimer: null,
    bodyObserver: null,
    authObserver: null,
    opts: null
  };

  function clearBootClass() {
    if (document.documentElement) {
      document.documentElement.classList.remove(BOOT_CLASS);
    }
  }

  function clearAllTimers() {
    if (state.slowTimer) { clearTimeout(state.slowTimer); state.slowTimer = null; }
    if (state.timeoutTimer) { clearTimeout(state.timeoutTimer); state.timeoutTimer = null; }
    if (state.hideTimer) { clearTimeout(state.hideTimer); state.hideTimer = null; }
    if (state.removeTimer) { clearTimeout(state.removeTimer); state.removeTimer = null; }
  }

  function stopBootWatchers() {
    if (state.bootFallbackTimer) { clearTimeout(state.bootFallbackTimer); state.bootFallbackTimer = null; }
    if (state.bootHardCapTimer) { clearTimeout(state.bootHardCapTimer); state.bootHardCapTimer = null; }
    if (state.bodyObserver) {
      state.bodyObserver.disconnect();
      state.bodyObserver = null;
    }
    if (state.authObserver) {
      state.authObserver.disconnect();
      state.authObserver = null;
    }
  }

  function preloadSplashImage(url) {
    if (!document.head || !url) return;
    if (document.head.querySelector('link[rel="preload"][data-wg-splash-preload]')) return;
    var link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = url;
    link.setAttribute('data-wg-splash-preload', '1');
    if ('fetchPriority' in link) {
      link.fetchPriority = 'high';
    }
    document.head.appendChild(link);
  }

  function removeOfflineBanner() {
    var existing = document.getElementById('wg-splash-offline-banner');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function showOfflineBanner(message) {
    if (!document.body) return;
    removeOfflineBanner();
    var banner = document.createElement('div');
    banner.id = 'wg-splash-offline-banner';
    banner.setAttribute('role', 'status');

    var icon = document.createElement('span');
    icon.textContent = '⚠️';
    icon.setAttribute('aria-hidden', 'true');

    var msg = document.createElement('span');
    msg.textContent = message || DEFAULTS.offlineBannerText;

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'wg-offline-close';
    closeBtn.setAttribute('aria-label', 'ปิดการแจ้งเตือนโหมดออฟไลน์');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', removeOfflineBanner);

    banner.appendChild(icon);
    banner.appendChild(msg);
    banner.appendChild(closeBtn);
    document.body.appendChild(banner);
  }

  function buildOverlay(opts) {
    var existing = document.getElementById('wg-splash-overlay');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    var overlay = document.createElement('div');
    overlay.id = 'wg-splash-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');

    var img = document.createElement('img');
    img.className = 'wg-splash-img';
    img.src = opts.imageUrl;
    img.alt = 'พิพิธภัณฑ์สัตว์น้ำหว้ากอ Waghor Aquarium';
    img.decoding = 'sync';
    if ('fetchPriority' in img) {
      img.fetchPriority = 'high';
    }

    var hud = document.createElement('div');
    hud.className = 'wg-loader-hud';

    var bar = document.createElement('div');
    bar.className = 'wg-wave-bar';

    var fill = document.createElement('div');
    fill.className = 'wg-wave-fill';
    bar.appendChild(fill);

    ['wg-b1', 'wg-b2', 'wg-b3'].forEach(function (cls) {
      var b = document.createElement('span');
      b.className = 'wg-bubble ' + cls;
      bar.appendChild(b);
    });

    var pill = document.createElement('div');
    pill.className = 'wg-status-pill';

    var dot = document.createElement('span');
    dot.className = 'wg-status-dot';

    var text = document.createElement('span');
    text.className = 'wg-status-text';
    text.textContent = opts.initialText || ('กำลังซิงก์ข้อมูล ' + opts.appName + '...');

    pill.appendChild(dot);
    pill.appendChild(text);
    hud.appendChild(bar);
    hud.appendChild(pill);
    overlay.appendChild(img);
    overlay.appendChild(hud);

    state.overlayEl = overlay;
    state.imgEl = img;
    state.dotEl = dot;
    state.textEl = text;
    return overlay;
  }

  function dismissNow() {
    clearBootClass();
    stopBootWatchers();
    var el = state.overlayEl || document.getElementById('wg-splash-overlay');
    state.active = false;
    state.bootActive = false;
    if (!el) return;
    el.classList.add('is-hidden');
    var fadeMs = (state.opts && state.opts.fadeMs) || DEFAULTS.fadeMs;
    state.removeTimer = setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
      if (state.overlayEl === el) {
        state.overlayEl = null;
        state.imgEl = null;
        state.dotEl = null;
        state.textEl = null;
      }
    }, fadeMs);
  }

  function isAuthOverlayVisible() {
    if (!document.body) return false;
    if (document.body.classList.contains('waghor-auth-locked')) return true;
    var authOverlays = document.querySelectorAll('.waghor-auth-overlay');
    for (var i = 0; i < authOverlays.length; i++) {
      var node = authOverlays[i];
      if (!node.classList.contains('waghor-auth-hidden')) {
        return true;
      }
    }
    return false;
  }

  function dismissBootImmediately() {
    if (!state.bootActive) return;
    state.bootActive = false;
    clearBootClass();
    stopBootWatchers();
    var el = state.overlayEl || document.getElementById('wg-splash-overlay');
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
    state.overlayEl = null;
    state.imgEl = null;
    state.dotEl = null;
    state.textEl = null;
  }

  function watchForAuthModal() {
    if (!document.body || !state.bootActive) return;
    if (isAuthOverlayVisible()) {
      dismissBootImmediately();
      return;
    }
    if (typeof MutationObserver === 'undefined') return;
    state.authObserver = new MutationObserver(function () {
      if (!state.bootActive) {
        stopBootWatchers();
        return;
      }
      if (isAuthOverlayVisible()) {
        dismissBootImmediately();
      }
    });
    state.authObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true
    });
  }

  function mountBootOverlay() {
    if (!state.bootActive || state.active || !document.body) return;
    if (isAuthOverlayVisible()) {
      dismissBootImmediately();
      return;
    }
    var existing = document.getElementById('wg-splash-overlay');
    if (!existing) {
      var overlay = buildOverlay({
        appName: DEFAULTS.appName,
        imageUrl: DEFAULTS.imageUrl,
        initialText: DEFAULTS.bootText
      });
      document.body.insertBefore(overlay, document.body.firstChild);
    }
    clearBootClass();
    watchForAuthModal();
  }

  function autoBoot() {
    if (global.WAGHOR_SPLASH_AUTO_BOOT === false) return;
    state.bootActive = true;
    state.bootStartedAt = Date.now();

    if (document.documentElement) {
      document.documentElement.classList.add(BOOT_CLASS);
    }
    preloadSplashImage(DEFAULTS.imageUrl);

    if (document.body) {
      mountBootOverlay();
    } else if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      state.bodyObserver = new MutationObserver(function () {
        if (document.body) {
          if (state.bodyObserver) {
            state.bodyObserver.disconnect();
            state.bodyObserver = null;
          }
          mountBootOverlay();
        }
      });
      state.bodyObserver.observe(document.documentElement, { childList: true });
      document.addEventListener('DOMContentLoaded', mountBootOverlay, { once: true });
    } else {
      document.addEventListener('DOMContentLoaded', mountBootOverlay, { once: true });
    }

    var scheduleFallbackAfterDom = function () {
      if (!state.bootActive || state.active) return;
      state.bootFallbackTimer = setTimeout(function () {
        if (state.bootActive && !state.active) {
          dismissNow();
        }
      }, DEFAULTS.bootFallbackAfterDomMs);
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scheduleFallbackAfterDom, { once: true });
    } else {
      scheduleFallbackAfterDom();
    }

    state.bootHardCapTimer = setTimeout(function () {
      if (state.bootActive && !state.active) {
        dismissNow();
      }
    }, DEFAULTS.bootHardCapMs);
  }

  function start(options) {
    var opts = Object.assign({}, DEFAULTS, options || {});
    var wasBootActive = state.bootActive;
    clearAllTimers();
    stopBootWatchers();
    removeOfflineBanner();

    state.opts = opts;
    state.active = true;
    state.settled = false;
    state.bootActive = false;

    var label = opts.initialText || ('กำลังซิงก์ข้อมูล ' + opts.appName + '...');

    // Seamlessly adopt the already-visible boot overlay to prevent flicker
    if (
      wasBootActive &&
      state.overlayEl &&
      state.overlayEl.parentNode &&
      !state.overlayEl.classList.contains('is-hidden')
    ) {
      state.startedAt = state.bootStartedAt || Date.now();
      if (state.dotEl) state.dotEl.className = 'wg-status-dot';
      if (state.textEl) state.textEl.textContent = label;
      if (state.imgEl && opts.imageUrl && state.imgEl.getAttribute('src') !== opts.imageUrl) {
        state.imgEl.src = opts.imageUrl;
      }
      clearBootClass();
    } else {
      state.startedAt = Date.now();
      var mount = function () {
        if (state.settled || !document.body) return;
        var overlay = buildOverlay(opts);
        document.body.insertBefore(overlay, document.body.firstChild);
        clearBootClass();
      };

      if (document.body) {
        mount();
      } else {
        document.addEventListener('DOMContentLoaded', mount, { once: true });
      }
    }

    state.slowTimer = setTimeout(function () {
      if (!state.active || state.settled) return;
      if (state.dotEl) state.dotEl.className = 'wg-status-dot is-slow';
      if (state.textEl) state.textEl.textContent = opts.slowText;
    }, opts.slowHintMs);

    state.timeoutTimer = setTimeout(function () {
      if (!state.active || state.settled) return;
      offline(opts.offlineBannerText);
    }, opts.timeoutMs);
  }

  function setStatus(message) {
    if (state.textEl && message) {
      state.textEl.textContent = String(message);
    }
  }

  function done() {
    // Even if timeout already fired earlier, clear offline banner when live data arrives
    removeOfflineBanner();
    if (state.bootActive && !state.active) {
      dismissNow();
      return;
    }
    if (!state.active || state.settled) return;
    state.settled = true;
    clearAllTimers();

    var minMs = (state.opts && state.opts.minDisplayMs) || DEFAULTS.minDisplayMs;
    var elapsed = Date.now() - state.startedAt;
    var remaining = Math.max(0, minMs - elapsed);

    if (remaining > 0) {
      state.hideTimer = setTimeout(dismissNow, remaining);
    } else {
      dismissNow();
    }
  }

  function offline(bannerMessage) {
    if (state.settled) return;
    state.settled = true;
    state.bootActive = false;
    clearAllTimers();
    stopBootWatchers();

    var msg = bannerMessage || (state.opts && state.opts.offlineBannerText) || DEFAULTS.offlineBannerText;
    if (state.dotEl) state.dotEl.className = 'wg-status-dot is-offline';
    if (state.textEl) {
      state.textEl.textContent = (state.opts && state.opts.offlineSplashText) || DEFAULTS.offlineSplashText;
    }

    state.hideTimer = setTimeout(function () {
      dismissNow();
      showOfflineBanner(msg);
    }, 450);
  }

  function run(config) {
    var opts = config || {};
    start(opts);
    if (typeof opts.task !== 'function') {
      done();
      return Promise.resolve();
    }
    try {
      var result = opts.task();
      if (result && typeof result.then === 'function') {
        return result.then(
          function (val) {
            done();
            return val;
          },
          function (err) {
            console.error('WaghorSplash sync task failed:', err);
            offline(opts.offlineBannerText);
            return null;
          }
        );
      }
      done();
      return Promise.resolve(result);
    } catch (err) {
      console.error('WaghorSplash sync task threw:', err);
      offline(opts.offlineBannerText);
      return Promise.resolve(null);
    }
  }

  global.WaghorSplash = {
    start: start,
    setStatus: setStatus,
    done: done,
    offline: offline,
    run: run,
    clearOfflineBanner: removeOfflineBanner
  };

  autoBoot();
})(window);
