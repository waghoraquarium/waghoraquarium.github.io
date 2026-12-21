(function (global) {
  'use strict';

  var EMBLEM_URL = '/WaghorHub/icons/splash-dolphin-emblem.webp';

  var DEFAULTS = {
    appName: 'Waghor Aquarium',
    imageUrl: EMBLEM_URL,
    bootText: 'กำลังเปิดระบบ...',
    minDisplayMs: 750,
    fillDurationMs: 3000,
    slowHintMs: 4500,
    timeoutMs: 8000,
    fadeMs: 460,
    bootFallbackAfterDomMs: 2800,
    bootHardCapMs: 5500,
    slowText: 'กำลังเชื่อมต่อฐานข้อมูล กรุณารอสักครู่...',
    offlineSplashText: 'เชื่อมต่อไม่ได้ กำลังเข้าสู่โหมดออฟไลน์...',
    offlineBannerText: 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กำลังแสดงโหมดออฟไลน์'
  };

  var BOOT_CLASS = 'wg-splash-booting';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var state = {
    active: false,
    settled: false,
    bootActive: false,
    bootStartedAt: 0,
    startedAt: 0,
    pct: 0,
    animRaf: null,
    finishRaf: null,
    overlayEl: null,
    imgEl: null,
    pctEl: null,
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

  function resolveEmblemUrl(url) {
    if (!url) return EMBLEM_URL;
    if (/splash-waghor\.(webp|png)(\?.*)?$/i.test(String(url))) {
      return EMBLEM_URL;
    }
    return url;
  }

  function clearBootClass() {
    if (document.documentElement) {
      document.documentElement.classList.remove(BOOT_CLASS);
    }
  }

  function stopProgressLoop() {
    if (state.animRaf) {
      cancelAnimationFrame(state.animRaf);
      state.animRaf = null;
    }
    if (state.finishRaf) {
      cancelAnimationFrame(state.finishRaf);
      state.finishRaf = null;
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

  function applyProgress(pct) {
    var clamped = Math.max(0, Math.min(100, pct));
    state.pct = clamped;
    if (state.overlayEl) {
      state.overlayEl.style.setProperty('--wg-pct', clamped.toFixed(2));
    }
    if (state.pctEl) {
      state.pctEl.textContent = Math.round(clamped) + '%';
    }
  }

  function startRisingLoop() {
    if (state.animRaf) return;
    var originTime = state.bootStartedAt || state.startedAt || Date.now();
    var targetDuration = (state.opts && state.opts.fillDurationMs) || DEFAULTS.fillDurationMs;

    var tick = function () {
      if (!state.overlayEl || state.settled) {
        state.animRaf = null;
        return;
      }
      var elapsed = Math.max(0, Date.now() - originTime);
      var t = Math.min(1, elapsed / targetDuration);
      // Smoothly rise to 92% while waiting for sync so completion feels responsive
      var eased = (1 - Math.pow(1 - t, 2.4)) * 92;
      if (eased > state.pct) {
        applyProgress(eased);
      }
      if (t < 1) {
        state.animRaf = requestAnimationFrame(tick);
      } else {
        state.animRaf = null;
      }
    };
    state.animRaf = requestAnimationFrame(tick);
  }

  function finishProgressAndDismiss(onComplete) {
    stopProgressLoop();
    var fromPct = state.pct;
    var finishDuration = Math.max(220, Math.min(480, Math.round((100 - fromPct) * 6)));
    var start = performance.now();

    var step = function (now) {
      var t = Math.min(1, (now - start) / finishDuration);
      var eased = 1 - Math.pow(1 - t, 2);
      applyProgress(fromPct + (100 - fromPct) * eased);
      if (t < 1) {
        state.finishRaf = requestAnimationFrame(step);
      } else {
        state.finishRaf = null;
        applyProgress(100);
        if (typeof onComplete === 'function') onComplete();
      }
    };
    state.finishRaf = requestAnimationFrame(step);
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

  function createWaveSvg(className, paths) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'wg-bg-wave-svg ' + className);
    svg.setAttribute('viewBox', '0 0 480 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    paths.forEach(function (cfg) {
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', cfg.d);
      p.setAttribute('fill', cfg.fill);
      if (cfg.stroke) p.setAttribute('stroke', cfg.stroke);
      if (cfg.strokeWidth) p.setAttribute('stroke-width', cfg.strokeWidth);
      svg.appendChild(p);
    });
    return svg;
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

    var rays = document.createElement('div');
    rays.className = 'wg-splash-rays';
    rays.setAttribute('aria-hidden', 'true');
    overlay.appendChild(rays);

    // Layer 1: Background Rising Tide ONLY
    var liquidLayer = document.createElement('div');
    liquidLayer.className = 'wg-bg-liquid-layer';
    liquidLayer.setAttribute('aria-hidden', 'true');

    var liquidRise = document.createElement('div');
    liquidRise.className = 'wg-bg-liquid-rise';

    var waveWrap = document.createElement('div');
    waveWrap.className = 'wg-bg-wave-wrap';
    waveWrap.appendChild(createWaveSvg('wg-bg-wave-back', [
      { d: 'M0,20 C60,4 120,36 180,20 C240,4 300,36 360,20 C420,4 480,36 480,20 L480,40 L0,40 Z', fill: 'rgba(56, 189, 248, 0.34)' }
    ]));
    waveWrap.appendChild(createWaveSvg('wg-bg-wave-front', [
      { d: 'M0,23 C60,38 120,8 180,23 C240,38 300,8 360,23 C420,38 480,8 480,23 L480,40 L0,40 Z', fill: '#0284C7' },
      { d: 'M0,23 C60,38 120,8 180,23 C240,38 300,8 360,23 C420,38 480,8 480,23', fill: 'none', stroke: 'rgba(125, 211, 252, 0.92)', strokeWidth: '2' }
    ]));

    var liquidBody = document.createElement('div');
    liquidBody.className = 'wg-bg-liquid-body';
    var bubbleSpecs = [
      'left:11%;width:9px;height:9px;--dur:2.4s;--del:0s;--drift:10px;',
      'left:25%;width:6px;height:6px;--dur:2.0s;--del:0.5s;--drift:-8px;',
      'left:43%;width:11px;height:11px;--dur:2.8s;--del:0.2s;--drift:12px;',
      'left:62%;width:7px;height:7px;--dur:2.2s;--del:0.75s;--drift:-10px;',
      'left:79%;width:10px;height:10px;--dur:2.6s;--del:0.35s;--drift:10px;',
      'left:90%;width:6px;height:6px;--dur:2.1s;--del:0.9s;--drift:-8px;'
    ];
    bubbleSpecs.forEach(function (cssText) {
      var b = document.createElement('span');
      b.className = 'wg-bg-bubble';
      b.style.cssText = cssText;
      liquidBody.appendChild(b);
    });

    liquidRise.appendChild(waveWrap);
    liquidRise.appendChild(liquidBody);
    liquidLayer.appendChild(liquidRise);
    overlay.appendChild(liquidLayer);

    // Layer 2: Transparent 3D Emblem + Crisp Museum Name
    var brand = document.createElement('div');
    brand.className = 'wg-splash-brand';

    var img = document.createElement('img');
    img.className = 'wg-splash-img';
    img.src = resolveEmblemUrl(opts.imageUrl);
    img.alt = 'พิพิธภัณฑ์สัตว์น้ำหว้ากอ Waghor Aquarium';
    img.width = 512;
    img.height = 512;
    img.decoding = 'sync';
    if ('fetchPriority' in img) {
      img.fetchPriority = 'high';
    }

    var titleTh = document.createElement('div');
    titleTh.className = 'wg-splash-title-th';
    titleTh.textContent = 'พิพิธภัณฑ์สัตว์น้ำหว้ากอ';

    var titleEn = document.createElement('div');
    titleEn.className = 'wg-splash-title-en';
    titleEn.textContent = 'WAGHOR AQUARIUM';

    brand.appendChild(img);
    brand.appendChild(titleTh);
    brand.appendChild(titleEn);
    overlay.appendChild(brand);

    // Layer 3: Bottom Percentage + Status
    var hud = document.createElement('div');
    hud.className = 'wg-loader-hud';

    var pctEl = document.createElement('div');
    pctEl.className = 'wg-hud-pct';
    pctEl.textContent = Math.round(state.pct) + '%';

    var pill = document.createElement('div');
    pill.className = 'wg-status-pill';

    var dot = document.createElement('span');
    dot.className = 'wg-status-dot';

    var text = document.createElement('span');
    text.className = 'wg-status-text';
    text.textContent = opts.initialText || ('กำลังซิงก์ข้อมูล ' + opts.appName + '...');

    pill.appendChild(dot);
    pill.appendChild(text);
    hud.appendChild(pctEl);
    hud.appendChild(pill);
    overlay.appendChild(hud);

    state.overlayEl = overlay;
    state.imgEl = img;
    state.pctEl = pctEl;
    state.dotEl = dot;
    state.textEl = text;
    applyProgress(state.pct);
    return overlay;
  }

  function dismissNow() {
    clearBootClass();
    stopBootWatchers();
    stopProgressLoop();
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
        state.pctEl = null;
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
    stopProgressLoop();
    var el = state.overlayEl || document.getElementById('wg-splash-overlay');
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
    state.overlayEl = null;
    state.imgEl = null;
    state.pctEl = null;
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
      startRisingLoop();
    }
    clearBootClass();
    watchForAuthModal();
  }

  function autoBoot() {
    if (global.WAGHOR_SPLASH_AUTO_BOOT === false) return;
    state.bootActive = true;
    state.bootStartedAt = Date.now();
    state.pct = 0;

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
          finishProgressAndDismiss(dismissNow);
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
    opts.imageUrl = resolveEmblemUrl(opts.imageUrl);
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
      startRisingLoop();
    } else {
      state.startedAt = Date.now();
      state.pct = 0;
      var mount = function () {
        if (state.settled || !document.body) return;
        var overlay = buildOverlay(opts);
        document.body.insertBefore(overlay, document.body.firstChild);
        clearBootClass();
        startRisingLoop();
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
    removeOfflineBanner();
    if (state.bootActive && !state.active) {
      state.settled = true;
      finishProgressAndDismiss(dismissNow);
      return;
    }
    if (!state.active || state.settled) return;
    state.settled = true;
    clearAllTimers();

    var minMs = (state.opts && state.opts.minDisplayMs) || DEFAULTS.minDisplayMs;
    var elapsed = Date.now() - state.startedAt;
    var remaining = Math.max(0, minMs - elapsed);

    var complete = function () {
      finishProgressAndDismiss(function () {
        state.hideTimer = setTimeout(dismissNow, 140);
      });
    };

    if (remaining > 0) {
      state.hideTimer = setTimeout(complete, remaining);
    } else {
      complete();
    }
  }

  function offline(bannerMessage) {
    if (state.settled) return;
    state.settled = true;
    state.bootActive = false;
    clearAllTimers();
    stopBootWatchers();
    stopProgressLoop();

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
