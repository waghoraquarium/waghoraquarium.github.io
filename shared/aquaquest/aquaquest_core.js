/* =========================================================================
   WAGHOR AQUA QUEST — Unified Core Runtime (3-in-1: Admin / PIN / NoPIN)
   ========================================================================= */

/* --- No-Zoom Guard --- */
(function(){var o={passive:false,capture:true};var p=function(e){if(e.cancelable!==false)e.preventDefault();};var t=function(e){if((e.touches&&e.touches.length>1)||(typeof e.scale==="number"&&e.scale!==1)){if(e.cancelable!==false)e.preventDefault();}};["gesturestart","gesturechange","gestureend"].forEach(function(ev){document.addEventListener(ev,p,o);window.addEventListener(ev,p,o);});document.addEventListener("touchstart",t,o);document.addEventListener("touchmove",t,o);})();

/* --- Waghor Micro-UX --- */
(function () {
  'use strict';
  var copyStateMap = typeof WeakMap === 'function' ? new WeakMap() : null;
  var activeUndo = null;
  var toastStack = null;
  var ptrIndicator = null;
  var pagehideBound = false;
  var errSeq = 0;

  function cloneChildrenToFragment(el) {
    var frag = document.createDocumentFragment();
    var kids = el.childNodes;
    for (var i = 0; i < kids.length; i++) {
      frag.appendChild(kids[i].cloneNode(true));
    }
    return frag;
  }

  function replaceWithFragment(el, frag) {
    var copy = frag.cloneNode(true);
    while (el.firstChild) el.removeChild(el.firstChild);
    el.appendChild(copy);
  }

  function fallbackCopyText(text) {
    if (!document.body) return false;
    var ta = document.createElement('textarea');
    ta.value = String(text == null ? '' : text);
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = !!document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }

  async function writeClipboard(text) {
    var str = String(text == null ? '' : text);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        return true;
      } catch (_) {
        return fallbackCopyText(str);
      }
    }
    return fallbackCopyText(str);
  }

  async function copyWithFeedback(btnOrText, textOrBtn, opts) {
    var btnEl = null;
    var text = '';
    if (btnOrText && typeof btnOrText === 'object' && btnOrText.nodeType === 1) {
      btnEl = btnOrText;
      text = textOrBtn == null ? '' : String(textOrBtn);
    } else {
      text = btnOrText == null ? '' : String(btnOrText);
      if (textOrBtn && typeof textOrBtn === 'object' && textOrBtn.nodeType === 1) {
        btnEl = textOrBtn;
      }
    }
    var cfg = opts && typeof opts === 'object' ? opts : {};
    var label = typeof cfg.label === 'string' && cfg.label ? cfg.label : '✓ คัดลอกแล้ว!';
    var duration = typeof cfg.duration === 'number' && cfg.duration > 0 ? cfg.duration : 2000;
    var ok = await writeClipboard(text);
    if (!ok) {
      if (typeof cfg.onError === 'function') { try { cfg.onError(); } catch (_) {} }
      return false;
    }
    if (typeof cfg.onSuccess === 'function') { try { cfg.onSuccess(); } catch (_) {} }
    if (btnEl) {
      var prev = copyStateMap ? copyStateMap.get(btnEl) : btnEl._wmiCopyState;
      var origFrag = prev && prev.origFrag ? prev.origFrag : cloneChildrenToFragment(btnEl);
      if (prev && prev.timer) clearTimeout(prev.timer);
      btnEl.textContent = label;
      btnEl.classList.add('wmi-copied');
      var timer = setTimeout(function () {
        var cur = copyStateMap ? copyStateMap.get(btnEl) : btnEl._wmiCopyState;
        if (cur && cur.origFrag) {
          replaceWithFragment(btnEl, cur.origFrag);
        }
        btnEl.classList.remove('wmi-copied');
        if (copyStateMap) copyStateMap.delete(btnEl);
        else delete btnEl._wmiCopyState;
      }, duration);
      var rec = { timer: timer, origFrag: origFrag };
      if (copyStateMap) copyStateMap.set(btnEl, rec);
      else btnEl._wmiCopyState = rec;
    }
    return true;
  }

  async function withLoading(btn, asyncFn, opts) {
    var cfg = opts && typeof opts === 'object' ? opts : {};
    if (btn && (btn.disabled || btn.getAttribute('aria-busy') === 'true')) {
      return undefined;
    }
    var origFrag = null;
    if (btn) {
      if (typeof cfg.loadingText === 'string' && cfg.loadingText) {
        origFrag = cloneChildrenToFragment(btn);
        btn.textContent = cfg.loadingText;
      }
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.classList.add('wmi-btn-loading');
    }
    try {
      return await Promise.resolve().then(function () {
        return typeof asyncFn === 'function' ? asyncFn() : asyncFn;
      });
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        btn.classList.remove('wmi-btn-loading');
        if (origFrag) {
          replaceWithFragment(btn, origFrag);
        }
      }
    }
  }

  function bindInlineValidation(inputEl, validateFn, opts) {
    if (!inputEl) {
      return { validateNow: function () { return true; }, clear: function () {}, reset: function () {} };
    }
    var cfg = opts && typeof opts === 'object' ? opts : {};
    var targetEl = cfg.targetEl || inputEl;
    var errorEl = cfg.errorEl || null;
    if (!errorEl) {
      errorEl = document.createElement('span');
      errorEl.className = 'wmi-field-err';
      errorEl.setAttribute('role', 'alert');
      errorEl.hidden = true;
      errorEl.id = 'wmi-err-' + (++errSeq);
      if (targetEl.parentNode) {
        targetEl.parentNode.insertBefore(errorEl, targetEl.nextSibling);
      }
    }
    if (errorEl.id && !targetEl.getAttribute('aria-describedby')) {
      targetEl.setAttribute('aria-describedby', errorEl.id);
    }
    var touched = false;
    var isNativeField = /^(INPUT|SELECT|TEXTAREA)$/.test(inputEl.tagName);

    function getVal() {
      if (typeof cfg.getValue === 'function') return String(cfg.getValue() || '');
      return inputEl.value != null ? String(inputEl.value) : '';
    }

    function clearUi() {
      targetEl.classList.remove('wmi-invalid');
      targetEl.removeAttribute('aria-invalid');
      errorEl.textContent = '';
      errorEl.hidden = true;
    }

    function runValidation() {
      var res = validateFn(getVal(), inputEl);
      if (res === true || res === '' || res == null) {
        clearUi();
        return true;
      }
      var msg = typeof res === 'string' ? res : (cfg.defaultMsg || 'กรุณาตรวจสอบข้อมูล');
      targetEl.classList.add('wmi-invalid');
      targetEl.setAttribute('aria-invalid', 'true');
      errorEl.textContent = msg;
      errorEl.hidden = false;
      return false;
    }

    if (isNativeField) {
      inputEl.addEventListener('blur', function () {
        touched = true;
        runValidation();
      });
    } else {
      inputEl.addEventListener('focusout', function (e) {
        if (e.relatedTarget && inputEl.contains(e.relatedTarget)) return;
        touched = true;
        runValidation();
      });
    }

    var onLive = function () {
      if (touched || targetEl.classList.contains('wmi-invalid')) {
        runValidation();
      }
    };
    inputEl.addEventListener('input', onLive);
    inputEl.addEventListener('change', onLive);

    return {
      validateNow: function () {
        touched = true;
        return runValidation();
      },
      clear: clearUi,
      reset: function () {
        touched = false;
        clearUi();
      }
    };
  }

  function ensureToastStack() {
    if (!document.body) return null;
    if (toastStack && document.body.contains(toastStack)) return toastStack;
    toastStack = document.createElement('div');
    toastStack.className = 'wmi-toast-stack';
    toastStack.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastStack);
    return toastStack;
  }

  function flushPendingUndo() {
    if (!activeUndo) return Promise.resolve();
    var rec = activeUndo;
    activeUndo = null;
    clearTimeout(rec.timer);
    if (rec.toastEl && rec.toastEl.parentNode) rec.toastEl.remove();
    try {
      return Promise.resolve(typeof rec.commit === 'function' ? rec.commit() : undefined);
    } catch (_) {
      return Promise.resolve();
    }
  }

  function showUndoToast(message, onCommit, onUndo, opts) {
    flushPendingUndo();
    var cfg = opts && typeof opts === 'object' ? opts : {};
    var duration = typeof cfg.duration === 'number' && cfg.duration > 0 ? cfg.duration : 5000;
    var undoLabel = typeof cfg.undoLabel === 'string' && cfg.undoLabel ? cfg.undoLabel : 'ยกเลิก';

    var stack = ensureToastStack();
    if (!stack) {
      return {
        cancel: function () {},
        commitNow: function () { return Promise.resolve(typeof onCommit === 'function' ? onCommit() : undefined); }
      };
    }

    if (!pagehideBound) {
      pagehideBound = true;
      window.addEventListener('pagehide', function () { flushPendingUndo(); });
    }

    var toast = document.createElement('div');
    toast.className = 'wmi-toast';
    toast.setAttribute('role', 'status');
    toast.style.setProperty('--wmi-toast-dur', duration + 'ms');

    var msgEl = document.createElement('span');
    msgEl.className = 'wmi-toast-msg';
    msgEl.textContent = String(message || '');

    var undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'wmi-toast-undo';
    undoBtn.textContent = undoLabel;

    var bar = document.createElement('span');
    bar.className = 'wmi-toast-bar';

    toast.appendChild(msgEl);
    toast.appendChild(undoBtn);
    toast.appendChild(bar);
    stack.appendChild(toast);

    var rec = {
      toastEl: toast,
      commit: onCommit,
      timer: setTimeout(function () {
        if (activeUndo !== rec) return;
        activeUndo = null;
        if (toast.parentNode) toast.remove();
        if (typeof onCommit === 'function') Promise.resolve(onCommit());
      }, duration)
    };
    activeUndo = rec;

    undoBtn.addEventListener('click', function () {
      if (activeUndo !== rec) return;
      activeUndo = null;
      clearTimeout(rec.timer);
      if (toast.parentNode) toast.remove();
      if (typeof onUndo === 'function') onUndo();
    });

    return {
      cancel: function () {
        if (activeUndo !== rec) return;
        activeUndo = null;
        clearTimeout(rec.timer);
        if (toast.parentNode) toast.remove();
      },
      commitNow: function () {
        if (activeUndo !== rec) return Promise.resolve();
        return flushPendingUndo();
      }
    };
  }

  function ensurePtrIndicator() {
    if (!document.body) return null;
    if (ptrIndicator && document.body.contains(ptrIndicator)) return ptrIndicator;
    ptrIndicator = document.createElement('div');
    ptrIndicator.className = 'wmi-ptr-indicator';
    ptrIndicator.setAttribute('aria-live', 'polite');
    var sp = document.createElement('span');
    sp.className = 'wmi-ptr-spinner';
    var lb = document.createElement('span');
    lb.className = 'wmi-ptr-label';
    lb.textContent = 'ดึงลงเพื่อรีเฟรช';
    ptrIndicator.appendChild(sp);
    ptrIndicator.appendChild(lb);
    document.body.appendChild(ptrIndicator);
    return ptrIndicator;
  }

  function hasBlockingModal() {
    return !!document.querySelector('.modal-backdrop.open,.modal-backdrop.is-open,.modal.show,[aria-modal="true"]:not(.hidden):not([hidden]),.tank-sheet-backdrop.is-open,.mort-modal-backdrop.is-open');
  }

  function isIgnoredTouchTarget(target) {
    if (!target || !target.closest) return false;
    return !!target.closest('[data-no-ptr],#wg-eb-wrap,#wg-eb-hit,#waghor-pwa-hub-back,#s45Arena,#s45App,input,textarea,select,canvas,.aq-map-viewport,.map-viewport');
  }

  function attachPullToRefresh(containerOrOpts, onRefresh) {
    var container = document;
    var shouldIgnore = null;
    var cb = onRefresh;
    if (typeof containerOrOpts === 'function') {
      cb = containerOrOpts;
    } else if (containerOrOpts && containerOrOpts.nodeType === 1) {
      container = containerOrOpts;
    } else if (containerOrOpts && typeof containerOrOpts === 'object') {
      if (containerOrOpts.container) container = containerOrOpts.container;
      if (typeof containerOrOpts.shouldIgnore === 'function') shouldIgnore = containerOrOpts.shouldIgnore;
    }
    if (typeof cb !== 'function') return function () {};

    var target = container === document ? document : container;
    var active = false;
    var refreshing = false;
    var startX = 0;
    var startY = 0;
    var triggered = false;

    function getScrollTop() {
      var winY = window.scrollY || document.documentElement.scrollTop || 0;
      var elY = container === document ? 0 : (container.scrollTop || 0);
      return { winY: winY, elY: elY };
    }

    function onStart(e) {
      if (refreshing || !e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      if (t.clientX < 28) return;
      var st = getScrollTop();
      if (st.winY > 2 || st.elY > 0) return;
      if (hasBlockingModal() || isIgnoredTouchTarget(e.target)) return;
      if (shouldIgnore && shouldIgnore(e)) return;
      active = true;
      triggered = false;
      startX = t.clientX;
      startY = t.clientY;
    }

    function onMove(e) {
      if (!active || refreshing || !e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - startX;
      var dy = t.clientY - startY;
      if (!(dy > 0 && dy > Math.abs(dx) * 1.25)) {
        if (Math.abs(dx) > 12 || dy < -8) {
          active = false;
          if (ptrIndicator) ptrIndicator.classList.remove('is-pulling');
        }
        return;
      }
      if (dy > 18) {
        var ind = ensurePtrIndicator();
        if (ind) {
          ind.classList.add('is-pulling');
          var lbl = ind.querySelector('.wmi-ptr-label');
          triggered = dy >= 72;
          if (lbl) lbl.textContent = triggered ? 'ปล่อยเพื่อรีเฟรช' : 'ดึงลงเพื่อรีเฟรช';
        }
      }
    }

    async function onEnd() {
      if (!active) return;
      active = false;
      var ind = ptrIndicator;
      if (!triggered || refreshing) {
        if (ind) ind.classList.remove('is-pulling');
        return;
      }
      triggered = false;
      refreshing = true;
      if (ind) {
        ind.classList.remove('is-pulling');
        ind.classList.add('is-refreshing');
        var lbl = ind.querySelector('.wmi-ptr-label');
        if (lbl) lbl.textContent = 'กำลังซิงก์ข้อมูล...';
      }
      try {
        await Promise.resolve(cb());
      } finally {
        refreshing = false;
        if (ind) ind.classList.remove('is-refreshing', 'is-pulling');
      }
    }

    function onCancel() {
      active = false;
      triggered = false;
      if (ptrIndicator && !refreshing) ptrIndicator.classList.remove('is-pulling');
    }

    target.addEventListener('touchstart', onStart, { passive: true });
    target.addEventListener('touchmove', onMove, { passive: true });
    target.addEventListener('touchend', onEnd, { passive: true });
    target.addEventListener('touchcancel', onCancel, { passive: true });

    return function detach() {
      target.removeEventListener('touchstart', onStart);
      target.removeEventListener('touchmove', onMove);
      target.removeEventListener('touchend', onEnd);
      target.removeEventListener('touchcancel', onCancel);
    };
  }

  window.WaghorMicroUX = {
    copyWithFeedback: copyWithFeedback,
    withLoading: withLoading,
    bindInlineValidation: bindInlineValidation,
    showUndoToast: showUndoToast,
    flushPendingUndo: flushPendingUndo,
    attachPullToRefresh: attachPullToRefresh
  };
})();

/* --- Splash Overlay Controller --- */
(function () {
  var overlay = document.getElementById('wg-splash-overlay');
  if (!overlay) return;
  var seen = false;
  try {
    seen = !!sessionStorage.getItem('wg_aquaquest_splash_seen');
  } catch (err) {
    console.error('wg-splash sessionStorage read failed:', err);
  }
  var reducedMotion = false;
  try {
    reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (err) {
    console.error('wg-splash matchMedia check failed:', err);
  }
  if (seen || reducedMotion) {
    overlay.remove();
    return;
  }
  try {
    sessionStorage.setItem('wg_aquaquest_splash_seen', '1');
  } catch (err) {
    console.error('wg-splash sessionStorage write failed:', err);
  }
  var dismissed = false;
  var autoTimer = null;
  function dismissSplash(immediate) {
    if (dismissed) return;
    dismissed = true;
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
    if (immediate) {
      overlay.remove();
      return;
    }
    overlay.classList.add('wg-splash-hide');
    setTimeout(function () {
      if (overlay && overlay.parentNode) {
        overlay.remove();
      }
    }, 460);
  }
  overlay.addEventListener('click', function () { dismissSplash(false); });
  var img = document.getElementById('wg-splash-img');
  if (img) {
    img.onerror = function () { dismissSplash(true); };
    if (img.complete && img.naturalWidth === 0) {
      dismissSplash(true);
      return;
    }
  }
  autoTimer = setTimeout(function () { dismissSplash(false); }, 1000);
})();

/* --- Core Game Engine + Stages 1–7 --- */
/* =========================================================================
   0. Runtime Variant Config (Admin / PIN / NoPIN)
   ========================================================================= */
const AQ_CFG = window.AQUAQUEST_CONFIG || {};
const AQ_REQUIRE_PIN = AQ_CFG.requirePin !== false;
const AQ_ENABLE_SESSION_TRACK = Boolean(AQ_CFG.enableSessionTrack);
const AQ_ENABLE_VISITOR_HANDOFF = Boolean(AQ_CFG.enableVisitorHandoff);
const AQ_IS_ADMIN = Boolean(AQ_CFG.isAdmin);

let FISH_SPEED_LEVEL = 5.72;  // ความเร็วปลาด่าน 1 (เร่งความเร็วปลาทุกตัวเพิ่ม +30% จาก 4.4 เป็น 5.72)
let TURTLE_SPEED_LEVEL = 5.5; // ความเร็วเต่าด่าน 7 (สเกล 1–10)

/* =========================================================================
   1. คลังรูปภาพไอคอนสัตว์ (CUSTOM_IMAGES)
   ========================================================================= */
const CUSTOM_IMAGES = {
  logo: '../shared/aquaquest/logo.webp?v=1',
  s3_jellyfish: '', s3_rabbitfish: '', s3_stonefish: '', s3_lionfish: '', s3_stingray: '', s3_puffer: '',
  aid_vinegar: '', aid_hotwater: '', aid_shuffle: '', aid_noeat: '',
  blackchin: '', arapaima: '', alligatorgar: '', guppy: '', sucker: '',
  mahseer: '', silverbarb: '', goldbarb: '',
  featherback: '', mudskipper: '', seabass: '', clownfish: '', cleaner: '', shark: '',
  jellyfish: '', rabbitfish: '', stonefish: '', lionfish: '', stingray: '', puffer: '',
  seahorse: '', seastar: '', dugong: '', moray: '', squid: '', dolphin: '',
  turtle: '', turtleside: '', milkbox: '', fruit: '', leaves: '', mask: '', plasticbag: '', bottle: '', can: '', battery: '', cup: '', foam: '', bulb: '', fishline: '', puffer: ''
};

function renderSprite(imgKey, fallbackEmoji, filterStyle='none', sizePx=44){
  const src = CUSTOM_IMAGES[imgKey];
  if(src){
    return `<img src="${src}" alt="" style="width:${sizePx}px;height:${sizePx}px;object-fit:contain">`;
  }
  return `<span style="filter:${filterStyle};font-size:${sizePx}px;display:inline-block;line-height:1">${fallbackEmoji}</span>`;
}

/* =========================================================================
   ช่องใส่รูป PNG จากนักออกแบบ (ว่างไว้ = ใช้ไอคอน SVG/อีโมจิสำรองอัตโนมัติ)
   วิธีใช้: ใส่ 'ชื่อคีย์': 'ที่อยู่ไฟล์' เช่น  bottle:'img/bottle.png'
   - ถ้าไฟล์โหลดไม่ได้ ระบบจะใช้ไอคอนสำรองเดิมต่อโดยไม่พัง
   - แนะนำ PNG พื้นโปร่งใส ขนาด 256×256 px (ภาพสี่เหลี่ยมจัตุรัส)
   - คีย์ด่าน 7: bottle can plasticbag foam milkbox fruit leaves battery bulb mask
                 jellyfish (แมงกะพรุน)  turtleside (เต่าในเกม มองจากด้านข้าง หันซ้าย)
   - คีย์อื่น: turtle seahorse seastar dugong moray squid stingray puffer dolphin logo ฯลฯ
   ========================================================================= */
const ART_FILES={
  s4_striped_snakehead: '../shared/aquaquest/s4_striped_snakehead.webp?v=20261221',
  s4_fusilier: '../shared/aquaquest/s4_fusilier.webp?v=20261221',
  s4_sun: '../shared/aquaquest/s4_sun.webp?v=1',
  shark: '../shared/aquaquest/shark.webp?v=20261221',
  puffer: '../shared/aquaquest/puffer.webp?v=20261221',
  hab_seagrass: '../shared/aquaquest/hab_seagrass.webp?v=1',
  mahseer: '../shared/aquaquest/mahseer.webp?v=20261221',
  hab_waterfall: '../shared/aquaquest/hab_waterfall.webp?v=20261221',
  s2_featherback: '../shared/aquaquest/s2_featherback.webp?v=20261221',
  hab_river: '../shared/aquaquest/hab_river.webp?v=20261221',
  mudskipper: '../shared/aquaquest/mudskipper.webp?v=20261221',
  hab_mangrove: '../shared/aquaquest/hab_mangrove.webp?v=1',
  clownfish: '../shared/aquaquest/clownfish.webp?v=20261221',
  hab_coral: '../shared/aquaquest/hab_coral.webp?v=1',
  whaleshark: '../shared/aquaquest/whaleshark.webp?v=20261221',
  hab_opensea: '../shared/aquaquest/hab_opensea.webp?v=20261221',
  
  s3_jellyfish: '../shared/aquaquest/s3_jellyfish.webp?v=20261221',
  s3_rabbitfish: '../shared/aquaquest/s3_rabbitfish.webp?v=1',
  s3_stonefish: '../shared/aquaquest/s3_stonefish.webp?v=1',
  s3_lionfish: '../shared/aquaquest/s3_lionfish.webp?v=1',
  s3_stingray: '../shared/aquaquest/s3_stingray.webp?v=1',
  s3_puffer: '../shared/aquaquest/s3_puffer.webp?v=1',
  aid_vinegar: '../shared/aquaquest/aid_vinegar.webp?v=20261221',
  aid_hotwater: '../shared/aquaquest/aid_hotwater.webp?v=20261221',
  aid_shuffle: '../shared/aquaquest/aid_shuffle.webp?v=1',
  aid_noeat: '../shared/aquaquest/aid_noeat.webp?v=1',
  // bottle:'img/bottle.png',
  g1_snakehead: '../shared/aquaquest/g1_snakehead.webp?v=20261221',
  g1_parrot: '../shared/aquaquest/g1_parrot.webp?v=20261221',
  g1_blackchin: '../shared/aquaquest/g1_blackchin.webp?v=20261221',
  g1_guppy: '../shared/aquaquest/g1_guppy.webp?v=20261221',
  g1_pacu: '../shared/aquaquest/g1_pacu.webp?v=20261221',
  g1_featherback: '../shared/aquaquest/g1_featherback.webp?v=20261221',
  g1_silverbarb: '../shared/aquaquest/g1_silverbarb.webp?v=20261221',
  g1_alligatorgar: '../shared/aquaquest/g1_alligatorgar.webp?v=20261221',
  s4_algae:'../shared/aquaquest/s4_algae.webp?v=1',
  s4_phyto:'../shared/aquaquest/s4_phyto.webp?v=1',
  s4_krill:'../shared/aquaquest/s4_krill.webp?v=1',
  batfish: '../shared/aquaquest/batfish.webp?v=20261221',
  coral:'../shared/aquaquest/coral.webp?v=1',
  dolphin: '../shared/aquaquest/dolphin.webp?v=20261221',
  dugong: '../shared/aquaquest/dugong.webp?v=20261221',
  grouper: '../shared/aquaquest/grouper.webp?v=20261221',
  moray:'../shared/aquaquest/moray.webp?v=1',
  seacucumber: '../shared/aquaquest/seacucumber.webp?v=20261221',
  seahorse: '../shared/aquaquest/seahorse.webp?v=20261221',
  seastar: '../shared/aquaquest/seastar.webp?v=20261221',
  squid:'../shared/aquaquest/squid.webp?v=1',
  stingray: '../shared/aquaquest/stingray.webp?v=20261221',
  jellyfish:'../shared/aquaquest/jellyfish.webp?v=1',
  turtleside: '../shared/aquaquest/turtleside.webp?v=20261221',
  plasticbag: '../shared/aquaquest/plasticbag.webp?v=20261221',
  bottle: '../shared/aquaquest/bottle.webp?v=20261221',
  can: '../shared/aquaquest/can.webp?v=20261221',
  battery: '../shared/aquaquest/battery.webp?v=20261221',
  fruit: '../shared/aquaquest/fruit.webp?v=20261221',
  bulb: '../shared/aquaquest/bulb.webp?v=20261221',
  foam: '../shared/aquaquest/foam.webp?v=20261221',
  leaves: '../shared/aquaquest/leaves.webp?v=20261221',
  mask: '../shared/aquaquest/mask.webp?v=20261221',
  milkbox: '../shared/aquaquest/milkbox.webp?v=20261221',
  bin_hazard: '../shared/aquaquest/bin_hazard.webp?v=20261221',
  bin_organic: '../shared/aquaquest/bin_organic.webp?v=20261221',
  bin_hard: '../shared/aquaquest/bin_hard.webp?v=20261221',
  bin_easy: '../shared/aquaquest/bin_easy.webp?v=20261221'
};
function loadArtFiles(map){
  Object.entries(map).forEach(([k,src])=>{
    if(!src)return;
    CUSTOM_IMAGES[k]=src;
    if(k==='logo'&&document.getElementById('startLogo'))renderStart();
    if(!src.startsWith('data:')){
      const im=new Image();
      im.onload=()=>{CUSTOM_IMAGES[k]=src;if(k==='logo'&&document.getElementById('startLogo'))renderStart()};
      im.onerror=()=>console.warn('ไม่พบรูป',k,src,'→ ใช้ไอคอนสำรอง');
      im.src=src;
    }
  });
  // ใช้รูปเดียวกันสำหรับสัตว์/วัตถุชนิดเดียวกันในหลายด่าน (แชร์ข้ามด่านอัตโนมัติ)
  if(CUSTOM_IMAGES.s4_sun && !CUSTOM_IMAGES.sun) CUSTOM_IMAGES.sun = CUSTOM_IMAGES.s4_sun;
  if(CUSTOM_IMAGES.s4_striped_snakehead && !CUSTOM_IMAGES.striped_snakehead) CUSTOM_IMAGES.striped_snakehead = CUSTOM_IMAGES.s4_striped_snakehead;
  if(CUSTOM_IMAGES.s4_fusilier && !CUSTOM_IMAGES.fusilier) CUSTOM_IMAGES.fusilier = CUSTOM_IMAGES.s4_fusilier;
  // ด่าน 3 ใช้ภาพถ่ายจริงของ s3_puffer เสมอ
  if(CUSTOM_IMAGES.turtleside) CUSTOM_IMAGES.turtle = CUSTOM_IMAGES.turtleside;
  if(CUSTOM_IMAGES.coral) CUSTOM_IMAGES.hab_coral = CUSTOM_IMAGES.coral;
  if(CUSTOM_IMAGES.hab_coral && !CUSTOM_IMAGES.coral) CUSTOM_IMAGES.coral = CUSTOM_IMAGES.hab_coral;
  if(CUSTOM_IMAGES.s4_algae && !CUSTOM_IMAGES.hab_seagrass) CUSTOM_IMAGES.hab_seagrass = CUSTOM_IMAGES.s4_algae;
  if(CUSTOM_IMAGES.hab_seagrass) CUSTOM_IMAGES.seagrass = CUSTOM_IMAGES.hab_seagrass;
  if(CUSTOM_IMAGES.hab_seagrass && !CUSTOM_IMAGES.s4_algae) CUSTOM_IMAGES.s4_algae = CUSTOM_IMAGES.hab_seagrass;
  // s3_puffer (ภาพจริง ด่าน 3) และ puffer (สติกเกอร์ ด่าน 6) แยกจากกันชัดเจน
  if(CUSTOM_IMAGES.g1_featherback) CUSTOM_IMAGES.featherback = CUSTOM_IMAGES.g1_featherback;
  // g1_featherback uses original image
  if(CUSTOM_IMAGES.g1_silverbarb) CUSTOM_IMAGES.silverbarb = CUSTOM_IMAGES.g1_silverbarb;
  if(CUSTOM_IMAGES.silverbarb && !CUSTOM_IMAGES.g1_silverbarb) CUSTOM_IMAGES.g1_silverbarb = CUSTOM_IMAGES.silverbarb;
  if(CUSTOM_IMAGES.g1_snakehead) CUSTOM_IMAGES.snakehead = CUSTOM_IMAGES.g1_snakehead;
  if(CUSTOM_IMAGES.snakehead && !CUSTOM_IMAGES.g1_snakehead) CUSTOM_IMAGES.g1_snakehead = CUSTOM_IMAGES.snakehead;
  if(CUSTOM_IMAGES.dugong && !CUSTOM_IMAGES.g5_dugong) CUSTOM_IMAGES.g5_dugong = CUSTOM_IMAGES.dugong;
  if(CUSTOM_IMAGES.mahseer && !CUSTOM_IMAGES.g1_mahseer) CUSTOM_IMAGES.g1_mahseer = CUSTOM_IMAGES.mahseer;
  if(CUSTOM_IMAGES.clownfish && !CUSTOM_IMAGES.anemonefish) CUSTOM_IMAGES.anemonefish = CUSTOM_IMAGES.clownfish;
  if(CUSTOM_IMAGES.whaleshark && !CUSTOM_IMAGES.whale_shark) CUSTOM_IMAGES.whale_shark = CUSTOM_IMAGES.whaleshark;
  const svg230=b=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 230 100">'+b+'</svg>');
  if(!CUSTOM_IMAGES.s4_striped_snakehead) CUSTOM_IMAGES.s4_striped_snakehead = svg230('<path d="M4 28L40 50L4 72Z" fill="#6b7a3e"/><path d="M60 24C90 14 140 14 168 26L200 40L214 50L200 60L168 74C140 86 90 86 60 76C40 68 40 32 60 24Z" fill="#7d8f45"/><path d="M60 62C95 74 150 74 200 58L214 50L200 60L168 74C140 86 90 86 60 76Z" fill="#cdd9a0"/><path d="M52 50C100 42 160 42 205 50" stroke="#3b4720" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M70 22C100 8 150 10 170 26" fill="#5d6c30"/><circle cx="188" cy="43" r="7" fill="#fff"/><circle cx="190" cy="43" r="3.5" fill="#1d2a10"/>');
  if(!CUSTOM_IMAGES.s4_fusilier) CUSTOM_IMAGES.s4_fusilier = svg230('<path d="M4 20L48 50L4 80Z" fill="#ffd23f"/><ellipse cx="128" cy="50" rx="86" ry="30" fill="#49a6e0"/><path d="M60 58C100 78 170 78 210 56C190 82 100 90 60 58Z" fill="#cfeaff"/><path d="M50 50C110 40 170 40 212 50" stroke="#ffd23f" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="188" cy="44" r="7" fill="#fff"/><circle cx="190" cy="44" r="3.5" fill="#12304a"/>');
}

/* ---- ไอคอนสัตว์ SVG (วาดเอง สไตล์แบน) ใช้แทนอีโมจิในด่าน 6, ด่าน 7 และหน้าต้อนรับ ---- */
(function(){
  const svg=b=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'+b+'</svg>');
  const star=(cx,cy,R,r)=>Array.from({length:10},(_,i)=>{const a=(-90+36*i)*Math.PI/180,d=i%2?r:R;return (cx+d*Math.cos(a)).toFixed(1)+','+(cy+d*Math.sin(a)).toFixed(1)}).join(' ');
  const spikes=Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return `<line x1="${(50+30*Math.cos(a)).toFixed(1)}" y1="${(52+30*Math.sin(a)).toFixed(1)}" x2="${(50+40*Math.cos(a)).toFixed(1)}" y2="${(52+40*Math.sin(a)).toFixed(1)}"/>`}).join('');
  Object.assign(CUSTOM_IMAGES,{
    seahorse:svg('<path d="M58 26C38 24 36 46 46 54C56 62 50 78 38 78C30 78 28 70 34 67" fill="none" stroke="#f0a24f" stroke-width="15" stroke-linecap="round"/><circle cx="60" cy="25" r="12" fill="#f0a24f"/><path d="M68 24L86 28" stroke="#f0a24f" stroke-width="7" stroke-linecap="round"/><circle cx="62" cy="22" r="3" fill="#1d3a52"/><path d="M40 40L28 36M42 52L30 52M60 12L56 4M66 14L66 6" stroke="#d9832f" stroke-width="4" stroke-linecap="round"/>'),
    seastar:svg(`<polygon points="${star(50,54,44,19)}" fill="#ee7b5f"/><g fill="#f8b9a6"><circle cx="50" cy="52" r="4"/><circle cx="50" cy="30" r="3"/><circle cx="73" cy="46" r="3"/><circle cx="64" cy="73" r="3"/><circle cx="36" cy="73" r="3"/><circle cx="27" cy="46" r="3"/></g>`),
    dugong:svg('<path d="M82 50C92 44 96 36 94 28C90 36 84 40 78 42ZM82 54C92 58 96 66 94 74C90 66 84 62 78 60Z" fill="#6f8fa6"/><ellipse cx="50" cy="52" rx="36" ry="21" fill="#86a6bb"/><ellipse cx="50" cy="62" rx="28" ry="9" fill="#a9c2d2"/><ellipse cx="17" cy="58" rx="12" ry="11" fill="#86a6bb"/><ellipse cx="9" cy="63" rx="7" ry="5" fill="#6f8fa6"/><ellipse cx="44" cy="68" rx="13" ry="6" transform="rotate(25 44 68)" fill="#6f8fa6"/><circle cx="22" cy="50" r="2.8" fill="#1d3a52"/>'),
    moray:svg('<g transform="translate(-5 5)"><path d="M10 76C28 40 42 88 60 56C70 38 78 44 86 34" fill="none" stroke="#c68a3a" stroke-width="15" stroke-linecap="round"/><circle cx="88" cy="30" r="10" fill="#c68a3a"/><path d="M92 36L99 40" stroke="#c68a3a" stroke-width="6" stroke-linecap="round"/><circle cx="87" cy="26" r="3" fill="#fff"/><circle cx="87" cy="26" r="1.5" fill="#1d3a52"/><g fill="#8a5a1a"><circle cx="26" cy="62" r="3"/><circle cx="46" cy="76" r="3"/><circle cx="62" cy="54" r="3"/><circle cx="74" cy="42" r="3"/></g></g>'),
    squid:svg('<g stroke="#d96a82" stroke-width="5" stroke-linecap="round" fill="none"><path d="M36 60C30 72 32 82 28 92"/><path d="M44 62C42 74 44 84 42 94"/><path d="M56 62C58 74 56 84 58 94"/><path d="M64 60C70 72 68 82 72 92"/></g><ellipse cx="50" cy="38" rx="17" ry="28" fill="#ee8aa0"/><path d="M33 26L16 36L33 44ZM67 26L84 36L67 44Z" fill="#d96a82"/><circle cx="43" cy="54" r="5" fill="#fff"/><circle cx="57" cy="54" r="5" fill="#fff"/><circle cx="44" cy="55" r="2.4" fill="#1d3a52"/><circle cx="56" cy="55" r="2.4" fill="#1d3a52"/>'),
    stingray:svg('<path d="M50 70L50 96" stroke="#3b6ea5" stroke-width="4" stroke-linecap="round"/><polygon points="50,14 96,52 50,76 4,52" fill="#4f8ccb"/><g fill="#a9d6f5"><circle cx="38" cy="50" r="3.5"/><circle cx="62" cy="50" r="3.5"/><circle cx="50" cy="60" r="3"/><circle cx="50" cy="42" r="3"/></g><circle cx="42" cy="32" r="2.6" fill="#1d3a52"/><circle cx="58" cy="32" r="2.6" fill="#1d3a52"/>'),
    jellyfish:svg('<g stroke="#a67bc8" stroke-width="5" stroke-linecap="round" fill="none"><path d="M30 54C26 66 34 72 30 86"/><path d="M42 56C38 68 46 76 42 92"/><path d="M58 56C62 68 54 76 58 92"/><path d="M70 54C74 66 66 72 70 86"/></g><path d="M14 54A36 36 0 0 1 86 54Z" fill="#c9a2e6"/><circle cx="38" cy="38" r="5" fill="#e8d4f5"/>'),
    puffer:svg(`<g stroke="#e0a82e" stroke-width="5" stroke-linecap="round">${spikes}</g><circle cx="50" cy="52" r="32" fill="#f4c542"/><ellipse cx="50" cy="66" rx="22" ry="12" fill="#fbe39a"/><path d="M82 52L96 42L96 62Z" fill="#e0a82e"/><circle cx="36" cy="44" r="6" fill="#fff"/><circle cx="37" cy="45" r="3" fill="#1d3a52"/><path d="M24 58Q30 64 36 58" stroke="#8a5a1a" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="54" cy="58" rx="8" ry="5" fill="#e0a82e"/>`),
    dolphin:svg('<path d="M8 58C20 26 56 22 76 40C84 32 90 30 96 24C96 40 90 50 82 54C66 76 30 80 8 58Z" fill="#5a8fc0"/><path d="M14 60C36 76 66 70 80 54C66 66 36 68 14 60Z" fill="#bcd6ec"/><path d="M48 30L58 10L66 34Z" fill="#4577a8"/><circle cx="24" cy="50" r="3" fill="#1d3a52"/>'),
    turtle:svg('<g fill="#7fb77e"><ellipse cx="20" cy="38" rx="14" ry="7" transform="rotate(-35 20 38)"/><ellipse cx="80" cy="38" rx="14" ry="7" transform="rotate(35 80 38)"/><ellipse cx="30" cy="76" rx="10" ry="6" transform="rotate(25 30 76)"/><ellipse cx="70" cy="76" rx="10" ry="6" transform="rotate(-25 70 76)"/><circle cx="50" cy="16" r="10" fill="#8cc17a"/></g><polygon points="50,82 44,92 56,92" fill="#7fb77e"/><ellipse cx="50" cy="54" rx="28" ry="30" fill="#4a9a66"/><path d="M50 26L50 84M24 54L76 54M33 36L67 72M67 36L33 72" stroke="#2f7a4d" stroke-width="3" opacity=".6"/><polygon points="50,40 62,47 62,61 50,68 38,61 38,47" fill="#5fb07d" stroke="#2f7a4d" stroke-width="3"/><circle cx="46" cy="14" r="2" fill="#1d3a52"/><circle cx="54" cy="14" r="2" fill="#1d3a52"/>'),
    mahseer:svg('<g><path d="M74 52L94 36L88 52L94 68Z" fill="#c98a3a"/><ellipse cx="46" cy="52" rx="34" ry="18" fill="#d9a14e"/><path d="M16 48Q46 32 76 48" fill="#9c6b28"/><path d="M38 35L52 22L56 36Z" fill="#c98a3a"/><path d="M14 54Q8 60 12 66" stroke="#8a5a1a" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="24" cy="48" r="5" fill="#fff"/><circle cx="24" cy="48" r="2.6" fill="#1d3a52"/></g>'),
    mudskipper:svg('<g><ellipse cx="52" cy="60" rx="34" ry="14" fill="#8b7355"/><path d="M36 48L66 34L68 48Z" fill="#6b563e"/><ellipse cx="44" cy="68" rx="11" ry="6" transform="rotate(-25 44 68)" fill="#6b563e"/><circle cx="24" cy="42" r="7" fill="#fff" stroke="#6b563e" stroke-width="2"/><circle cx="36" cy="42" r="7" fill="#fff" stroke="#6b563e" stroke-width="2"/><circle cx="24" cy="42" r="3" fill="#1d3a52"/><circle cx="36" cy="42" r="3" fill="#1d3a52"/></g>'),
    clownfish:svg('<g><path d="M76 52L94 38L92 66Z" fill="#ff6b2b"/><ellipse cx="46" cy="52" rx="33" ry="20" fill="#ff7b3a"/><path d="M28 34Q32 52 28 70" stroke="#fff" stroke-width="8" fill="none"/><path d="M50 32Q54 52 50 72" stroke="#fff" stroke-width="8" fill="none"/><path d="M70 38Q72 52 70 66" stroke="#fff" stroke-width="6" fill="none"/><circle cx="20" cy="48" r="4.5" fill="#fff"/><circle cx="20" cy="48" r="2.5" fill="#1d3a52"/></g>'),
    whaleshark:svg('<g><path d="M80 52L96 34L90 52L96 70Z" fill="#2c5d84"/><path d="M10 54C16 32 54 28 82 50C54 72 16 70 10 54Z" fill="#346e9d"/><path d="M12 56C28 68 58 66 80 52C58 60 28 62 12 56Z" fill="#d9eef9"/><path d="M46 34L56 16L62 38Z" fill="#2c5d84"/><g fill="#fff" opacity=".88"><circle cx="34" cy="44" r="2.2"/><circle cx="42" cy="42" r="2.2"/><circle cx="50" cy="44" r="2.2"/><circle cx="38" cy="50" r="2.2"/><circle cx="48" cy="50" r="2.2"/><circle cx="58" cy="48" r="2.2"/><circle cx="66" cy="48" r="2.2"/></g><circle cx="22" cy="50" r="2.6" fill="#1d3a52"/></g>'),
    hab_waterfall:svg('<g><rect x="8" y="10" width="84" height="80" rx="18" fill="#bfe8f7"/><path d="M12 28L34 28L28 78L12 78Z" fill="#6f8090"/><path d="M66 24L88 24L88 78L70 78Z" fill="#6f8090"/><path d="M32 16Q50 22 68 16L64 78L36 78Z" fill="#49b6e6"/><path d="M42 22L40 72M50 20L50 74M58 22L60 72" stroke="#e6f9ff" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="78" rx="34" ry="9" fill="#e6f9ff"/></g>'),
    hab_river:svg('<g><rect x="8" y="10" width="84" height="80" rx="18" fill="#d4f2d8"/><path d="M8 54Q50 42 92 56L92 90L8 90Z" fill="#4ea8de"/><path d="M22 50L22 24M28 52L32 28M74 52L74 26" stroke="#2f855a" stroke-width="4" stroke-linecap="round"/><ellipse cx="22" cy="24" rx="4" ry="9" fill="#744210"/><ellipse cx="74" cy="26" rx="4" ry="9" fill="#744210"/><ellipse cx="52" cy="70" rx="14" ry="6" fill="#68d391"/></g>'),
    hab_mangrove:svg('<g><rect x="8" y="10" width="84" height="80" rx="18" fill="#e6f7ed"/><rect x="8" y="66" width="84" height="24" rx="8" fill="#5299b8"/><path d="M50 28L50 56M50 48Q32 56 24 74M50 48Q68 56 76 74M50 52Q40 62 36 76M50 52Q60 62 64 76" stroke="#7c4d25" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="50" cy="26" r="18" fill="#38a169"/><circle cx="36" cy="30" r="12" fill="#48bb78"/><circle cx="64" cy="30" r="12" fill="#48bb78"/></g>'),
    hab_coral:svg('<g><rect x="8" y="10" width="84" height="80" rx="18" fill="#d9f3fc"/><ellipse cx="50" cy="80" rx="38" ry="10" fill="#f6e0b5"/><path d="M30 78L30 48M30 60L18 46M30 56L40 44" stroke="#f56565" stroke-width="7" stroke-linecap="round"/><path d="M64 78L64 44M64 58L54 44M64 54L76 42" stroke="#ed8936" stroke-width="7" stroke-linecap="round"/><circle cx="48" cy="72" r="12" fill="#9f7aea"/></g>'),
    hab_opensea:svg('<g><rect x="8" y="10" width="84" height="80" rx="18" fill="#1e6091"/><path d="M8 42Q30 32 50 42T92 42L92 90L8 90Z" fill="#184e77"/><path d="M16 36Q34 26 50 36T84 36" stroke="#76c893" stroke-width="3" fill="none" opacity=".4"/><path d="M18 56Q36 46 52 56T84 56" stroke="#90e0ef" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="72" cy="24" r="8" fill="#ffd166"/></g>'),
    hab_seagrass:svg('<g><rect x="8" y="10" width="84" height="80" rx="18" fill="#d4f4fa"/><ellipse cx="50" cy="82" rx="38" ry="9" fill="#f3dfb6"/><g stroke="#2b9348" stroke-width="6" stroke-linecap="round" fill="none"><path d="M26 80Q20 56 28 32"/><path d="M38 80Q44 54 36 28"/><path d="M52 80Q46 52 54 24"/><path d="M66 80Q72 56 64 30"/><path d="M76 80Q82 60 74 40"/></g></g>'),
    rabbitfish:svg('<g><path d="M76 52L92 38L88 52L92 66Z" fill="#d69e2e"/><ellipse cx="46" cy="52" rx="32" ry="19" fill="#ecc94b"/><path d="M26 34L30 22L36 33L42 21L48 33L54 22L60 34L66 24L70 36" fill="none" stroke="#c53030" stroke-width="3.5" stroke-linejoin="round"/><circle cx="22" cy="48" r="4.5" fill="#fff"/><circle cx="22" cy="48" r="2.4" fill="#1d3a52"/></g>'),
    stonefish:svg('<g><path d="M14 66C14 40 38 32 62 38C78 42 88 52 88 66Z" fill="#8d7b68"/><path d="M32 36L36 20L42 35L48 18L54 35L60 22L66 38" fill="none" stroke="#e53e3e" stroke-width="4" stroke-linejoin="round"/><circle cx="28" cy="48" r="5" fill="#fbd38d"/><circle cx="28" cy="48" r="2.5" fill="#1d3a52"/><circle cx="48" cy="56" r="4" fill="#6b5b4b"/><circle cx="66" cy="54" r="5" fill="#6b5b4b"/></g>'),
    lionfish:svg('<g><g stroke="#c53030" stroke-width="4" stroke-linecap="round"><line x1="34" y1="36" x2="22" y2="14"/><line x1="44" y1="34" x2="40" y2="10"/><line x1="54" y1="34" x2="58" y2="10"/><line x1="64" y1="36" x2="76" y2="16"/><line x1="38" y1="66" x2="26" y2="86"/><line x1="52" y1="66" x2="54" y2="88"/></g><ellipse cx="48" cy="52" rx="28" ry="16" fill="#f56565"/><path d="M32 38L32 66M44 36L44 68M56 36L56 68" stroke="#fff" stroke-width="4"/><circle cx="26" cy="48" r="4.5" fill="#fff"/><circle cx="26" cy="48" r="2.3" fill="#1d3a52"/></g>'),
    turtleside:svg('<g><g fill="#52946b"><ellipse cx="42" cy="68" rx="16" ry="7" transform="rotate(-28 42 68)"/><ellipse cx="76" cy="64" rx="11" ry="5" transform="rotate(20 76 64)"/></g><ellipse cx="18" cy="52" rx="11" ry="9" fill="#6ab07c"/><path d="M26 52C28 28 74 28 84 54Z" fill="#3b7a57" stroke="#28593e" stroke-width="3"/><path d="M25 53L85 53" stroke="#e9d8a6" stroke-width="5" stroke-linecap="round"/><circle cx="14" cy="50" r="2.5" fill="#1d3a52"/></g>'),
    bottle:svg('<g><rect x="42" y="12" width="16" height="9" rx="3" fill="#2b6cb0"/><path d="M38 22L62 22L68 34L68 84A6 6 0 0 1 62 90L38 90A6 6 0 0 1 32 84L32 34Z" fill="#90cdf4" stroke="#3182ce" stroke-width="3"/><rect x="34" y="46" width="32" height="16" fill="#3182ce"/><path d="M40 34L40 80" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/></g>'),
    can:svg('<g><rect x="30" y="20" width="40" height="64" rx="8" fill="#e53e3e" stroke="#9b2c2c" stroke-width="3"/><ellipse cx="50" cy="20" rx="20" ry="5" fill="#cbd5e0" stroke="#718096" stroke-width="2"/><path d="M30 44L70 44L70 60L30 60Z" fill="#fff"/></g>'),
    plasticbag:svg('<g><path d="M28 36L28 18L38 18L38 36M62 36L62 18L72 18L72 36" fill="none" stroke="#90cdf4" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 34L78 34L84 78Q50 88 16 78Z" fill="rgba(226,244,255,.88)" stroke="#63b3ed" stroke-width="3"/></g>'),
    foam:svg('<g><polygon points="18,46 50,28 82,46 50,64" fill="#fff" stroke="#a0aec0" stroke-width="3"/><polygon points="18,52 50,68 82,52 74,78 26,78" fill="#edf2f7" stroke="#a0aec0" stroke-width="3"/></g>'),
    milkbox:svg('<g><polygon points="30,32 50,16 70,32" fill="#4299e1" stroke="#2b6cb0" stroke-width="3"/><rect x="30" y="32" width="40" height="54" rx="4" fill="#ebf8ff" stroke="#2b6cb0" stroke-width="3"/><rect x="30" y="48" width="40" height="18" fill="#4299e1"/><path d="M62 18L74 10" stroke="#ecc94b" stroke-width="4" stroke-linecap="round"/></g>'),
    fruit:svg('<g><path d="M26 70Q52 82 76 42Q62 72 28 56Z" fill="#f6e05e" stroke="#d69e2e" stroke-width="3"/><path d="M24 64Q48 88 78 52" fill="none" stroke="#ecc94b" stroke-width="6" stroke-linecap="round"/></g>'),
    leaves:svg('<g><path d="M22 76Q28 32 76 22Q68 68 22 76Z" fill="#ed8936" stroke="#9c4221" stroke-width="3"/><path d="M22 76L66 32M40 58L36 42M52 46L66 48" stroke="#9c4221" stroke-width="3" stroke-linecap="round"/></g>'),
    battery:svg('<g><rect x="42" y="14" width="16" height="8" rx="2" fill="#718096"/><rect x="28" y="22" width="44" height="64" rx="6" fill="#2d3748" stroke="#1a202c" stroke-width="3"/><rect x="28" y="22" width="44" height="24" rx="4" fill="#e53e3e"/><path d="M50 30L50 40M45 35L55 35" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><polygon points="52,52 42,66 50,66 48,78 58,62 50,62" fill="#f6e05e"/></g>'),
    bulb:svg('<g><path d="M38 66L62 66L58 84L42 84Z" fill="#a0aec0" stroke="#4a5568" stroke-width="3"/><circle cx="50" cy="42" r="24" fill="#fefcbf" stroke="#d69e2e" stroke-width="3"/><path d="M44 64L44 46L50 40L56 46L56 64" fill="none" stroke="#d69e2e" stroke-width="3"/></g>'),
    mask:svg('<g><path d="M24 38Q10 38 10 52Q10 66 24 66M76 38Q90 38 90 52Q90 66 76 66" fill="none" stroke="#63b3ed" stroke-width="3.5"/><rect x="22" y="32" width="56" height="40" rx="10" fill="#bee3f8" stroke="#3182ce" stroke-width="3"/><line x1="28" y1="44" x2="72" y2="44" stroke="#63b3ed" stroke-width="2.5"/><line x1="28" y1="52" x2="72" y2="52" stroke="#63b3ed" stroke-width="2.5"/><line x1="28" y1="60" x2="72" y2="60" stroke="#63b3ed" stroke-width="2.5"/></g>')
  });
})();

/* =========================================================================
   2. ข้อมูลทั้ง 7 ด่าน & ลำดับด่าน (แก้ไขเรียงลำดับที่ STAGE_ORDER จุดเดียว)
   ========================================================================= */
function safeStorageGet(k){try{return localStorage.getItem(k)}catch(e){return null}}
function safeStorageSet(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}}
function safeStorageRemove(k){try{localStorage.removeItem(k)}catch(e){}}

let LANG = safeStorageGet('wk_lang') === 'en' ? 'en' : 'th';
const L = (th, en) => LANG === 'en' ? en : th;

/* ลำดับด่านทั้งหมด: แก้ไขเลขด่านเดิมในอาเรย์นี้จุดเดียว ระบบจะเรียงแผนที่ รหัส เกณฑ์คะแนน และตัวเกมตามลำดับทันที */
const STAGE_ORDER=[1,4,2,3,5,6,7];

/* รหัสผ่านประจำลำดับด่าน 1–7 ชุดใหม่ (1 ด่าน ใช้ได้เฉพาะ 1 รหัสประจำด่านนั้นเท่านั้น) */
const STAGE_CODES={1:'6384',2:'2759',3:'8146',4:'5923',5:'3478',6:'9615',7:'4832'};
const STAGE_CATALOG={
 1:{origId:1,icon:'🐟',art:'g1_parrot',zoneNum:1,defaultMax:10,passRate:0.5,
  zone:'โซนจากขุนเขาสู่สายน้ำ',zone_en:'Mountains to Rivers Zone',
  name:'มือปราบปลาเอเลี่ยน',name_en:'Alien Fish Buster',
  desc:'จิ้มเพื่อกำจัดปลาต่างถิ่น ห้ามโดนสัตว์น้ำไทย!',desc_en:'Tap invasive alien fish! Avoid native Thai fish!'},
 2:{origId:2,icon:'🃏',art:'coral',zoneNum:1,defaultMax:10,passRate:0.5,
  zone:'โซนจากขุนเขาสู่สายน้ำ → ชายฝั่ง',zone_en:'Mountains to Coast Zone',
  name:'การ์ดจับคู่บ้านสัตว์น้ำ',name_en:'Aquatic Habitat Match',
  desc:'พลิกไพ่จับคู่การ์ดชื่อสัตว์กับการ์ดถิ่นที่อยู่ 6 ระบบนิเวศ',desc_en:'Flip cards to match 6 aquatic animals with their habitats'},
 3:{origId:3,icon:'🚑',art:'jellyfish',zoneNum:2,defaultMax:6,passRate:0.5,
  zone:'โซนสีสันแห่งท้องทะเล',zone_en:'Colors of the Sea Zone',
  name:'หน่วยแพทย์ฉุกเฉินสัตว์มีพิษ',name_en:'Venomous Marine First-Aid',
  desc:'เลือกอุปกรณ์ กู้ชีพ/รักษา/บรรเทา/ป้องกัน พิษที่เกิดจากสัตว์ทะเล',desc_en:'Choose the right first-aid for jellyfish & venomous fish'},
 4:{origId:4,icon:'🔗',art:'shark',zoneNum:3,defaultMax:16,passRate:0.5,
  zone:'โซนเปิดโลกใต้ทะเล',zone_en:'Underwater World Zone',
  name:'ห่วงโซ่อาหารและวิวัฒนาการ',name_en:'Food Chain & Evolution',
  desc:'พาร์ท 1 เรียงลำดับห่วงโซ่อาหาร ➔ พาร์ท 2 ว่ายน้ำวิวัฒนาการไต่ห่วงโซ่!',desc_en:'Part 1: Order the food chain ➔ Part 2: Swim & evolve up the food chain!'},
 5:{origId:5,icon:'👆',art:'dolphin',zoneNum:3,defaultMax:10,passRate:0.6,
  zone:'โซนเปิดโลกใต้ทะเล',zone_en:'Underwater World Zone',
  name:'จริงหรือมั่ว ชัวร์หรือไม่',name_en:'Ocean Fact or Myth?',
  desc:'ปัดการ์ดซ้าย-ขวา ข้อละ 11 วิ พิสูจน์ความเข้าใจผิดเรื่องทะเล',desc_en:'Swipe Left (Myth) or Right (Fact) within 11s on ocean & shark trivia'},
 6:{origId:6,icon:'⏳',art:'clownfish',zoneNum:4,defaultMax:10,passRate:0.6,
  zone:'โซนพิพิธภัณฑ์ & บ่อสัมผัส',zone_en:'Museum & Touch Pool Zone',
  name:'ท้าความไว 8 วิ! ใช่ปลาหรือไม่',name_en:'8-Sec Speed Quiz: Fish or Not?',
  desc:'แข่งกับนาฬิกาทรายข้อละ 8 วิ! ปัดขวา=จริง ปัดซ้าย=เท็จ',desc_en:'Beat the 8s hourglass! Swipe Right = True Fish, Left = Not a Fish'},
 7:{origId:7,icon:'🐢',art:'turtleside',zoneNum:5,defaultMax:10,passRate:0.5,
  zone:'โซนบ่อเต่าทะเล & อนุรักษ์ทะเล',zone_en:'Sea Turtle & Conservation Zone',
  name:'กู้ภัยเต่าทะเล & ชุมชนไร้ขยะ',name_en:'Sea Turtle Rescue & Zero-Waste',
  desc:'แยกวัสดุ 4 หมวด (ขายง่าย/ขายยาก/ย่อยสลาย/อันตราย) ก่อนเต่ากิน',desc_en:'Sort floating waste into 4 bins before the sea turtle eats it'}
};

function stageCodeOf(id){
  return String(STAGE_CODES[Number(id)]||'');
}


const STAGES_DATA=STAGE_ORDER.map((origId,idx)=>{
  const base=STAGE_CATALOG[origId]||STAGE_CATALOG[1];
  const id=idx+1;
  return Object.assign({},base,{
    id,
    origId,
    get code(){return stageCodeOf(id)}
  });
});

function getStage(id){return STAGES_DATA.find(s=>String(s.id)===String(id))||STAGES_DATA[0]}
function isPrevStagePassed(id){
  const idx=STAGES_DATA.findIndex(s=>String(s.id)===String(id));
  if(idx<=0)return true;
  const prevStage=STAGES_DATA[idx-1];
  const prev=S.stages[prevStage.id];
  return !!(prev&&prev.passed);
}
function getPrevStageId(id){
  const idx=STAGES_DATA.findIndex(s=>String(s.id)===String(id));
  return idx>0 ? STAGES_DATA[idx-1].id : 1;
}
function getNextStageId(id){
  const idx=STAGES_DATA.findIndex(s=>String(s.id)===String(id));
  return (idx>=0 && idx+1<STAGES_DATA.length) ? STAGES_DATA[idx+1].id : null;
}
function countCorePassed(){
  return STAGES_DATA.filter(s=>S.stages[s.id]&&S.stages[s.id].passed).length;
}
function stZone(s){return LANG==='en'?s.zone_en:s.zone}
function stName(s){return LANG==='en'?s.name_en:s.name}
function stDesc(s){return LANG==='en'?s.desc_en:s.desc}
const KEY=(AQ_CFG.storageKey||'waghor_7stage_passport_v10'), PASS_RATE=0.5, SESSION_TTL_MS=8*60*60*1000;
/* เกณฑ์ผ่านรายด่าน: อ้างอิงจาก passRate ของด่านใน STAGE_CATALOG อัตโนมัติ */
const STAGE_PASS=Object.fromEntries(STAGES_DATA.map(s=>[s.id,s.passRate||PASS_RATE]));
function stagePassRate(id){const s=getStage(id);return (s&&s.passRate)||STAGE_PASS[id]||PASS_RATE}
function passOK(id,score,max){return max>0&&score/max+1e-9>=stagePassRate(id)}
function shuffled(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function shuffleNotSolved(a,isSolved){
  let res=shuffled(a);
  for(let k=0;k<8&&isSolved(res);k++) res=shuffled(a);
  if(res.length>1&&isSolved(res)){const t=res[0];res[0]=res[1];res[1]=t}
  return res;
}
function addPauseTimeout(fn,ms){
  let rem=ms,last=performance.now(),done=false;
  const iv=setInterval(()=>{
    const now=performance.now(),dt=now-last;last=now;
    if(G.paused||G.ended||document.hidden||done)return;
    rem-=dt;
    if(rem<=0){done=true;clearInterval(iv);fn()}
  },40);
  G.timers.push(iv);
  return iv;
}
function addStageCountdown(initialSec,onTick,onEnd,canTick){
  let remMs=initialSec*1000,lastSec=initialSec,last=performance.now(),done=false;
  const iv=setInterval(()=>{
    const now=performance.now(),dt=now-last;last=now;
    if(G.paused||G.ended||document.hidden||done||(canTick&&!canTick()))return;
    remMs=Math.max(0,remMs-dt);
    const sec=Math.ceil(remMs/1000);
    if(sec!==lastSec){lastSec=sec;onTick(sec)}
    if(remMs<=0){done=true;clearInterval(iv);onEnd()}
  },100);
  G.timers.push(iv);
  return iv;
}
const S5_TIME=11000; /* เวลาต่อข้อของด่าน 5 (มิลลิวินาที) */
const S6_TIME=8000; /* เวลาต่อข้อของด่าน 6 (มิลลิวินาที) */
/* เวลาแสดงเฉลย = 2.5 วิ + 0.04 วิ/ตัวอักษร (ขั้นต่ำ 5 วิ สูงสุด 8 วิ) */
function revealMs(text){return Math.max(5000,Math.min(8000,2500+40*String(text||'').length))}
/* เปลี่ยนท้ายการ์ดเป็นปุ่ม "ข้อต่อไป" มีแถบเวลา เด้งอัตโนมัติ (หยุดเมื่อ pause และอิงเวลาจริง) */
function startReveal(gd,card,text,isLast,advance){
  const total=revealMs(text);let remain=total,done=false,last=performance.now();
  gd.className='next-btn';gd.setAttribute('role','button');
  gd.innerHTML='<i class="next-fill"></i><span class="next-txt"></span>';
  const fill=gd.querySelector('.next-fill'),txt=gd.querySelector('.next-txt');
  const refresh=()=>{txt.textContent=L(isLast?'ดูผลสรุป 🏁':'ข้อต่อไป ➡️',isLast?'See Results 🏁':'Next ➡️')+' ('+Math.max(0,Math.ceil(remain/1000))+')'};
  let iv=null;
  const go=()=>{if(done)return;done=true;clearInterval(iv);advance()};
  const unlockAt=Date.now()+700; /* กันแตะ/ปล่อยนิ้วหลังปัดแล้วข้ามเฉลยโดยไม่ตั้งใจ */
  const tap=e=>{if(e&&e.stopPropagation)e.stopPropagation();if(Date.now()<unlockAt)return;go()};
  gd.onclick=tap;card.onclick=tap;
  iv=setInterval(()=>{
    const now=performance.now(),dt=now-last;last=now;
    if(G.paused||G.ended||document.hidden||done)return;
    remain-=dt;fill.style.width=Math.min(100,100*(1-Math.max(0,remain)/total))+'%';refresh();
    if(remain<=0)go();
  },80);
  G.timers.push(iv);refresh();
  return {refresh};
}
function medNote(){return '<div style="margin-top:10px;padding:8px 10px;border-radius:12px;background:#fff0f3;border:2px solid #ff5d73;color:#7a1b2b;font-size:.9rem">'+L('⚠️ <b>ไม่ใช่คำแนะนำทางการแพทย์</b> หากอาการรุนแรง โทร <b>1669</b> ทันที · ใช้น้ำอุ่นที่ทนได้ประมาณ 40-45°C ห้ามร้อนจนลวกผิว และพบแพทย์เสมอหากปวดมากหรือบวมลามขึ้น','⚠️ <b>Not medical advice.</b> For severe symptoms call <b>1669</b> (Thailand emergency medical services) immediately · Use only bearable warm water (about 40-45°C) to avoid scalding, and always see a doctor if pain is severe or swelling spreads.')+'</div>'}


/* =========================================================================
   3. ระบบบันทึกพาสปอร์ต (localStorage) & กฎการปลดล็อกด้วยรหัส 4 หลัก
   ========================================================================= */
function createDefaultState(){
  const st={}, firstId=STAGES_DATA[0].id;
  STAGES_DATA.forEach(s=>{
    st[s.id]={unlocked:s.id===firstId,passed:false,score:0,max:s.defaultMax||10};
  });
  const now=Date.now();
  return {
    version:10,
    orderSig:STAGE_ORDER.join(','),
    name:'',
    school:'',
    rated:false,
    fbStar:0,
    sessionId:'',
    sessionStarted:false,
    activeView:'viewStart',
    activeStageId:firstId,
    createdAt:now,
    updatedAt:now,
    stages:st
  };
}
let sessionExpiredOnLoad=false;
let S=load();
function load(){
  try{
    const raw=safeStorageGet(KEY);
    if(raw){
      const d=JSON.parse(raw);
      const now=Date.now();
      const lastActive=Number(d&&(d.updatedAt||d.createdAt)||0);
      const isExpired=!lastActive || (now-lastActive)>SESSION_TTL_MS;
      const isValidOrder=d && d.orderSig===STAGE_ORDER.join(',') && d.stages && typeof d.stages==='object';
      if(isExpired){
        sessionExpiredOnLoad=true;
        safeStorageRemove(KEY);
      }else if(isValidOrder){
        const base=createDefaultState();
        base.name=typeof d.name==='string'?d.name.slice(0,100):'';
        base.school=typeof d.school==='string'?d.school.slice(0,150):'';
        base.rated=Boolean(d.rated);
        base.fbStar=(Number.isInteger(d.fbStar)&&d.fbStar>=1&&d.fbStar<=5)?d.fbStar:0;
        base.sessionId=typeof d.sessionId==='string'?d.sessionId.slice(0,60):'';
        base.sessionStarted=Boolean(d.sessionStarted);
        base.activeView=typeof d.activeView==='string'?d.activeView:'viewStart';
        base.activeStageId=Number(d.activeStageId)||STAGES_DATA[0].id;
        base.createdAt=Number(d.createdAt)||now;
        base.updatedAt=lastActive;
        const firstId=STAGES_DATA[0].id;
        STAGES_DATA.forEach(s=>{
          const savedSt=d.stages[s.id];
          if(savedSt && typeof savedSt==='object'){
            const maxVal=Math.max(1,Number(savedSt.max)||s.defaultMax||10);
            const scoreVal=Math.max(0,Math.min(maxVal,Number(savedSt.score)||0));
            const passedVal=Boolean(savedSt.passed)||passOK(s.id,scoreVal,maxVal);
            base.stages[s.id]={
              unlocked:s.id===firstId?true:(Boolean(savedSt.unlocked)||passedVal),
              passed:passedVal,
              score:scoreVal,
              max:maxVal
            };
          }
        });
        base.stages[firstId].unlocked=true;
        if(!AQ_REQUIRE_PIN){
          STAGES_DATA.forEach((s,idx)=>{
            if(idx>0){
              const prev=base.stages[STAGES_DATA[idx-1].id];
              if(prev&&prev.passed&&base.stages[s.id]) base.stages[s.id].unlocked=true;
            }
          });
        }
        return base;
      }else{
        safeStorageRemove(KEY);
      }
    }
  }catch(e){
    safeStorageRemove(KEY);
  }
  return createDefaultState();
}
function save(){
  try{
    if(!S || typeof S!=='object') S=createDefaultState();
    S.version=10;
    S.orderSig=STAGE_ORDER.join(',');
    S.updatedAt=Date.now();
    if(!S.createdAt) S.createdAt=S.updatedAt;
    safeStorageSet(KEY,JSON.stringify(S));
  }catch(e){}
}
function checkSessionExpiry(){
  try{
    if(!S || !S.updatedAt) return false;
    if((Date.now()-Number(S.updatedAt))>SESSION_TTL_MS){
      safeStorageRemove(KEY);
      S=createDefaultState();
      window.staffAuthOk=false;
      curFbStar=0;
      const nmEl=document.getElementById('nmName');if(nmEl)nmEl.value='';
      const cmEl=document.getElementById('fbComment');if(cmEl)cmEl.value='';
      const csEl=document.getElementById('certSchool');if(csEl)csEl.value='';
      const cnEl=document.getElementById('certName');if(cnEl)cnEl.value='';
      renderMap();renderStart();
      go('viewStart');
      toast(L('⏰ ข้อมูลความคืบหน้าหมดอายุหลังครบ 2 ชั่วโมง เริ่มรอบใหม่เรียบร้อยแล้ว','⏰ Progress expired after 2 hours. Ready for a new session!'));
      return true;
    }
  }catch(e){}
  return false;
}
function resetAll(){
  sfx.tap();
  document.getElementById('resetModal').classList.add('show');
}
function closeResetModal(){
  sfx.tap();
  document.getElementById('resetModal').classList.remove('show');
}
function confirmResetAll(){
  sfx.reset();
  document.getElementById('resetModal').classList.remove('show');
  window.staffAuthOk=false;
  curFbStar=0;
  const nmEl=document.getElementById('nmName');if(nmEl)nmEl.value='';
  const cmEl=document.getElementById('fbComment');if(cmEl)cmEl.value='';
  const csEl=document.getElementById('certSchool');if(csEl)csEl.value='';
  const cnEl=document.getElementById('certName');if(cnEl)cnEl.value='';
  safeStorageRemove(KEY);
  S=createDefaultState();
  save();
  renderMap();
  renderStart();
  askName();
  toast(L('ล้างข้อมูลและเริ่มผจญภัยใหม่เรียบร้อยแล้ว 🔄','Progress reset! Starting a fresh adventure 🔄'));
}

/* =========================================================================
   4. ระบบเสียงเอฟเฟกต์ (Web Audio API + Earshot Embedded Audio Pack)
   ========================================================================= */
let AC,MG,WV,NB,SND=safeStorageGet('wk_snd')!=='0',lastPop=0,lastEl=null,lastXY=[innerWidth/2,innerHeight/2];
const _EAR_ROLES={"tap":["tap_chip_04"],"pop":["tap_chip_04"],"ok":["ok_1","ok_2","ok_3"],"bad":["bad_1","bad_2"],"tick":["tick_1","tick_2","tick_3"],"flip":["flip_1","flip_2","flip_3"],"stamp":["stamp_1","stamp_2"],"win":["win"],"lose":["lose"],"reset":["admin_reset"],"ambience":["ambience_underwater"],"adminOpen":["admin_open"],"adminSave":["admin_save"]};
const _EAR_B64={"tap_chip_04":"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","ok_1":"../shared/aquaquest/ear-ok_1.mp3?v=1","ok_2":"../shared/aquaquest/ear-ok_2.mp3?v=1","ok_3":"../shared/aquaquest/ear-ok_3.mp3?v=1","bad_1":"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o/+x25nYPATTYHfOIG4OITQhD0HtCKEJLAEAkKJQuGklJvR4rPksIkuQpd5QG8xydAoMQ+OAqWss8sz79I4th1NoGg0h7Rp1hKWRPXNliQddYRS4LJc8eE8i47p6l0IM7JJ/awBWUDApcsWXaRsoWCY/ARS0lGCI+Uup5jZ9Qcs3I0KWkJITCdkKkQYg//uUZOMAAmAYSmHsGNBN5MksMMNKC2UZHwekZcFrI2Pgww1QznjSzAogmeWgKlyxaq9oNlWJWHwo8eLuGPWdJoIk0grGIa4ed1x5hKeOfFJDQSUBCEOTM1YOpY76BNLRE0GJ5DOqjUTltLobr5V9iV06KNI4FYk+YRLVpa4UBLY/U0oVUWr6kfykeozXRVg5ZkseWt22ehOg9oNZKNYJj0s2tTKUFjyXFQBxoVQqOqRydHvR5GdMc11a8hJx8rUlKaMkdzqUodZvJdj1X1RhR+5ZLt2EZNabykKnqqEr3ixx03bBbnonVul6illJO93t/C5zf//+b03X8/+HcQAAZVVVqLCWqnIoTQnhJaG+qCn7/Jt0vm4iuP7lic7/xhRUX/Cf7SXhXgKCumg7lvj/9N//4dFY/gyFljFf40V138K+FRf/ppUl0cg+AqHoMFVTkkjSMkVErokkpTUBOMwUTDCijCk1DCrS6sP4dXywFy9v/UvgoSkjx2DIw9VIiWNG//uUZOkBEmojR8HsGFBX48joJMN2Cry/FMeYa8FPECKUwwz5yxVryoSPCK+yJbOFfDYaPJrdJFbxj1ukW97Wo3ajEvIKjHdOSA9480IMajmy4B8MfC2DC8yEAxy2iAtR1bTCVElg1yMPaw3dmLMmYs+aq3RpbkOPCnddp4XofeHHuUtLYhUQoUqCQRoYJjqYLLS1TKUVUSX2wBnbTG/aczlgTMWqM/Zgz9hSVSNqAovqMgKg03Et09GEYIisABQGBUDhsgI0COa/5kZemrKCBgpVV+gaqq/////aaaPWppqqq9er///5VXTTSB1VVXXYqqqppppoqqqqTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uUZO+BQlQPw0jBEcpRZPfwMMMcD6ikSMznAAD7iU0YkI0pVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV","bad_2":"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","tick_1":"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fpHRzeY3ogJw9nRQ3Jask0obGGqA//uUZOmAAxlAyEHmGzJQ5BlcPYNICsipJWeYa4FOD+Rg8w1wUPh4GCYsLhE8PEbxQqWeEaZsSgoJjaCYWaNGLHJCkUZnlprOutVDu5TWcJDtTH1Lb7i6ovFY3p0i0p6d0wjpigqmjvCtGkVSvscWdVHbjqqUjZZljzhmE5rmSV9EGE9R8b6fx0Cm8pd02k2XruISh0zse/t8LLhf95d/7+bEOer//v1mcm/+hsAgAFgNIWqYJWGUguprQYneOeBRUJjEUgHBBq4KHBz1ubox46NGwzexUukvAzvutjKDPRr0mxU2/FU3FNrLBS/Kd2af+PMXWM5T4Prl1/K9Uc/v2vV9SYbPTEGS8PxJIQ/MsPlYAyok8U/OCny8JFxJQCWRlFto2Zyqk/CjNS63Gqw9gozrw4uspfT1XLhhkhwU+xJLKb0Fdl4KTJJjuDTcn/VPK7j/1+zeNmmyiv+C40k/8QEASZ1FakoKvN8FThqWjVVWBYaxjZk9YzHeebGFJQok//uUZOiBAp0hSFmDFLBTIekbGek0CtBtGKeYa4likiMUl40RBRECh4FVkMFRh2y8sPDT4iJSZGtx75ZR5ddbjtNKVWHdYx8A/kqnoElQyxIOnSwSeiwYBSIukJI6QWF/hIC+oWFboTARKsk9ZEJgIke/xYCo/hUl/CTKQlZ7ZUKGmGSN3rc1tkIuIZxIyOMquaQ767AxAoKCQdYZQ1y+oYCGQdWpNlZSPNQ0dKg6taM1Jv1hq1+Q1h2MFBkO262MrP/zLe5Udv/RVZyorGX/1Yys5QyDn+lmW/6EsqpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//uUZOqIAsgtwoGGGuJGgwipGeMyBtgA9SCMTeFrqxxA8Yo5qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq","tick_2":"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","tick_3":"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","flip_1":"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FhXw1pUgz1JovWXDf/7MAEgACjNmihxFWqE1WGv6k1IwoJBQUTDKU/WHYzH6/PKGvGC0jWGv//w11+GvW1zJqXdqX//9Jgzk3KTQ8///hrDrZcPXsNYZMe3KRqGBGrF5WtVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uURKcP8sFVvxEhHmJSKsgJGCMQAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV","flip_2":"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y1VNPPyZWCggTq1z59zJrJS8mUFA9jyT/0kQELB79V/LBIVOYpxZns1t+KpAIAABkEEwMDA01phIwNZl3xIiKFHgmNFRT+jwq3inURGdbEhJnF/8U60YCFzOoiMb+KivoFVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uUZI+P8jIpN4DGGnA1gdc6CCYOAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV","flip_3":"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","stamp_1":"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","stamp_2":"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8zLX/8yEyMxx//uUZLsM5K1fvJvZavBDxtgRaWJcEx1+6i9qRcFXoF7FzLQ4pDuOP60I4QkSwONZQnqiuFxECaeSaFM3jhouKsUOHoPE2EALQwkBE9OOwgyowJTpH1S3mz5fV0HzB+p/Jzetvl38mP+d/mL/1P/j79P2/T+j9FUAFJTw4iIg+9So0sO0z+N0iMwv0FAHWqXmTuUrYKspOpQJnUjZyrKLACl8R2FYkunYfUh5r/SK9DlA9MqnQevVNAfF7FRbwhLeR0OAiHeEJb4jF/hCMfKg5/hCMfnAKGX86wDmf+oOW/7kf+o6A5//hCLf/1GrAIkE5mkURheifPyHa8hllGbsaltRGBlmBoJVEFRooN0nCEBXKoSXCBoMmKjeIgQqKP5UHSP18w5U16FmeHBZH3thtrKVdRpXWcMakJzSo0JVAUMsjjgu8DQ7x0t8Bz/B031Bc/2Ggab8VDPzbi0NN/kHT+gQnN6tqEAQE//ikY/EYBJSUZwPIb+hnAGZhoQWVUqG//uUZISMw7FgPJusPDCBSxdTbeeIBhge7m3tIFG0oJsJxgpY6QtdXLZERVyVAUlx3LdDP9vO1u2O1P2u1fO/+d+v9AAAMZ7hhxFDGZGuauEJkUoGJwUYLAiLqzUqmtsYZO1Fti9rNGHNNLnLXVzMWn1JgARcHZ6F1olLwakEfSUqttatU+vZ9eNcqPKwYjzWwEGJ+XooCR9DgJDcqiUfzBhy/Mj/Q0CHL/7fLJ+KnfqVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUINpVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uUZFMP8AUAgAAgAAgBoBAAPAABAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV","win":"../shared/aquaquest/ear-win.mp3?v=1","lose":"../shared/aquaquest/ear-lose.mp3?v=1","admin_reset":"../shared/aquaquest/ear-admin_reset.mp3?v=1","ambience_underwater":"../shared/aquaquest/ear-ambience_underwater.mp3?v=1","admin_open":"../shared/aquaquest/ear-admin_open.mp3?v=1","admin_save":"../shared/aquaquest/ear-admin_save.mp3?v=1"};
const _EAR_BUF={},_EAR_DEC={},_EAR_CUR={};
function _b64ToAb(b64){const bin=atob(b64),len=bin.length,u8=new Uint8Array(len);for(let i=0;i<len;i++)u8[i]=bin.charCodeAt(i);return u8.buffer}
function _decodeEar(key){
  if(_EAR_BUF[key]||_EAR_DEC[key]||!_EAR_B64[key]||!ctx())return;
  _EAR_DEC[key]=true;
  const val=_EAR_B64[key];
  if(/^(?:\.\.?\/|https?:|data:)/.test(val)){
    fetch(val).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();})
      .then(ab=>AC.decodeAudioData(ab,buf=>{_EAR_BUF[key]=buf},()=>{_EAR_DEC[key]=false}))
      .catch(()=>{_EAR_DEC[key]=false});
    return;
  }
  try{AC.decodeAudioData(_b64ToAb(val),buf=>{_EAR_BUF[key]=buf},()=>{_EAR_DEC[key]=false})}catch(e){_EAR_DEC[key]=false}
}
function _primeEarshot(){if(!ctx())return;Object.keys(_EAR_B64).forEach(_decodeEar)}
function _playEar(role,vol=.85){
  if(!SND||!ctx())return false;
  const list=_EAR_ROLES[role];if(!list||!list.length)return false;
  const idx=(_EAR_CUR[role]||0)%list.length;_EAR_CUR[role]=idx+1;
  const key=list[idx];
  const buf=_EAR_BUF[key]||list.map(k=>_EAR_BUF[k]).find(Boolean);
  if(!buf){_decodeEar(key);return false}
  try{
    const s=AC.createBufferSource(),g=AC.createGain();
    s.buffer=buf;if(role==='tap'||role==='pop')s.playbackRate.value=.98+Math.random()*.04;g.gain.value=vol;
    s.connect(g).connect(MG);s.start(0);
    return true;
  }catch(e){return false}
}
function ctx(){try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();if(!MG){MG=AC.createGain();MG.connect(AC.destination)}return AC}catch(e){}}
function tone(f,d=.12,type='sine',v=.2,delay=0,f2){
  if(!SND||!ctx())return;
  try{const o=AC.createOscillator(),g=AC.createGain(),t=AC.currentTime+delay;
    o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d*.8);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.01);g.gain.exponentialRampToValueAtTime(.001,t+d);
    o.connect(g).connect(MG);o.start(t);o.stop(t+d+.02)}catch(e){}
}
function noiseBuf(){if(!NB){NB=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const a=NB.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1}return NB}
let BGT=0,_ambSrc=null,_ambGain=null,_ambWatch=0;
function _syncAmbience(){
  if(!AC||!_ambGain)return;
  const on=SND&&!document.hidden&&!(typeof _curBgm!=='undefined'&&_curBgm);
  try{_ambGain.gain.setTargetAtTime(on?.22:0,AC.currentTime,.18)}catch(e){}
}
function _stopAmbience(){
  if(_ambWatch){clearInterval(_ambWatch);_ambWatch=0}
  if(_ambSrc){try{_ambSrc.stop()}catch(e){}_ambSrc=null}
  if(_ambGain){try{_ambGain.disconnect()}catch(e){}_ambGain=null}
  if(BGT){clearTimeout(BGT);BGT=0}
}
function waves(){ // ดนตรีพื้นหลังวนลูป (bed/playful) พร้อมลดเสียงอัตโนมัติเมื่อเข้าด่านที่มีเพลงเฉพาะ
  if(!SND||!ctx())return;
  _primeEarshot();
  if(_ambSrc){_syncAmbience();return}
  const key=_EAR_ROLES.ambience[0],buf=_EAR_BUF[key];
  if(!buf){
    if(!BGT)BGT=setTimeout(()=>{BGT=0;if(SND)waves()},320);
    return;
  }
  try{
    const s=AC.createBufferSource(),g=AC.createGain();
    s.buffer=buf;s.loop=true;
    // ตัด padding หัว-ท้าย MP3 เล็กน้อยให้วนลูปเนียนไร้รอยต่อ
    s.loopStart=0.026;s.loopEnd=Math.max(1,buf.duration-0.026);
    g.gain.value=0;
    s.connect(g).connect(MG);s.start(0,s.loopStart);
    _ambSrc=s;_ambGain=g;
    _syncAmbience();
    if(!_ambWatch&&!document.hidden)_ambWatch=setInterval(_syncAmbience,250);
  }catch(e){}
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    if(_ambWatch){clearInterval(_ambWatch);_ambWatch=0}
    _syncAmbience();
  }else if(SND&&_ambSrc){
    _syncAmbience();
    if(!_ambWatch)_ambWatch=setInterval(_syncAmbience,250);
  }
});
function toggleSnd(){
  SND=!SND;safeStorageSet('wk_snd',SND?'1':'0');updSnd();
  if(SND){_primeEarshot();waves();sfx.pop()}else{_stopAmbience()}
}
function updSnd(){
  const sb=document.getElementById('sndBtn');
  if(!sb)return;
  sb.textContent=SND?'🔊':'🔇';
  sb.setAttribute('aria-label',SND?'ปิดเสียง':'เปิดเสียง');
  sb.setAttribute('aria-checked',SND?'true':'false');
  document.getElementById('sndNote').textContent=SND?'🔊 เกมนี้มีเสียงประกอบ · แตะปุ่มลำโพงมุมขวาบนเพื่อปิดเสียง':'🔇 ปิดเสียงอยู่ · แตะปุ่มลำโพงมุมขวาบนเพื่อเปิดเสียง';
}
const fx={
  vib(p){try{navigator.vibrate&&navigator.vibrate(p)}catch(e){}},
  burst(x,y,n,list,spread,dur,fall){
    for(let i=0;i<n;i++){
      const s=document.createElement('span');s.textContent=list[i%list.length];
      Object.assign(s.style,{position:'fixed',left:x+'px',top:y+'px',zIndex:99,pointerEvents:'none',fontSize:(12+Math.random()*10)+'px',marginLeft:'-8px'});
      document.body.appendChild(s);
      const dx=(Math.random()-.5)*2*spread,dy=-(30+Math.random()*spread);
      s.animate([{transform:'translate(0,0) scale(.4)',opacity:1},
        {transform:`translate(${dx}px,${dy}px) scale(1.1) rotate(${dx}deg)`,opacity:1,offset:.5},
        {transform:`translate(${dx*1.2}px,${dy+fall}px) scale(.6) rotate(${dx*2}deg)`,opacity:0}],{duration:dur*1000,easing:'ease-out'}).onfinish=()=>s.remove();
    }
  },
  ok(){
    fx.vib(30);
    const e=lastEl&&document.contains(lastEl)?lastEl:null;let x=lastXY[0],y=lastXY[1];
    if(e){
      if(e.matches('.btn,.choice-chip,.stage')){if(window.wgAnimate)window.wgAnimate(e,'bounce');}
      const r=e.getBoundingClientRect();x=r.left+r.width/2;y=r.top+r.height/2;
    }
    fx.burst(x,y,7,['⭐','✨','🌟'],55,.95,-10);
  },
  bad(){fx.vib([40,50,40])}
};
// Fallback สังเคราะห์กรณีบัฟเฟอร์เสียงยังถอดรหัสไม่เสร็จในเสี้ยววินาทีแรก
function bloop(f0,f1,d=.1,v=.2,delay=0){const r=(.93+Math.random()*.14)*.62;tone(f0*r,d*1.15,'sine',v*.55,delay,f1*r)}
const popSnd=()=>{const n=performance.now();if(n-lastPop<80)return;lastPop=n;if(!_playEar('pop',.8))bloop(380,900,.09,.26)};
const tapSnd=()=>{const n=performance.now();if(n-lastPop<60)return;lastPop=n;if(!_playEar('tap',.75))bloop(380,900,.09,.26)};
const sfx={
  pop:popSnd,tap:tapSnd,
  ok:()=>{if(!_playEar('ok',.82)){bloop(500,1100,.13,.22);bloop(750,1650,.16,.17,.09)}fx.ok()},
  bad:()=>{if(!_playEar('bad',.75)){bloop(420,190,.26,.24);bloop(300,150,.22,.14,.12)}fx.bad()},
  tick:()=>{if(!_playEar('tick',.55))bloop(700,1000,.05,.08)},
  flip:()=>{if(!_playEar('flip',.78))bloop(300,520,.07,.14)},
  win:()=>{if(!_playEar('win',.88))[523,659,784,1047].forEach((f,i)=>bloop(f*.7,f*1.5,.2,.2,i*.12))},
  lose:()=>{if(!_playEar('lose',.82))[392,330,262].forEach((f,i)=>bloop(f*1.2,f*.6,.3,.2,i*.18))},
  reset:()=>{if(!_playEar('reset',.82))bloop(420,180,.22,.22)},
  adminOpen:()=>{if(!_playEar('adminOpen',.82))bloop(420,960,.14,.2)},
  adminSave:()=>{if(!_playEar('adminSave',.82)){bloop(520,1040,.12,.2);bloop(780,1560,.14,.16,.08)}},
  stamp:()=>{ // "ตึก"
    if(_playEar('stamp',.92))return;
    tone(150,.22,'sine',.5,0,45);tone(90,.12,'triangle',.35);
    if(!SND||!ctx())return;
    const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain(),t=AC.currentTime;
    s.buffer=noiseBuf();f.type='lowpass';f.frequency.value=900;g.gain.setValueAtTime(.3,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);
    s.connect(f).connect(g).connect(MG);s.start(t);s.stop(t+.1);
  }
};
addEventListener('pointerdown',e=>{
  lastXY=[e.clientX,e.clientY];lastEl=e.target.closest&&e.target.closest('.btn,.choice-chip,.stage,.mcard,.s7-bin,.fish');
  if(SND)_primeEarshot();
  if(lastEl&&lastEl.matches('.btn,.stage'))sfx.pop();
  if(SND)waves();
},true);
/* ===== เพลงประจำด่าน 1,2,3,5,6 (สังเคราะห์ด้วยโค้ด ไม่มีไฟล์เสียง) ===== */
const _mf=n=>440*Math.pow(2,(n-69)/12);
const _arp=(c,idx,gap)=>{const a=Array(16).fill(0);idx.forEach((k,i)=>a[i*gap]=c[k]);return a};
const _root=(n,at)=>{const a=Array(16).fill(0);at.forEach(i=>a[i]=n);return a};
const _cat=(...x)=>[].concat(...x);
const BGM={
 s1:{bpm:124,lt:'triangle',ld:1.4,bd:3,lv:.30,bv:.36,hat:'..x.',thump:'x...',
  lead:[72,0,76,0,79,0,76,0,74,0,79,0,76,0,72,0, 69,0,72,0,76,0,72,0,74,0,76,74,72,0,0,0],
  bass:[48,0,0,0,55,0,0,0,53,0,0,0,55,0,0,0, 45,0,0,0,52,0,0,0,50,0,0,0,43,0,0,0]},
 s2:{bpm:92,lt:'sine',ld:3,bd:8,lv:.26,bv:.30,hat:'',thump:'',
  lead:_cat(_arp([84,88,91],[0,1,2,1,0,1,2,1],2),_arp([81,84,88],[0,1,2,1,0,1,2,1],2),_arp([77,81,84],[0,1,2,1,0,1,2,1],2),_arp([79,83,86],[0,1,2,1,0,1,2,1],2)),
  bass:_cat(_root(60,[0,8]),_root(57,[0,8]),_root(53,[0,8]),_root(55,[0,8]))},
 s3:{bpm:80,lt:'triangle',ld:3.5,bd:15,lv:.24,bv:.30,hat:'',thump:'',
  lead:_cat(_arp([69,72,76],[0,1,2,1],4),_arp([65,69,72],[0,1,2,1],4),_arp([72,76,79],[0,1,2,1],4),_arp([67,71,74],[0,1,2,1],4)),
  bass:_cat(_root(57,[0]),_root(53,[0]),_root(60,[0]),_root(55,[0]))},
 s5:{bpm:108,lt:'triangle',ld:.35,bd:1.2,lv:.34,bv:.34,hat:'..x.',thump:'',
  lead:[72,0,0,76,0,0,79,0,76,0,0,72,0,74,0,0, 69,0,0,72,0,0,76,0,74,0,0,71,0,72,0,0],
  bass:[48,0,0,0,0,0,48,0,53,0,0,0,0,0,55,0, 45,0,0,0,0,0,45,0,43,0,0,0,0,0,43,0]},
 s6:{bpm:130,lt:'square',ld:.6,bd:1.1,lv:.12,bv:.30,hat:'x.x.x.x.',thump:'x...',
  lead:[76,0,0,0,79,0,0,0,76,0,0,0,74,0,72,0, 71,0,0,0,74,0,0,0,71,0,0,0,69,0,0,0],
  bass:[57,0,57,0,57,0,57,0,57,0,57,0,57,0,57,0, 53,0,53,0,53,0,53,0,55,0,55,0,55,0,55,0]}
};
let _curBgm=null;
function stageBgm(cfg){
  if(_curBgm){_curBgm();_curBgm=null}
  if(!ctx())return;
  const g=AC.createGain();g.gain.value=0;g.connect(MG);
  const steps=cfg.lead.length,sd=60/(cfg.bpm*4);
  let step=0,next=AC.currentTime+.08,timer=null,alive=true;
  const hit=(p,s)=>p&&p[s%p.length]==='x';
  function note(n,t,d,type,v,lp){
    const o=AC.createOscillator(),e=AC.createGain(),f=AC.createBiquadFilter();
    o.type=type;o.frequency.value=_mf(n);f.type='lowpass';f.frequency.value=lp;
    e.gain.setValueAtTime(.0001,t);e.gain.exponentialRampToValueAtTime(v,t+.012);e.gain.exponentialRampToValueAtTime(.0001,t+d);
    o.connect(f);f.connect(e);e.connect(g);o.start(t);o.stop(t+d+.03);
  }
  function hat(t,v){
    const s=AC.createBufferSource(),f=AC.createBiquadFilter(),e=AC.createGain();
    s.buffer=noiseBuf();f.type='highpass';f.frequency.value=6500;
    e.gain.setValueAtTime(v,t);e.gain.exponentialRampToValueAtTime(.0001,t+.04);
    s.connect(f);f.connect(e);e.connect(g);s.start(t);s.stop(t+.05);
  }
  function thump(t,v){
    const o=AC.createOscillator(),e=AC.createGain();
    o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(48,t+.12);
    e.gain.setValueAtTime(v,t);e.gain.exponentialRampToValueAtTime(.0001,t+.16);
    o.connect(e);e.connect(g);o.start(t);o.stop(t+.18);
  }
  function sched(){
    if(!alive)return;
    const on=SND&&!G.paused&&!G.ended&&!document.hidden;
    try{g.gain.setTargetAtTime(on?.10:0,AC.currentTime,.1)}catch(e){}
    if(!on){next=Math.max(next,AC.currentTime+.05);return}
    while(next<AC.currentTime+.15){
      const t=Math.max(AC.currentTime,next),s=step%steps;
      try{
        const b=cfg.bass[s%cfg.bass.length];if(b)note(b,t,sd*cfg.bd,'sine',cfg.bv,700);
        const l=cfg.lead[s];if(l)note(l,t,sd*cfg.ld,cfg.lt,cfg.lv,2600);
        if(hit(cfg.hat,s))hat(t,.12);
        if(hit(cfg.thump,s))thump(t,.45);
      }catch(e){}
      next+=sd;step++;
    }
  }
  function stop(){
    alive=false;clearInterval(timer);
    try{g.gain.setTargetAtTime(0,AC.currentTime,.05)}catch(e){}
    setTimeout(()=>{try{g.disconnect()}catch(e){}},400);
  }
  timer=setInterval(sched,25);G.timers.push(timer);
  (G.cleanups=G.cleanups||[]).push(stop);
  _curBgm=stop;
}
document.addEventListener('visibilitychange',()=>{if(AC)document.hidden?AC.suspend():SND&&AC.resume()});
updSnd();

/* =========================================================================
   5. ระบบนำทาง, สลับภาษา (TH/EN) และแผนที่ 7 ด่าน
   ========================================================================= */
function syncSndNoteLang(){
  const n=document.getElementById('sndNote');
  const sb=document.getElementById('sndBtn');
  if(sb){
    sb.setAttribute('aria-label',LANG==='en'?(SND?'Mute sound':'Unmute sound'):(SND?'ปิดเสียง':'เปิดเสียง'));
    sb.setAttribute('aria-checked',SND?'true':'false');
  }
  if(!n)return;
  if(LANG==='en'){
    n.textContent=SND?'🔊 Sound: On (Tap 🔊 top-right to mute)':'🔇 Sound: Off (Tap 🔇 top-right to unmute)';
  }else{
    n.textContent=SND?'🔊 เสียงประกอบ: เปิด (แตะปุ่มมุมขวาบนเพื่อปิด)':'🔇 เสียงประกอบ: ปิด (แตะปุ่มมุมขวาบนเพื่อเปิด)';
  }
}

// ธงชาติ SVG (อีโมจิธงไม่แสดงบน Windows จึงวาดเอง)
const FLAG_TH='<svg viewBox="0 0 30 20" preserveAspectRatio="none"><rect width="30" height="20" fill="#A51931"/><rect y="3.33" width="30" height="13.34" fill="#fff"/><rect y="6.67" width="30" height="6.66" fill="#2D2A4A"/></svg>';
const FLAG_EN='<svg viewBox="0 0 60 30" preserveAspectRatio="none"><clipPath id="ukA"><path d="M0 0v30h60V0z"/></clipPath><clipPath id="ukB"><path d="M30 15h30v15zv15H0zH0V0zV0h30z"/></clipPath><g clip-path="url(#ukA)"><path d="M0 0v30h60V0z" fill="#012169"/><path d="M0 0l60 30m0-30L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30m0-30L0 30" clip-path="url(#ukB)" stroke="#C8102E" stroke-width="4"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></g></svg>';
function applyStaticLang(){
  document.documentElement.lang = LANG;
  document.title = L('WAGHOR AQUA QUEST ภารกิจพิชิตโลกใต้น้ำ · พิพิธภัณฑ์สัตว์น้ำหว้ากอ','WAGHOR AQUA QUEST: Underwater Adventure · Waghor Aquarium');
  const langInner = `<span class="lg-opt${LANG==='th'?' on':''}"><i class="fl">${FLAG_TH}</i><b>TH</b></span><span class="lg-opt${LANG==='en'?' on':''}"><i class="fl">${FLAG_EN}</i><b>EN</b></span>`;
  ['langBtn','pauseLangBtn'].forEach(id=>{
    const b=document.getElementById(id);
    if(b){
      b.innerHTML = langInner;
      b.setAttribute('aria-label',LANG==='th'?'Switch to English':'Switch to Thai');
    }
  });
  const setTxt=(id,th,en)=>{const el=document.getElementById(id);if(el)el.textContent=L(th,en)};
  const setHtml=(id,th,en)=>{const el=document.getElementById(id);if(el)el.innerHTML=L(th,en)};

  setHtml('stMainTitle','<span style="display:block;letter-spacing:1px;font-size:0.86em">WAGHOR AQUA QUEST</span><span style="display:block;font-size:0.56em;font-weight:600;margin-top:2px;letter-spacing:0.5px">ภารกิจพิชิตโลกใต้น้ำ</span>','<span style="display:block;letter-spacing:1px;font-size:0.86em">WAGHOR AQUA QUEST</span><span style="display:block;font-size:0.56em;font-weight:600;margin-top:2px;letter-spacing:0.5px">Underwater Adventure</span>');
  setTxt('stSubTitle','พิพิธภัณฑ์สัตว์น้ำหว้ากอ','Waghor Aquarium · Prachuap Khiri Khan');
  setTxt('startAdminReportBtn','📊 ดูสรุปผล','📊 Summary');
  setHtml('mapMainTitle','WAGHOR AQUA QUEST<br><span style="font-size:0.82em;font-weight:600">ภารกิจพิชิตโลกใต้น้ำ</span>','WAGHOR AQUA QUEST<br><span style="font-size:0.82em;font-weight:600">Underwater Adventure</span>');
  setTxt('mapSubTitle','พิพิธภัณฑ์สัตว์น้ำหว้ากอ','Waghor Aquarium');
  setTxt('certBtn','🏅 รับเกียรติบัตร (เมื่อผ่านครบ 7 ด่าน)','🏅 Claim Explorer Certificate (Pass all 7 stages)');
  setTxt('resetBtn','🔄 ล้างข้อมูลเริ่มใหม่','🔄 Reset All Progress');

  setTxt('certHeading','🏅 เกียรติบัตรนักสำรวจโลกใต้น้ำ','🏅 Underwater Explorer Certificate');
  setTxt('certNameLbl','ชื่อ-นามสกุล','Full Name');
  const cn=document.getElementById('certName');if(cn)cn.placeholder=L('พิมพ์ชื่อ-นามสกุลของคุณ','Enter your full name');
  setTxt('certSchoolLbl','โรงเรียน / หน่วยงาน','School / Organization');
  const cs=document.getElementById('certSchool');if(cs)cs.placeholder=L('พิมพ์ชื่อโรงเรียน (ไม่บังคับ)','School or organization (optional)');
  setHtml('startWarnBanner','<svg class="nrw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><span class="nrw-t">บันทึกความคืบหน้าอัตโนมัติ</span><span class="nrw-s">หากรีเฟรชกลางด่านจะต้องเริ่มเล่นด่านนั้นใหม่</span></span>','<svg class="nrw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><span class="nrw-t">Progress is auto-saved (expires after 2 hours)</span><span class="nrw-s">Refreshing mid-stage restarts only that stage · Tap Reset for a new player</span></span>');
  setHtml('mapWarnBanner','<svg class="nrw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><span class="nrw-t">บันทึกความคืบหน้าอัตโนมัติ</span><span class="nrw-s">หากรีเฟรชกลางด่านจะต้องเริ่มเล่นด่านนั้นใหม่</span></span>','<svg class="nrw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><span class="nrw-t">Auto-saves your progress (valid for 2 hours)</span><span class="nrw-s">Refreshing mid-stage restarts that stage · Tap "Reset All Progress" for a new player</span></span>');
  setHtml('ulWarnBanner','<svg class="nrw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><span class="nrw-t">ด่านที่ปลดล็อกและคะแนนจะถูกบันทึกไว้</span><span class="nrw-s">หากรีเฟรชกลางด่านจะต้องเริ่มเล่นด่านนั้นใหม่</span></span>','<svg class="nrw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg><span><span class="nrw-t">Unlocked stages & scores are saved for 8 hours</span><span class="nrw-s">Refreshing mid-stage restarts only that stage</span></span>');
  setTxt('certUpdateBtn','✨ อัปเดตชื่อบนเกียรติบัตร','✨ Update Name on Certificate');
  setHtml('certSaveTip','📲 กดปุ่มด้านล่างเพื่อบันทึกเข้ามือถือทันที หรือ <b>แตะค้างที่รูปเกียรติบัตร</b> แล้วเลือก <b>"บันทึกรูปภาพ (Save to Photos)"</b>','📲 Tap the button below to save directly to your phone, or <b>long-press the certificate image</b> and choose <b>"Save to Photos"</b>');
  setTxt('certDlBtn','⬇️ บันทึกเกียรติบัตรเข้าโทรศัพท์','⬇️ Save Certificate to Phone');
  setTxt('certBackBtn','← กลับแผนที่','← Back to Map');

  setTxt('fbHeading','⭐ ขอความกรุณาให้คะแนนความพึงพอใจก่อนรับเกียรติบัตร','⭐ Rate Your Experience Before Claiming Certificate');
  setTxt('fbSubDesc','ยินดีด้วยที่ผ่านครบทั้ง 7 ด่าน! กรุณาให้คะแนนความพึงพอใจ 1-5 ดาว เพื่อเข้าสู่หน้ารับเกียรติบัตร','Congratulations on passing all 7 stages! Please tap 1-5 stars (rating required · written feedback optional) to proceed to your certificate.');
  setTxt('googleFormLinkBtn','📋 แบบประเมินความพึงพอใจ ↗','📋 Official Satisfaction Survey ↗');
  setHtml('fbStarLbl','⭐ ให้คะแนนความพึงพอใจ (1-5 ดาว) <span style="color:#d9384a">*</span>','⭐ Rate Your Satisfaction (1-5 Stars) <span style="color:#d9384a">*</span>');
  setTxt('fbCommentLbl','💬 ข้อเสนอแนะ / ติชม (ไม่บังคับ)','💬 Suggestions & Feedback (Optional)');
  const fbc=document.getElementById('fbComment');if(fbc)fbc.placeholder=L('พิมพ์ข้อเสนอแนะ คำติชม หรือความประทับใจของคุณ (ไม่บังคับ เว้นว่างได้)...','Write your suggestions, comments, or favorite part of the aquarium (optional)...');
  setTxt('fbThanksBox','✅ ส่งคะแนนและข้อเสนอแนะเรียบร้อยแล้ว ขอบคุณที่ร่วมประเมิน 🙏','✅ Rating & feedback sent! Thank you so much! 🙏');
  setTxt('fbSubmitBtn','🏅 ส่งคะแนนและไปรับเกียรติบัตร ➡️','🏅 Submit Rating & Claim Certificate ➡️');
  setTxt('fbBackMapBtn','← กลับแผนที่','← Back to Map');
  if(typeof updateFbStarLabel==='function') updateFbStarLabel();

  setTxt('fbrTitle','📊 ระบบสรุปผลข้อคิดเห็น (Google Sheets)','📊 Feedback Summary (Google Sheets)');
  setTxt('fbrSub','ส่งข้อมูลจากมือถือผู้เล่นเข้า Google Sheets โดยตรง (ไม่เก็บข้อมูลค้างในเครื่องผู้เล่น)','Sends visitor ratings & comments directly to Google Sheets (zero feedback stored on player devices)');
  setTxt('fbrSetupSum','⚙️ ตั้งค่า URL เชื่อมต่อ Google Sheets & โค้ด Apps Script','⚙️ Google Sheets Webhook Setup & Apps Script Code');
  setTxt('fbrWebhookLbl','🔗 Google Apps Script Web App URL (สำหรับรับ-ส่งข้อมูล):','🔗 Google Apps Script Web App URL (Webhook):');
  setTxt('fbrSheetLinkLbl','📗 ลิงก์หน้าตาราง Google Sheet (สำหรับกดเปิดดูตารางโดยตรง):','📗 Google Sheet View URL (Optional direct link):');
  setTxt('fbrTokenLbl','🔑 รหัสลับสำหรับดึงข้อมูล (ADMIN_TOKEN ใน Apps Script):','🔑 Admin Token (ADMIN_TOKEN in Apps Script):');
  setTxt('fbrSaveUrlBtn','💾 บันทึกลิงก์','💾 Save URLs');
  setTxt('fbrCopyScriptBtn','📋 คัดลอกโค้ด Apps Script','📋 Copy Apps Script Code');
  setTxt('fbrFetchCloudBtn','🔄 ดึงข้อมูลล่าสุดจาก Sheet','🔄 Sync Latest Data from Sheet');
  setTxt('fbrRetryBtn','🔄 ลองดึงข้อมูลใหม่','🔄 Retry Sync');
  setTxt('fbrOpenSheetBtn','📗 เปิดตาราง Google Sheet ↗','📗 Open Google Sheet ↗');
  setTxt('fbrMonthLbl','📅 เลือกเดือนที่ต้องการสรุปผล:','📅 Select Month to Summarize:');
  setTxt('fbrCountLbl','ผู้ประเมิน (คน)','Responses');
  setTxt('fbrAvgLbl','คะแนนเฉลี่ย (เต็ม 5 ดาว)','Average Rating (out of 5)');
  setTxt('fbrListHead','💬 รายการข้อเสนอแนะ / ติชมจาก Google Sheet:','💬 Visitor Suggestions & Comments from Google Sheet:');
  setTxt('fbrExportCsvBtn','📥 ดาวน์โหลด Excel (.CSV)','📥 Export Excel (.CSV)');
  setTxt('fbrCopyBtn','📋 คัดลอกสรุป','📋 Copy Summary');
  setTxt('fbrCloseBtn','ปิดหน้าต่าง','Close');

  setHtml('ulDesc','สแกน <b>QR Code</b> ที่ติดไว้ประจำฐานนิทรรศการเพื่อเริ่มภารกิจ','Scan the <b>QR Code</b> posted at this exhibition station to start');
  setTxt('ulScanBtn', qrStream ? '⏹️ ปิดกล้องสแกน' : '📷 เปิดกล้องสแกน QR', qrStream ? '⏹️ Stop Camera' : '📷 Scan QR Camera');
  setTxt('ulPhotoBtn','📸 ถ่ายรูปสแกน QR (สำรอง)','📸 Snap QR Photo (Backup)');
  setTxt('ulOrPinLbl','หรือกรอกรหัสสำรอง 4 หลัก','or enter 4-digit backup PIN');
  setTxt('ulCancelBtn','ยกเลิก','Cancel');
  setTxt('ulSubmitBtn','ปลดล็อกด่าน','Unlock Stage');

  setTxt('nmTitle','ยินดีต้อนรับนักสำรวจ!','Welcome, Young Explorer!');
  setHtml('nmDesc',AQ_REQUIRE_PIN?'ใส่ชื่อของคุณเพื่อเริ่มต้นสำรวจตั้งแต่ <b>โซนจากขุนเขาสู่สายน้ำ</b> และสะสมตราประทับครบ 7 ด่าน':'ใส่ชื่อของคุณเพื่อเริ่มต้นสำรวจตั้งแต่ <b>โซนจากขุนเขาสู่สายน้ำ</b> ผ่านแต่ละด่านเพื่อปลดล็อกด่านถัดไปอัตโนมัติจนครบ 7 ด่าน',AQ_REQUIRE_PIN?'Enter your name to begin exploring from the <b>Mountains to Rivers Zone</b> and collect all 7 stamps!':'Enter your name to begin exploring from the <b>Mountains to Rivers Zone</b> — passing each stage automatically unlocks the next!');
  const nn=document.getElementById('nmName');if(nn)nn.placeholder=L('ชื่อเล่น หรือ ชื่อ-นามสกุล','Nickname or Full Name');
  setTxt('nmSaveBtn','เริ่มผจญภัย 🌊','Start Adventure 🌊');
  setHtml('nmPdpaNote','🔒 <b>การคุ้มครองข้อมูลส่วนบุคคล (PDPA):</b> ข้อมูลชื่อ-นามสกุล หน่วยงาน และคะแนนของท่าน จะถูกนำไปใช้เพื่อออกเกียรติบัตรอิเล็กทรอนิกส์ และสรุปผลสถิติการให้บริการของพิพิธภัณฑ์สัตว์น้ำหว้ากอเท่านั้น','🔒 <b>Privacy Notice (PDPA):</b> Your name, organization, and score will be used solely to issue your electronic certificate and compile service statistics for Waghor Aquarium.');
  setHtml('fbPdpaNote','🔒 <b>การคุ้มครองข้อมูลส่วนบุคคล (PDPA):</b> ข้อมูลชื่อ-นามสกุล หน่วยงาน และคะแนนของท่าน จะถูกนำไปใช้เพื่อออกเกียรติบัตรอิเล็กทรอนิกส์ และสรุปผลสถิติการให้บริการของพิพิธภัณฑ์สัตว์น้ำหว้ากอเท่านั้น','🔒 <b>Privacy Notice (PDPA):</b> Your name, organization, and score will be used solely to issue your electronic certificate and compile service statistics for Waghor Aquarium.');

  setTxt('staffTitle','👩‍🏫 โหมดเจ้าหน้าที่','👩‍🏫 Staff Mode');
  setTxt('staffDesc','ใส่รหัส PIN เพื่อปลดล็อกทุกด่าน หรือจัดการระบบส่งข้อคิดเห็นเข้า Google Sheets','Enter Staff PIN to unlock all stages or open Google Sheets Feedback Summary');
  setTxt('staffCancelBtn','ยกเลิก','Cancel');
  setTxt('staffConfirmBtn','ยืนยัน','Confirm');
  setTxt('staffOpenReportBtn','📊 สรุปผลข้อคิดเห็น / ตั้งค่า Google Sheet','📊 Feedback Summary / Google Sheet Setup');
  setTxt('staffOpenQrBtn','📷 ดู / ดาวน์โหลด QR ทั้ง 7 ด่าน (1:1)','📷 View / Download 7 Stage QR Codes (1:1)');
  setTxt('qrAdmTitle','📷 คลัง QR Code ประจำด่าน (อัตราส่วน 1:1)','📷 Stage QR Code Gallery (1:1 Print Ready)');
  setTxt('qrAdmSub','ขนาดความละเอียดสูง 2000×2000 px สำหรับพิมพ์ติดฐานนิทรรศการโดยภาพไม่แตก','High-res 2000×2000 px PNGs ready to print for exhibition stations.');
  setTxt('qrAdmCloseBtn','ปิดหน้าต่าง','Close');

  setTxt('pauseTitle','พักการผจญภัยชั่วคราว','Adventure Paused');
  setTxt('pauseLangLbl','🌐 เปลี่ยนภาษา:','🌐 Language:');
  setTxt('pauseSub','เวลาในด่านถูกหยุดไว้ชั่วคราว สามารถเดินชมตู้ปลาจริงก่อนแล้วค่อยกลับมาเล่นต่อได้ทุกเมื่อ','Stage timer is paused. Feel free to explore the real aquarium tank and resume whenever you are ready!');
  setTxt('pauseResumeBtn','▶️ เล่นต่อจากเดิม','▶️ Resume Game');
  setTxt('pauseRestartBtn','🔄 เริ่มด่านนี้ใหม่','🔄 Restart Stage');
  setTxt('pauseExitBtn','🗺️ กลับหน้าแผนที่พาสปอร์ต','🗺️ Back to Passport Map');
  setTxt('hudPauseBtn','⏸️ พัก','⏸️ Pause');
  setTxt('hudExitBtn','ออก','Exit');

  setTxt('rstTitle','ล้างความคืบหน้าทั้งหมด?','Reset All Progress?');
  setTxt('rstDesc','ต้องการล้างตราประทับและคะแนนทั้งหมด แล้วเริ่มผจญภัยใหม่ตั้งแต่ด่านที่ 1 ใช่ไหม?','Clear all collected stamps and scores and start over from Stage 1?');
  setTxt('rstCancelBtn','ยกเลิก','Cancel');
  setTxt('rstConfirmBtn','🗑️ ล้างข้อมูลเริ่มใหม่','🗑️ Reset All');

  syncSndNoteLang();
  syncOfflineBanner();
}

let lastResultArgs=null;
function toggleLang(){
  LANG = LANG==='th' ? 'en' : 'th';
  safeStorageSet('wk_lang', LANG);
  sfx.tap();
  applyStaticLang();
  renderStart();
  renderMap();
  if(document.getElementById('viewCert').classList.contains('active')) drawCertificate();
  const ulM=document.getElementById('unlockModal');
  if(ulM && ulM.classList.contains('show') && ulId){
    const s=getStage(ulId);
    const ut=document.getElementById('ulTitle'); if(ut) ut.textContent=L(`📷 สแกนปลดล็อกด่านที่ ${ulId}: ${stName(s)}`,`📷 Scan to Unlock Stage ${ulId}: ${stName(s)}`);
    const ud=document.getElementById('ulDesc'); if(ud) ud.innerHTML=L(`สแกน <b>QR Code</b> ที่ติดไว้ประจำฐานนิทรรศการเพื่อเริ่มภารกิจ`,`Scan the <b>QR Code</b> posted at this exhibition station to start.`);
  }
  const pmM=document.getElementById('pauseModal');
  if(pmM && pmM.classList.contains('show')) openPauseModal();
  const fbrM=document.getElementById('feedbackReportModal');
  if(fbrM && fbrM.classList.contains('show') && typeof renderFeedbackReport==='function') renderFeedbackReport();
  if(typeof window.renderInAppModal==='function') window.renderInAppModal();
  if(document.getElementById('viewGame').classList.contains('active')){
    if(G.ended && lastResultArgs){
      G.ended=false;
      finishStage(...lastResultArgs);
    }else if(typeof G.onLangChange === 'function'){
      G.onLangChange();
    }else if(G.curStageId){
      startStage(G.curStageId);
    }
  }
  toast(L('เปลี่ยนเป็นภาษาไทยแล้ว 🇹🇭','Switched to English 🇬🇧'));
}

function syncStageLangVisibility(){
  const vg=document.getElementById('viewGame');
  const pm=document.getElementById('pauseModal');
  const inStage=!!(vg && vg.classList.contains('active'));
  const isPaused=!!(pm && pm.classList.contains('show'));
  document.body.classList.toggle('in-stage', inStage);
  document.body.classList.toggle('is-paused', isPaused);
}

function syncThemeColor(viewId){
  const col=(viewId==='viewStart')?'#3f8db5':'#cfe2eb';
  document.documentElement.style.backgroundColor=col;
  if(document.body) document.body.style.backgroundColor=col;
  const m=document.getElementById('themeColorMeta');
  if(m && m.getAttribute('content')!==col) m.setAttribute('content',col);
}
function go(id){
  if(id==='viewCert' && !S.rated){
    id='viewRate';
  }
  syncThemeColor(id);
  const pm=document.getElementById('pauseModal');
  if(pm) pm.classList.remove('show');
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  const targetView=document.getElementById(id);
  targetView.classList.add('active');
  if(S && typeof S==='object'){
    S.activeView=id;
    save();
  }
  syncStageLangVisibility();
  scrollTo(0,0);
  targetView.querySelectorAll('.inner-scroll-box,#stageList,.card').forEach(el=>{el.scrollTop=0});
  if(id==='viewMap'){stopGame();renderMap();if(window.prefetchNextStageAssets)window.prefetchNextStageAssets(0);}
  if(id==='viewRate'){
    stopGame();
    if(S.fbStar && !curFbStar) curFbStar=S.fbStar;
    if(typeof updateFbStarLabel==='function') updateFbStarLabel();
  }
  if(id==='viewCert'){
    stopGame();
    if(S.name && !document.getElementById('certName').value) document.getElementById('certName').value=S.name;
    if(S.school && !document.getElementById('certSchool').value) document.getElementById('certSchool').value=S.school;
    drawCertificate();
    if(window.wgAnimate){const cc=document.querySelector('#viewCert > .card');if(cc)window.wgAnimate(cc,'certReady');}
    if(window.runCertCelebration)window.runCertCelebration();
  }
}
function toast(m){
  const t=document.getElementById('toast');
  t.textContent=m;t.style.display='block';
  clearTimeout(t._t);t._t=setTimeout(()=>t.style.display='none',2500);
}
(function(){
  const b=document.getElementById('bubbles');
  for(let i=0;i<14;i++){
    const s=document.createElement('span'),z=6+Math.random()*22;
    Object.assign(s.style,{left:Math.random()*100+'vw',width:z+'px',height:z+'px',animationDuration:18+Math.random()*16+'s',animationDelay:-Math.random()*30+'s'});
    b.appendChild(s);
  }
})();

/* ===== v2: รูปการ์ตูนประจำด่าน + โซนสี (อ้างอิงจาก STAGES_DATA อัตโนมัติ) ===== */
const STAGE_ART=Object.fromEntries(STAGES_DATA.map(s=>[s.id,s.art]));
const STAGE_ZONE=Object.fromEntries(STAGES_DATA.map(s=>[s.id,s.zoneNum]));
function stageIconHtml(s){return renderSprite(s.art||STAGE_ART[s.id]||'',s.icon,'none',48)}
function renderMap(){
  const Lst=document.getElementById('stageList');Lst.innerHTML='';let tot=0;
  const p=countCorePassed();
  const totalStages=STAGES_DATA.length;
  STAGES_DATA.forEach(s=>{
    const st=S.stages[s.id]||(S.stages[s.id]={unlocked:s.id===STAGES_DATA[0].id,passed:false,score:0,max:s.defaultMax||10});
    const prevPassed = isPrevStagePassed(s.id);
    if(!AQ_REQUIRE_PIN && prevPassed && !st.unlocked){ st.unlocked=true; }
    tot+=st.score;

    let cls='locked', badge=L('🔒 ล็อก','🔒 Locked');
    if(st.passed){
      cls='passed';
      badge=`✅ ${st.score}/${st.max}`;
    }else if(st.unlocked){
      cls='unlocked';
      badge=L('▶️ เล่นได้','▶️ Play');
    }else if(prevPassed){
      cls='waitpin';
      badge=L('📷 สแกน','📷 Scan');
    }

    const el=document.createElement('div');
    el.className='stage '+cls+' zone-'+(s.zoneNum||STAGE_ZONE[s.id]||1);
    el.setAttribute('role','button');
    el.setAttribute('tabindex','0');
    el.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();el.click()}};
    el.innerHTML=`
      <div class="ic">${stageIconHtml(s)}</div>
      <div>
        <small>${L('ด่านที่ '+s.id,'Stage '+s.id)} · ${stZone(s)}</small>
        <h3>${stName(s)}</h3>
        <small>${stDesc(s)}</small>
      </div>
      <span class="badge">${badge}</span>
    `;
    el.onclick=()=>{
      if(st.unlocked){
        startStage(s.id);
      }else if(!prevPassed){
        sfx.bad();
        const reqId=getPrevStageId(s.id);toast(AQ_REQUIRE_PIN?L(`ต้องผ่านด่านที่ ${reqId} ให้ได้ ${Math.round(stagePassRate(reqId)*100)}% ก่อน จึงจะปลดล็อกด่านที่ ${s.id} ได้นะ!`,`Pass Stage ${reqId} (at least ${Math.round(stagePassRate(reqId)*100)}%) first to unlock Stage ${s.id}!`):L(`ต้องผ่านด่านที่ ${reqId} ให้ได้ ${Math.round(stagePassRate(reqId)*100)}% ก่อน ด่านที่ ${s.id} จะปลดล็อกให้อัตโนมัตินะ!`,`Pass Stage ${reqId} (at least ${Math.round(stagePassRate(reqId)*100)}%) first and Stage ${s.id} will unlock automatically!`));
      }else{
        openUnlock(s.id);
      }
    };
    Lst.appendChild(el);
  });
  const highPassIds=STAGES_DATA.filter(s=>(s.passRate||PASS_RATE)>0.5).map(s=>s.id).join('–');
  document.getElementById('progBar').style.width=(p/totalStages*100)+'%';
  const aqLvlBadge=document.getElementById('aqXpLvlBadge');
  const aqRankTxt=document.getElementById('aqXpRankTxt');
  if(aqLvlBadge&&aqRankTxt){
    const lv=Math.min(totalStages,p+1);
    const ranksTh=['นักสำรวจฝึกหัด','นักดำน้ำมือใหม่','ผู้พิทักษ์แนวปะการัง','นักชีววิทยาทางทะเล','กัปตันทะเลลึก','ผู้เชี่ยวชาญโลกใต้น้ำ','ผู้พิชิตโลกใต้น้ำ 👑'];
    const ranksEn=['Rookie Explorer','Junior Diver','Reef Guardian','Marine Biologist','Deep-Sea Captain','Ocean Specialist','Ocean Master 👑'];
    const rIdx=Math.min(ranksTh.length-1,p);
    aqLvlBadge.textContent=p>=totalStages?L('👑 MAX LV','👑 MAX LV'):`⭐ LV.${lv}/${totalStages}`;
    aqRankTxt.textContent=L(ranksTh[rIdx],ranksEn[rIdx]);
  }
  document.getElementById('progTxt').textContent=L(`ผ่าน ${p}/${totalStages} ด่าน (เกณฑ์ผ่านด่าน 50%${highPassIds?` · ด่าน ${highPassIds} ใช้ 60%`:''})`,`Passed ${p}/${totalStages} stages (50% to pass${highPassIds?`; Stages ${highPassIds} need 60%`:''})`);
  document.getElementById('scoreTxt').textContent=L(`คะแนนรวม ${tot}`,`Total Score: ${tot}`);
  document.getElementById('hello').textContent=S.name
    ? L(`สวัสดี นักสำรวจ ${S.name} 🐠`,`Hello, Explorer ${S.name} 🐠`)
    : L('ยินดีต้อนรับนักสำรวจโลกใต้น้ำหว้ากอ 🐠','Welcome to Waghor Underwater World 🐠');
  document.getElementById('certBtn').disabled=p<totalStages;
}

const WAKA={"rest": "../shared/aquaquest/waka-rest.webp?v=1", "point": "../shared/aquaquest/waka-point.webp?v=1", "idea": "../shared/aquaquest/waka-idea.webp?v=1", "ok": "../shared/aquaquest/waka-ok.webp?v=1", "think": "../shared/aquaquest/waka-think.webp?v=1", "thumb": "../shared/aquaquest/waka-thumb.webp?v=1"};
function wakaImg(pose,w){return `<img class="waka" alt="" src="${WAKA[pose]}" style="--ww:${w}px">`}
function initWaka(){document.querySelectorAll('img[data-waka]').forEach(im=>{const p=im.dataset.waka;if(WAKA[p]&&im.getAttribute('src')!==WAKA[p])im.src=WAKA[p]})}
function wakaOops(){
  const im=document.getElementById('ulWaka');if(!im)return;
  im.dataset.waka='think';im.src=WAKA.think;im.style.setProperty('--ww','78px');
  if(window.wgAnimate)window.wgAnimate(im,'shake');
}
function wakaReset(){
  const im=document.getElementById('ulWaka');if(!im)return;
  im.classList.remove('shake');im.dataset.waka='point';im.src=WAKA.point;im.style.setProperty('--ww','96px');
}
function renderStartSwim(){
  initWaka();
  const host=document.getElementById('startSwim');
  if(!host||host.dataset.ready==='1')return;
  const fish=[
    {k:'clownfish', t:7, w:'clamp(44px,10vw,78px)', dir:'r',d:27,dl:-6, o:.95},
    {k:'puffer',    t:55,w:'clamp(44px,9vw,70px)',  dir:'l',d:31,dl:-11,o:.9},
    {k:'dolphin',   t:21,w:'clamp(70px,16vw,120px)',dir:'l',d:36,dl:-22,o:.92},
    {k:'whaleshark',t:80,w:'clamp(110px,28vw,190px)',dir:'r',d:52,dl:-30,o:.55}
  ].filter(f=>CUSTOM_IMAGES[f.k]);
  let h='<div class="rays"></div>';
  h+=fish.map((f,i)=>`<div class="swm ${f.dir==='l'?'l':''}" style="--t:${f.t}%;--w:${f.w};--d:${f.d}s;--dl:${f.dl}s;--o:${f.o};--bd:${-i*.7}s"><span class="swf"><img src="${CUSTOM_IMAGES[f.k]}" alt=""></span></div>`).join('');
  for(let i=0;i<9;i++){
    const z=6+Math.random()*12;
    h+=`<span class="sbub" style="left:${(Math.random()*96).toFixed(1)}%;width:${z.toFixed(0)}px;height:${z.toFixed(0)}px;animation-duration:${(12+Math.random()*14).toFixed(1)}s;animation-delay:${(-Math.random()*20).toFixed(1)}s;--sx:${(Math.random()*40-20).toFixed(0)}px"></span>`;
  }
  host.innerHTML=h;host.dataset.ready='1';
}
function renderStart(){
  document.getElementById('staffLogo').innerHTML=AQ_CFG.staffLogoHtml||renderSprite('logo','🏛️','none',84);
  document.getElementById('startLogo').innerHTML=renderSprite('logo','🏛️','none',180);
  document.getElementById('startDecor').innerHTML=[['seahorse','d1'],['jellyfish','d2'],['seastar','d3']].map(([k,c])=>`<img class="sdec ${c}" src="${CUSTOM_IMAGES[k]}" alt="">`).join('');
  renderStartSwim();
  const p=countCorePassed();
  document.getElementById('startDots').innerHTML=STAGES_DATA.map(s=>`<i class="${S.stages[s.id]&&S.stages[s.id].passed?'on':''}"></i>`).join('');
  document.getElementById('startBtn').textContent=S.name?L('▶️ เล่นต่อ','▶️ Continue'):L('🌊 เริ่มผจญภัย','🌊 Start Adventure');
  document.getElementById('startInfo').textContent=S.name
    ? L(`สวัสดี ${S.name} · ผ่านแล้ว ${p}/7 ด่าน`,`Hi ${S.name} · Passed ${p}/7 stages`)
    : L('เล่นผ่านครบ 7 ด่านเพื่อรับเกียรติบัตร','Complete all 7 stages to earn your certificate');
  const dc=document.getElementById('devCredit');
  if(dc) dc.textContent=L('พัฒนาโดย นราธิป ลีธีระ (นักวิชาการศึกษา) งานส่งเสริมวิชาการ และพัฒนาสื่อ กลุ่มพิพิธภัณฑ์สัตว์น้ำ','Developed by Narathip Leeteera (Education Officer)');
  if(typeof renderInAppModal==='function') renderInAppModal();
}
function enterApp(){sfx.tap();if(AQ_ENABLE_SESSION_TRACK&&!S.sessionStarted){ensurePlaySessionId();S.sessionStarted=true;save();trackPlaySession('start',0);}go('viewMap');askName()}
function askName(){if(window.staffAuthOk)return;if(!S.name){if(window._nmNameVal)window._nmNameVal.reset();document.getElementById('nameModal').classList.add('show')}}
function saveName(){
  const n=document.getElementById('nmName').value.trim();
  if(!n){if(window._nmNameVal)window._nmNameVal.validateNow();return toast(L('กรุณาใส่ชื่อก่อนนะ','Please enter your name first'))}
  S.name=n;if(AQ_ENABLE_SESSION_TRACK){if(!S.sessionStarted){ensurePlaySessionId();S.sessionStarted=true;}save();trackPlaySession('name',0);}else{save();}document.getElementById('nameModal').classList.remove('show');renderMap();renderStart();
}

/* =========================================================================
   6. ระบบปลดล็อกด่านด้วยรหัสผ่าน 4 หลัก (PIN)
   ========================================================================= */
let ulId=null;

function openUnlock(id){
  const prevPassed = isPrevStagePassed(id);
  if(!prevPassed){
    const reqId=getPrevStageId(id);
    sfx.bad();
    toast(L(`ต้องเล่นด่านที่ ${reqId} ให้ผ่าน ${Math.round(stagePassRate(reqId)*100)}% ก่อนนะ!`,`Please pass Stage ${reqId} (at least ${Math.round(stagePassRate(reqId)*100)}%) first!`));
    return;
  }
  ulId=id;
  const s=getStage(id);
  document.getElementById('ulTitle').textContent=L(`📷 สแกนปลดล็อกด่านที่ ${id}: ${stName(s)}`,`📷 Scan to Unlock Stage ${id}: ${stName(s)}`);
  document.getElementById('ulDesc').innerHTML=L(`สแกน <b>QR Code</b> ที่ติดไว้ประจำฐานนิทรรศการเพื่อเริ่มภารกิจ`,`Scan the <b>QR Code</b> posted at this exhibition station to start.`);
  const stEl=document.getElementById('qrScanStatus'); if(stEl) stEl.textContent='';
  const inp=document.getElementById('ulCode');
  if(inp){ inp.value=''; }
  if(window._ulCodeVal) window._ulCodeVal.reset();
  wakaReset();
  document.getElementById('unlockModal').classList.add('show');
  /* Do not auto-focus backup PIN on mobile so QR scan stays primary */
}

function closeModal(){
  stopQrScanner();
  if(window._ulCodeVal) window._ulCodeVal.reset();
  document.getElementById('unlockModal').classList.remove('show');
}




/* ===== ระบบสแกน QR Code ในหน้าเกม (BarcodeDetector + jsQR Fallback + ถ่ายรูปสแกน) ===== */
let qrStream=null, qrRaf=null, qrCanvas=null, qrCtx=null, qrDetector=null, qrJsLoaded=false, qrStarting=false;

function extractPinFromQr(raw){
  const s=String(raw||'').trim();
  const mUrl=s.match(/[?&](?:pin|unlock|code)=(\d{4})/i);
  if(mUrl) return mUrl[1];
  const mExact=s.match(/^\D*(\d{4})\D*$/);
  if(mExact) return mExact[1];
  const mAny=s.match(/(\d{4})/);
  return mAny?mAny[1]:'';
}

function loadJsQrLib(){
  if(window.jsQR) return Promise.resolve(true);
  if(qrJsLoaded) return new Promise(r=>{const iv=setInterval(()=>{if(window.jsQR){clearInterval(iv);r(true)}},100);setTimeout(()=>{clearInterval(iv);r(false)},4000)});
  qrJsLoaded=true;
  return new Promise(res=>{
    const sc=document.createElement('script');
    sc.src='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
    sc.onload=()=>res(true);
    sc.onerror=()=>{qrJsLoaded=false;res(false);};
    document.head.appendChild(sc);
  });
}

let qrLibUnavailable=false;
async function decodeQrFromSource(src, w, h, isPhoto=false){
  qrLibUnavailable=false;
  if('BarcodeDetector' in window){
    try{
      if(!qrDetector) qrDetector=new BarcodeDetector({formats:['qr_code']});
      const hits=await qrDetector.detect(src);
      if(hits && hits.length && hits[0].rawValue) return hits[0].rawValue;
    }catch(_){}
  }
  const ok=await loadJsQrLib();
  if(!ok || !window.jsQR){
    qrLibUnavailable=true;
    return '';
  }
  if(!qrCanvas){qrCanvas=document.createElement('canvas');qrCtx=qrCanvas.getContext('2d',{willReadFrequently:true});}
  const tryRegion=(sx,sy,sw,sh,maxDim)=>{
    const scale=Math.min(1, maxDim/Math.max(sw,sh));
    const cw=Math.max(1,Math.round(sw*scale)), ch=Math.max(1,Math.round(sh*scale));
    qrCanvas.width=cw; qrCanvas.height=ch;
    qrCtx.drawImage(src,sx,sy,sw,sh,0,0,cw,ch);
    const imgData=qrCtx.getImageData(0,0,cw,ch);
    const code=window.jsQR(imgData.data,cw,ch,{inversionAttempts:'attemptBoth'});
    return (code && code.data)?code.data:'';
  };
  const rw=w||640, rh=h||640;
  let out=tryRegion(0,0,rw,rh,isPhoto?1200:640);
  if(!out && isPhoto && rw>200 && rh>200){
    out=tryRegion(Math.round(rw*0.15),Math.round(rh*0.15),Math.round(rw*0.7),Math.round(rh*0.7),1000);
  }
  return out;
}

function handleDecodedQr(rawText){
  const pin=extractPinFromQr(rawText);
  if(!pin) return false;
  const wrap=document.getElementById('qrScanWrap');
  if(wrap && wrap.classList.contains('on')){
    wrap.classList.add('ok');
    sfx.ok();
    setTimeout(()=>{
      wrap.classList.remove('ok');
      stopQrScanner();
      const inp=document.getElementById('ulCode');
      if(inp) inp.value=pin;
      tryUnlock();
    },200);
  }else{
    stopQrScanner();
    const inp=document.getElementById('ulCode');
    if(inp) inp.value=pin;
    tryUnlock();
  }
  return true;
}

function stopQrScanner(){
  if(qrRaf){cancelAnimationFrame(qrRaf);qrRaf=null;}
  if(qrStream){
    try{qrStream.getTracks().forEach(t=>t.stop())}catch(_){}
    qrStream=null;
  }
  const wrap=document.getElementById('qrScanWrap'); if(wrap) wrap.classList.remove('on');
  const vid=document.getElementById('qrVideo'); if(vid){try{if(vid.webkitExitFullscreen)vid.webkitExitFullscreen();if(document.fullscreenElement)document.exitFullscreen();}catch(_){} vid.srcObject=null;}
  const btn=document.getElementById('ulScanBtn');
  if(btn) btn.textContent=L('📷 เปิดกล้องสแกน QR','📷 Scan QR Camera');
}

async function toggleQrScanner(){
  if(qrStream){stopQrScanner();return;}
  if(qrStarting) return;
  const stEl=document.getElementById('qrScanStatus');
  const btn=document.getElementById('ulScanBtn');
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    if(stEl) stEl.textContent=L('⚠️ เบราว์เซอร์นี้ไม่รองรับกล้องสด กรุณากด "📸 ถ่ายรูปสแกน" หรือกรอกรหัส 4 หลัก','⚠️ Live camera unavailable here. Use "📸 Snap QR Photo" or enter the 4-digit PIN.');
    try{window.iabCameraProblem&&window.iabCameraProblem('unsupported')}catch(_){}
    return;
  }
  qrStarting=true;
  try{
    if(stEl) stEl.textContent=L('⏳ กำลังเปิดกล้อง...','⏳ Starting camera...');
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    const ulM=document.getElementById('unlockModal');
    if(!ulM || !ulM.classList.contains('show')){
      try{stream.getTracks().forEach(t=>t.stop())}catch(_){}
      return;
    }
    qrStream=stream;
    const vid=document.getElementById('qrVideo');
    const wrap=document.getElementById('qrScanWrap');
    wrap.classList.add('on');
    vid.setAttribute('playsinline','');
    vid.setAttribute('webkit-playsinline','');
    vid.playsInline=true;
    vid.muted=true;
    vid.controls=false;
    vid.srcObject=qrStream;
    await vid.play();
    if(btn) btn.textContent=L('⏹️ ปิดกล้องสแกน','⏹️ Stop Camera');
    if(stEl) stEl.textContent=L('🎯 ส่องกล้องไปที่ป้าย QR Code ประจำด่านได้เลย','🎯 Point your camera at the stage QR Code');
    if(!('BarcodeDetector' in window)) loadJsQrLib();
    let busy=false, lastScan=0;
    const scanLoop=async(now)=>{
      if(!qrStream) return;
      if(!busy && now-lastScan>180 && vid.readyState>=2){
        busy=true; lastScan=now;
        try{
          const raw=await decodeQrFromSource(vid, vid.videoWidth||640, vid.videoHeight||480);
          if(raw && handleDecodedQr(raw)){busy=false;return;}
        }catch(_){}
        busy=false;
      }
      qrRaf=requestAnimationFrame(scanLoop);
    };
    qrRaf=requestAnimationFrame(scanLoop);
  }catch(e){
    stopQrScanner();
    if(stEl) stEl.textContent=L('⚠️ เปิดกล้องไม่สำเร็จ (อาจไม่ได้อนุญาตสิทธิ์กล้อง) ใช้ "📸 ถ่ายรูปสแกน" หรือพิมพ์รหัส 4 หลักแทนได้','⚠️ Could not open camera. Please use "📸 Snap QR Photo" or type the 4-digit PIN.');
    try{window.iabCameraProblem&&window.iabCameraProblem(e&&e.name)}catch(_){}
  }finally{
    qrStarting=false;
  }
}

function triggerQrPhoto(){
  const inp=document.getElementById('qrFileInput');
  if(inp){inp.value='';inp.click();}
}

async function handleQrPhotoFile(input){
  const file=input && input.files && input.files[0];
  if(!file) return;
  const stEl=document.getElementById('qrScanStatus');
  if(stEl) stEl.textContent=L('⏳ กำลังอ่าน QR Code จากภาพ...','⏳ Reading QR Code from photo...');
  try{
    const url=URL.createObjectURL(file);
    const img=new Image();
    img.onload=async()=>{
      const raw=await decodeQrFromSource(img, img.naturalWidth||img.width, img.naturalHeight||img.height, true);
      URL.revokeObjectURL(url);
      if(raw && handleDecodedQr(raw)){
        if(stEl) stEl.textContent='';
      }else{
        sfx.bad();
        if(stEl) stEl.textContent=qrLibUnavailable
          ? L('⚠️ โหลดตัวอ่าน QR ไม่สำเร็จ (อาจเปิดในโหมด Preview หรือไม่มีเน็ต) กรุณาเปิดผ่าน Safari/Chrome หรือพิมพ์รหัส 4 หลัก','⚠️ QR decoder unavailable (blocked in Preview or offline). Open in Safari/Chrome or enter 4-digit PIN.')
          : L('❌ ไม่พบ QR Code ในภาพ ลองถ่ายให้ชัดขึ้นหรือพิมพ์รหัส 4 หลัก','❌ No QR Code found in photo. Try again or enter the 4-digit PIN.');
      }
    };
    img.onerror=()=>{URL.revokeObjectURL(url);if(stEl) stEl.textContent=L('❌ อ่านไฟล์ภาพไม่สำเร็จ','❌ Could not load image');};
    img.src=url;
  }catch(e){
    if(stEl) stEl.textContent=L('❌ ไม่สามารถอ่านภาพได้','❌ Could not decode photo');
  }
}

function tryUnlock(){
  if(!isPrevStagePassed(ulId)){
    const reqId=getPrevStageId(ulId);
    sfx.bad();
    toast(L(`ต้องผ่านด่านที่ ${reqId} ก่อนจึงจะปลดล็อกด่านที่ ${ulId} ได้นะ!`,`Please pass Stage ${reqId} first before unlocking Stage ${ulId}!`));
    return;
  }
  const c=document.getElementById('ulCode').value.trim(), s=getStage(ulId);
  if(s && s.code && c===s.code){
    unlockStageSuccess(ulId);
    return;
  }
  const matchedOther=STAGES_DATA.find(x=>x.id!==ulId && x.code===c);
  if(matchedOther){
    sfx.bad();wakaOops();
    toast(L(`รหัสนี้เป็นของด่านที่ ${matchedOther.id} (ห้ามข้ามด่านนะ! กรุณาใส่รหัสประจำด่านที่ ${ulId})`,`That code belongs to Stage ${matchedOther.id}. No stage skipping! Please enter Stage ${ulId}'s code.`));
  }else{
    sfx.bad();wakaOops();
    toast(L('รหัสไม่ถูกต้อง ลองดูรหัสผ่าน 4 หลักประจำด่านที่ '+ulId+' ใหม่นะ','Incorrect code. Please check the 4-digit code at Stage '+ulId+' again.'));
  }
}

function unlockStageSuccess(id){
  S.stages[id].unlocked=true;
  save();sfx.ok();closeModal();
  toast(L(`ปลดล็อกด่านที่ ${id} สำเร็จ! 🎉`,`Stage ${id} Unlocked! 🎉`));
  renderMap();
  startStage(id);
}



/* =========================================================================
   8. ระบบลากวาง (Drag & Drop + แตะเลือกวาง)
   ========================================================================= */
function bindTouchDragDrop(containerEl, onDropPair){
  let activeDrag=null, ghost=null, selectedEl=null, sx=0, sy=0, moved=false;

  function clearGhost(){
    if(ghost&&ghost.parentNode) ghost.parentNode.removeChild(ghost);
    ghost=null;
    containerEl.querySelectorAll('[data-drop-id]').forEach(z=>z.classList.remove('over'));
  }

  containerEl.querySelectorAll('[data-drag-id]').forEach(el=>{
    el.onclick=e=>{
      if(moved)return;
      e.stopPropagation();
      const same=selectedEl===el;
      containerEl.querySelectorAll('[data-drag-id]').forEach(x=>x.classList.remove('selected'));
      selectedEl=same?null:el;
      if(selectedEl){selectedEl.classList.add('selected');sfx.tap();}
    };

    el.onpointerdown=e=>{
      activeDrag=el;sx=e.clientX;sy=e.clientY;moved=false;
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove=e=>{
      if(!activeDrag||activeDrag!==el)return;
      if(!moved && Math.hypot(e.clientX-sx,e.clientY-sy)>8){
        moved=true;
        ghost=document.createElement('div');
        ghost.id='floatingDragGhost';
        ghost.textContent=el.dataset.dragLabel||el.textContent;
        document.body.appendChild(ghost);
      }
      if(moved && ghost){
        ghost.style.left=e.clientX+'px';
        ghost.style.top=e.clientY+'px';
        const below=document.elementFromPoint(e.clientX,e.clientY);
        const zone=below?below.closest('[data-drop-id]'):null;
        containerEl.querySelectorAll('[data-drop-id]').forEach(z=>z.classList.toggle('over',z===zone));
      }
    };
    el.onpointerup=e=>{
      if(!activeDrag||activeDrag!==el)return;
      if(moved){
        const below=document.elementFromPoint(e.clientX,e.clientY);
        const zone=below?below.closest('[data-drop-id]'):null;
        const dragId=el.dataset.dragId;
        clearGhost();activeDrag=null;
        setTimeout(()=>{moved=false},40);
        if(zone) onDropPair(dragId, zone.dataset.dropId);
      }else{
        activeDrag=null;
      }
    };
    el.onpointercancel=()=>{clearGhost();activeDrag=null;moved=false;};
  });

  containerEl.querySelectorAll('[data-drop-id]').forEach(z=>{
    z.onclick=()=>{
      if(selectedEl){
        const dId=selectedEl.dataset.dragId;
        selectedEl.classList.remove('selected');
        selectedEl=null;
        onDropPair(dId, z.dataset.dropId);
      }
    };
  });
}

/* =========================================================================
   9. ระบบกลางของเกม & หน้าสรุปเฉลยความรู้ (เกณฑ์ผ่าน 50%)
   ========================================================================= */
let G={timers:[],cleanups:[],raf:null,ended:false,paused:false,curStageId:1,combo:0,maxCombo:0,onLangChange:null};

/* ===== Screen Wake Lock & Offline Status (Items 4 & 8) ===== */
let _wakeLock=null;
async function requestWakeLock(){
  try{
    if('wakeLock' in navigator && document.visibilityState==='visible' && !_wakeLock){
      _wakeLock=await navigator.wakeLock.request('screen');
      _wakeLock.addEventListener('release',()=>{_wakeLock=null;});
    }
  }catch(_){}
}
function releaseWakeLock(){
  try{if(_wakeLock){_wakeLock.release();_wakeLock=null;}}catch(_){}
}
function syncOfflineBanner(){
  const off=navigator.onLine===false;
  document.body.classList.toggle('is-offline',off);
  const el=document.getElementById('offlineBanner');
  if(el) el.textContent=L('📡 กำลังเล่นแบบออฟไลน์ · ความคืบหน้าจะบันทึกไว้ในเครื่อง','📡 Offline mode · Progress is saved locally');
}
window.addEventListener('online',syncOfflineBanner);
window.addEventListener('offline',syncOfflineBanner);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible' && document.getElementById('viewGame').classList.contains('active')) requestWakeLock();
});

function stopGame(){
  releaseWakeLock();
  G.timers.forEach(id=>{clearInterval(id);clearTimeout(id)});G.timers=[];
  if(G.cleanups){G.cleanups.forEach(fn=>{try{fn()}catch(e){}});G.cleanups=[]}
  cancelAnimationFrame(G.raf);G.paused=false;G.onLangChange=null;G.onPauseRender=null;
}
const root=()=>document.getElementById('gameRoot');

function bumpCombo(ok){
  if(ok){
    G.combo=(G.combo||0)+1;
    G.maxCombo=Math.max(G.maxCombo||0,G.combo);
  }else{
    G.combo=0;
  }
  const el=document.getElementById('hudCombo');
  if(el){
    if(G.combo>=2){
      el.textContent=`🔥 x${G.combo}`;
      el.classList.add('show');
    }else{
      el.classList.remove('show');
    }
  }
}

function pauseControlsHTML(){
  const show=G.combo>=2?' show':'';
  const txt=G.combo>=2?`🔥 x${G.combo}`:'🔥 x2';
  return `<span class="hud-right"><b class="combo-pill${show}" id="hudCombo">${txt}</b><button type="button" class="btn ghost" id="hudPauseBtn" aria-label="${L('พักเกมหรือออกกลับแผนที่','Pause or Exit to Map')}" onclick="openPauseModal()">⏸️ ${L('พัก','Pause')}</button></span>`;
}

function openPauseModal(){
  if(G.ended)return;
  G.paused=true;
  sfx.tap();
  const s=getStage(G.curStageId||1);
  const pt=document.getElementById('pauseTitle');
  const ps=document.getElementById('pauseSub');
  if(pt && s) pt.textContent=L(`⏸️ พักด่านที่ ${s.id}: ${stName(s)}`,`⏸️ Paused Stage ${s.id}: ${stName(s)}`);
  if(ps){
    if(typeof G.onPauseRender==='function'){
      G.onPauseRender(ps);
    }else{
      ps.textContent=L(
        `หยุดเวลาชั่วคราวแล้ว (คอมโบสูงสุดในรอบนี้: 🔥 x${G.maxCombo||0}) · เดินชมปลาก่อนแล้วค่อยกดเล่นต่อได้ทุกเมื่อ`,
        `Timer paused (Max combo this round: 🔥 x${G.maxCombo||0}) · Feel free to explore the real aquarium tank and resume anytime!`
      );
    }
  }
  document.getElementById('pauseModal').classList.add('show');
  syncStageLangVisibility();
}
function resumeGame(){
  G.paused=false;
  sfx.tap();
  document.getElementById('pauseModal').classList.remove('show');
  syncStageLangVisibility();
}
function restartCurrentStage(){
  document.getElementById('pauseModal').classList.remove('show');
  syncStageLangVisibility();
  startStage(G.curStageId||1);
}
function closePauseAndExit(){
  document.getElementById('pauseModal').classList.remove('show');
  syncStageLangVisibility();
  go('viewMap');
}

function startStage(id){
  const s=getStage(id);
  document.body.dataset.zone=String((s&&s.zoneNum)||STAGE_ZONE[id]||1);
  if(S && typeof S==='object'){S.activeStageId=id;}
  stopGame();G.ended=false;G.paused=false;G.curStageId=id;if(window.prefetchNextStageAssets)window.prefetchNextStageAssets(id);G.combo=0;G.maxCombo=0;lastResultArgs=null;go('viewGame');
  requestWakeLock();
  const origKey=(s&&s.origId)||id;
  const fn={1:game1,2:game2,3:game3,4:game4,5:game5,6:game6,7:game7}[origKey];
  if(fn) fn(id);
}

function intro(id,how,startFn){
  const renderIntro=()=>{
    const s=getStage(id);
    const howHtml = typeof how==='function' ? how() : how;
    root().innerHTML=`<div class="card" style="text-align:center"><div style="font-size:3.6rem">${s.icon}</div>
    <div style="font-size:.9rem;color:var(--sea);font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:600">${stZone(s)}</div>
    <h2 style="margin:6px 0">${L(`ด่านที่ ${id}: ${stName(s)}`,`Stage ${id}: ${stName(s)}`)}</h2><div class="fact inner-scroll">${howHtml}</div>
    <button class="btn full" id="goBtn">${L(`▶️ เริ่มเล่นด่านที่ ${id}!`,`▶️ Start Stage ${id}!`)}</button>
    <button class="btn ghost full" style="margin-top:8px" onclick="go('viewMap')">${L('← กลับหน้าแผนที่','← Back to Map')}</button></div>`;
    document.getElementById('goBtn').onclick=startFn;
  };
  G.onLangChange=renderIntro;
  renderIntro();
}

function finishStage(id,score,max,factSummary,reviewList=[]){
  if(G.ended)return;
  G.ended=true;
  lastResultArgs=[id,score,max,factSummary,reviewList];
  stopGame();
  let resolvedFact = factSummary;
  let resolvedReviews = reviewList;
  if(typeof factSummary === 'function'){
    const built = factSummary();
    resolvedFact = built.fact;
    resolvedReviews = built.reviews || [];
  }else if(Array.isArray(reviewList)){
    resolvedReviews = reviewList.map(r=>({
      title: typeof r.title==='function' ? r.title() : r.title,
      desc: typeof r.desc==='function' ? r.desc() : r.desc,
      ok: r.ok
    }));
  }
  const st=S.stages[id], pct=max>0?Math.round((score/max)*100):0, pass=passOK(id,score,max), reqPct=Math.round(stagePassRate(id)*100);
  if(score>st.score||!st.max){st.score=score;st.max=max}
  const _nxtAuto = getNextStageId(id);
  if(pass){
    st.passed=true;
    if(!AQ_REQUIRE_PIN && _nxtAuto && S.stages[_nxtAuto]) S.stages[_nxtAuto].unlocked=true;
  }
  save();
  if(AQ_ENABLE_SESSION_TRACK) trackPlaySession('stage',id);
  pass?sfx.win():sfx.lose();

  const reviewHTML = resolvedReviews.length ? `
    <div style="margin-top:14px;text-align:left">
      <div style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:700;color:var(--deep);margin-bottom:6px">
        📚 ${pass?L('เฉลยและเกร็ดความรู้ประจำด่าน:','Stage Knowledge & Key Takeaways:'):L('อ่านเฉลยทำความเข้าใจก่อนลองเล่นใหม่นะ:','Review the explanations below before trying again:')}
      </div>
      <div class="fact-list">
        ${resolvedReviews.map(r=>`<div class="fact-item ${r.ok===false?'wrong':''}"><b>${r.title}</b>${r.desc}</div>`).join('')}
      </div>
    </div>
  ` : '';

  let nextActionBtn = '';
  const idArg = typeof id==='string' ? `'${id}'` : id;
  const nxt = getNextStageId(id);
  if(pass && nxt){
    const nextUnlocked = !AQ_REQUIRE_PIN || (S.stages[nxt]&&S.stages[nxt].unlocked);
    nextActionBtn = nextUnlocked
      ? `<button class="btn gold full" style="margin-bottom:10px" onclick="startStage(${nxt})">${L(`▶️ ไปเล่นด่านที่ ${nxt} ต่อเลย!`,`▶️ Play Stage ${nxt} Now!`)}</button>`
      : `<button class="btn gold full" style="margin-bottom:10px" onclick="go('viewMap');openUnlock(${nxt})">${L(`📷 สแกน QR ปลดล็อกด่านที่ ${nxt}`,`📷 Scan QR to Unlock Stage ${nxt}`)}</button>`;
  }else if(pass && !nxt){
    nextActionBtn = `<button class="btn gold full" style="margin-bottom:10px" onclick="go('viewCert')">${L('🏅 ไปรับเกียรติบัตรนักสำรวจ!','🏅 Claim Explorer Certificate!')}</button>`;
  }

  root().innerHTML=`<div class="card result">
    <div class="big">${wakaImg(pass?'thumb':'think',pass?80:90)}</div>
    <h2 style="margin:6px 0">${pass?L(`ผ่านเกณฑ์ ${reqPct}% สำเร็จ!`,`Stage Passed (${reqPct}%+ Achieved)!`):L(`คะแนนยังไม่ถึง ${reqPct}% อ่านเฉลยแล้วลองใหม่นะ!`,`Score below ${reqPct}% — Review & Try Again!`)}</h2>
    <p style="font-size:1.25rem;margin:6px 0">${L('คะแนน','Score')} <b>${score}</b> / ${max} (${pct}%)${G.maxCombo>=2?` · <span style="color:#d9534f;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:800">🔥 ${L('คอมโบสูงสุด','Max Combo')} x${G.maxCombo}</span>`:''}</p>
    <div class="inner-scroll-box">
      <div class="fact" style="margin-top:4px"><img class="waka-in" alt="" src="${WAKA.idea}"><b>${L('สรุปความรู้:','Key Takeaway:')}</b> ${resolvedFact}</div>
      ${reviewHTML}
    </div>
    ${nextActionBtn}
    <div class="row">
      <button class="btn ${pass?'ghost':'coral'}" onclick="startStage(${idArg})">${L('🔄 เล่นด่านนี้อีกครั้ง','🔄 Play Again')}</button>
      <button class="btn" onclick="go('viewMap')">${L('🗺️ กลับแผนที่','🗺️ Passport Map')}</button>
    </div>
  </div>`;
  scrollTo(0,0);
}

/* =========================================================================
   ด่านที่ 1: มือปราบปลาเอเลี่ยน
   ========================================================================= */
// sz = ความกว้างสไปรต์ (px) ให้แต่ละชนิดมีสเกลใกล้เคียงสัดส่วนจริง, w = น้ำหนักโอกาสสุ่มเกิด
const ALIENS=[
  {k:'g1_blackchin',e:'🐟',n:'ปลาหมอคางดำ',n_en:'Blackchin Tilapia',sz:58,w:48,h:'hue-rotate(190deg) brightness(.65)',
   desc:'เอเลี่ยนสปีชีส์จากแอฟริกา แพร่พันธุ์เร็ว แย่งอาหารและกินลูกปลา-กุ้งพื้นถิ่น',
   desc_en:'Invasive species from Africa that breeds rapidly and preys on native fish fry and shrimp.'},
  {k:'g1_alligatorgar',e:'🐊',n:'ปลาปากจระเข้',n_en:'Alligator Gar',sz:136,w:13,h:'hue-rotate(45deg)',
   desc:'นักล่าต่างถิ่นขนาดยักษ์จากอเมริกาเหนือ ปากยาวฟันคม ห้ามปล่อยลงแหล่งน้ำเด็ดขาด',
   desc_en:'Giant North American predator with sharp teeth. Never release into natural waterways!'},
  {k:'g1_guppy',e:'🐠',n:'ปลาหางนกยูง',n_en:'Guppy',sz:36,w:13,h:'hue-rotate(260deg) saturate(2)',
   desc:'เป็นปลาต่างถิ่นขนาดเล็กจากอเมริกาใต้ที่นำมาปราบลูกน้ำยุง หากปล่อยลงลำธารต้นน้ำจะแย่งอาหารปลาซิวไทย',
   desc_en:'Small fish introduced from South America for mosquito control; releasing into headwater streams threatens native minnows.'},
  {k:'g1_pacu',e:'🐟',n:'ปลาเปคู',n_en:'Red-bellied Pacu',sz:80,w:13,h:'hue-rotate(320deg) saturate(1.6)',
   desc:'ปลาต่างถิ่นจากอเมริกาใต้ ตัวใหญ่ กินทั้งพืชและสัตว์ มักถูกปล่อยลงแหล่งน้ำจนแย่งอาหารปลาพื้นถิ่น',
   desc_en:'Large South American omnivorous fish with human-like teeth that competes with native species when released.'},
  {k:'g1_parrot',e:'🐠',n:'ปลานกแก้ว',n_en:'Blood Parrot Cichlid',sz:50,w:13,h:'hue-rotate(20deg) saturate(1.5)',
   desc:'ปลาตู้ลูกผสมที่ไม่ใช่ปลาพื้นถิ่นของไทย หากปล่อยลงแหล่งน้ำธรรมชาติอาจแย่งที่อยู่และอาหารของปลาพื้นถิ่น',
   desc_en:'Hybrid aquarium cichlid that disrupts local habitats and food webs if released into the wild.'}
];
const NATIVES=[
  {k:'g1_snakehead',e:'🐟',n:'ปลาชะโด (ปลาพื้นถิ่น)',n_en:'Giant Snakehead (Native)',short:'ปลาชะโด',short_en:'Giant Snakehead',sz:102,w:32,h:'none',
   desc:'ปลาน้ำจืดนักล่าพื้นถิ่นขนาดใหญ่ของไทย ช่วยรักษาสมดุลของห่วงโซ่อาหารในแหล่งน้ำ ห้ามตักทำลาย',
   desc_en:'Large native Thai apex freshwater predator that keeps natural aquatic food webs in balance. Do not remove!'},
  {k:'g1_silverbarb',e:'🐟',n:'ปลาตะเพียน (ปลาพื้นถิ่น)',n_en:'Silver Barb (Native)',short:'ปลาตะเพียน',short_en:'Silver Barb',sz:66,w:36,h:'none',
   desc:'ปลาน้ำจืดพื้นถิ่นของไทยที่คนไทยคุ้นเคย เป็นอาหารของปลานักล่าและมีความสำคัญต่อระบบนิเวศ',
   desc_en:'Important native Thai herbivorous freshwater fish that supports river ecosystems.'},
  {k:'g1_featherback',e:'🐟',n:'ปลากราย (ปลาพื้นถิ่น)',n_en:'Clown Featherback (Native)',short:'ปลากราย',short_en:'Clown Featherback',sz:90,w:32,h:'none',
   desc:'ปลาน้ำจืดพื้นถิ่นของไทย อาศัยในแม่น้ำลำคลองที่ไหลเอื่อย เป็นส่วนหนึ่งของความหลากหลายทางชีวภาพ',
   desc_en:'Native Thai freshwater fish living in slow-moving rivers and canals.'}
];
function pickWeightedFish(list){
  let sum=0;for(let i=0;i<list.length;i++)sum+=(list[i].w||1);
  let r=Math.random()*sum;
  for(let i=0;i<list.length;i++){r-=(list[i].w||1);if(r<=0)return list[i]}
  return list[0];
}

function game1(id){
  intro(id,()=>L(
    `🎯 <b>จิ้มตักปลาเอเลี่ยน</b> (โดยเฉพาะ <b>ปลาหมอคางดำ</b> ที่แพร่ระบาดหนัก รวมถึงปลาปากจระเข้ ปลาเปคู ปลานกแก้ว และปลาหางนกยูง) ให้ได้ <b>12 ตัว</b> ภายใน 35 วินาที!<br>⚠️ <b>ห้ามแตะปลาพื้นถิ่นไทย</b> (ปลาชะโด ปลาตะเพียน ปลากราย) จะถูกหักคะแนน!`,
    `🎯 <b>Tap to net 12 Invasive Alien Fish</b> (especially fast-spreading <b>Blackchin Tilapia</b>, plus Alligator Gar, Pacu, Parrot Cichlid, and Guppy) within 35 seconds!<br>⚠️ <b>Do NOT tap Native Thai Fish</b> (Giant Snakehead, Silver Barb, Clown Featherback) or you lose 1 point!`
  ),()=>{
    stageBgm(BGM.s1);const TARGET=12;let caught=0,wrong=0,time=35,misses=0,pen=0,popLive=0;const spawnHist=[];const netNow=()=>Math.max(0,caught-wrong-pen);
    const legendHTML=()=>`${ALIENS.map(a=>`<span>${renderSprite(a.k,a.e,a.h,24)} ${L(a.n,a.n_en)}</span>`).join('')}<span style="background:#ffe3e7;color:#9e1b32">🚫 ${L('ห้ามตัก (ปลาพื้นถิ่น):','Avoid Native Fish:')} ${NATIVES.map(n=>`${renderSprite(n.k,n.e,n.h,24)} ${L(n.short,n.short_en)}`).join(' · ')}</span>`;
    root().innerHTML=`<div class="hud"><b>⏱️ <span id="t">35</span>s</b><b id="s1NetLbl">🎯 ${L('ตักได้','Netted')} <span id="c">0</span>/${TARGET}</b>${pauseControlsHTML()}</div>
     <div class="arena-prog"><i id="s1Prog"></i></div>
     <div class="arena" id="arena"></div>
     <div class="card legend" id="s1Legend">${legendHTML()}</div>`;
    const ar=document.getElementById('arena'),fish=[];

    G.onLangChange=()=>{
      const net=netNow();
      const nl=document.getElementById('s1NetLbl');
      if(nl) nl.innerHTML=`🎯 ${L('ตักได้','Netted')} <span id="c">${net}</span>/${TARGET}`;
      const lg=document.getElementById('s1Legend');
      if(lg) lg.innerHTML=legendHTML();
      applyStaticLang();
    };

    const fishPool=[];
    for(let p=0;p<8;p++){
      const el=document.createElement('div');
      el.className='fish';
      el.style.display='none';
      el.innerHTML='<div class="fish-dir"><span class="fish-body"></span></div>';
      ar.appendChild(el);
      fishPool.push(el);
    }
    let normalStreak=0;

    let fxLast=0,fxLive=0;
    function spawnFx(cx, cy){
      const nowT=performance.now();
      if(nowT-fxLast<90||fxLive>=4)return;
      fxLast=nowT;fxLive++;
      const r=ar.getBoundingClientRect();
      const rx=cx-r.left, ry=cy-r.top;
      const rip=document.createElement('div');rip.className='water-ripple';
      rip.style.left=rx+'px';rip.style.top=ry+'px';
      const netEl=document.createElement('div');netEl.className='net-scoop';
      netEl.textContent='🕸️';netEl.style.left=rx+'px';netEl.style.top=ry+'px';
      ar.appendChild(rip);ar.appendChild(netEl);
      setTimeout(()=>{rip.remove();netEl.remove();fxLive--},550);
    }
    function updateNet(){
      const net=netNow();const ce=document.getElementById('c');if(ce)ce.textContent=net;
      const pb=document.getElementById('s1Prog');if(pb)pb.style.width=Math.min(100,Math.round(net/TARGET*100))+'%';
    }
    function missTap(e){
      misses++;
      const hit3=misses%3===0;
      if(hit3){pen++;bumpCombo(false);sfx.bad();updateNet()}
      if(popLive>=4)return;
      popLive++;
      const r=ar.getBoundingClientRect(),p=document.createElement('div');p.className='pop';
      p.style.left=Math.max(8,Math.min((ar.clientWidth||320)-120,e.clientX-r.left-36))+'px';
      p.style.top=Math.max(8,e.clientY-r.top-28)+'px';
      if(hit3){p.textContent=L('แตะเปล่า 3 ครั้ง −1','3 empty taps −1');p.style.color='#fecdd3'}
      else{p.textContent=L(`แตะเปล่า ${misses%3}/3`,`Miss ${misses%3}/3`);p.style.color='#e0f2fe'}
      ar.appendChild(p);setTimeout(()=>{p.remove();popLive--},700);
    }
    ar.addEventListener('pointerdown',e=>{
      if(G.paused||G.ended)return;
      /* ปลามี stopPropagation อยู่แล้ว เหตุการณ์ที่มาถึงตรงนี้คือแตะที่ว่าง */
      spawnFx(e.clientX,e.clientY);missTap(e);
    });

    /* สุ่มแบบถ่วงน้ำหนัก: เพิ่มโอกาสเกิดปลาพื้นถิ่นขึ้นอีก 20% (จากฐาน 20% เป็น 40% / เอเลี่ยน 60%),
       ปลาพื้นถิ่นออกติดกันได้ไม่เกิน 2 ตัว, เอเลี่ยนติดกันไม่เกิน 4 ตัว และ 5 ตัวแรกมีเอเลี่ยนอย่างน้อย 3 ตัว */
    function nextIsAlien(){
      const n=spawnHist.length;
      let alien=Math.random()<.60;
      if(n>=2&&spawnHist.slice(-2).every(x=>x==='n')&&!alien) alien=true;
      else if(n>=4&&spawnHist.slice(-4).every(x=>x==='a')) alien=false;
      if(n<5){const a=spawnHist.filter(x=>x==='a').length;if(!alien&&a+(4-n)<3) alien=true}
      return alien;
    }
    function spawn(){
      if(G.paused||G.ended||fish.length>=8)return;
      const el=fishPool.find(e=>e.style.display==='none');
      if(!el)return;
      const alien=nextIsAlien(), t=alien?pickWeightedFish(ALIENS):pickWeightedFish(NATIVES);
      spawnHist.push(alien?'a':'n');
      const sz=t.sz||58;
      el.querySelector('.fish-body').innerHTML=renderSprite(t.k,t.e,t.h,sz);
      const W=ar.clientWidth||360, H=Math.max(160,(ar.clientHeight||360)-85), dir=Math.random()<.5?1:-1;
      const lanes=5, laneH=H/lanes;
      let bestY=20+Math.random()*H, minNear=99;
      for(let l=0;l<lanes;l++){
        const cy=18 + l*laneH + Math.random()*(laneH*0.65);
        const near=fish.filter(o=>Math.abs(o.y-cy)<38).length;
        if(near<minNear){minNear=near;bestY=cy;}
      }
      // ความเร็วพื้นฐานที่เร่งขึ้น +30% ทุกตัว และสุ่มให้บางตัวพุ่งเร็วผิดปกติ (เป็นได้ทั้งปลาพื้นถิ่นและเอเลี่ยน) เพื่อหลอกล่อสายตา
      const baseSpd = FISH_SPEED_LEVEL * 0.14;
      const normalSpd = baseSpd + Math.random()*0.358;
      const isTurbo = (normalStreak >= 3) ? true : (Math.random() < 0.28);
      normalStreak = isTurbo ? 0 : (normalStreak + 1);
      const turboMult = isTurbo ? (1.85 + Math.random()*0.45) : 1.0;
      const fw = sz + 16;
      const f={el,alien,t,turbo:isTurbo,x:dir>0?-fw:W+10,y:bestY,vx:dir*normalSpd*turboMult,ph:Math.random()*6};
      el.classList.toggle('turbo', isTurbo);
      el.querySelector('.fish-dir').style.transform=`scaleX(${CUSTOM_IMAGES[t.k]?dir:-dir})`;
      el.style.transform=`translate(${f.x}px,${f.y}px)`;
      el.style.display='';
      el.onpointerdown=e=>{e.preventDefault();e.stopPropagation();if(G.paused||G.ended)return;spawnFx(e.clientX,e.clientY);hit(f)};
      fish.push(f);
    }

    function hit(f){
      const i=fish.indexOf(f);if(i<0)return;fish.splice(i,1);
      f.el.style.display='none';
      f.el.onpointerdown=null;
      const W=ar.clientWidth||320;
      const p=document.createElement('div');p.className='pop';p.style.left=Math.max(12,Math.min(W-90,f.x+((f.t&&f.t.sz)||58)*0.3))+'px';p.style.top=f.y+'px';
      if(f.alien){
        caught++;bumpCombo(true);sfx.ok();
        p.textContent=`+1 ${G.combo>=2?`🔥x${G.combo}`:'✅'}`;p.style.color='#a7f3d0';
      }else{
        wrong++;bumpCombo(false);sfx.bad();
        p.textContent=L('สัตว์พื้นถิ่น! −1','Native Fish! −1');p.style.color='#fecdd3';
      }
      ar.appendChild(p);setTimeout(()=>p.remove(),800);
      const net=netNow();
      document.getElementById('c').textContent=net;
      const pb=document.getElementById('s1Prog');if(pb)pb.style.width=Math.min(100,Math.round(net/TARGET*100))+'%';
      if(net>=TARGET) end();
    }

    let lastT=performance.now();
    function loop(now){
      now=now||performance.now();
      const k=Math.max(.5,Math.min(3,(now-lastT)/16.667));lastT=now;
      if(!G.paused && !G.ended){
        const W=ar.clientWidth||360;
        for(let i=fish.length-1;i>=0;i--){
          const f=fish[i];
          const surge=f.turbo?(1+0.25*Math.sin(f.ph*1.5)):1;
          f.x+=f.vx*surge*k;
          f.ph+=(f.turbo?.095:.045)*k;
          const bob=Math.sin(f.ph)*(f.turbo?13:8);
          f.el.style.transform=`translate(${f.x}px,${f.y+bob}px)`;
          const fw=((f.t&&f.t.sz)||60)+24;
          if((f.vx<0 && f.x<-fw) || (f.vx>0 && f.x>W+24)){
            f.el.style.display='none';
            f.el.classList.remove('turbo');
            f.el.onpointerdown=null;
            fish.splice(i,1);
          }
        }
      }
      G.raf=requestAnimationFrame(loop);
    }

    function end(){
      const finalScore=Math.min(TARGET,netNow());
      finishStage(id,finalScore,TARGET,()=>({
        fact: L(
          'ปลาหมอคางดำ ปลาปากจระเข้ ปลาเปคู ปลานกแก้ว และปลาหางนกยูง เป็นปลาต่างถิ่น (Alien Species) ปลาเหล่านี้ไม่ได้ "ไม่ดี" ในตัวเอง ปัญหาเกิดเมื่อมนุษย์ปล่อยลงแหล่งน้ำที่ไม่ใช่ถิ่นอาศัย จนแย่งอาหารและที่อยู่ของปลาพื้นถิ่น 👉 ห้ามปล่อยปลาเลี้ยงลงแหล่งน้ำธรรมชาติเด็ดขาด!'+(misses?` (แตะเปล่า ${misses} ครั้ง หักไป ${pen} คะแนน)`:''),
          'Blackchin Tilapia, Alligator Gar, Pacu, Blood Parrot Cichlid and Guppy are non-native species. They are not "bad" by nature. The problem starts when people release them into waters that are not their home, where they outcompete native fish. 👉 Never release pet fish into natural rivers or ponds!'+(misses?` (${misses} empty taps, −${pen} pts)`:'')
        ),
        reviews: [
          ...ALIENS.map(a=>({title:`🪣 ${a.e} ${L(a.n+' (เอเลี่ยนสปีชีส์)',a.n_en+' (Invasive Alien)')}`,desc:L(a.desc,a.desc_en),ok:true})),
          ...NATIVES.map(n=>({title:`🌿 ${n.e} ${L(n.n,n.n_en)}`,desc:L(n.desc,n.desc_en),ok:true}))
        ]
      }));
    }

    for(let i=0;i<5;i++)spawn();
    G.timers.push(setInterval(spawn,620));
    addStageCountdown(35,sec=>{time=sec;const tel=document.getElementById('t');if(tel)tel.textContent=time},()=>{time=0;const tel=document.getElementById('t');if(tel)tel.textContent=0;end()});
    loop();
  });
}

/* =========================================================================
   ด่านที่ 2: การ์ดจับคู่บ้านสัตว์น้ำ (6 คู่ = 12 ใบ ในหน้าจอเดียว)
   ========================================================================= */
const PAIRS=[
  {ak:'mahseer',a:'🐟',an:'ปลาพลวงหิน',an_en:'Blue Mahseer',hk:'hab_waterfall',h:'💦',hn:'น้ำตกต้นน้ำ',hn_en:'Headwater Waterfall',
   desc:'อาศัยในน้ำตกและลำธารต้นน้ำที่ไหลเชี่ยวและมีออกซิเจนสูง',desc_en:'Lives in clear, oxygen-rich headwater waterfalls and mountain streams.'},
  {ak:'s2_featherback',a:'🐠',an:'ปลากราย',an_en:'Clown Featherback',hk:'hab_river',h:'🌾',hn:'คลองและแม่น้ำ',hn_en:'Canal & River',
   desc:'อาศัยในแม่น้ำลำคลองน้ำจืดที่ไหลเอื่อยและมีพรรณไม้น้ำ',desc_en:'Inhabits slow-moving freshwater rivers and canals with aquatic plants.'},
  {ak:'mudskipper',a:'🦎',an:'ปลาตีน',an_en:'Mudskipper',hk:'hab_mangrove',h:'🌳',hn:'ป่าชายเลน',hn_en:'Mangrove Forest',
   desc:'ปรับตัวอยู่ตามหาดโคลนและรากโกงกางในเขตน้ำกร่อย',desc_en:'Adapted to walk on mudflats and mangrove roots in brackish water.'},
  {ak:'clownfish',a:'🤡',an:'ปลาการ์ตูน',an_en:'Clownfish',hk:'hab_coral',h:'🪸',hn:'แนวปะการัง',hn_en:'Coral Reef',
   desc:'อาศัยพึ่งพากับหนวดดอกไม้ทะเลในแนวปะการังน้ำตื้น',desc_en:'Lives in mutual symbiosis among sea anemone tentacles on shallow coral reefs.'},
  {ak:'whaleshark',a:'🦈',an:'ฉลามวาฬ',an_en:'Whale Shark',hk:'hab_opensea',h:'🌊',hn:'ทะเลเปิด',hn_en:'Open Ocean',
   desc:'ฉลามที่ใหญ่ที่สุดในโลก ท่องไปตามทะเลเปิดห่างฝั่ง และกินแพลงก์ตอนกับปลาตัวเล็กด้วยการกรองน้ำ',desc_en:'The world\'s largest fish; roams the open ocean filter-feeding on plankton and small fish.'},
  {ak:'dugong',a:'🦭',an:'พะยูน',an_en:'Dugong',hk:'hab_seagrass',h:'🌿',hn:'หญ้าทะเล',hn_en:'Seagrass Bed',
   desc:'พะยูนเป็นสัตว์เลี้ยงลูกด้วยนมที่กินหญ้าทะเลเป็นอาหารหลัก จึงอาศัยตามแหล่งหญ้าทะเลน้ำตื้นชายฝั่ง',desc_en:'A marine mammal that grazes on coastal shallow-water seagrass meadows.'}
];

function game2(id){
  intro(id,()=>L(
    `🃏 พลิกไพ่จับคู่ระหว่าง <b>\"🐾 การ์ดสัตว์ (ไพ่สีน้ำเงิน)\"</b> กับ <b>\"🏞️ ถิ่นที่อยู่ (ไพ่สีทอง)\"</b> ให้ตรงกันครบทั้ง 6 คู่!<br><small style="color:var(--sea)">💡 พิเศษ: ตอนเริ่มเกมระบบจะเปิดไพ่ให้จำตำแหน่ง 2.4 วินาที และมีตัวช่วย <b>🔦 ใบ้</b> ได้ 1 ครั้ง!</small>`,
    `🃏 Flip cards to match each <b>\"🐾 Animal Card (Blue)\"</b> with its <b>\"🏞️ Habitat Card (Gold)\"</b> across all 6 pairs!<br><small style="color:var(--sea)">💡 Tip: Cards are revealed for 2.4 seconds at the start, plus you get 1 <b>🔦 Hint</b>!</small>`
  ),()=>{
    stageBgm(BGM.s2);let cards=[];
    PAIRS.forEach((p,i)=>{
      cards.push({k:i,imgKey:p.ak,e:p.a,hab:false});
      cards.push({k:i,imgKey:p.hk,e:p.h,hab:true});
    });
    cards=shuffled(cards);
    let open=[],matched=0,miss=0,time=70,lock=true,peeking=true,hintsLeft=1;

    root().innerHTML=`
      <div class="hud">
        <b>⏱️ <span id="t">70</span>s</b>
        <b id="s2StatLbl">✅ ${L('คู่ที่','Pairs')} <span id="m">0</span>/${PAIRS.length} · ${L('พลาด','Miss')} <span id="x">0</span></b>
        <button class="btn gold" id="s2HintBtn" style="min-height:32px;padding:4px 9px;font-size:.82rem">🔦 ${L('ใบ้ (1)','Hint (1)')}</button>
        ${pauseControlsHTML()}
      </div>
      <div class="peek-banner" id="s2PeekBanner">${L('👀 จำตำแหน่งไพ่ให้ดี! กำลังคว่ำไพ่เริ่มเกม...','👀 Memorize the cards! Flipping face-down soon...')}</div>
      <div class="card-board-full">
        <div class="playing-grid" id="grid"></div>
      </div>
    `;
    const g=document.getElementById('grid');
    const cardEls=[];
    const cardTitle=c=>{const pr=PAIRS[c.k];return c.hab?L(pr.hn,pr.hn_en):L(pr.an,pr.an_en)};

    cards.forEach(c=>{
      const el=document.createElement('div');
      el.className='mcard flip';
      const typeLabel = c.hab ? L('🏞️ ถิ่นที่อยู่','🏞️ Habitat') : L('🐾 การ์ดสัตว์','🐾 Animal');
      const backClass = c.hab ? 'type-hab' : 'type-animal';
      const backIcon  = c.hab ? '🏞️' : '🐾';

      el.innerHTML=`
        <div class="in">
          <div class="f ${backClass}">
            <span class="card-type-tag">${typeLabel}</span>
            <div class="center-mark">${backIcon}</div>
            <span class="corner-mark">${L('แตะเปิดไพ่','Tap to flip')}</span>
          </div>
          <div class="b ${c.hab?'hab':''}">
            <span class="card-type-tag ${c.hab?'hab':'animal'}">${typeLabel}</span>
            <div class="card-art">${renderSprite(c.imgKey,c.e,'none',54)}</div>
            <div class="card-title">${cardTitle(c)}</div>
          </div>
        </div>
      `;

      el.onclick=e=>{
        if(G.paused||lock||el.classList.contains('flip')||el.classList.contains('done'))return;
        sfx.flip();el.classList.add('flip');open.push({c,el});
        if(open.length===2){
          lock=true;const[a,b]=open;
          if(a.c.k===b.c.k&&a.c.hab!==b.c.hab){
            addPauseTimeout(()=>{
              a.el.classList.add('done');b.el.classList.add('done');
              bumpCombo(true);sfx.ok();matched++;
              const mEl=document.getElementById('m');if(mEl)mEl.textContent=matched;
              const pr=PAIRS[a.c.k];
              toast(`${L(pr.an,pr.an_en)} ↔ ${L(pr.hn,pr.hn_en)} ✅`);
              open=[];lock=false;if(matched===PAIRS.length)end();
            },350);
          }else{
            miss++;bumpCombo(false);const xEl=document.getElementById('x');if(xEl)xEl.textContent=miss;
            a.el.classList.add('wrong');b.el.classList.add('wrong');
            addPauseTimeout(()=>{sfx.bad();a.el.classList.remove('flip','wrong');b.el.classList.remove('flip','wrong');open=[];lock=false},800);
          }
        }
      };
      g.appendChild(el);
      cardEls.push({c,el});
    });

    G.onLangChange=()=>{
      const st=document.getElementById('s2StatLbl');
      if(st) st.innerHTML=`✅ ${L('คู่ที่','Pairs')} <span id="m">${matched}</span>/${PAIRS.length} · ${L('พลาด','Miss')} <span id="x">${miss}</span>`;
      const hb=document.getElementById('s2HintBtn');
      if(hb) hb.textContent=hintsLeft>0?`🔦 ${L('ใบ้ (1)','Hint (1)')}`:`🔦 ${L('ใช้แล้ว','Used')}`;
      const pb=document.getElementById('s2PeekBanner');
      if(pb) pb.textContent=L('👀 จำตำแหน่งไพ่ให้ดี! กำลังคว่ำไพ่เริ่มเกม...','👀 Memorize the cards! Flipping face-down soon...');
      cardEls.forEach(({c,el})=>{
        const tl=c.hab?L('🏞️ ถิ่นที่อยู่','🏞️ Habitat'):L('🐾 การ์ดสัตว์','🐾 Animal');
        el.querySelectorAll('.card-type-tag').forEach(t=>t.textContent=tl);
        const cm=el.querySelector('.corner-mark');if(cm)cm.textContent=L('แตะเปิดไพ่','Tap to flip');
        const ct=el.querySelector('.card-title');if(ct)ct.textContent=cardTitle(c);
      });
      applyStaticLang();
    };

    addPauseTimeout(()=>{
      if(G.ended)return;
      cardEls.forEach(x=>x.el.classList.remove('flip'));
      const pb=document.getElementById('s2PeekBanner');
      if(pb) pb.style.display='none';
      peeking=false;
      lock=false;
      sfx.flip();
    },2400);

    document.getElementById('s2HintBtn').onclick=()=>{
      if(G.paused||lock||hintsLeft<=0)return;
      const prevOpen=open.length===1?open[0]:null;
      open.forEach(x=>x.el.classList.remove('flip','wrong'));
      open=[];
      const unmatched=cardEls.filter(x=>!x.el.classList.contains('done'));
      if(unmatched.length<2)return;
      hintsLeft--;
      const btn=document.getElementById('s2HintBtn');
      if(btn){btn.disabled=true;btn.textContent=L('🔦 ใช้แล้ว','🔦 Used');}
      const targetK=(prevOpen&&!prevOpen.el.classList.contains('done'))?prevOpen.c.k:unmatched[0].c.k;
      const pairEls=cardEls.filter(x=>x.c.k===targetK).map(x=>x.el);
      lock=true;sfx.tap();
      pairEls.forEach(el=>el.classList.add('flip','hint-glow'));
      const pr=PAIRS[targetK];
      toast(`🔦 ${L('ส่องคู่ใบ้:','Hint Pair:')} ${L(pr.an,pr.an_en)} ↔ ${L(pr.hn,pr.hn_en)}`);
      addPauseTimeout(()=>{
        cardEls.forEach(x=>{if(!x.el.classList.contains('done'))x.el.classList.remove('flip','hint-glow','wrong')});
        open=[];lock=false;
      },1250);
    };

    function end(){
      const score=matched===PAIRS.length?Math.max(5,10-Math.max(0,miss-3)):Math.floor(matched*10/PAIRS.length);
      finishStage(id,score,10,()=>({
        fact: L(
          'สัตว์น้ำแต่ละชนิดปรับตัวให้เข้ากับบ้านของมัน เช่น ปลาตีนหายใจทางผิวหนังได้จึงอยู่บนเลนป่าชายเลน ส่วนปลาการ์ตูนอาศัยกับดอกไม้ทะเลในแนวปะการัง',
          'Each aquatic species is adapted to its habitat, from Mudskippers breathing through their skin on mangrove mudflats to Clownfish living among coral reef anemones.'
        ),
        reviews: PAIRS.map(p=>({title:`${p.a} ${L(p.an,p.an_en)} ➔ ${p.h} ${L(p.hn,p.hn_en)}`,desc:L(p.desc,p.desc_en),ok:true}))
      }));
    }
    addStageCountdown(70,sec=>{time=sec;const tel=document.getElementById('t');if(tel)tel.textContent=time},()=>{time=0;const tel=document.getElementById('t');if(tel)tel.textContent=0;end()},()=>!peeking);
  });
}

/* =========================================================================
   ด่านที่ 3: หน่วยแพทย์ฉุกเฉินสัตว์มีพิษ
   ========================================================================= */
const FIRST_AID_CASES=[
  {
    k:'s3_jellyfish',ic:'🪼',ans:'vinegar',
    q:'ถูกหนวด "แมงกะพรุน" สัมผัสขา ปวดแสบปวดร้อน!',
    q_en:'Stung on the leg by "Jellyfish" tentacles with burning pain!',
    ansLabel:'🍶 ราดด้วยน้ำส้มสายชู',
    ansLabel_en:'🍶 Pour Vinegar continuously',
    desc:'น้ำส้มสายชูช่วยยับยั้งไม่ให้กระเปาะเข็มพิษแมงกะพรุนยิงพิษเพิ่ม ห้ามใช้น้ำจืดราดหรือถูทรายเพราะเข็มพิษจะแตกออกมามากขึ้น! ⚠️ ข้อควรระวัง: หากมีอาการรุนแรง ปวดมาก หายใจติดขัด หรือหมดสติ ต้องรีบนำส่งโรงพยาบาลทันที',
    desc_en:'Vinegar prevents undischarged stinging cells (nematocysts) from firing more venom. Never rinse with fresh water or rub with sand! ⚠️ Seek immediate hospital care if severe pain or breathing difficulty occurs.'
  },
  {
    k:'s3_rabbitfish',ic:'🐠',ans:'hotwater',
    q:'ถูกก้านครีบแข็งของ "ปลาสลิดทะเล (ปลาใบขนุน)" ทิ่มมือปวดร้าว!',
    q_en:'Pricked on the hand by the venomous dorsal spine of a "Rabbitfish (Spinefoot)"!',
    ansLabel:'♨️ แช่น้ำอุ่นจัด 40-45°C',
    ansLabel_en:'♨️ Soak in Warm Water (40-45°C)',
    desc:'พิษจากก้านครีบแข็งของปลาสลิดทะเลเป็นสารประกอบโปรตีน การแช่น้ำอุ่น 40-45°C นาน 30 นาทีช่วยบรรเทาอาการปวดได้ ⚠️ ข้อควรระวัง: ทดสอบอุณหภูมิน้ำก่อนแช่เพื่อไม่ให้ลวกผิว และควรไปพบแพทย์เพื่อตรวจบาดแผลหรือรับวัคซีนบาดทะยัก พบแพทย์เสมอหากปวดมากหรือบวมลามขึ้น',
    desc_en:'Rabbitfish spine venom is a protein-based toxin. Immersing the wound in bearable warm water (40-45°C) for about 30 minutes helps relieve pain. ⚠️ Caution: Test the water temperature first to avoid scalding, visit a doctor to inspect the wound or get a tetanus booster, and always see a doctor if pain is severe or swelling spreads.'
  },
  {
    k:'s3_stonefish',ic:'🪨',ans:'hotwater',
    q:'เผลอเหยียบเงี่ยงหลัง "ปลาหิน (ปลากะรังหัวโขน)" ที่พรางตัวอยู่!',
    q_en:'Accidentally stepped on a camouflaged "Stonefish" dorsal spine!',
    ansLabel:'♨️ แช่น้ำอุ่นจัด 40-45°C แล้วรีบส่ง รพ.',
    ansLabel_en:'♨️ Soak in Warm Water (40-45°C) & Rush to Hospital',
    desc:'ปลาหินมีก้านครีบหลังพิษ 13 ก้าน ควรแช่แผลในน้ำอุ่น 40-45°C เพื่อช่วยบรรเทาปวด (ทดสอบความร้อนด้วยมือข้างที่ไม่โดนพิษก่อน) ⚠️ ข้อควรระวัง: พิษปลาหินรุนแรงมาก การปฐมพยาบาลเป็นเพียงการบรรเทาอาการเบื้องต้น ต้องรีบนำผู้ป่วยส่งโรงพยาบาลทันที!',
    desc_en:'Stonefish have 13 venomous dorsal spines. Soak the wound in warm water (40-45°C) for initial pain relief (test the water temperature with your uninjured hand first). ⚠️ Caution: Stonefish venom is extremely potent—first-aid is only for initial pain relief. You must rush the patient to a hospital immediately!'
  },
  {
    k:'s3_lionfish',ic:'🦁',ans:'hotwater',
    q:'ถูกก้านครีบพัดของ "ปลาสิงโต (Lionfish)" แทงเข้าที่นิ้ว!',
    q_en:'Stung on the finger by the fan-like venomous spine of a "Lionfish"!',
    ansLabel:'♨️ แช่น้ำอุ่นจัด 40-45°C',
    ansLabel_en:'♨️ Soak in Warm Water (40-45°C)',
    desc:'ก้านครีบแข็งของปลาสิงโตมีต่อมพิษโปรตีนเช่นเดียวกับปลาสลิดทะเลและปลาหิน จึงปฐมพยาบาลด้วยการแช่น้ำอุ่น 40-45°C เพื่อช่วยบรรเทาอาการปวด ⚠️ ข้อควรระวัง: หากมีเศษเงี่ยงหักค้างหรือมีอาการบวมรุนแรง ควรรีบไปพบแพทย์ที่โรงพยาบาล ใช้น้ำอุ่นที่ทนได้ ไม่ร้อนจนลวก และพบแพทย์เสมอหากปวดมากหรือบวมลามขึ้น',
    desc_en:'Lionfish spines carry protein venom like stonefish and rabbitfish. Soak in bearable 40-45°C warm water (never scalding) to help relieve pain. ⚠️ Caution: If spine fragments remain or severe swelling occurs, go to a hospital immediately, and always see a doctor if pain is severe or swelling spreads.'
  },
  {
    k:'s3_stingray',ic:'🛸',ans:'shuffle',
    q:'ต้องเดินลุยน้ำตื้นชายหาดที่มี "ปลากระเบน" ซ่อนตัวใต้ทราย!',
    q_en:'Wading through shallow sandy beach water where "Stingrays" hide!',
    ansLabel:'👣 ค่อยๆ เดินลากเท้าไถพื้นทรายเบาๆ',
    ansLabel_en:'👣 Shuffle your feet gently along the sand',
    desc:'ปลากระเบนจะใช้เงี่ยงพิษที่โคนหางฟาดป้องกันตัวเมื่อถูกเหยียบทับเท่านั้น การเดินลากเท้าไถทรายจะทำให้มันรู้ตัวและว่ายหนีไปก่อน ⚠️ ข้อควรระวัง: หากถูกเงี่ยงปลากระเบนแทง ให้แช่น้ำอุ่นบรรเทาปวดและต้องรีบไปโรงพยาบาลเพื่อตรวจเศษเงี่ยงและทำความสะอาดแผลลึก',
    desc_en:'Stingrays only strike defensively with their venomous tail spine when stepped on. Shuffling your feet gently along the sand alerts them to swim away safely. ⚠️ Caution: If stung by a stingray spine, soak in warm water (40-45°C) to relieve pain and go to a hospital immediately to check for spine fragments and clean the deep wound.'
  },
  {
    k:'s3_puffer',ic:'🎈',ans:'noeat',
    q:'พบ "ปลาปักเป้า" ที่มีพิษเตโตรโดท็อกซินในตับ ไข่ และอวัยวะภายใน!',
    q_en:'Found a "Pufferfish" containing lethal Tetrodotoxin in its liver and roe!',
    ansLabel:'🚫 ห้ามกินเด็ดขาด!',
    ansLabel_en:'🚫 Never eat it! (Heat-resistant toxin)',
    desc:'พิษเตโตรโดท็อกซินในปลาปักเป้าทนความร้อนสูงมาก ต่อให้ต้มหรือทอดจนสุกก็ยังเป็นอันตรายถึงชีวิต จึงห้ามนำมารับประทานเด็ดขาด',
    desc_en:'Tetrodotoxin in pufferfish is extremely heat-stable, so boiling or frying does not destroy it. Never consume wild pufferfish!'
  }
];

const AID_TOOLS=[
  {id:'vinegar',k:'aid_vinegar',ic:'🍶',name:'ราดน้ำส้มสายชู',name_en:'Pour Vinegar'},
  {id:'hotwater',k:'aid_hotwater',ic:'♨️',name:'แช่น้ำอุ่นจัด 40-45°C',name_en:'Hot Water 40-45°C'},
  {id:'shuffle',k:'aid_shuffle',ic:'👣',name:'เดินลากเท้าไถทราย',name_en:'Shuffle Feet on Sand'},
  {id:'noeat',k:'aid_noeat',ic:'🚫',name:'ห้ามกินเด็ดขาด!',name_en:'Never Eat!'}
];

function game3(id){
  intro(id,()=>L(
    `🚑 สวมบทหน่วยกู้ชีพชายหาดหว้ากอ! แตะเลือก <b>วิธีปฐมพยาบาลและการป้องกัน</b> ที่ถูกต้องให้ตรงกับสัตว์มีพิษทั้ง 6 เคส!<br><small style="color:#b91c1c">⚠️ หมายเหตุ: การปฐมพยาบาลในเกมเป็นเพียงการช่วยเหลือเบื้องต้น หากอาการรุนแรงต้องรีบนำส่งโรงพยาบาลทันที</small>`,
    `🚑 Join the Waghor Beach Rescue Unit! Choose the correct <b>First-Aid & Prevention</b> for all 6 venomous marine cases!<br><small style="color:#b91c1c">⚠️ Note: First-aid is for initial relief only. Always seek hospital care for severe envenomation.</small>`
  ),()=>{
    stageBgm(BGM.s3);let idx=0,score=0,history=[],pickedTool=null,curTools=shuffled(AID_TOOLS);
    function renderCase(){
      if(idx>=FIRST_AID_CASES.length){
        finishStage(id,score,FIRST_AID_CASES.length,()=>({
          fact: L(
            'จำง่ายๆ: พิษหนวดแมงกะพรุนให้ราดด้วย "น้ำส้มสายชู" (ห้ามราดน้ำจืด) ส่วนพิษจากเงี่ยงปลาทะเล (ปลาสลิดทะเล ปลาหิน ปลาสิงโต ปลากระเบน) ให้แช่ "น้ำอุ่น 40-45°C" เพื่อลดปวดเบื้องต้น ทั้งนี้หากมีอาการแพ้รุนแรงหรือบาดแผลลึก ต้องรีบไปพบแพทย์ที่โรงพยาบาลทันที!',
            'Rule of thumb: Use "Vinegar" for jellyfish stings (never fresh water!), and soak venomous fish spine wounds (Rabbitfish, Stonefish, Lionfish, Stingray) in bearable "Warm Water (40-45°C)" for initial pain relief. Always go to a hospital immediately for severe symptoms or deep wounds!'
          )+medNote(),
          reviews: history.map(({c,ok})=>({
            title:`${c.ic} ${L(c.q,c.q_en)}`,
            desc:`<b>${L('วิธีที่ถูก:','Correct Action:')} ${L(c.ansLabel,c.ansLabel_en)}</b>: ${L(c.desc,c.desc_en)}`,
            ok
          }))
        }));
        return;
      }
      const c=FIRST_AID_CASES[idx];
      const qTxt=L(c.q,c.q_en), ansLbl=L(c.ansLabel,c.ansLabel_en), descTxt=L(c.desc,c.desc_en);
      root().innerHTML=`
        <div class="hud"><b>🚑 ${L('เคสที่','Case')} ${idx+1}/${FIRST_AID_CASES.length}</b><b>✅ ${L(`รักษาถูก ${score} เคส`,`Solved: ${score}`)}</b>${pauseControlsHTML()}</div>
        <div class="inner-scroll-box" id="s3ScrollBox">
          <div style="background:#fff0f3;color:#b91c1c;border:2px solid #ff5d73;border-radius:14px;padding:8px 12px;font-size:.86rem;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:600;text-align:center;flex-shrink:0">${L('🏥 ความรู้ปฐมพยาบาลเบื้องต้น · หากถูกพิษรุนแรงต้องรีบไปพบแพทย์ที่โรงพยาบาลทันที','🏥 Basic First-Aid Guide · Always seek hospital care for severe symptoms')}</div>
          <div class="card" style="text-align:center;padding:12px;flex-shrink:0">
            <div class="s3-photo-box">${renderSprite(c.k,c.ic,'none',260)}</div>
            <h3 style="margin:8px 0 4px;font-size:1.22rem;color:var(--deep)">${qTxt}</h3>
          </div>
          <div class="card" style="flex-shrink:0">
            <div style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:700;margin-bottom:8px">${L('🧰 เลือกวิธีปฐมพยาบาล / การปฏิบัติที่ถูกต้อง:','🧰 Select the correct First-Aid / Action:')}</div>
            <div class="choice-grid ${pickedTool?'locked':''}" id="s3Grid">
              ${curTools.map(t=>`
                <div class="choice-chip ${pickedTool?(t.id===c.ans?'correct':(t.id===pickedTool?'wrong':'')):''}" data-tool="${t.id}">
                  <span class="tool-ic">${renderSprite(t.k,t.ic,'none',74)}</span>
                  <span>${L(t.name,t.name_en)}</span>
                </div>
              `).join('')}
            </div>
            <div id="s3Feedback"></div>
          </div>
        </div>
      `;
      function showFeedbackBox(ok,shouldScroll=false){
        const fb=document.getElementById('s3Feedback');
        if(fb){
          fb.innerHTML=`
            <div class="instant-explain ${ok?'':'wrong'}">
              <b style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;color:${ok?'#14573a':'#7a1b2b'}">${ok?L('✅ ปฐมพยาบาลถูกต้อง!','✅ Correct First-Aid!'):L('❌ วิธีที่ถูกต้องคือ:','❌ Correct Action:')} ${ansLbl}</b>
              <div style="margin:4px 0 10px">${descTxt}</div>
              <button class="btn ${ok?'ok':'coral'} full" id="s3NextBtn">${idx+1<FIRST_AID_CASES.length?L('ไปเคสต่อไป ➡️','Next Case ➡️'):L(`ดูสรุปผลด่านที่ ${id} 🏁`,`View Stage ${id} Results 🏁`)}</button>
            </div>
          `;
          document.getElementById('s3NextBtn').onclick=()=>{pickedTool=null;idx++;curTools=shuffled(AID_TOOLS);renderCase()};
          if(shouldScroll){
            setTimeout(()=>{try{fb.scrollIntoView({behavior:'smooth',block:'nearest'})}catch(e){}},40);
          }
        }
      }
      if(pickedTool){
        showFeedbackBox(pickedTool===c.ans,false);
      }
      root().querySelectorAll('[data-tool]').forEach(btn=>{
        btn.onclick=e=>{
          if(G.paused||pickedTool)return;
          pickedTool=btn.dataset.tool;
          const grid=btn.parentElement;grid.classList.add('locked');
          const ok=pickedTool===c.ans;
          btn.classList.add(ok?'correct':'wrong');
          if(!ok){const r=root().querySelector(`[data-tool="${c.ans}"]`);if(r)r.classList.add('correct')}
          if(ok){score++;bumpCombo(true);sfx.ok();toast(`${L('ถูกต้อง!','Correct!')} ${ansLbl} ✅`)}
          else{bumpCombo(false);sfx.bad();toast(`${L('ผิดวิธี! ต้องใช้','Incorrect! Use')} ${ansLbl} ❌`)}
          history.push({c,ok});
          showFeedbackBox(ok,true);
        };
      });
    }
    G.onLangChange=renderCase;
    renderCase();
  });
}

/* =========================================================================
   ด่านที่ 4: เรียงลำดับห่วงโซ่อาหาร (Drag & Drop)
   ========================================================================= */
const FOOD_CHAINS=[
  {
    name:'ห่วงโซ่อาหารที่ 1: ระบบนิเวศแหล่งน้ำจืด',
    name_en:'Food Chain 1: Freshwater Ecosystem',
    items:[
      {id:'fw1',k:'s4_algae',order:1,ic:'🌿',name:'สาหร่ายและไม้น้ำ',name_en:'Algae & Aquatic Plants',role:'ผู้ผลิต (สังเคราะห์ด้วยแสง)',role_en:'Producer (Photosynthesis)'},
      {id:'fw2',k:'g1_silverbarb',order:2,ic:'🐟',name:'ปลาตะเพียนขาว',name_en:'Silver Barb',role:'ผู้บริโภคขั้นที่ 1 (กินพืช)',role_en:'Primary Consumer (Herbivore)'},
      {id:'fw3',k:'s4_striped_snakehead',order:3,ic:'🐠',name:'ปลาช่อน',name_en:'Striped Snakehead',role:'ผู้บริโภคขั้นที่ 2 (กินปลาเล็ก)',role_en:'Secondary Consumer (Carnivore)'},
      {id:'fw4',k:'g1_snakehead',order:4,ic:'👑',name:'ปลาชะโด',name_en:'Giant Snakehead',role:'ผู้ล่าสูงสุดของแหล่งน้ำจืด',role_en:'Freshwater Apex Predator'}
    ],
    desc:'พลังงานเริ่มจากสาหร่ายและไม้น้ำ (ผู้ผลิต) ➔ ปลาตะเพียนขาวกินพืช ➔ ปลาช่อนกินปลาเล็ก ➔ ปลาชะโดเป็นผู้ล่าสูงสุด',
    desc_en:'Energy flows from Algae & Aquatic Plants (Producer) ➔ Silver Barb (Herbivore) ➔ Striped Snakehead ➔ Giant Snakehead (Apex Predator).'
  },
  {
    name:'ห่วงโซ่อาหารที่ 2: ระบบนิเวศท้องทะเล',
    name_en:'Food Chain 2: Waghor Marine Ecosystem',
    items:[
      {id:'sw1',k:'s4_phyto',order:1,ic:'🦠',name:'แพลงก์ตอนพืช',name_en:'Phytoplankton',role:'ผู้ผลิตแห่งท้องทะเล',role_en:'Marine Primary Producer'},
      {id:'sw2',k:'s4_krill',order:2,ic:'🦐',name:'กุ้งเคย & แพลงก์ตอนสัตว์',name_en:'Krill & Zooplankton',role:'ผู้บริโภคขั้นที่ 1',role_en:'Primary Consumer'},
      {id:'sw3',k:'s4_fusilier',order:3,ic:'🐟',name:'ปลากล้วยหางเหลือง',name_en:'Yellowtail Fusilier',role:'ผู้บริโภคขั้นที่ 2 (ปลาฝูง)',role_en:'Secondary Consumer (Schooling Fish)'},
      {id:'sw4',k:'grouper',order:4,ic:'👑',name:'ปลาหมอทะเลยักษ์',name_en:'Giant Grouper',role:'ผู้ล่าสูงสุดแห่งท้องทะเล',role_en:'Marine Apex Predator'}
    ],
    desc:'ในทะเล แพลงก์ตอนพืชเป็นผู้ผลิต ➔ กุ้งเคยกินแพลงก์ตอนพืช ➔ ปลากล้วยหางเหลืองกินกุ้งเคย ➔ ปลาหมอทะเลยักษ์เป็นผู้ล่าสูงสุด',
    desc_en:'In the sea, Phytoplankton (Producer) ➔ Krill & Zooplankton ➔ Yellowtail Fusilier ➔ Giant Grouper (Apex Predator).'
  }
];

function game4(id){
  intro(id,()=>L(
    `ด่านนี้แบ่งเป็น <b>2 พาร์ท</b> เพื่อเรียนรู้และลงสนามจริง:<br>` +
    `🔗 <b>พาร์ทที่ 1 (เรียงห่วงโซ่อาหาร):</b> ลากสิ่งมีชีวิตวางลงช่อง <b>1 (ผู้ผลิต ☀️) ➔ 2 ➔ 3 ➔ 4 (ผู้ล่าสูงสุด 👑)</b> ให้ครบ 2 ระบบนิเวศ<br>` +
    `🧬 <b>พาร์ทที่ 2 (วิวัฒนาการไต่ห่วงโซ่):</b> บังคับสิ่งมีชีวิตว่ายน้ำกินเหยื่อ <b style="color:#1a9c5e">วงเขียว</b> หลบผู้ล่า <b style="color:#d6283b">วงแดง</b> กินครบ 4 ตัวเพื่อวิวัฒนาการขึ้นขั้นถัดไป!`,
    `This stage has <b>2 Parts</b>:<br>` +
    `🔗 <b>Part 1 (Order the Food Chain):</b> Drag organisms into slots <b>1 (Producer ☀️) ➔ 2 ➔ 3 ➔ 4 (Apex Predator 👑)</b> across 2 ecosystems.<br>` +
    `🧬 <b>Part 2 (Food Chain Evolution):</b> Steer your creature to eat <b style="color:#1a9c5e">green prey</b>, dodge <b style="color:#d6283b">red predators</b>, and eat 4 prey to evolve!`
  ),()=>{
    let cIdx=0,part1Score=0,part1History=[];

    function startChain(){
      if(cIdx>=FOOD_CHAINS.length){
        showPart2Transition();
        return;
      }
      const ch=FOOD_CHAINS[cIdx];
      let slotMap={}, swapFromSlot=null, checkedOnce=false, chainDone=false;
      const lockedSlots=new Set();
      const pool=shuffleNotSolved(ch.items,arr=>arr.every((x,i)=>x.order===i+1));

      function evaluateChain(){
        if(Object.keys(slotMap).length<4 || chainDone)return;
        let correctCount=0;
        [0,1,2,3].forEach(i=>{if(slotMap[i] && slotMap[i].order===i+1)correctCount++});
        if(correctCount===4){
          chainDone=true;
          const pts = checkedOnce ? 3 : 4;
          part1Score += pts;
          bumpCombo(true);sfx.ok();
          toast(L(`⚡ เรียงถูกต้องครบ 4 ขั้น! (+${pts} คะแนน)`,`⚡ All 4 steps correct! (+${pts} pts)`));
          part1History.push({ch,ok:true,pts});
          renderUI(true);
        }else if(!checkedOnce){
          checkedOnce=true;
          swapFromSlot=null;
          [0,1,2,3].forEach(i=>{if(slotMap[i] && slotMap[i].order===i+1)lockedSlots.add(i)});
          bumpCombo(false);sfx.bad();
          toast(L(`มีช่องที่ยังไม่ถูก ${4-correctCount} ช่อง! แตะสลับช่องสีแดงแล้วกดตรวจคำตอบอีกครั้งได้เลย 🔄`,`${4-correctCount} slots are out of order! Swap the red slots and tap Check Answer again 🔄`));
          renderUI(false);
        }else{
          chainDone=true;
          part1Score += correctCount;
          sfx.bad();
          toast(L(`เรียงถูก ${correctCount}/4 ขั้น`,`Correct: ${correctCount}/4 steps`));
          part1History.push({ch,ok:false,pts:correctCount});
          renderUI(true);
        }
      }

      function renderUI(showNext=false){
        const chName=L(ch.name,ch.name_en), chDesc=L(ch.desc,ch.desc_en);
        const roleLabels=LANG==='en'
          ? ['Producer ☀️','Herbivore 🌿','Mesopredator 🐟','Apex Predator 👑']
          : ['ผู้ผลิต ☀️','กินพืช 🌿','กินสัตว์เล็ก 🐟','ผู้ล่าสูงสุด 👑'];
        const usedIds = new Set(Object.values(slotMap).map(x=>x.id));
        const filledCount = Object.keys(slotMap).length;

        root().innerHTML=`
          <div class="hud"><b>🔗 ${L(`พาร์ท 1/2 · เซ็ต ${cIdx+1}/2`,`Part 1/2 · Chain ${cIdx+1}/2`)}</b><b>🎯 ${L(`คะแนน ${part1Score}/16`,`Score ${part1Score}/16`)}</b>${pauseControlsHTML()}</div>
          <div class="card" style="padding:14px">
            <h3 style="margin:0 0 4px;font-size:1.05rem;color:var(--deep)">${chName}</h3>
            <p style="margin:0 0 8px;font-size:.84rem;color:var(--muted);line-height:1.35">
              ${checkedOnce && !chainDone
                ? L('🔄 <b style="color:#9b2c3d">แตะสลับช่องสีแดงให้ถูกตำแหน่ง แล้วกดปุ่มตรวจคำตอบ (ช่องสีเขียวถูกล็อกแล้ว)</b>','🔄 <b style="color:#9b2c3d">Tap red slots to swap them, then press Check Answer (green slots are locked)</b>')
                : L('🖐️ ลากหรือแตะสิ่งมีชีวิตใส่ช่อง 1 ➔ 4 · แตะช่องที่วางแล้วเพื่อสลับหรือแตะซ้ำเพื่อนำออก','🖐️ Drag or tap organisms into slots 1 ➔ 4 · Tap placed slots to swap or tap again to remove')}
            </p>
            <div class="slot-row">
              ${[0,1,2,3].map(i=>{
                const p=slotMap[i];
                const isLocked=lockedSlots.has(i);
                let stCls = p ? 'filled' : '';
                if(chainDone && p){
                  stCls += (p.order===i+1) ? ' slot-ok slot-locked' : ' slot-err';
                }else if(checkedOnce){
                  if(isLocked) stCls += ' slot-ok slot-locked';
                  else if(p) stCls += ' slot-err';
                }
                if(swapFromSlot===i) stCls += ' slot-swap-sel';
                return `<div class="slot-box ${stCls}" ${isLocked?'':`data-drop-id="${i}"`} data-slot-clear="${i}">
                  <div class="slot-num">${i+1}</div>
                  ${p?`<span class="s4-slot-ic">${renderSprite(p.k,p.ic,'none',44)}</span><div class="s4-slot-name">${L(p.name,p.name_en)}</div>`
                     :`<div style="color:var(--muted);font-size:.82rem;line-height:1.25;padding-top:6px">📥 ${L(`ช่องที่ ${i+1}`,`Slot ${i+1}`)}<br><small style="font-size:.74rem">(${roleLabels[i]})</small></div>`}
                </div>`;
              }).join('')}
            </div>

            ${showNext ? `
              <div class="instant-explain">
                <b style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;color:#14573a">⚡ ${L('ลำดับที่ถูกต้อง:','Correct Order:')} ${ch.items.map(x=>`${x.ic} ${L(x.name,x.name_en)}`).join(' ➔ ')}</b>
                <div style="margin:4px 0 10px">${chDesc}</div>
                <button class="btn ${cIdx+1<FOOD_CHAINS.length?'ok':'gold'} full" id="s4NextBtn">${cIdx+1<FOOD_CHAINS.length?L('ไปห่วงโซ่ชุดที่ 2 (ท้องทะเล) ➡️','Next Food Chain (Sea) ➡️'):L('🧬 ไปต่อพาร์ทที่ 2: วิวัฒนาการไต่ห่วงโซ่ ➡️','🧬 Continue to Part 2: Food Chain Evolution ➡️')}</button>
              </div>
            ` : `
              <button class="btn ${checkedOnce?'gold':'ok'} full" id="s4CheckBtn" ${filledCount<4?'disabled':''} style="min-height:42px;padding:9px 14px;margin:4px 0 8px;font-size:.95rem">
                ${checkedOnce?L('✅ ตรวจคำตอบอีกครั้ง','✅ Check Answer Again'):L(`✅ ตรวจคำตอบ (${filledCount}/4)`,`✅ Check Answer (${filledCount}/4)`)}
              </button>
              <div style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:700;font-size:.86rem;margin:4px 0 6px">${L('🦀 ถาดสิ่งมีชีวิต (ลากหรือแตะเลือกไปวางช่องด้านบน):','🦀 Organisms Tray (Drag or tap into slots above):')}</div>
              <div class="drag-tray">
                ${pool.map(it=>{
                  const placed=usedIds.has(it.id);
                  return `
                  <div class="drag-item ${placed?'placed':''}" ${placed?'aria-hidden="true"':`data-drag-id="${it.id}" data-drag-label="${it.ic} ${L(it.name,it.name_en)}"`}>
                    <span class="s4-drag-ic">${renderSprite(it.k,it.ic,'none',44)}</span>
                    <div class="s4-drag-txt"><div class="s4-drag-name">${L(it.name,it.name_en)}</div><small class="s4-drag-role">${L(it.role,it.role_en)}</small></div>
                  </div>
                `}).join('')}
              </div>
            `}
          </div>
        `;

        if(showNext){
          const nb=document.getElementById('s4NextBtn');
          if(nb) nb.onclick=()=>{sfx.tap();cIdx++;startChain()};
          return;
        }

        const cb=document.getElementById('s4CheckBtn');
        if(cb) cb.onclick=()=>{if(!G.paused&&!chainDone&&Object.keys(slotMap).length===4)evaluateChain()};

        root().querySelectorAll('[data-slot-clear]').forEach(sl=>{
          sl.addEventListener('click', ()=>{
            if(G.paused||chainDone)return;
            const idx=+sl.dataset.slotClear;
            if(lockedSlots.has(idx))return;
            if(swapFromSlot!==null){
              if(swapFromSlot===idx){
                delete slotMap[idx];
                swapFromSlot=null;
                sfx.tap();renderUI();
              }else{
                const tmp=slotMap[swapFromSlot];
                if(slotMap[idx]) slotMap[swapFromSlot]=slotMap[idx];
                else delete slotMap[swapFromSlot];
                slotMap[idx]=tmp;
                swapFromSlot=null;
                sfx.flip();
                renderUI();
              }
              return;
            }
            if(slotMap[idx]){
              swapFromSlot=idx;
              sfx.tap();
              renderUI();
            }
          });
        });

        bindTouchDragDrop(root(), (itemId, dropSlotStr)=>{
          if(G.paused||chainDone)return;
          const slotIdx = +dropSlotStr;
          if(lockedSlots.has(slotIdx))return;
          const it = pool.find(x=>x.id===itemId);
          if(!it)return;
          sfx.tap();
          swapFromSlot=null;
          slotMap[slotIdx] = it;
          renderUI();
        });
      }
      G.onLangChange=()=>renderUI(chainDone);
      renderUI();
    }

    /* ===== พาร์ทที่ 2: วิวัฒนาการไต่ห่วงโซ่ (Food Chain Evolution) ===== */
    const S45_SPR={
      sun:{get src(){return CUSTOM_IMAGES.s4_sun},ar:1.0,face:'N'},
      algae:{get src(){return CUSTOM_IMAGES.s4_algae},ar:218/260,face:'N'},
      barb:{get src(){return CUSTOM_IMAGES.g1_silverbarb},ar:256/174,face:'R'},
      striped:{get src(){return CUSTOM_IMAGES.s4_striped_snakehead},ar:1057/328,face:'R'},
      snake:{get src(){return CUSTOM_IMAGES.g1_snakehead},ar:256/103,face:'R'},
      phyto:{get src(){return CUSTOM_IMAGES.s4_phyto},ar:260/201,face:'N'},
      krill:{get src(){return CUSTOM_IMAGES.s4_krill},ar:237/260,face:'L'},
      fusilier:{get src(){return CUSTOM_IMAGES.s4_fusilier},ar:1101/490,face:'R'},
      grouper:{get src(){return CUSTOM_IMAGES.grouper},ar:280/109,face:'L'}
    };
    const S45_CHAINS=[
      {name:'แหล่งน้ำจืด',name_en:'Freshwater',sun:'☀️',
       lv:[{s:S45_SPR.algae,n:'สาหร่ายและไม้น้ำ',e:'Algae & Aquatic Plants'},{s:S45_SPR.barb,n:'ปลาตะเพียนขาว',e:'Silver Barb'},{s:S45_SPR.striped,n:'ปลาช่อน',e:'Striped Snakehead'},{s:S45_SPR.snake,n:'ปลาชะโด',e:'Giant Snakehead'}],
       desc:'พลังงานเริ่มจากสาหร่ายและไม้น้ำ (ผู้ผลิต) ➔ ปลาตะเพียนขาวกินพืช ➔ ปลาช่อนกินปลาเล็ก ➔ ปลาชะโดเป็นผู้ล่าสูงสุด',
       desc_en:'Energy flows from Algae & Aquatic Plants (Producer) ➔ Silver Barb (Herbivore) ➔ Striped Snakehead ➔ Giant Snakehead (Apex Predator).'},
      {name:'ท้องทะเล',name_en:'Sea',sun:'☀️',
       lv:[{s:S45_SPR.phyto,n:'แพลงก์ตอนพืช',e:'Phytoplankton'},{s:S45_SPR.krill,n:'กุ้งเคย & แพลงก์ตอนสัตว์',e:'Krill & Zooplankton'},{s:S45_SPR.fusilier,n:'ปลากล้วยหางเหลือง',e:'Yellowtail Fusilier'},{s:S45_SPR.grouper,n:'ปลาหมอทะเลยักษ์',e:'Giant Grouper'}],
       desc:'ในทะเล แพลงก์ตอนพืชเป็นผู้ผลิต ➔ กุ้งเคยกินแพลงก์ตอนพืช ➔ ปลากล้วยหางเหลืองกินกุ้งเคย ➔ ปลาหมอทะเลยักษ์เป็นผู้ล่าสูงสุด',
       desc_en:'In the sea, Phytoplankton (Producer) ➔ Krill & Zooplankton ➔ Yellowtail Fusilier ➔ Giant Grouper (Apex Predator).'}
    ];
    const CFG={
      climbTime:55,
      apexTime:18,
      apexGoal:5,
      need:4,
      playerMax:225,
      predSpeed:[90,110,130],
      predTurn:2.3,
      respawn:.9,
      spawnFood:200,
      predSense:250,
      preySpeed:[26,28,46],
      fleeSpeed:120,
      invul:1.5,
      evoTime:3.4,
      accel:24,
      dead:.07,
      hitLoss:2
    };
    const SZ_BASE=[44,52,64,84],SZ=SZ_BASE.slice();

    function boxOf(sp,S){return sp.ar>=1?{w:S,h:S/sp.ar}:{w:S*sp.ar,h:S}}
    function radOf(w,h){return .36*Math.min(w,h)+.12*Math.max(w,h)}
    function thumb(sp,px){const b=boxOf(sp,px);return `<img src="${sp.src}" alt="" style="width:${b.w}px;height:${b.h}px">`}
    function ladderHTML(c,peak,cur){
      const ch=S45_CHAINS[c];
      return ch.lv.map((l,i)=>`<div class="s45-chip ${i===cur?'on':''} ${peak!=null&&i<=peak&&i!==cur?'done':''} ${cur!=null&&i===cur-1?'eatc':''} ${cur!=null&&i===cur+1?'dangc':''}">${thumb(l.s,36)}</div>`).join('<span class="s45-arr">›</span>');
    }

    const ctlMode='joy';

    // ดนตรีพื้นหลังแนวเร้าใจเฉพาะพาร์ทที่ 2 ของด่าน 4
    let bgmTimer=null,bgmNextTime=0,bgmStep=0,bgmPlaying=false,bgmGain=null;
    const BASS_SEQ=[
      82.4, 0, 82.4, 98.0,  82.4, 0, 110.0, 0,
      82.4, 0, 123.5, 0,    146.8, 123.5, 110.0, 98.0,
      82.4, 0, 82.4, 98.0,  82.4, 0, 110.0, 0,
      82.4, 0, 146.8, 0,    164.8, 146.8, 123.5, 110.0
    ];
    const ARP_SEQ=[
      329.6, 0, 392.0, 0,  493.9, 0, 392.0, 0,
      329.6, 0, 440.0, 0,  493.9, 0, 587.3, 0,
      659.3, 0, 587.3, 0,  493.9, 0, 440.0, 0,
      392.0, 0, 440.0, 0,  493.9, 0, 392.0, 0
    ];
    function ensureBgmGain(){
      if(!ctx())return null;
      if(!bgmGain){bgmGain=AC.createGain();bgmGain.gain.value=SND?.18:0;bgmGain.connect(MG)}
      return bgmGain;
    }
    function playKick(t){
      if(!AC||!SND||!bgmGain)return;
      try{
        const osc=AC.createOscillator(),g=AC.createGain();
        osc.type='sine';osc.frequency.setValueAtTime(145,t);
        osc.frequency.exponentialRampToValueAtTime(36,t+.08);
        g.gain.setValueAtTime(.5,t);g.gain.exponentialRampToValueAtTime(.001,t+.095);
        osc.connect(g);g.connect(bgmGain);osc.start(t);osc.stop(t+.1);
      }catch(e){}
    }
    function playHat(t,open){
      if(!AC||!SND||!bgmGain)return;
      try{
        const buf=noiseBuf();if(!buf)return;
        const src=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
        src.buffer=buf;f.type='highpass';f.frequency.value=6500;
        const d=open?.065:.025,v=open?.14:.07;
        g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);
        src.connect(f);f.connect(g);g.connect(bgmGain);src.start(t);src.stop(t+d+.005);
      }catch(e){}
    }
    function playBass(freq,t,dur,accent){
      if(!AC||!SND||!bgmGain||!freq)return;
      try{
        const osc=AC.createOscillator(),filter=AC.createBiquadFilter(),g=AC.createGain();
        osc.type='sawtooth';osc.frequency.setValueAtTime(freq,t);
        filter.type='lowpass';
        filter.frequency.setValueAtTime(accent?1050:640,t);
        filter.frequency.exponentialRampToValueAtTime(160,t+dur*.85);
        filter.Q.value=3.2;
        g.gain.setValueAtTime(.001,t);
        g.gain.linearRampToValueAtTime(accent?.28:.22,t+.008);
        g.gain.exponentialRampToValueAtTime(.001,t+dur);
        osc.connect(filter);filter.connect(g);g.connect(bgmGain);
        osc.start(t);osc.stop(t+dur+.015);
      }catch(e){}
    }
    function playArp(freq,t,dur){
      if(!AC||!SND||!bgmGain||!freq)return;
      try{
        const osc=AC.createOscillator(),filter=AC.createBiquadFilter(),g=AC.createGain();
        osc.type='triangle';osc.frequency.setValueAtTime(freq,t);
        filter.type='lowpass';filter.frequency.setValueAtTime(2400,t);
        filter.frequency.exponentialRampToValueAtTime(450,t+dur);
        filter.Q.value=2.2;
        g.gain.setValueAtTime(.001,t);
        g.gain.linearRampToValueAtTime(.12,t+.008);
        g.gain.exponentialRampToValueAtTime(.001,t+dur);
        osc.connect(filter);filter.connect(g);g.connect(bgmGain);
        osc.start(t);osc.stop(t+dur+.01);
      }catch(e){}
    }
    function stopBGM(){
      bgmPlaying=false;
      if(bgmTimer){clearInterval(bgmTimer);bgmTimer=null}
      if(bgmGain&&AC){try{bgmGain.gain.setTargetAtTime(0,AC.currentTime,.05)}catch(e){}}
    }
    G.cleanups.push(stopBGM);

    // หน้าคั่นเข้าสู่พาร์ท 2 แบบกระชับ (ลดคำอธิบายที่ซ้ำกับพาร์ทแรก)
    function showPart2Transition(){
      const ch2=S45_CHAINS[1];
      const fo=boxOf(ch2.lv[0].s,38),pr=boxOf(ch2.lv[2].s,58);
      root().innerHTML=`<div class="card" style="text-align:center">
        <div style="display:inline-block;background:#e3f2fa;color:var(--ocean);font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:700;font-size:.85rem;padding:4px 12px;border-radius:99px;margin-bottom:4px">
          ✅ ${L(`จบพาร์ทที่ 1 (ได้ ${part1Score}/8 คะแนน)`,`Part 1 Complete (${part1Score}/8 pts)`)}
        </div>
        <h2 style="margin:4px 0 6px">🧬 ${L('พาร์ทที่ 2/2: วิวัฒนาการไต่ห่วงโซ่','Part 2/2: Food Chain Evolution')}</h2>
        <div class="fact inner-scroll" style="text-align:center;margin:8px 0">
          <p style="margin:2px 0 6px">${L('สวมบทสิ่งมีชีวิตในห่วงโซ่ที่เพิ่งเรียง! ว่ายไปกิน <b style="color:#1a9c5e">วงเขียว</b> แล้วหลบ <b style="color:#d6283b">วงแดง</b>','Now live the food chain! Swim to eat <b style="color:#1a9c5e">green rings</b> and dodge <b style="color:#d6283b">red rings</b>.')}</p>
          <div class="s45-leg" style="margin:6px 0 2px">
            <div><div class="s45-ent s45-food" style="width:${fo.w}px;height:${fo.h}px"><img src="${ch2.lv[0].s.src}" alt=""><i class="ring"></i></div>${L('กินได้ ✅','Eat ✅')}</div>
            <div><div class="s45-ent s45-pred" style="width:${pr.w}px;height:${pr.h}px"><img src="${ch2.lv[2].s.src}" alt=""><i class="ring"></i></div>${L('หนี!!! ⚠️','Run!!! ⚠️')}</div>
          </div>
          <p style="font-size:.84rem;color:var(--muted);margin:4px 0">${L(`กินครบ ${CFG.need} ตัว = วิวัฒนาการ · โดนชนเสียพลังงาน/ลดขั้น (ไม่ Game Over)`,`Eat ${CFG.need} = evolve · Hits cost energy/step (no game over)`)}</p>
          <p style="font-size:.86rem;color:var(--deep);font-weight:700;margin:8px 0 2px">🕹️ ${L('วิธีบังคับ: แตะแล้วลากนิ้วตรงไหนก็ได้บนบ่อน้ำ จอยสติ๊กจะลอยตามนิ้วทันที!','Control: Touch & drag anywhere on the pond — the floating joystick follows your thumb!')}</p>
        </div>
        <button class="btn full" id="s45GoBtn">${L('🌊 เริ่มว่ายน้ำพาร์ทที่ 2!','🌊 Start Part 2!')}</button>
      </div>`;
      document.getElementById('s45GoBtn').onclick=()=>{sfx.tap();launchEvoGame()};
      G.onLangChange=showPart2Transition;
    }

    function launchEvoGame(){
      const E={
        mode:'play',c:0,started:false,T:CFG.climbTime,Tmax:CFG.climbTime,apex:false,apexEaten:0,peak:0,
        joy:{active:false,vx:0,vy:0,pid:null},clock:0,evoT:0,pulse:false,vig:0,_vv:-1,buzz:-9,
        P:{x:0,y:0,tx:0,ty:0,jvx:0,jvy:0,lv:0,prog:0,inv:0,face:1,r:20,el:null,w:0,h:0,fl:1,sp:null},
        ents:[],last:performance.now(),scores:[0,0],hits:0,W:360,H:360
      };

      function sfxEat(){bloop(500,1100,.12,.24);fx.vib(15)}
      function sfxBad(){bloop(420,190,.26,.26);bloop(300,150,.22,.16,.12);fx.vib([40,50,40])}
      function sfxBoom(){
        tone(130,.55,'sine',.42,0,45);
        [293.7,370,440,587.3,740,880].forEach((f,i)=>tone(f,.18,'triangle',.17,i*.12,f*1.1));
        tone(587.3,.55,'triangle',.24,.78,1174.6);
        tone(880,.65,'sine',.2,.92,1760);
        fx.vib([40,60,100]);
      }

      function scheduleBgm(){
        if(!bgmPlaying||!AC||E.mode!=='play'||G.paused||G.ended||document.hidden){
          if(bgmGain&&AC)bgmGain.gain.setTargetAtTime(0,AC.currentTime,.05);
          return;
        }
        if(bgmGain)bgmGain.gain.setTargetAtTime(!SND?0:(E.evoT>0?.05:.18),AC.currentTime,.08);
        if(!SND)return;
        const bpm=E.apex?144:(E.T<8&&E.started?140:130);
        const stepDur=60/(bpm*4);
        while(bgmNextTime<AC.currentTime+.12){
          const t=Math.max(AC.currentTime,bgmNextTime),s=bgmStep;
          if(s%4===0||(E.apex&&(s===14||s===30)))playKick(t);
          if(s%4===2)playHat(t,true);else if(s%2===1)playHat(t,false);
          let bf=BASS_SEQ[s];
          if(bf>0){if(E.apex)bf*=2;playBass(bf,t,stepDur*.9,s%4===0)}
          let af=ARP_SEQ[s];
          if(af>0)playArp(af,t,stepDur*.95);
          bgmNextTime+=stepDur;
          bgmStep=(bgmStep+1)%32;
        }
      }
      function startBGM(){
        ensureBgmGain();if(!AC)return;
        bgmPlaying=true;bgmStep=0;bgmNextTime=AC.currentTime+.05;
        if(bgmGain)bgmGain.gain.setValueAtTime(SND?.18:0,AC.currentTime);
        if(!bgmTimer){bgmTimer=setInterval(scheduleBgm,25);G.timers.push(bgmTimer)}
      }

      root().innerHTML=`<div id="s45App">
        <div id="s45Top">
          <div id="s45Rd"></div>
          ${pauseControlsHTML()}
        </div>
        <div id="s45Lad"></div>
        <div id="s45Bar"><i id="s45Barf"></i></div>
        <div id="s45ArenaWrap">
          <div id="s45Arena" data-c="0" role="application" aria-label="Swimming Arena">
            <div id="s45Hint"><b>🕹️</b><span id="s45HintTx"></span></div>
            <div id="s45Lbl"></div>
            <div id="s45EvoFx"></div>
            <div id="s45Flash"></div>
            <div id="s45Vig"></div>
            <div id="s45Burst"></div>
            <div id="s45FloatJoy" aria-hidden="true">
              <div id="s45JoyBase">
                <span class="s45-joy-tick u"></span>
                <span class="s45-joy-tick d"></span>
                <span class="s45-joy-tick l"></span>
                <span class="s45-joy-tick r"></span>
                <div id="s45JoyKnob"></div>
              </div>
            </div>
          </div>
        </div>
      </div>`;

      const arena=document.getElementById('s45Arena');
      const floatJoy=document.getElementById('s45FloatJoy');
      const joyBase=document.getElementById('s45JoyBase');
      const joyKnob=document.getElementById('s45JoyKnob');
      const JOY_MAX_R=46;
      const JOY_LEASH_R=66;
      let joyOriginX=0,joyOriginY=0;
      const keysDown={u:false,d:false,l:false,r:false};

      function makeEl(cls,sp,S,emoji){
        const b=emoji?{w:S,h:S}:boxOf(sp,S);
        const el=document.createElement('div');el.className='s45-ent '+cls;
        el.style.width=b.w+'px';el.style.height=b.h+'px';
        el.innerHTML=(emoji?`<span class="emo" style="font-size:${S*.85}px">${emoji}</span>`:`<img src="${sp.src}" alt="" draggable="false">`)+'<i class="ring"></i>';
        arena.appendChild(el);
        return {el,w:b.w,h:b.h,r:radOf(b.w,b.h),img:el.querySelector('img'),fl:1};
      }
      function setFlip(o,sp,dirX,force){
        if(!o.img||!sp||sp.face==='N')return;
        const want=(sp.face==='R')?(dirX<0?-1:1):(dirX>0?-1:1);
        if(force||o.fl!==want){o.fl=want;o.img.style.transform=want<0?'scaleX(-1)':''}
      }
      function rnd(a,b){return a+Math.random()*(b-a)}
      function spawnPos(minD,m){
        m=m||30;let best=null,bd=-1;
        for(let i=0;i<14;i++){
          const x=rnd(m,E.W-m),y=rnd(m,E.H-m),d=Math.hypot(x-E.P.x,y-E.P.y);
          if(d>=minD)return {x,y};
          if(d>bd){bd=d;best={x,y}}
        }
        return best;
      }
      function buildEnts(){
        E.ents.forEach(e=>e.el.remove());E.ents=[];
        const ch=S45_CHAINS[E.c],lv=E.P.lv;
        const add=(kind,sp,S,emoji,speed,n,lvI)=>{
          for(let i=0;i<n;i++){
            const o=makeEl(kind==='pred'?'s45-pred':'s45-food',sp,S,emoji);
            const p=spawnPos(kind==='pred'?240:130);
            Object.assign(o,{kind,sp,x:p.x,y:p.y,ang:rnd(0,6.28),sp0:speed*rnd(.85,1.15),t:rnd(.3,2),calm:kind==='pred'?(1.2+i*1.1):0,stun:0,vis:true,resp:0,lvI});
            setFlip(o,sp,Math.cos(o.ang),true);
            E.ents.push(o);
          }
        };
        if(lv===0){
          add('food',S45_SPR.sun,30,null,CFG.preySpeed[0],4,-1);
          add('pred',ch.lv[1].s,SZ[1]*1.1,null,CFG.predSpeed[0],1,1);
        }else if(lv===1){
          add('food',ch.lv[0].s,SZ[0]*.8,null,CFG.preySpeed[1],3,0);
          add('pred',ch.lv[2].s,SZ[2]*1.1,null,CFG.predSpeed[1],1,2);
        }else if(lv===2){
          add('food',ch.lv[1].s,SZ[1]*.8,null,CFG.preySpeed[2],3,1);
          add('pred',ch.lv[3].s,SZ[3]*1.1,null,CFG.predSpeed[2],2,3);
        }else{
          add('prey',ch.lv[2].s,SZ[2]*.8,null,CFG.fleeSpeed,4,2);
        }
      }
      function setPlayerSprite(){
        const P=E.P,sp=S45_CHAINS[E.c].lv[P.lv].s;
        if(P.el)P.el.el.remove();
        const o=makeEl('s45-player',sp,SZ[P.lv]);
        P.el=o;P.w=o.w;P.h=o.h;P.r=o.r*.92;P.sp=sp;
        setFlip(o,sp,P.face,true);
      }
      function sizeArena(){
        const appEl=document.getElementById('s45App');
        const wrap=document.getElementById('s45ArenaWrap');
        const topEl=document.getElementById('s45Top');
        const ladEl=document.getElementById('s45Lad');
        const barEl=document.getElementById('s45Bar');
        if(!wrap||!arena||!appEl)return;
        const maxVisW=Math.max(260,Math.min(wrap.clientWidth||innerWidth-32, innerWidth-32, 500));
        const W=maxVisW;
        const usedH=(topEl?topEl.offsetHeight:40)+(ladEl?ladEl.offsetHeight:54)+(barEl?barEl.offsetHeight:10)+42;
        const availH=Math.max(220,Math.min(wrap.clientHeight||(innerHeight-usedH), innerHeight-usedH, 640));
        const H=Math.max(220,availH);
        E.W=W;E.H=H;
        arena.style.width=W+'px';
        arena.style.height=H+'px';
        const sc=Math.max(.78,Math.min(1,H/480));
        SZ.forEach((_,i)=>SZ[i]=SZ_BASE[i]*sc);
      }
      function clampAll(){
        const P=E.P;
        if(P.el){P.x=Math.max(P.w/3,Math.min(E.W-P.w/3,P.x));P.y=Math.max(P.h/3,Math.min(E.H-P.h/3,P.y));P.tx=Math.min(P.tx,E.W);P.ty=Math.min(P.ty,E.H)}
        E.ents.forEach(e=>{e.x=Math.max(18,Math.min(E.W-18,e.x));e.y=Math.max(18,Math.min(E.H-18,e.y))});
      }
      function updateBar(){
        const bf=document.getElementById('s45Barf'),b=document.getElementById('s45Bar');
        if(!bf||!b)return;
        const r=Math.max(0,E.T/E.Tmax);
        bf.style.transform=`scaleX(${r})`;
        b.classList.toggle('low',!E.apex&&E.T<8&&E.started);
      }
      function updateHUD(){
        const ch=S45_CHAINS[E.c],P=E.P;
        const rd=document.getElementById('s45Rd'),lad=document.getElementById('s45Lad');
        if(!rd||!lad)return;
        rd.textContent=`🧬 ${L('พาร์ท 2','Part 2')} · ${L('รอบ','Rd')} ${E.c+1}/2 (${L(ch.name,ch.name_en)})`;
        lad.innerHTML=ladderHTML(E.c,P.lv,P.lv)+`<div id="s45Dots"></div>`;
        if(E.pulse){const oc=lad.querySelector('.s45-chip.on');if(oc)oc.classList.add('pulse');E.pulse=false}
        const n=E.apex?CFG.apexGoal:CFG.need,f=E.apex?E.apexEaten:P.prog;
        document.getElementById('s45Dots').innerHTML=Array.from({length:n},(_,i)=>`<i class="${i<f?'f':''}"></i>`).join('');
        const htx=document.getElementById('s45HintTx'),hb=document.querySelector('#s45Hint b');
        if(htx)htx.textContent=L('แตะลากตรงไหนก็ได้ในบ่อ เพื่อว่ายน้ำ','Touch & drag anywhere on the pond to swim');
        if(hb)hb.textContent='🕹️';
        const bar=document.getElementById('s45Bar');
        if(bar)bar.className=E.apex?'apex':'';
        updateBar();
      }
      function say(t,sub){
        const l=document.getElementById('s45Lbl');if(!l)return;
        l.textContent=t;
        if(sub){const sm=document.createElement('small');sm.textContent=sub;l.appendChild(sm)}
        l.animate([{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'scale(1.1)',offset:.2},{opacity:1,transform:'scale(1)',offset:.75},{opacity:0,transform:'scale(1)'}],{duration:1500,easing:'ease-out'});
      }
      function pop(x,y,t){
        if(!arena)return;
        const s=document.createElement('span');s.className='pop';s.textContent=t;s.style.left=(x-10)+'px';s.style.top=(y-10)+'px';arena.appendChild(s);
        s.animate([{transform:'translateY(0)',opacity:1},{transform:'translateY(-34px)',opacity:0}],{duration:700,easing:'ease-out'}).onfinish=()=>s.remove();
      }
      function burstFx(x,y){
        const b=document.getElementById('s45Burst'),fl=document.getElementById('s45Flash');
        if(!b||!fl)return;
        b.style.left=(x-30)+'px';b.style.top=(y-30)+'px';
        b.animate([{transform:'scale(.4)',opacity:.95},{transform:'scale(4.5)',opacity:0}],{duration:650,easing:'ease-out'});
        fl.animate([{opacity:.55},{opacity:0}],{duration:380,easing:'ease-out'});
      }
      function resetJoy(){
        E.joy.active=false;E.joy.vx=0;E.joy.vy=0;E.joy.pid=null;
        E.P.tx=E.P.x;E.P.ty=E.P.y;
        if(joyKnob)joyKnob.style.transform='translate3d(0,0,0)';
        if(floatJoy)floatJoy.classList.remove('active');
      }
      function startRound(c){
        stopBGM();
        E.c=c;E.mode='play';E.started=false;E.apex=false;E.apexEaten=0;E.peak=0;E.hits=0;
        arena.dataset.c=c;
        sizeArena();
        resetJoy();
        const P=E.P;P.lv=0;P.prog=0;P.inv=0;P.x=E.W/2;P.y=E.H*.74;P.tx=P.x;P.ty=P.y;P.face=1;P.el=null;P.jvx=0;P.jvy=0;
        E.clock=0;E.evoT=0;E.vig=0;
        const vigEl=document.getElementById('s45Vig');if(vigEl)vigEl.style.opacity=0;
        const fxEl=document.getElementById('s45EvoFx');if(fxEl){fxEl.className='';fxEl.innerHTML=''}
        arena.querySelectorAll('.s45-ent').forEach(e=>e.remove());E.ents=[];
        setPlayerSprite();buildEnts();
        E.T=CFG.climbTime;E.Tmax=CFG.climbTime;
        const hEl=document.getElementById('s45Hint');if(hEl)hEl.style.display='block';
        updateHUD();render(0);
        E.last=performance.now();
      }
      function endRound(why){
        if(E.mode!=='play'&&E.mode!=='wait')return;
        stopBGM();E.mode='end';E.vig=0;
        const vigEl=document.getElementById('s45Vig');if(vigEl)vigEl.style.opacity=0;
        const sc=Math.min(E.peak,3)+(E.apexEaten>=CFG.apexGoal?1:0);
        E.scores[E.c]=sc;
        if(E.c===0){
          sc>=3?sfx.win():sfx.lose();
          showRound1Summary(sc);
        }else{
          const part2Score=E.scores[0]+E.scores[1];
          const tot=part1Score+part2Score;
          finishStage(id,tot,16,()=>({
            fact: L(
              `ห่วงโซ่อาหารเริ่มจาก "ผู้ผลิต" ส่งต่อพลังงานไปยังผู้บริโภคขั้นต้น ขั้นกลาง และผู้ล่าสูงสุด (คะแนนพาร์ทเรียงลำดับ ${part1Score}/8 · พาร์ทวิวัฒนาการ ${part2Score}/8)`,
              `Food chains transfer energy from sunlight-powered Producers through Herbivores and Mesopredators up to Apex Predators (Part 1 Order: ${part1Score}/8 · Part 2 Evolution: ${part2Score}/8).`
            ),
            reviews: FOOD_CHAINS.map((ch,idx)=>{
              const p1 = part1History[idx] ? part1History[idx].pts : 0;
              const p2 = E.scores[idx] || 0;
              return {
                title: `${L(ch.name,ch.name_en)} (${L('เรียงห่วงโซ่','Order')} ${p1}/4 · ${L('วิวัฒนาการ','Evolve')} ${p2}/4 ⭐)`,
                desc: `<b>${ch.items.map(x=>`${x.ic} ${L(x.name,x.name_en)}`).join(' ➔ ')}</b> — ${L(ch.desc,ch.desc_en)}`,
                ok: (p1+p2)>=4
              };
            })
          }));
        }
      }
      // สรุปผลรอบที่ 1 แบบกระชับ ไม่ซ้ำคำอธิบายยาวของพาร์ทแรก
      function showRound1Summary(sc){
        const ch=S45_CHAINS[0];
        const reached=ch.lv[Math.min(E.peak,3)];
        const title=sc>=4?L('🏆 นักล่าแห่งน้ำจืดตัวจริง!','🏆 Freshwater Apex Predator!'):sc>=3?L('🎉 ขึ้นถึงยอดห่วงโซ่อาหารแหล่งน้ำจืด!','🎉 Reached the Freshwater Top!'):sc>=1?L('👍 ไต่ได้สูงแล้ว!','👍 Nice climb!'):L('🌱 ลองใหม่อีกนิด','🌱 Try again');
        const fxEl=document.getElementById('s45EvoFx');
        if(!fxEl)return;
        fxEl.style.pointerEvents='auto';
        fxEl.style.opacity='1';
        fxEl.className='';
        fxEl.innerHTML=`<div class="card" style="max-width:360px;width:90%;text-align:center;margin:0 auto;padding:16px">
          <h2 style="margin:0 0 4px;color:var(--deep);font-size:1.2rem">${title}</h2>
          <div style="font-size:.85rem;color:var(--muted)">${L('พาร์ท 2 · รอบ 1/2 (น้ำจืด)','Part 2 · Round 1/2 (Freshwater)')}</div>
          <div class="s45-lad2">${ladderHTML(0,Math.min(E.peak,3),null)}</div>
          <div style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:800;font-size:1.45rem;color:var(--deep)">⭐ ${sc}/4</div>
          <p style="font-size:.86rem;color:var(--muted);margin:4px 0 10px">${L('ไต่ถึงขั้น','Reached')}: <b>${L(reached.n,reached.e)}</b>${E.apexEaten?` · ${L('ไล่กินได้','Eaten')} ${E.apexEaten}/${CFG.apexGoal}`:''}</p>
          <button class="btn ok full" id="s45NextRdBtn">${L('ไปรอบที่ 2: ท้องทะเล ▶','Next: Round 2 (Sea) ▶')}</button>
          <button class="btn ghost full" id="s45RetryRdBtn" style="margin-top:8px">${L('เล่นรอบน้ำจืดใหม่ 🔁','Replay Freshwater Round 🔁')}</button>
        </div>`;
        document.getElementById('s45NextRdBtn').onclick=()=>{
          sfx.tap();fxEl.style.pointerEvents='none';fxEl.style.opacity='0';startRound(1);
        };
        document.getElementById('s45RetryRdBtn').onclick=()=>{
          sfx.tap();fxEl.style.pointerEvents='none';fxEl.style.opacity='0';startRound(0);
        };
      }

      function turn(o,target,rate){
        const df=Math.atan2(Math.sin(target-o.ang),Math.cos(target-o.ang));
        o.ang+=Math.max(-rate,Math.min(rate,df));
      }
      function wander(o,dt){o.t-=dt;if(o.t<=0){o.ang+=(Math.random()-.5)*1.8;o.t=1+Math.random()*1.8}}
      function moveEnt(o,speed,dt){
        o.x+=Math.cos(o.ang)*speed*dt;o.y+=Math.sin(o.ang)*speed*dt;
        const m=18;
        if(o.x<m){o.x=m;o.ang=Math.PI-o.ang}else if(o.x>E.W-m){o.x=E.W-m;o.ang=Math.PI-o.ang}
        if(o.y<m){o.y=m;o.ang=-o.ang}else if(o.y>E.H-m){o.y=E.H-m;o.ang=-o.ang}
      }
      function eat(e){
        const P=E.P;
        e.vis=false;e.resp=CFG.respawn;e.el.style.display='none';
        sfxEat();pop(e.x,e.y,'+1');
        if(E.apex){
          E.apexEaten++;updateHUD();
          if(E.apexEaten>=CFG.apexGoal){E.mode='wait';setTimeout(()=>endRound('apex'),650)}
          return;
        }
        P.prog++;
        if(P.prog>=CFG.need)evolve();else updateHUD();
      }
      function evolve(){
        const P=E.P,ch=S45_CHAINS[E.c],prevLv=P.lv;
        P.lv++;P.prog=0;P.inv=CFG.invul;E.evoT=CFG.evoTime||3.4;E.peak=Math.max(E.peak,P.lv);
        P.jvx=0;P.jvy=0;
        if(P.lv===3){E.apex=true;E.T=CFG.apexTime;E.Tmax=CFG.apexTime;E.apexEaten=0}
        E.pulse=true;setPlayerSprite();buildEnts();updateHUD();
        if(window.wgAnimate)window.wgAnimate(P.el.el,'evo');
        sfxBoom();burstFx(P.x,P.y);
        const prev=ch.lv[prevLv],nm=ch.lv[P.lv];
        const nmOf=i=>L(ch.lv[i].n,ch.lv[i].e);
        let guides='';
        if(P.lv===3){
          guides=`<div class="s45-evo-pill apex">👑 ${L('ผู้ล่าสูงสุด! ไล่กิน','Apex Predator! Hunt')} ${nmOf(2)}!</div>`;
        }else{
          if(P.lv>=1)guides+=`<div class="s45-evo-pill eat">🟢 ${L('กินได้','Eat')}: ${nmOf(P.lv-1)}</div>`;
          if(P.lv<3)guides+=`<div class="s45-evo-pill avoid">🔴 ${L('หนี !!!','Avoid')}: ${nmOf(P.lv+1)}</div>`;
        }
        const fxEl=document.getElementById('s45EvoFx');
        if(fxEl){
          fxEl.style.pointerEvents='none';
          const tag=P.lv===3?L('👑 MAX EVOLVE! · ขั้นสูงสุด!','👑 MAX EVOLVE! · APEX!'):L(`⚡ EVOLVE! · วิวัฒนาการขั้น ${P.lv+1}/4`,`⚡ EVOLVE! · STAGE ${P.lv+1}/4`);
          fxEl.innerHTML=`<div class="s45-evo-box">
            <div class="s45-evo-tag">${tag}</div>
            <div class="s45-evo-row">
              <div class="s45-evo-st old">${thumb(prev.s,46)}</div>
              <div class="s45-evo-arr">⚡➔</div>
              <div class="s45-evo-st new">${thumb(nm.s,68)}</div>
            </div>
            <div class="s45-evo-title">✨ ${L(nm.n,nm.e)} ✨</div>
            <div class="s45-evo-guides">${guides}</div>
            <div class="s45-evo-timer"><i></i></div>
          </div>`;
          fxEl.classList.remove('on');requestAnimationFrame(()=>fxEl.classList.add('on'));
        }
      }
      function hit(e,dx,dy){
        const P=E.P;
        E.hits++;sfxBad();
        if(window.wgAnimate)window.wgAnimate(arena,'hit');
        const d=Math.hypot(dx,dy)||1;
        P.x=Math.max(P.w/3,Math.min(E.W-P.w/3,P.x+dx/d*70));P.y=Math.max(P.h/3,Math.min(E.H-P.h/3,P.y+dy/d*70));
        P.tx=P.x;P.ty=P.y;
        e.stun=1.1;
        const ch=S45_CHAINS[E.c],who=(e.lvI!=null&&e.lvI>=0)?L(ch.lv[e.lvI].n,ch.lv[e.lvI].e):'';
        const by=who?L(`ถูก${who}จับ!`,`Caught by ${who}!`):L('โอ๊ะ!','Oops!');
        P.jvx*=.2;P.jvy*=.2;
        if(P.prog>0){const lost=Math.min(P.prog,CFG.hitLoss);P.prog-=lost;say(`😱 ${by}`,L(`เสียพลังงาน −${lost}`,`Lost energy −${lost}`))}
        else if(P.lv>0){P.lv--;P.prog=0;E.pulse=true;setPlayerSprite();buildEnts();say(`😱 ${by}`,L('ตกลง 1 ขั้น','Down 1 step'))}
        else{P.prog=0;say(`😱 ${by}`,L('เริ่มนับใหม่','Count reset'))}
        P.inv=CFG.invul;updateHUD();
      }
      function update(dt){
        const P=E.P;
        if(E.evoT>0){
          E.evoT=Math.max(0,E.evoT-dt);
          E.vig=0;
          return;
        }
        if(E.started){
          const pm=CFG.playerMax;
          let tvx=0,tvy=0;
          const kx=(keysDown.r?1:0)-(keysDown.l?1:0);
          const ky=(keysDown.d?1:0)-(keysDown.u?1:0);
          if(E.joy.active){
            const m=Math.hypot(E.joy.vx,E.joy.vy);
            if(m>CFG.dead){
              const k=Math.pow(Math.min(1,(m-CFG.dead)/(1-CFG.dead)),1.2);
              tvx=E.joy.vx/m*k*pm;
              tvy=E.joy.vy/m*k*pm;
            }
          }else if(kx||ky){
            const km=Math.hypot(kx,ky);
            tvx=(kx/km)*pm;tvy=(ky/km)*pm;
          }
          const aa=1-Math.exp(-dt*CFG.accel);
          P.jvx+=(tvx-P.jvx)*aa;P.jvy+=(tvy-P.jvy)*aa;
          if(Math.hypot(P.jvx,P.jvy)>3){
            P.x+=P.jvx*dt;P.y+=P.jvy*dt;P.tx=P.x;P.ty=P.y;
            if(Math.abs(P.jvx)>18){P.face=P.jvx>0?1:-1;setFlip(P.el,P.sp,P.face)}
          }
          P.x=Math.max(P.w/3,Math.min(E.W-P.w/3,P.x));P.y=Math.max(P.h/3,Math.min(E.H-P.h/3,P.y));
          E.T-=dt;
          if(E.T<=0){updateBar();return endRound('time')}
          updateBar();
        }
        P.inv=Math.max(0,P.inv-dt);E.clock+=dt;
        let dmin=1e9;
        for(const e of E.ents){
          if(!e.vis){e.resp-=dt;if(e.resp<=0){const p=spawnPos(e.kind==='pred'?240:CFG.spawnFood);e.x=p.x;e.y=p.y;e.vis=true;e.el.style.display='';e.calm=e.kind==='pred'?1.2:0}continue}
          const dx=P.x-e.x,dy=P.y-e.y,d=Math.hypot(dx,dy);
          if(e.kind==='pred'&&d<dmin)dmin=d;
          if(e.kind==='pred'){
            if(e.stun>0){e.stun-=dt;turn(e,Math.atan2(-dy,-dx),6*dt);moveEnt(e,e.sp0*1.3,dt)}
            else{
              if(e.calm>0)e.calm-=dt;
              const senseR=Math.min(CFG.predSense,Math.min(E.W,E.H)*.68);if(E.started&&e.calm<=0&&d<senseR)turn(e,Math.atan2(dy,dx),CFG.predTurn*dt);else wander(e,dt);
              moveEnt(e,e.sp0,dt);
            }
          }else if(e.kind==='prey'){
            if(d<180){
              let tgt=Math.atan2(-dy,-dx);
              if(e.x<45||e.x>E.W-45||e.y<45||e.y>E.H-45)tgt=Math.atan2(E.H/2-e.y,E.W/2-e.x);
              turn(e,tgt,7*dt);moveEnt(e,e.sp0,dt);
            }else{wander(e,dt);moveEnt(e,e.sp0*.45,dt)}
          }else{wander(e,dt);moveEnt(e,e.sp0,dt)}
          setFlip(e,e.sp,Math.cos(e.ang));
        }
        E.vig=(E.started&&P.inv<=0)?Math.max(0,Math.min(1,(150-dmin)/90)):0;
        if(E.vig>.6&&E.clock-(E.buzz||-9)>1.2){E.buzz=E.clock;fx.vib(20)}
        if(!E.started)return;
        for(const e of E.ents){
          if(!e.vis)continue;
          const rr=e.kind==='pred'?(e.r*.80+P.r*.78):(e.r+P.r*1.18);
          const dx=P.x-e.x,dy=P.y-e.y;
          if(dx*dx+dy*dy<rr*rr){
            if(e.kind==='pred'){if(P.inv<=0){hit(e,dx,dy);break}}
            else{eat(e);if(E.mode!=='play')break}
          }
        }
      }
      function render(ts){
        const P=E.P;
        if(P.el){
          const tilt=Math.max(-14,Math.min(14,(P.jvy/CFG.playerMax)*14*(P.face||1)));P.el.el.style.transform=`translate3d(${P.x-P.w/2}px,${P.y-P.h/2}px,0) rotate(${tilt.toFixed(1)}deg)`;
          P.el.el.style.opacity=(E.evoT<=0&&P.inv>0&&(Math.floor(ts/110)%2))?.35:1;
        }
        const vv=Math.round(E.vig*10)/10;
        if(vv!==E._vv){E._vv=vv;const vigEl=document.getElementById('s45Vig');if(vigEl)vigEl.style.opacity=vv}
        for(const e of E.ents){if(e.vis)e.el.style.transform=`translate3d(${e.x-e.w/2}px,${e.y-e.h/2}px,0)`}
      }
      function loop(ts){
        if(G.ended||G.curStageId!==id)return;
        G.raf=requestAnimationFrame(loop);
        if(E.mode!=='play'||G.paused){E.last=ts;if(E.mode==='play')render(ts);return}
        let dt=(ts-E.last)/1000;E.last=ts;if(dt>.05)dt=.05;if(dt<=0)return;
        update(dt);render(ts);
      }

      function positionFloatJoy(clientX,clientY){
        const r=arena.getBoundingClientRect();
        const pad=58;
        const lx=Math.max(pad,Math.min(r.width-pad,clientX-r.left));
        const ly=Math.max(pad,Math.min(r.height-pad,clientY-r.top));
        floatJoy.style.left=lx+'px';
        floatJoy.style.top=ly+'px';
      }
      function updateJoyFromEvent(e){
        let dx=e.clientX-joyOriginX,dy=e.clientY-joyOriginY;
        let dist=Math.hypot(dx,dy);
        if(dist>JOY_LEASH_R){
          const pull=dist-JOY_LEASH_R;
          joyOriginX+=(dx/dist)*pull;
          joyOriginY+=(dy/dist)*pull;
          positionFloatJoy(joyOriginX,joyOriginY);
          dx=e.clientX-joyOriginX;dy=e.clientY-joyOriginY;
          dist=Math.hypot(dx,dy);
        }
        const clamped=Math.min(dist,JOY_MAX_R);
        const nx=dist>0?(dx/dist)*clamped:0;
        const ny=dist>0?(dy/dist)*clamped:0;
        joyKnob.style.transform=`translate3d(${nx}px,${ny}px,0)`;
        E.joy.vx=nx/JOY_MAX_R;
        E.joy.vy=ny/JOY_MAX_R;
      }
      function beginPlayIfNeeded(){
        if(!E.started){E.started=true;const hEl=document.getElementById('s45Hint');if(hEl)hEl.style.display='none';ctx();startBGM();waves()}
      }
      arena.addEventListener('pointerdown',e=>{
        if(E.mode!=='play'||G.paused)return;
        if(e.target&&e.target.closest('button'))return;
        e.preventDefault();
        try{arena.setPointerCapture(e.pointerId)}catch(_){}
        beginPlayIfNeeded();
        joyOriginX=e.clientX;joyOriginY=e.clientY;
        positionFloatJoy(joyOriginX,joyOriginY);
        E.joy.active=true;E.joy.pid=e.pointerId;
        floatJoy.classList.add('active');
        updateJoyFromEvent(e);
      });
      arena.addEventListener('pointermove',e=>{
        if(!E.joy.active||e.pointerId!==E.joy.pid)return;
        if(E.mode!=='play'||G.paused)return;
        e.preventDefault();
        updateJoyFromEvent(e);
      });
      arena.addEventListener('pointerup',e=>{if(e.pointerId===E.joy.pid)resetJoy()});
      arena.addEventListener('pointercancel',e=>{if(e.pointerId===E.joy.pid)resetJoy()});

      const onKey=(down)=>ev=>{
        if(E.mode!=='play'||G.paused)return;
        const k=ev.key;
        if(k==='ArrowUp'||k==='w'||k==='W'){keysDown.u=down}
        else if(k==='ArrowDown'||k==='s'||k==='S'){keysDown.d=down}
        else if(k==='ArrowLeft'||k==='a'||k==='A'){keysDown.l=down}
        else if(k==='ArrowRight'||k==='d'||k==='D'){keysDown.r=down}
        else return;
        if(down){ev.preventDefault();beginPlayIfNeeded()}
      };
      const onKd=onKey(true),onKu=onKey(false);
      addEventListener('keydown',onKd);
      addEventListener('keyup',onKu);
      G.cleanups.push(()=>{removeEventListener('keydown',onKd);removeEventListener('keyup',onKu)});

      const onRs=()=>{sizeArena();clampAll()};
      addEventListener('resize',onRs);
      G.cleanups.push(()=>removeEventListener('resize',onRs));

      G.onPauseRender=(psEl)=>{
        psEl.innerHTML=`<div style="margin-bottom:6px">${L('หยุดเวลาชั่วคราวแล้ว · แตะลากตรงไหนก็ได้บนบ่อน้ำเพื่อบังคับทิศทาง','Timer paused · Touch & drag anywhere on the pond to steer')}</div><button type="button" class="btn ghost full" id="s45RestartRdBtn" style="margin-top:8px;min-height:40px;padding:8px">${L('🔁 เริ่มรอบวิวัฒนาการนี้ใหม่ (พาร์ท 2)','🔁 Restart Current Evolution Round (Part 2)')}</button>`;
        const rrBtn=document.getElementById('s45RestartRdBtn');
        if(rrBtn)rrBtn.onclick=()=>{
          sfx.tap();
          document.getElementById('pauseModal').classList.remove('show');
          G.paused=false;
          syncStageLangVisibility();
          startRound(E.c);
        };
      };
      G.onLangChange=()=>{
        updateHUD();
        if(E.mode==='end'&&E.c===0)showRound1Summary(E.scores[0]);
      };

      startRound(0);
      requestAnimationFrame(()=>{sizeArena();clampAll()});
      setTimeout(()=>{sizeArena();clampAll()},120);
      G.raf=requestAnimationFrame(loop);
    }

    startChain();
  });
}

/* =========================================================================
   ด่านที่ 5: จริงหรือมั่ว ชัวร์หรือไม่
   ========================================================================= */
const MYTHS=[
  {k:'shark',ic:'🦈',t:false,
   q:'"ฉลามเกือบทุกชนิดเป็นสัตว์ดุร้ายที่จ้องตามล่าเนื้อมนุษย์เป็นอาหารหลัก"',
   q_en:'"Almost all sharks are ruthless man-eaters that actively hunt humans as their main prey."',
   desc:'มั่ว! ฉลามกินปลาและหมึกเป็นอาหาร ไม่ได้ชอบกินเนื้อคน การกัดคนมักเกิดจากความเข้าใจผิดในน้ำขุ่น',
   desc_en:'Myth! Sharks feed on fish and squid, not humans. Rare bites usually happen by mistake in murky water.'},
  {k:'coral',ic:'🪸',t:true,
   q:'"ปะการังไม่ใช่พืชน้ำและไม่ใช่ก้อนหิน แต่เป็นสัตว์ทะเลไม่มีกระดูกสันหลัง"',
   q_en:'"Corals are neither aquatic plants nor rocks. They are marine invertebrate animals."',
   desc:'จริงชัวร์! ปะการังประกอบด้วยสัตว์ตัวจิ๋ว (โพลิป) อาศัยรวมกันและยื่นหนวดจับแพลงก์ตอนกิน',
   desc_en:'Fact! Corals are colonies of tiny invertebrate polyps that use tentacles to catch plankton.'},
  {k:'grouper',ic:'👑',t:false,
   q:'"ปลาหมอทะเลยักษ์ใน Big Tank ใช้ฟันแหลมคมฉีกเนื้อเหยื่อเป็นชิ้นๆ"',
   q_en:'"Giant Groupers in the Big Tank use razor-sharp teeth to tear their prey into pieces."',
   desc:'มั่ว! ปลาหมอทะเลมีฟันซี่เล็กและนิสัยสงบ แต่ใช้วิธีอ้าปากกว้างดูดน้ำฮุบเหยื่อกลืนเข้าไปทั้งตัว',
   desc_en:'Myth! Giant Groupers have small teeth and calm temperaments; they open their mouths wide to create suction and swallow prey whole.'},
  {k:'clownfish',ic:'🤡',t:true,
   q:'"ปลาการ์ตูนทุกตัวเกิดมาเป็นตัวผู้ก่อน และตัวที่ใหญ่ที่สุดจะเปลี่ยนเพศเป็นตัวเมียจ่าฝูง"',
   q_en:'"All Clownfish are born male, and the largest dominant fish changes sex to become the female leader."',
   desc:'จริงชัวร์! หากตัวเมียจ่าฝูงตายไป ตัวผู้ที่ใหญ่รองลงมาจะเปลี่ยนเพศเป็นตัวเมียแทน',
   desc_en:'Fact! Clownfish are sequential hermaphrodites. If the dominant female dies, the largest male becomes the new female.'},
  {k:'seacucumber',ic:'🥒',t:false,
   q:'"ปลิงทะเลดำเป็นสัตว์อันตรายที่คอยดูดเลือดปลาในแนวปะการัง"',
   q_en:'"Black Sea Cucumbers are blood-sucking parasites that attack reef fish."',
   desc:'มั่ว! ปลิงทะเลไม่ได้ดูดเลือด แต่ช่วยกินตะกอนอินทรีย์ตามพื้นทรายแล้วถ่ายออกมาเป็นทรายสะอาด',
   desc_en:'Myth! Sea Cucumbers are harmless echinoderms, not blood-sucking leeches. They clean the seabed by filtering organic detritus from sand.'},
  {k:'batfish',ic:'🍂',t:true,
   q:'"ลูกปลาหูช้างวัยอ่อนจะลอยตัวตะแคงข้างเลียนแบบใบโกงกางแห้งเพื่อพรางตัว"',
   q_en:'"Juvenile Batfish float on their sides to mimic dead mangrove leaves as camouflage."',
   desc:'จริงชัวร์! ลูกปลาหูช้างในป่าชายเลนมีสีน้ำตาลคล้ายใบไม้แห้ง ลอยพรางตัวเพื่อหลบผู้ล่า',
   desc_en:'Fact! Young Batfish in mangrove forests are brown and drift sideways like fallen leaves to hide from predators.'},
  {k:'turtle',ic:'🐢',t:true,
   q:'"เต่าทะเลหายใจด้วยปอด ต้องโผล่ขึ้นมาหายใจบนผิวน้ำเป็นระยะ แม้จะอาศัยอยู่ในทะเล"',
   q_en:'"Sea turtles breathe air with lungs and must surface regularly, even though they live in the ocean."',
   desc:'จริงชัวร์! เต่าทะเลเป็นสัตว์เลื้อยคลานที่หายใจด้วยปอด จึงต้องโผล่ขึ้นมาหายใจเป็นระยะ ขยะและอวนในทะเลอาจทำให้เต่าติดและขึ้นมาหายใจไม่ได้',
   desc_en:'Fact! Sea turtles are air-breathing reptiles with lungs, so they must surface to breathe. Trash and fishing nets can trap them underwater.'}
];

function game5(id){
  intro(id,()=>L(
    `👆 อ่านข้อความบนการ์ด แล้วใช้นิ้ว <b>ปัดการ์ดไปทางซ้าย (⬅️ ❌ มั่ว)</b> หรือ <b>ปัดไปทางขวา (✅ จริงชัวร์ ➡️)</b>!<br><small>⏳ มีเวลาข้อละ 11 วินาที หมดเวลานับว่าผิด<br>🎯 ต้องตอบถูกอย่างน้อย 60% (5 จาก 7 ข้อ) จึงจะผ่านด่าน</small>`,
    `👆 Read each statement and <b>Swipe Left (⬅️ ❌ MYTH)</b> or <b>Swipe Right (✅ FACT ➡️)</b>!<br><small>⏳ 11 seconds per question. Time out counts as wrong.<br>🎯 You need at least 60% correct (5 of 7) to pass.</small>`
  ),()=>{
    stageBgm(BGM.s5);const deck=shuffled(MYTHS);let idx=0,score=0,history=[],curAns=null,qTimer=null;
    function showCard(){
      clearInterval(qTimer);
      if(idx>=deck.length){
        finishStage(id,score,deck.length,()=>({
          fact: L(
            'สัตว์ทะเลหลายชนิดมักถูกเข้าใจผิด เช่น ฉลามไม่ได้ชอบกินคน ปะการังเป็นสัตว์ไม่ใช่พืช และปลิงทะเลคือนักทำความสะอาดพื้นทราย',
            'Many marine animals are misunderstood: sharks do not hunt humans, corals are animals (not plants or rocks), and sea cucumbers are vital seabed cleaners.'
          ),
          reviews: history.map(({m,ok,timeout})=>({
            title:`${m.ic} ${L(m.q,m.q_en)}${timeout?' ('+L('หมดเวลา','Time Out')+')':''}`,
            desc:L(m.desc,m.desc_en),
            ok
          }))
        }));
        return;
      }
      curAns=null;
      const m=deck[idx];
      root().innerHTML=`
        <div class="hud"><b id="s5QNum">👆 ${L(`ข้อที่ ${idx+1}/${deck.length}`,`Q ${idx+1}/${deck.length}`)}</b><b id="s5ScLbl">✅ ${L(`ตอบถูก ${score} ข้อ`,`Score: ${score}`)}</b>${pauseControlsHTML()}</div>
        <div class="hg-wrap" id="hgBox">
          <span class="hg-icon" id="hgIcon">⏳</span>
          <div class="hg-bar-bg"><div class="hg-bar-fill" id="hgFill" style="width:100%"></div></div>
          <span class="hg-sec" id="hgSec">${(S5_TIME/1000).toFixed(1)}s</span>
        </div>
        <div class="swipe-stage-full">
          <div class="swipe-arrows-bar">
            <button type="button" class="arrow-pill left-bad" id="s5ArrL">${L('⬅️ แตะ/ปัดซ้าย = ❌ มั่ว','⬅️ Tap/Left = ❌ MYTH')}</button>
            <button type="button" class="arrow-pill right-ok" id="s5ArrR">${L('แตะ/ปัดขวา = ✅ จริง ➡️','Tap/Right = ✅ FACT ➡️')}</button>
          </div>

          <div class="swipe-box-full">
            <div class="swipe-card-full" id="scard">
              <div class="swipe-stamp left" id="stLeft">${L('❌ มั่ว!','❌ MYTH!')}</div>
              <div class="swipe-stamp right" id="stRight">${L('✅ จริงชัวร์!','✅ FACT!')}</div>
              <div id="s5QSub" style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:.9rem;color:var(--muted)">${L(`คำถามข้อที่ ${idx+1} จาก ${deck.length}`,`Question ${idx+1} of ${deck.length}`)}</div>
              <div class="big-ic">${renderSprite(m.k,m.ic,'none',150)}</div>
              <h3 id="s5QTxt">${L(m.q,m.q_en)}</h3>
              <div class="swipe-feedback-bar" id="s5FbBar"></div>
              <div class="swipe-guide-footer" id="s5Guide">${L('↔️ ใช้นิ้วลากปัดการ์ดไปทางซ้าย (❌ มั่ว) หรือ ขวา (✅ จริง)','↔️ Drag and swipe the card Left (❌ MYTH) or Right (✅ FACT)')}</div>
            </div>
          </div>
        </div>
      `;
      const card=document.getElementById('scard');
      const stL=document.getElementById('stLeft'), stR=document.getElementById('stRight');
      const hgBox=document.getElementById('hgBox'),hgFill=document.getElementById('hgFill'),hgSec=document.getElementById('hgSec'),hgIcon=document.getElementById('hgIcon');
      let sx=0,dx=0,drag=false,rv=null,timedOut=false,remainMs=S5_TIME,lastTickSec=Math.ceil(S5_TIME/400),lastQNow=performance.now();
      const hdr=ok=>timedOut?L('⌛ หมดเวลา! เฉลย:',"⌛ Time's up! Answer:"):(ok?L('✅ ถูกต้อง!','✅ Correct!'):L('❌ เฉลย:','❌ Answer:'));

      G.onLangChange=()=>{
        const el=(i)=>document.getElementById(i);
        if(el('s5QNum')) el('s5QNum').textContent=`👆 ${L(`ข้อที่ ${idx+1}/${deck.length}`,`Q ${idx+1}/${deck.length}`)}`;
        if(el('s5ScLbl')) el('s5ScLbl').textContent=`✅ ${L(`ตอบถูก ${score} ข้อ`,`Score: ${score}`)}`;
        if(el('s5ArrL')) el('s5ArrL').textContent=L('⬅️ แตะ/ปัดซ้าย = ❌ มั่ว','⬅️ Tap/Left = ❌ MYTH');
        if(el('s5ArrR')) el('s5ArrR').textContent=L('แตะ/ปัดขวา = ✅ จริง ➡️','Tap/Right = ✅ FACT ➡️');
        if(stL) stL.textContent=L('❌ มั่ว!','❌ MYTH!');
        if(stR) stR.textContent=L('✅ จริงชัวร์!','✅ FACT!');
        if(el('s5QSub')) el('s5QSub').textContent=L(`คำถามข้อที่ ${idx+1} จาก ${deck.length}`,`Question ${idx+1} of ${deck.length}`);
        if(el('s5QTxt')) el('s5QTxt').textContent=L(m.q,m.q_en);
        if(card.dataset.done){
          const ok=curAns===m.t;
          if(el('s5FbBar')) el('s5FbBar').innerHTML=`<b>${hdr(ok)}</b> ${L(m.desc,m.desc_en)}`;
          if(rv) rv.refresh();
        }else{
          if(el('s5Guide')) el('s5Guide').textContent=L('↔️ ใช้นิ้วลากปัดการ์ดไปทางซ้าย (❌ มั่ว) หรือ ขวา (✅ จริง)','↔️ Drag and swipe the card Left (❌ MYTH) or Right (✅ FACT)');
        }
        applyStaticLang();
      };

      function answer(val){
        if(G.paused||card.dataset.done)return;card.dataset.done='1';
        clearInterval(qTimer);
        curAns=val;timedOut=(val===null);
        if(stL) stL.style.opacity=0;if(stR) stR.style.opacity=0;
        const ok=!timedOut&&val===m.t;
        card.style.transform='';card.style.borderColor='';card.classList.add(ok?'fb-ok':'fb-bad');
        if(ok){score++;bumpCombo(true);sfx.ok();toast(L('ถูกต้อง! ✅','Correct! ✅'))}
        else if(timedOut){bumpCombo(false);sfx.bad();toast(L(`⌛ หมดเวลา! เฉลยคือ: ${m.t?'เรื่องจริง ✅':'ความเข้าใจผิด ❌'}`,`⌛ Time's up! Answer: ${m.t?'FACT ✅':'MYTH ❌'}`))}
        else{bumpCombo(false);sfx.bad();toast(L(`เฉลยคือ: ${m.t?'เรื่องจริง ✅':'ความเข้าใจผิด ❌'}`,`Answer: ${m.t?'FACT ✅':'MYTH ❌'}`))}
        const scEl=document.getElementById('s5ScLbl');if(scEl)scEl.textContent=`✅ ${L(`ตอบถูก ${score} ข้อ`,`Score: ${score}`)}`;
        history.push({m,ok,timeout:timedOut});
        const fb=document.getElementById('s5FbBar'), gd=document.getElementById('s5Guide');
        if(fb){
          fb.className='swipe-feedback-bar '+(ok?'':'wrong');
          fb.style.display='block';
          fb.innerHTML=`<b>${hdr(ok)}</b> ${L(m.desc,m.desc_en)}`;
        }
        if(gd) rv=startReveal(gd,card,L(m.desc,m.desc_en),idx>=deck.length-1,()=>{idx++;showCard()});
      }
      /* ด่าน 5 ใช้การลากปัดการ์ดซ้าย/ขวาอย่างเดียว (ตัดปุ่มกดออกตามบรีฟ) */

      qTimer=setInterval(()=>{
        const now=performance.now(),dt=now-lastQNow;lastQNow=now;
        if(G.paused||G.ended||document.hidden||card.dataset.done)return;
        remainMs-=dt;
        if(remainMs<=0){
          if(hgFill) hgFill.style.width='0%';
          if(hgSec) hgSec.textContent='0.0s';
          answer(null);
          return;
        }
        if(hgFill) hgFill.style.width=(remainMs/S5_TIME*100)+'%';
        if(hgSec) hgSec.textContent=(remainMs/1000).toFixed(1)+'s';
        if(remainMs<=2000){
          if(hgBox && !hgBox.classList.contains('danger')){
            hgBox.classList.add('danger');
            if(hgIcon) hgIcon.textContent='⌛';
          }
          const ceilSec=Math.ceil(remainMs/400);
          if(ceilSec!==lastTickSec){lastTickSec=ceilSec;sfx.tick()}
        }
      },80);
      G.timers.push(qTimer);

      function resetCardDrag(){
        if(!drag)return;
        drag=false;dx=0;
        card.style.transition='transform .22s';
        card.style.transform='';card.style.borderColor='';
        if(stL) stL.style.opacity=0;if(stR) stR.style.opacity=0;
      }
      card.onpointerdown=e=>{if(G.paused||card.dataset.done)return;drag=true;sx=e.clientX;dx=0;card.style.transition='none';try{card.setPointerCapture(e.pointerId)}catch(err){}};
      card.onpointermove=e=>{
        if(!drag)return;
        dx=e.clientX-sx;
        card.style.transform=`translateX(${dx}px) rotate(${dx*.05}deg)`;
        card.style.borderColor = dx<-40 ? '#ee9aa7' : dx>40 ? '#7fcfa0' : '';
        if(stL) stL.style.opacity = dx<-20 ? Math.min(1,(-dx-20)/50) : 0;
        if(stR) stR.style.opacity = dx>20 ? Math.min(1,(dx-20)/50) : 0;
      };
      card.onpointerup=()=>{
        if(!drag)return;drag=false;card.style.transition='transform .22s';
        if(stL) stL.style.opacity=0;if(stR) stR.style.opacity=0;
        if(dx<-55){answer(false)}
        else if(dx>55){answer(true)}
        else{card.style.transform='';card.style.borderColor=''}
      };
      card.onpointercancel=resetCardDrag;
      const arrL=document.getElementById('s5ArrL'), arrR=document.getElementById('s5ArrR');
      if(arrL) arrL.onclick=()=>{if(!G.paused&&!card.dataset.done){sfx.tap();answer(false)}};
      if(arrR) arrR.onclick=()=>{if(!G.paused&&!card.dataset.done){sfx.tap();answer(true)}};
      const onS5Key=ev=>{
        if(G.paused||card.dataset.done)return;
        if(ev.key==='ArrowLeft'){ev.preventDefault();sfx.tap();answer(false)}
        else if(ev.key==='ArrowRight'){ev.preventDefault();sfx.tap();answer(true)}
      };
      addEventListener('keydown',onS5Key);
      G.cleanups.push(()=>removeEventListener('keydown',onS5Key));
    }
    showCard();
  });
}

/* =========================================================================
   ด่านที่ 6: ท้าความไว 5 วินาที! ปลาหรือไม่ใช่ปลา
   ========================================================================= */
const FISH_QUIZ=[
  {k:'seahorse',ic:'🐴',isFish:true,
   name:'ม้าน้ำ (Seahorse)',name_en:'Seahorse',
   sub:'หางม้วนเกี่ยวปะการัง ตัวผู้มีกระเป๋าหน้าท้องฟักไข่',sub_en:'Curled prehensile tail; males brood eggs in a belly pouch',
   desc:'จริง! ม้าน้ำเป็น "ปลาแท้" (ปลากระดูกแข็ง) หายใจด้วยเหงือกและว่ายน้ำด้วยครีบหลัง',desc_en:'True Fish! Seahorses are bony fish (teleosts) that breathe with gills and swim using dorsal fins.'},
  {k:'seastar',ic:'⭐',isFish:false,
   name:'ปลาดาว / ดาวทะเล',name_en:'Sea Star (Starfish)',
   sub:'มี 5 แขน เคลื่อนที่ด้วยระบบท่อน้ำใต้แขน',sub_en:'5-armed marine animal that moves using tube feet',
   desc:'เท็จ! ดาวทะเลไม่ใช่ปลา แต่เป็นสัตว์ไม่มีกระดูกสันหลังในกลุ่มสัตว์ผิวหนาม (Echinoderm)',desc_en:'Not a Fish! Sea stars have no backbone, gills, or fins. They are echinoderm invertebrates.'},
  {k:'dugong',ic:'🍼',isFish:false,
   name:'ปลาพะยูน / พะยูน',name_en:'Dugong',
   sub:'กินหญ้าทะเล หายใจด้วยปอด และให้นมลูก',sub_en:'Grazes on seagrass, breathes air with lungs, and nurses its young',
   desc:'เท็จ! พะยูนไม่ใช่ปลา แต่เป็นสัตว์เลี้ยงลูกด้วยนมในทะเล',desc_en:'Not a Fish! Dugongs are warm-blooded marine mammals that breathe with lungs.'},
  {k:'moray',ic:'🐍',isFish:true,
   name:'ปลาไหลมอเรย์',name_en:'Moray Eel',
   sub:'ลำตัวยาวซ่อนตามโพรงหินในแนวปะการัง',sub_en:'Elongated body hiding in coral reef crevices',
   desc:'จริง! ปลาไหลมอเรย์ไม่ใช่งูทะเล แต่เป็น "ปลาแท้" ที่มีเหงือกและครีบยาว',desc_en:'True Fish! Moray eels are not sea snakes. They are bony fish with gills and continuous dorsal fins.'},
  {k:'squid',ic:'🦑',isFish:false,
   name:'ปลาหมึก / หมึกกระดอง',name_en:'Cuttlefish & Squid',
   sub:'มีหนวดจับเหยื่อและพ่นหมึกพรางตัวได้',sub_en:'Uses tentacles to catch prey and squirts ink for defense',
   desc:'เท็จ! หมึกไม่ใช่ปลา แต่เป็นสัตว์ไม่มีกระดูกสันหลังในกลุ่มมอลลัสกา (ตระกูลเดียวกับหอย)',desc_en:'Not a Fish! Squid and cuttlefish are cephalopod mollusks (related to clams and snails).'},
  {k:'stingray',ic:'🛸',isFish:true,
   name:'ปลากระเบนทองจุดฟ้า',name_en:'Blue-spotted Ribbontail Ray',
   sub:'ลำตัวแบน มีช่องเหงือกอยู่ด้านท้อง',sub_en:'Flattened disc body with gill slits on its underside',
   desc:'จริง! ปลากระเบนเป็น "ปลาแท้" ในกลุ่มปลากระดูกอ่อนตระกูลเดียวกับปลาฉลาม',desc_en:'True Fish! Stingrays are cartilaginous fishes closely related to sharks.'},
  {k:'jellyfish',ic:'🪼',isFish:false,
   name:'แมงกะพรุนวงเดือน',name_en:'Moon Jellyfish',
   sub:'ลำตัวใสคล้ายร่ม ไม่มีสมองและไม่มีหัวใจ',sub_en:'Translucent bell-shaped body with no brain and no heart',
   desc:'เท็จ! แมงกะพรุนไม่ใช่ปลา แต่เป็นสัตว์ไม่มีกระดูกสันหลังกลุ่มไนดาเรีย',desc_en:'Not a Fish! Jellyfish are cnidarian invertebrates, not vertebrates.'},
  {k:'puffer',ic:'🐡',isFish:true,
   name:'ปลาปักเป้า',name_en:'Porcupinefish / Pufferfish',
   sub:'ตัวกลมพองลมได้เมื่อตกใจ ผิวไม่มีเกล็ด และมีพิษร้ายแรง',sub_en:'Inflates into a ball when threatened; contains potent toxin',
   desc:'จริง! ปักเป้าเป็น "ปลาแท้" (ปลากระดูกแข็ง) หายใจด้วยเหงือก แม้ตัวจะพองกลมและมีพิษ จึงไม่ควรจับหรือกินเด็ดขาด',desc_en:'True Fish! Pufferfish are bony fish with gills and fins (though highly toxic, so never touch or eat!).'},
  {k:'dolphin',ic:'🐬',isFish:false,
   name:'ปลาโลมา & ปลาวาฬ',name_en:'Dolphin & Whale',
   sub:'พ่นน้ำทางช่องหายใจบนหัว เลือดอุ่น เลี้ยงลูกด้วยนม',sub_en:'Breathes through a blowhole, warm-blooded, nurses calves with milk',
   desc:'เท็จ! โลมาและวาฬไม่ใช่ปลา แต่เป็นสัตว์เลี้ยงลูกด้วยนมที่หายใจด้วยปอด',desc_en:'Not a Fish! Dolphins and whales are marine mammals that breathe air with lungs.'},
  {k:'whaleshark',ic:'🦈',isFish:true,
   name:'ฉลามวาฬ',name_en:'Whale Shark',
   sub:'ตัวใหญ่ที่สุดในบรรดาปลา กรองกินแพลงก์ตอนในทะเลเปิด',sub_en:'The largest fish in the sea, filter-feeding on plankton in open water',
   desc:'จริง! แม้ชื่อมีคำว่า "วาฬ" แต่ฉลามวาฬเป็น "ปลาแท้" (ปลากระดูกอ่อน) หายใจด้วยเหงือก ไม่ใช่สัตว์เลี้ยงลูกด้วยนม',desc_en:'True Fish! Despite its name, the whale shark is a cartilaginous fish that breathes with gills, not a whale or a mammal.'}
];

function game6(id){
  intro(id,()=>L(
    `⏳ <b>ท้าความไวข้อละ 8 วินาที!</b> ดูรูปและชื่อสัตว์น้ำ แล้วใช้นิ้วปัดการ์ดก่อนเวลาหมด!<br>⬅️ <b>ปัดซ้าย = เท็จ (ไม่ใช่ปลา 🚫)</b><br>➡️ <b>ปัดขวา = จริง (เป็นปลาแท้ 🐟)</b><br><small>🎯 ต้องตอบถูกอย่างน้อย 60% (6 จาก 10 ข้อ) จึงจะผ่านด่าน</small>`,
    `⏳ <b>8-Second Speed Challenge!</b> Check each marine animal and swipe before the hourglass runs out!<br>⬅️ <b>Swipe Left = NOT a Fish 🚫</b><br>➡️ <b>Swipe Right = TRUE Fish 🐟</b><br><small>🎯 You need at least 60% correct (6 of 10) to pass.</small>`
  ),()=>{
    stageBgm(BGM.s6);const deck=shuffled(FISH_QUIZ);let idx=0,score=0,history=[],qTimer=null;

    function showAnimal(){
      clearInterval(qTimer);
      if(idx>=deck.length){
        finishStage(id,score,deck.length,()=>({
          fact: L(
            'นิยามของ "ปลาแท้" คือสัตว์มีกระดูกสันหลัง หายใจด้วยเหงือก และมีครีบ ดังนั้น ม้าน้ำ ปลาไหลมอเรย์ ปลากระเบน ปลาปักเป้า และฉลามวาฬ จึงเป็นปลาแท้! ส่วนดาวทะเล หมึก แมงกะพรุน พะยูน และโลมา ไม่ใช่ปลา',
            'A "True Fish" is a vertebrate that breathes with gills and has fins, so Seahorses, Moray Eels, Stingrays, Pufferfish, and Whale Sharks are true fish! Sea Stars, Squid, Jellyfish, Dugongs, and Dolphins are not fish.'
          ),
          reviews: history.map(({a,ok,timeout})=>({
            title: timeout ? `${a.ic} ${L(a.name,a.name_en)} (${L('หมดเวลา','Time Out')})` : `${a.ic} ${L(a.name,a.name_en)}`,
            desc: L(a.desc,a.desc_en),
            ok
          }))
        }));
        return;
      }
      const a=deck[idx];
      let remainMs=S6_TIME, answered=false, lastOk=false;

      root().innerHTML=`
        <div class="hud"><b id="s6QNum">🐟 ${L(`ข้อที่ ${idx+1}/${deck.length}`,`Q ${idx+1}/${deck.length}`)}</b><b id="s6ScLbl">✅ ${L(`ตอบถูก ${score}/${deck.length}`,`Score ${score}/${deck.length}`)}</b>${pauseControlsHTML()}</div>

        <div class="hg-wrap" id="hgBox">
          <span class="hg-icon" id="hgIcon">⏳</span>
          <div class="hg-bar-bg"><div class="hg-bar-fill" id="hgFill" style="width:100%"></div></div>
          <span class="hg-sec" id="hgSec">${(S6_TIME/1000).toFixed(1)}s</span>
        </div>

        <div class="swipe-stage-full">
          <div class="swipe-arrows-bar">
            <button type="button" class="arrow-pill left-bad" id="s6ArrL">${L('⬅️ แตะ/ปัดซ้าย = ไม่ใช่ปลา','⬅️ Tap/Left = NOT a Fish')}</button>
            <button type="button" class="arrow-pill right-ok" id="s6ArrR">${L('แตะ/ปัดขวา = ปลาแท้ ➡️','Tap/Right = TRUE Fish ➡️')}</button>
          </div>

          <div class="swipe-box-full">
            <div class="swipe-card-full" id="fcard">
              <div class="swipe-stamp left" id="st6Left">${L('🚫 ไม่ใช่ปลา','🚫 NOT A FISH')}</div>
              <div class="swipe-stamp right" id="st6Right">${L('🐟 ปลาแท้!','🐟 TRUE FISH!')}</div>
              <div id="s6Prompt" style="font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:.95rem;color:var(--sea);font-weight:700">${L('สัตว์ชนิดนี้เป็น "ปลาแท้" ใช่หรือไม่?','Is this animal a "True Fish"?')}</div>
              <div class="big-ic">${renderSprite(a.k,a.ic,'none',150)}</div>
              <div>
                <h3 id="s6Name">${L(a.name,a.name_en)}</h3>
                <p id="s6Sub">${L(a.sub,a.sub_en)}</p>
              </div>
              <div class="swipe-feedback-bar" id="s6FbBar"></div>
              <div class="swipe-guide-footer" id="s6Guide">${L('↔️ ใช้นิ้วปัดการ์ดไปทางซ้าย หรือ ขวา เพื่อตอบ','↔️ Swipe the card left or right to answer')}</div>
            </div>
          </div>
        </div>
      `;

      const card=document.getElementById('fcard');
      const stL=document.getElementById('st6Left'), stR=document.getElementById('st6Right');
      const hgBox=document.getElementById('hgBox');
      const hgFill=document.getElementById('hgFill');
      const hgSec=document.getElementById('hgSec');
      const hgIcon=document.getElementById('hgIcon');
      let sx=0,dx=0,drag=false,lastTickSec=Math.ceil(S6_TIME/400),rv=null,lastQNow=performance.now();

      G.onLangChange=()=>{
        const el=(i)=>document.getElementById(i);
        if(el('s6QNum')) el('s6QNum').textContent=`🐟 ${L(`ข้อที่ ${idx+1}/${deck.length}`,`Q ${idx+1}/${deck.length}`)}`;
        if(el('s6ScLbl')) el('s6ScLbl').textContent=`✅ ${L(`ตอบถูก ${score}/${deck.length}`,`Score ${score}/${deck.length}`)}`;
        if(el('s6ArrL')) el('s6ArrL').textContent=L('⬅️ แตะ/ปัดซ้าย = ไม่ใช่ปลา','⬅️ Tap/Left = NOT a Fish');
        if(el('s6ArrR')) el('s6ArrR').textContent=L('แตะ/ปัดขวา = ปลาแท้ ➡️','Tap/Right = TRUE Fish ➡️');
        if(stL) stL.textContent=L('🚫 ไม่ใช่ปลา','🚫 NOT A FISH');
        if(stR) stR.textContent=L('🐟 ปลาแท้!','🐟 TRUE FISH!');
        if(el('s6Prompt')) el('s6Prompt').textContent=L('สัตว์ชนิดนี้เป็น "ปลาแท้" ใช่หรือไม่?','Is this animal a "True Fish"?');
        if(el('s6Name')) el('s6Name').textContent=L(a.name,a.name_en);
        if(el('s6Sub')) el('s6Sub').textContent=L(a.sub,a.sub_en);
        if(answered){
          if(el('s6FbBar')) el('s6FbBar').innerHTML=`<b>${lastOk?L('✅ ถูกต้อง!','✅ Correct!'):L('💡 เฉลย:','💡 Fact:')}</b> ${L(a.desc,a.desc_en)}`;
          if(rv) rv.refresh();
        }else{
          if(el('s6Guide')) el('s6Guide').textContent=L('↔️ ใช้นิ้วปัดการ์ดไปทางซ้าย หรือ ขวา เพื่อตอบ','↔️ Swipe the card left or right to answer');
        }
        applyStaticLang();
      };

      function submit(choseTrue){
        if(G.paused||answered)return;
        answered=true;
        clearInterval(qTimer);
        if(stL) stL.style.opacity=0;if(stR) stR.style.opacity=0;
        const aName=L(a.name,a.name_en), aDesc=L(a.desc,a.desc_en);

        let ok=false;
        if(choseTrue===null){
          card.style.transform='';card.style.borderColor='';card.classList.add('fb-bad');
          bumpCombo(false);sfx.bad();
          toast(L(`⌛ หมดเวลา 8 วินาที! (${aName} ${a.isFish?'เป็นปลาแท้':'ไม่ใช่ปลา'})`,`⌛ Time's up! (${aName}: ${a.isFish?'True Fish':'Not a Fish'})`));
          history.push({a,ok:false,timeout:true});
        }else{
          ok=choseTrue===a.isFish;
          card.style.transform='';card.style.borderColor='';card.classList.add(ok?'fb-ok':'fb-bad');
          if(ok){score++;bumpCombo(true);sfx.ok();toast(`${aName}: ${a.isFish?L('เป็นปลาแท้ 🐟','True Fish 🐟'):L('ไม่ใช่ปลา 🚫','Not a Fish 🚫')} ✅`)}
          else{bumpCombo(false);sfx.bad();toast(`${L('ผิด!','Wrong!')} ${aName} ${a.isFish?L('เป็นปลาแท้','is a True Fish'):L('ไม่ใช่ปลา','is NOT a Fish')} ❌`)}
          history.push({a,ok,timeout:false});
        }
        lastOk=ok;
        const scEl=document.getElementById('s6ScLbl');if(scEl)scEl.textContent=`✅ ${L(`ตอบถูก ${score}/${deck.length}`,`Score ${score}/${deck.length}`)}`;
        const fb=document.getElementById('s6FbBar'), gd=document.getElementById('s6Guide');
        if(fb){
          fb.className='swipe-feedback-bar '+(ok?'':'wrong');
          fb.style.display='block';
          fb.innerHTML=`<b>${ok?L('✅ ถูกต้อง!','✅ Correct!'):L('💡 เฉลย:','💡 Fact:')}</b> ${aDesc}`;
        }
        if(gd) rv=startReveal(gd,card,aDesc,idx>=deck.length-1,()=>{idx++;showAnimal()});
      }


      qTimer=setInterval(()=>{
        const now=performance.now(),dt=now-lastQNow;lastQNow=now;
        if(G.paused||G.ended||document.hidden||answered)return;
        remainMs-=dt;
        if(remainMs<=0){
          if(hgFill) hgFill.style.width='0%';
          if(hgSec) hgSec.textContent='0.0s';
          submit(null);
          return;
        }
        const pct=(remainMs/S6_TIME)*100;
        const sec=(remainMs/1000).toFixed(1);
        if(hgFill) hgFill.style.width=pct+'%';
        if(hgSec) hgSec.textContent=sec+'s';

        if(remainMs<=2000){
          if(hgBox && !hgBox.classList.contains('danger')){
            hgBox.classList.add('danger');
            if(hgIcon) hgIcon.textContent='⌛';
          }
          const ceilSec=Math.ceil(remainMs/400);
          if(ceilSec!==lastTickSec){
            lastTickSec=ceilSec;
            sfx.tick();
          }
        }
      },80);
      G.timers.push(qTimer);

      function resetCardDrag(){
        if(!drag)return;
        drag=false;dx=0;
        card.style.transition='transform .22s';
        card.style.transform='';card.style.borderColor='';
        if(stL) stL.style.opacity=0;if(stR) stR.style.opacity=0;
      }
      card.onpointerdown=e=>{if(G.paused||answered)return;drag=true;sx=e.clientX;dx=0;card.style.transition='none';try{card.setPointerCapture(e.pointerId)}catch(err){}};
      card.onpointermove=e=>{
        if(!drag)return;
        dx=e.clientX-sx;
        card.style.transform=`translateX(${dx}px) rotate(${dx*.05}deg)`;
        card.style.borderColor = dx<-40 ? '#ee9aa7' : dx>40 ? '#7fcfa0' : '';
        if(stL) stL.style.opacity = dx<-20 ? Math.min(1,(-dx-20)/50) : 0;
        if(stR) stR.style.opacity = dx>20 ? Math.min(1,(dx-20)/50) : 0;
      };
      card.onpointerup=()=>{
        if(!drag)return;drag=false;card.style.transition='transform .22s';
        if(stL) stL.style.opacity=0;if(stR) stR.style.opacity=0;
        if(dx<-55){submit(false)}
        else if(dx>55){submit(true)}
        else{card.style.transform='';card.style.borderColor=''}
      };
      card.onpointercancel=resetCardDrag;
      const arrL6=document.getElementById('s6ArrL'), arrR6=document.getElementById('s6ArrR');
      if(arrL6) arrL6.onclick=()=>{if(!G.paused&&!answered){sfx.tap();submit(false)}};
      if(arrR6) arrR6.onclick=()=>{if(!G.paused&&!answered){sfx.tap();submit(true)}};
      const onS6Key=ev=>{
        if(G.paused||answered)return;
        if(ev.key==='ArrowLeft'){ev.preventDefault();sfx.tap();submit(false)}
        else if(ev.key==='ArrowRight'){ev.preventDefault();sfx.tap();submit(true)}
      };
      addEventListener('keydown',onS6Key);
      G.cleanups.push(()=>removeEventListener('keydown',onS6Key));
    }
    showAnimal();
  });
}

/* =========================================================================
   ด่านที่ 7: กู้ภัยเต่าทะเล & คัดแยกขยะ
   ========================================================================= */
const S7_BINS=[
  {id:'easy',k:'bin_easy',ic:'♻️',name:'วัสดุขายง่าย',name_en:'Easy-to-Sell Recyclables',sub:'ขวดใส กระป๋อง แก้ว กระดาษ',sub_en:'Clear bottles, cans, glass, paper',way:'ล้างตากแห้ง ขาย/บริจาคสร้างรายได้',color:'#f5b700',bg:'#fff8db',txt:'#4a3400'},
  {id:'hard',k:'bin_hard',ic:'🔥',name:'วัสดุขายยาก',name_en:'Hard-to-Sell Plastics',sub:'ถุงพลาสติก โฟม กล่องนม ซองขนม',sub_en:'Plastic bags, foam, UHT cartons',way:'ล้างตากแห้ง ส่งทำเชื้อเพลิง (RDF)/แปรรูป',color:'#1d78c1',bg:'#e6f4ff',txt:'#fff'},
  {id:'organic',k:'bin_organic',ic:'🍃',name:'วัสดุย่อยสลายได้',name_en:'Biodegradable / Organic',sub:'เปลือกผลไม้ เศษอาหาร ใบไม้',sub_en:'Fruit peels, food scraps, leaves',way:'ฝังกลบ ทำปุ๋ยหมัก น้ำหมัก ก๊าซชีวภาพ',color:'#1e7a3c',bg:'#e8f8ed',txt:'#fff'},
  {id:'hazard',k:'bin_hazard',ic:'☣️',name:'ขยะอันตราย & ติดเชื้อ',name_en:'Hazardous & Infectious',sub:'ถ่าน หลอดไฟ หน้ากากอนามัย',sub_en:'Batteries, light bulbs, used masks',way:'เก็บมิดชิด ส่ง อบต./เทศบาล หรือ รพ.สต.',color:'#c8283f',bg:'#ffebef',txt:'#fff'}
];

const S7_ITEMS=[
  {id:'t1',k:'bottle',e:'🍾',short:'ขวดน้ำใส',short_en:'PET Bottle',name:'ขวดน้ำพลาสติกใส (PET)',name_en:'Clear PET Plastic Bottle',bin:'easy',
   desc:'เป็นวัสดุขายง่าย ให้ล้างและตากให้แห้ง รวบรวมขายสร้างรายได้หรือบริจาคส่งรีไซเคิล',desc_en:'Easy-to-sell recyclable! Rinse, dry, and sell or donate for recycling.'},
  {id:'t2',k:'can',e:'🥫',short:'กระป๋องโลหะ',short_en:'Soda Can',name:'กระป๋องน้ำอัดลมอลูมิเนียม',name_en:'Aluminum Beverage Can',bin:'easy',
   desc:'โลหะและกระป๋องเป็นวัสดุขายง่าย ล้างตากให้แห้งแล้วรวบรวมขายหรือบริจาคได้ทันที',desc_en:'Aluminum cans are high-value recyclables. Rinse, dry, and recycle!'},
  {id:'t3',k:'plasticbag',e:'🛍️',short:'ถุงพลาสติก',short_en:'Plastic Bag',name:'ถุงพลาสติกหิ้ว / ถุงแกง',name_en:'Plastic Carry Bag',bin:'hard',
   desc:'เป็นวัสดุขายยากที่เต่าทะเลมักเข้าใจผิดว่าเป็นแมงกะพรุน! ต้องล้างตากให้แห้ง รวบรวมแบบแห้งสะอาดส่งทำเชื้อเพลิง (RDF)',desc_en:'Hard-to-sell plastic that sea turtles often mistake for jellyfish! Clean, dry, and send for RDF fuel processing.'},
  {id:'t4',k:'foam',e:'🥡',short:'กล่องโฟม',short_en:'Foam Box',name:'กล่องโฟมใส่อาหาร',name_en:'Styrofoam Food Box',bin:'hard',
   desc:'เป็นวัสดุขายยาก ห้ามทิ้งลงทะเล ให้ล้างคราบอาหารและตากให้แห้ง ส่งให้หน่วยงานนำไปทำเชื้อเพลิงหรือแปรรูป',desc_en:'Hard-to-sell plastic foam. Clean off food residue, dry, and send for RDF energy recovery.'},
  {id:'t5',k:'milkbox',e:'🧃',short:'กล่องนม UHT',short_en:'UHT Carton',name:'กล่องนม UHT / ซองขนม',name_en:'UHT Milk Carton',bin:'hard',
   desc:'เป็นวัสดุขายยากเพราะประกอบด้วยวัสดุหลายชั้น ควรแกะล้างตากให้แห้ง รวบรวมส่งรีไซเคิลหรือทำเชื้อเพลิง',desc_en:'Multi-layer packaging (hard-to-sell). Flatten, rinse, dry, and send for specialized recycling or RDF.'},
  {id:'t6',k:'fruit',e:'🍌',short:'เปลือกผลไม้',short_en:'Fruit Peel',name:'เศษอาหาร / เปลือกผลไม้',name_en:'Fruit Peel & Food Scraps',bin:'organic',
   desc:'เป็นวัสดุย่อยสลายได้ นำไปฝังกลบ เลี้ยงสัตว์ ทำปุ๋ยหมัก น้ำหมักชีวภาพ หรือทำก๊าซชีวภาพ',desc_en:'Biodegradable organic material, great for composting, bio-fermentation, or biogas.'},
  {id:'t7',k:'leaves',e:'🍂',short:'ใบไม้กิ่งไม้',short_en:'Dry Leaves',name:'ใบไม้และกิ่งไม้แห้ง',name_en:'Fallen Leaves & Twigs',bin:'organic',
   desc:'เป็นวัสดุจากธรรมชาติที่ย่อยสลายได้ นำไปทำปุ๋ยหมัก คลุมดิน หรือเผาถ่าน ไม่ควรทิ้งปนกับพลาสติก',desc_en:'Natural biodegradable matter. Use for mulch or compost instead of mixing with plastic trash.'},
  {id:'t8',k:'battery',e:'🔋',short:'ถ่านไฟฉาย',short_en:'Battery',name:'ถ่านไฟฉายเก่า',name_en:'Used Household Battery',bin:'hazard',
   desc:'เป็นขยะเป็นพิษที่มีโลหะหนัก ต้องเก็บให้มิดชิดแล้วส่งมอบให้ อบต./เทศบาล กำจัดอย่างปลอดภัย',desc_en:'Hazardous waste containing heavy metals. Seal and hand over to local authorities for safe disposal.'},
  {id:'t9',k:'bulb',e:'💡',short:'หลอดไฟเก่า',short_en:'Light Bulb',name:'หลอดไฟเก่า',name_en:'Broken/Used Light Bulb',bin:'hazard',
   desc:'เป็นขยะเป็นพิษที่มีสารปรอทและเศษแก้วคม ต้องห่อเก็บให้มิดชิด ส่งมอบให้ อบต./เทศบาล',desc_en:'Hazardous waste with mercury vapor and sharp glass. Wrap securely for hazardous disposal.'},
  {id:'t10',k:'mask',e:'😷',short:'หน้ากากใช้แล้ว',short_en:'Used Mask',name:'หน้ากากอนามัยใช้แล้ว (ขยะผู้ป่วย)',name_en:'Used Face Mask (Infectious Waste)',bin:'hazard',
   desc:'ขยะจากผู้ป่วยหรือปนเปื้อนสารคัดหลั่ง ต้องใส่ถุงผูกปากให้มิดชิด ส่งมอบให้ รพ.สต. หรือโรงพยาบาลอย่างปลอดภัย',desc_en:'Infectious waste! Seal tightly in a separate bag and dispose of via medical/municipal hazardous channels.'}
];

function s7GameCss(){
  if(document.getElementById('s7gamecss'))return;
  const st=document.createElement('style');st.id='s7gamecss';
  st.textContent=`
  .s7-guide-grid{display:grid;grid-template-columns:1fr;gap:8px;text-align:left;margin:10px 0}
  .s7-guide-card{border-radius:14px;padding:10px 12px;border-left:6px solid #ccc;font-size:.92rem;line-height:1.45}
  .s7-guide-card b{font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:1rem;display:block;margin-bottom:2px}
  .s7-guide-card .way{display:inline-block;margin-top:4px;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:.8rem;font-weight:700;padding:2px 8px;border-radius:8px;background:rgba(255,255,255,.75)}
  .s7-motto{background:linear-gradient(135deg,#1d4a68,#2d7aa6);color:#fff;padding:10px 14px;border-radius:14px;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:.95rem;margin:8px 0;box-shadow:0 4px 12px rgba(29,58,82,.18)}
  .s7-speed{display:flex;align-items:center;gap:8px;color:var(--deep);font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:.85rem;margin:0 0 6px;font-weight:700}
  .s7-speed .bar{flex:1;height:12px;background:rgba(255,255,255,.55);border-radius:8px;overflow:hidden;border:1px solid #b5cfdd}
  .s7-speed .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#3a9f6a,#f0bf4a,#d1566a);transition:width .4s}
  .s7-wrap{position:relative;margin:0 auto}
  .s7-bins{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .s7-bin{border-radius:14px;padding:6px 4px;text-align:center;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;line-height:1.2;min-height:72px;
    display:flex;flex-direction:column;justify-content:center;border:3px solid rgba(255,255,255,.85);
    box-shadow:0 4px 10px rgba(0,0,0,.22);transition:transform .15s,box-shadow .15s}
  .s7-bin .i{font-size:1.55rem}.s7-bin b{font-size:.95rem}.s7-bin small{font-size:.76rem;opacity:.96;line-height:1.25}
  .s7-bin.over{transform:scale(1.07);box-shadow:0 0 0 4px #fff,0 8px 20px rgba(0,0,0,.4)}
  .s7-bin.shake{animation:s7shake .4s}.s7-bin.pulse{animation:s7pulse .4s}
  @keyframes s7shake{25%{transform:translateX(-7px)}75%{transform:translateX(7px)}}
  @keyframes s7pulse{50%{transform:scale(1.12)}}
  @keyframes s7bob{50%{transform:translateY(-5px)}}
  .s7-arena{position:relative;margin:8px 0;border-radius:18px;overflow:hidden;
    background:linear-gradient(180deg,#5fd0e6,#1b8fbf 60%,#0c5f8a);box-shadow:inset 0 0 40px rgba(0,0,0,.3)}
  .s7-arena span{position:absolute;opacity:.45;font-size:28px;pointer-events:none}
  .s7-layer{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:5}
  .s7-ent{position:absolute;left:0;top:0;pointer-events:none;will-change:transform;transform:translateZ(0);backface-visibility:hidden;user-select:none;line-height:1;text-align:center}
  .s7-arena{contain:layout paint}
  .s7-item{pointer-events:auto;touch-action:none;cursor:grab;width:74px;height:64px}
  .s7-item .e{display:block;font-size:38px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35));transition:transform .15s}
  .s7-item[data-item-id="t3"] .e{opacity:.88;filter:drop-shadow(0 2px 6px rgba(255,255,255,.45)) drop-shadow(0 0 10px rgba(110,210,240,.4));animation:s7bob 1.8s ease-in-out infinite}
  .s7-item .n{display:inline-block;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:10.5px;background:rgba(6,42,74,.82);color:#fff;border-radius:8px;padding:1px 6px;margin-top:2px;white-space:nowrap}
  .s7-item.held{z-index:30;cursor:grabbing}.s7-item.held .e{transform:scale(1.3)}
  .s7-item.sink{opacity:0;transition:opacity .25s}.s7-item.sink>*{transform:scale(.2)}
  .s7-turtle{width:60px;height:60px;font-size:50px}.s7-turtle .flip{display:inline-block}
  .s7-turtle.hit .flip{filter:drop-shadow(0 0 8px #ff3b5c) saturate(2)}
  .s7-jelly{width:44px;height:44px;font-size:34px}.s7-jelly span{display:inline-block;animation:s7bob 1.6s ease-in-out infinite;opacity:.9}
  .s7-hearts{font-size:.8rem;letter-spacing:-1px}
  @media (max-height:700px){.s7-bin{min-height:60px;padding:3px}.s7-bin .i{font-size:1.2rem}.s7-bin small{font-size:.68rem;line-height:1.15}}
  `;
  document.head.appendChild(st);
}

function game7(id){
  s7GameCss();
  const startS7Game=()=>{
    const TOTAL=S7_ITEMS.length, LIVES=5, TIME=110;
    const BASE=42, STEP=6.8;
    const MAXFLOAT=3;
    const SPAWN_MS=3000;
    const TURTLE_FACES_LEFT=true;

    let lives=LIVES,time=TIME,sorted=0,eaten=0,speedN=0,stun=0,tt=0,target=null,ended=false;

    // ดนตรีพื้นหลังแนวตื่นเต้นเร้าใจประจำด่านที่ 7 (ช่วยเต่าทะเลแยกขยะ)
    let s7BgmTimer=null,s7BgmNext=0,s7BgmStep=0,s7BgmPlaying=false,s7BgmGain=null;
    const S7_BASS=[
      110.0, 0, 110.0, 130.8,  146.8, 0, 130.8, 110.0,
      98.0,  0, 98.0,  123.5,  130.8, 0, 146.8, 164.8,
      110.0, 0, 110.0, 130.8,  146.8, 0, 164.8, 146.8,
      130.8, 0, 123.5, 0,      98.0,  110.0, 123.5, 130.8
    ];
    const S7_LEAD=[
      440.0, 0, 523.3, 587.3,  659.3, 0, 587.3, 523.3,
      392.0, 0, 493.9, 523.3,  587.3, 0, 659.3, 784.0,
      440.0, 0, 523.3, 587.3,  659.3, 0, 784.0, 659.3,
      587.3, 523.3, 493.9, 0,  392.0, 440.0, 493.9, 523.3
    ];
    function ensureS7BgmGain(){
      if(!ctx())return null;
      if(!s7BgmGain){s7BgmGain=AC.createGain();s7BgmGain.gain.value=SND?.19:0;s7BgmGain.connect(MG)}
      return s7BgmGain;
    }
    function s7Kick(t){
      if(!AC||!SND||!s7BgmGain)return;
      try{
        const o=AC.createOscillator(),g=AC.createGain();
        o.type='sine';o.frequency.setValueAtTime(155,t);
        o.frequency.exponentialRampToValueAtTime(38,t+.085);
        g.gain.setValueAtTime(.52,t);g.gain.exponentialRampToValueAtTime(.001,t+.1);
        o.connect(g);g.connect(s7BgmGain);o.start(t);o.stop(t+.105);
      }catch(e){}
    }
    function s7Hat(t,open){
      if(!AC||!SND||!s7BgmGain)return;
      try{
        const buf=noiseBuf();if(!buf)return;
        const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
        s.buffer=buf;f.type='highpass';f.frequency.value=6800;
        const d=open?.065:.025,v=open?.15:.075;
        g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);
        s.connect(f);f.connect(g);g.connect(s7BgmGain);s.start(t);s.stop(t+d+.005);
      }catch(e){}
    }
    function s7BassNote(freq,t,dur,accent){
      if(!AC||!SND||!s7BgmGain||!freq)return;
      try{
        const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();
        o.type='sawtooth';o.frequency.setValueAtTime(freq,t);
        f.type='lowpass';f.frequency.setValueAtTime(accent?1180:720,t);
        f.frequency.exponentialRampToValueAtTime(170,t+dur*.85);
        f.Q.value=3.4;
        g.gain.setValueAtTime(.001,t);
        g.gain.linearRampToValueAtTime(accent?.28:.22,t+.008);
        g.gain.exponentialRampToValueAtTime(.001,t+dur);
        o.connect(f);f.connect(g);g.connect(s7BgmGain);
        o.start(t);o.stop(t+dur+.015);
      }catch(e){}
    }
    function s7LeadNote(freq,t,dur){
      if(!AC||!SND||!s7BgmGain||!freq)return;
      try{
        const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();
        o.type='triangle';o.frequency.setValueAtTime(freq,t);
        f.type='lowpass';f.frequency.setValueAtTime(2600,t);
        f.frequency.exponentialRampToValueAtTime(520,t+dur);
        f.Q.value=2.0;
        g.gain.setValueAtTime(.001,t);
        g.gain.linearRampToValueAtTime(.14,t+.008);
        g.gain.exponentialRampToValueAtTime(.001,t+dur);
        o.connect(f);f.connect(g);g.connect(s7BgmGain);
        o.start(t);o.stop(t+dur+.01);
      }catch(e){}
    }
    function scheduleS7Bgm(){
      if(!s7BgmPlaying||!AC||ended||G.ended||G.paused||document.hidden){
        if(s7BgmGain&&AC)s7BgmGain.gain.setTargetAtTime(0,AC.currentTime,.05);
        return;
      }
      if(s7BgmGain)s7BgmGain.gain.setTargetAtTime(SND?.19:0,AC.currentTime,.08);
      if(!SND)return;
      const urgent=(lives<=2||time<=25);
      const bpm=urgent?152:(138+Math.min(10,speedN));
      const stepDur=60/(bpm*4);
      while(s7BgmNext<AC.currentTime+.12){
        const t=Math.max(AC.currentTime,s7BgmNext),s=s7BgmStep;
        if(s%4===0||(urgent&&(s===14||s===30)))s7Kick(t);
        if(s%4===2)s7Hat(t,true);else if(s%2===1)s7Hat(t,false);
        const bf=S7_BASS[s];
        if(bf>0)s7BassNote(bf,t,stepDur*.9,s%4===0);
        const lf=S7_LEAD[s];
        if(lf>0)s7LeadNote(lf,t,stepDur*.92);
        s7BgmNext+=stepDur;
        s7BgmStep=(s7BgmStep+1)%32;
      }
    }
    function startS7BGM(){
      ensureS7BgmGain();if(!AC)return;
      s7BgmPlaying=true;s7BgmStep=0;s7BgmNext=AC.currentTime+.05;
      if(s7BgmGain)s7BgmGain.gain.setValueAtTime(SND?.19:0,AC.currentTime);
      if(!s7BgmTimer){s7BgmTimer=setInterval(scheduleS7Bgm,25);G.timers.push(s7BgmTimer)}
    }
    function stopS7BGM(){
      s7BgmPlaying=false;
      if(s7BgmTimer){clearInterval(s7BgmTimer);s7BgmTimer=null}
      if(s7BgmGain&&AC){try{s7BgmGain.gain.setTargetAtTime(0,AC.currentTime,.05)}catch(e){}}
    }
    G.cleanups.push(stopS7BGM);
    const status={};S7_ITEMS.forEach(d=>status[d.id]='left');
    const q=i=>document.getElementById(i);

    const W=Math.floor(Math.max(260,Math.min(root().clientWidth||360,480,window.innerHeight-320)));
    const K=W/360;
    const binHTML=(a,b)=>S7_BINS.slice(a,b).map(x=>`<div class="s7-bin" data-bin="${x.id}" style="background:${x.color};color:${x.txt}"><span class="i">${renderSprite(x.k,x.ic,'none',36)}</span><b>${L(x.name,x.name_en)}</b><small>${L(x.sub,x.sub_en)}</small></div>`).join('');
    root().innerHTML=`
      <div class="hud"><b>⏱️ <span id="s7t">${TIME}</span>s</b><b>✅ <span id="s7c">0</span>/${TOTAL}</b><b class="s7-hearts" id="s7l"></b>
        ${pauseControlsHTML()}</div>
      <div class="s7-speed"><span id="s7SpdLbl">🐢 ${L('ความเร็วเต่า','Turtle Speed')}</span><div class="bar"><i id="s7sp"></i></div></div>
      <div class="s7-wrap" id="s7wrap" style="width:${W}px">
        <div class="s7-bins">${binHTML(0,2)}</div>
        <div class="s7-arena" id="s7arena" style="width:${W}px;height:${W}px">
          <span style="left:5%;bottom:2%">🌿</span><span style="right:6%;bottom:2%">🪸</span><span style="left:46%;bottom:1%">🌿</span>
        </div>
        <div class="s7-bins">${binHTML(2,4)}</div>
        <div class="s7-layer" id="s7layer"></div>
      </div>`;
    const wrap=q('s7wrap'),arena=q('s7arena'),layer=q('s7layer');
    {
      const bs=wrap.querySelectorAll('.s7-bin'),extra=window.innerHeight-wrap.getBoundingClientRect().bottom-64;
      if(extra>8){const h=Math.min(120,bs[0].offsetHeight+extra/2);bs.forEach(b=>b.style.minHeight=h+'px')}
    }
    let AX=arena.offsetLeft,AY=arena.offsetTop,WH=wrap.offsetHeight;
    const binEls=[...wrap.querySelectorAll('.s7-bin')];
    const M=36;
    let lo=AX+M, hi=AX+W-M, lo2=AY+M, hi2=AY+W-M;
    const rv=()=>(Math.random()<.5?-1:1)*(12+Math.random()*14)*K;
    const put=(e,w,h,bob=0)=>{e.el.style.transform=`translate(${e.x-w/2}px,${e.y-h/2+bob}px)`};

    function hud(){
      if(!q('s7t'))return;
      q('s7t').textContent=time;q('s7c').textContent=sorted;
      q('s7l').textContent='❤️'.repeat(Math.max(0,lives))+'🖤'.repeat(LIVES-Math.max(0,lives));
      q('s7sp').style.width=Math.min(100,speedN/TOTAL*100)+'%';
    }
    function pop(txt,x,y,c='#fff'){
      const p=document.createElement('div');p.className='pop';p.textContent=txt;
      p.style.cssText=`left:${x-40}px;top:${y-24}px;color:${c};white-space:nowrap`;
      layer.appendChild(p);setTimeout(()=>p.remove(),850);
    }
    function flash(binEl,cls){if(window.wgAnimate)window.wgAnimate(binEl,cls==='pulse'?'pulse':'shake');}

    const turtle={x:AX+W*.2,y:AY+W*.5,el:document.createElement('div')};
    turtle.el.className='s7-ent s7-turtle';turtle.el.innerHTML=`<span class="flip">${renderSprite('turtleside','🐢','none',62)}</span>`;
    layer.appendChild(turtle.el);

    // แมงกะพรุนลอยปะปนในน้ำ 4 ตัว ให้ปะปนกับถุงพลาสติกได้แนบเนียนยิ่งขึ้น
    const jellies=[];
    for(let i=0;i<4;i++){
      const el=document.createElement('div');el.className='s7-ent s7-jelly';el.innerHTML=`<span>${renderSprite('jellyfish','🪼','none',38)}</span>`;layer.appendChild(el);
      jellies.push({el,x:lo+Math.random()*(hi-lo),y:lo2+Math.random()*(hi2-lo2),vx:rv(),vy:rv(),alive:true,back:0});
    }

    // สร้างคิวสุ่มโดยเพิ่มอัตราเกิดของถุงพลาสติก (plasticbag) ให้บ่อยกว่าชิ้นอื่น และจัดให้ออกมาปะปนกับแมงกะพรุนตั้งแต่ช่วงแรก
    const queue=(()=>{
      const bag=S7_ITEMS.find(x=>x.id==='t3')||S7_ITEMS[2];
      const others=S7_ITEMS.filter(x=>x.id!=='t3');
      const shOthers=shuffled(others);
      // แทรกถุงพลาสติกไว้ที่ลำดับต้นๆ 1 ชิ้นเสมอ เพื่อให้ลอยมาปะปนกับแมงกะพรุนทันที
      const q=[bag, shOthers[0], shOthers[1]];
      const rest=shuffled(shOthers.slice(2));
      return q.concat(rest);
    })(), items=[];

    G.onLangChange=()=>{
      const sl=q('s7SpdLbl');if(sl) sl.textContent=`🐢 ${L('ความเร็วเต่า','Turtle Speed')}`;
      binEls.forEach(b=>{
        const bd=S7_BINS.find(x=>x.id===b.dataset.bin);
        if(bd){
          const bTag=b.querySelector('b'), smTag=b.querySelector('small');
          if(bTag) bTag.textContent=L(bd.name,bd.name_en);
          if(smTag) smTag.textContent=L(bd.sub,bd.sub_en);
        }
      });
      items.forEach(o=>{
        const nTag=o.el&&o.el.querySelector('.n');
        if(nTag) nTag.textContent=L(o.d.short,o.d.short_en);
      });
      applyStaticLang();
      updateBinRects();
    };

    function spawnItem(){
      if(ended||G.ended||G.paused||!queue.length||items.filter(o=>!o.gone).length>=MAXFLOAT)return;
      // หากมีถุงพลาสติกอยู่ในคิว ให้มีโอกาสสูงที่จะเลือกลอยถุงพลาสติกออกมาก่อน เพื่อให้ปะปนกับแมงกะพรุนบ่อยขึ้น
      let pickIdx = 0;
      if(queue.length > 1 && Math.random() < 0.65){
        const bagIdx = queue.findIndex(x=>x.id==='t3');
        if(bagIdx !== -1) pickIdx = bagIdx;
      }
      const d=queue.splice(pickIdx, 1)[0],el=document.createElement('div');
      el.className='s7-ent s7-item';el.dataset.itemId=d.id;el.innerHTML=`<span class="e">${renderSprite(d.k,d.e,'none',46)}</span><span class="n">${L(d.short,d.short_en)}</span>`;
      let x,y,n=0;
      do{x=lo+Math.random()*(hi-lo);y=lo2+Math.random()*(hi2-lo2);n++}while(Math.hypot(x-turtle.x,y-turtle.y)<145*K&&n<16);
      const o={d,el,x,y,vx:rv(),vy:rv(),ph:Math.random()*6,held:false,gone:false,tries:0,pid:null};
      el.addEventListener('pointerdown',ev=>{
        if(ended||G.ended||o.gone||o.held)return;ev.preventDefault();
        updateBinRects();
        o.held=true;o.pid=ev.pointerId;el.classList.add('held');
        try{el.setPointerCapture(ev.pointerId)}catch(e){}
        sfx.tap();moveHeld(o,ev);
      });
      el.addEventListener('pointermove',ev=>{if(o.held&&ev.pointerId===o.pid)moveHeld(o,ev)});
      el.addEventListener('pointerup',ev=>{if(o.held&&ev.pointerId===o.pid)drop(o,false)});
      el.addEventListener('pointercancel',ev=>{if(o.held&&ev.pointerId===o.pid)drop(o,true)});
      layer.appendChild(el);items.push(o);put(o,74,64);
    }

    let wrapRect=null, binRects=[];
    function updateBinRects(){
      if(!wrap||!arena)return;
      AX=arena.offsetLeft;AY=arena.offsetTop;WH=wrap.offsetHeight;
      lo=AX+M;hi=AX+W-M;lo2=AY+M;hi2=AY+W-M;
      wrapRect=wrap.getBoundingClientRect();
      binRects=binEls.map(b=>{
        const t=b.getBoundingClientRect();
        return {el:b,left:t.left-14,right:t.right+14,top:t.top-14,bottom:t.bottom+14};
      });
    }
    updateBinRects();
    const onViewportChange=()=>updateBinRects();
    window.addEventListener('resize',onViewportChange);
    window.addEventListener('orientationchange',onViewportChange);
    window.addEventListener('scroll',onViewportChange,{passive:true});
    G.cleanups.push(()=>{
      window.removeEventListener('resize',onViewportChange);
      window.removeEventListener('orientationchange',onViewportChange);
      window.removeEventListener('scroll',onViewportChange);
    });

    function binAt(o){
      if(!wrapRect||!binRects.length) updateBinRects();
      const cx=wrapRect.left+o.x,cy=wrapRect.top+o.y;
      const hit=binRects.find(b=>cx>=b.left&&cx<=b.right&&cy>=b.top&&cy<=b.bottom);
      return hit?hit.el:null;
    }
    function moveHeld(o,ev){
      if(!wrapRect) updateBinRects();
      o.x=Math.max(20,Math.min(W-20,ev.clientX-wrapRect.left));
      o.y=Math.max(20,Math.min(WH-20,ev.clientY-wrapRect.top-26));
      put(o,74,64);
      binEls.forEach(b=>b.classList.remove('over'));
      const b=binAt(o);if(b)b.classList.add('over');
    }
    function toWater(o){
      let nx=Math.max(lo,Math.min(hi,o.x)), ny=Math.max(lo2,Math.min(hi2,o.y));
      if(Math.hypot(nx-turtle.x,ny-turtle.y)<110*K){
        nx = turtle.x < AX+W/2 ? hi-20 : lo+20;
        ny = turtle.y < AY+W/2 ? hi2-20 : lo2+20;
      }
      o.x=nx;o.y=ny;o.vx=rv();o.vy=rv();put(o,74,64);
    }
    function drop(o,cancelled){
      o.held=false;o.el.classList.remove('held');binEls.forEach(b=>b.classList.remove('over'));
      if(ended||G.ended)return;
      const b=cancelled?null:binAt(o);
      if(!b){toWater(o);return}
      if(b.dataset.bin===o.d.bin){
        o.gone=true;sorted++;speedN++;status[o.d.id]=o.tries?'retry':'ok';
        bumpCombo(!o.tries);sfx.ok();flash(b,'pulse');
        pop(o.tries?L('ถูกแล้ว (ไม่ได้ดาว)','Sorted (0 pt)'):`+1 ⭐ ${G.combo>=2?`🔥x${G.combo}`:''}`,o.x,o.y);
        o.el.classList.add('sink');setTimeout(()=>o.el.remove(),300);
        hud();
        if(sorted>=TOTAL) addPauseTimeout(endGame,600);
        else if(items.filter(x=>!x.gone).length===0) setTimeout(spawnItem,400);
      }else{
        o.tries++;bumpCombo(false);sfx.bad();flash(b,'shake');pop(L('ผิดหมวด ✖','Wrong Bin ✖'),o.x,o.y,'#ffd1d8');toWater(o);
      }
    }

    function pickTarget(){
      let best=null,bs=1e9;
      // ให้เต่าพุ่งเข้าหาขยะก่อนเป็นอันดับแรกเสมอ หากมีขยะลอยอยู่ในน้ำ
      const activeTrash = items.filter(o=>!o.gone&&!o.held);
      if(activeTrash.length){
        activeTrash.forEach(o=>{
          const s=Math.hypot(o.x-turtle.x,o.y-turtle.y);
          if(s<bs){bs=s;best=o}
        });
        return best;
      }
      // ถ้าไม่มีขยะลอยอยู่ (หรือผู้เล่นกำลังหยิบขยะทุกลูกไว้) เต่าจึงจะว่ายไปหาแมงกะพรุน
      jellies.forEach(j=>{
        if(!j.alive)return;
        const s=Math.hypot(j.x-turtle.x,j.y-turtle.y);
        if(s<bs){bs=s;best=j}
      });
      return best;
    }
    function eat(t){
      target=null;
      if(t.d){
        t.gone=true;t.el.remove();eaten++;lives--;status[t.d.id]='eaten';
        stun=2.0;
        queue.push(t.d);
        turtle.el.classList.add('hit');setTimeout(()=>turtle.el.classList.remove('hit'),1200);
        sfx.bad();pop(L('เต่าเข้าใจผิดกินขยะ! ขยะอันตรายต่อเต่า −❤️','The turtle ate trash by mistake! Trash harms turtles −❤️'),turtle.x,turtle.y,'#ffd1d8');hud();
        if(lives<=0) endGame();
      }else{
        t.alive=false;t.back=2.5;t.el.style.display='none';
        stun=0.75;
        pop(L('งั่ม! 🪼','Yum! 🪼'),turtle.x,turtle.y);
      }
    }

    function endGame(){
      if(ended||G.ended)return;
      ended=true;stopS7BGM();cancelAnimationFrame(G.raf);
      const score=S7_ITEMS.filter(d=>status[d.id]==='ok').length;
      finishStage(id,score,TOTAL,()=>({
        fact: L('🐢 ขยะในทะเลอันตรายต่อเต่า เพราะเต่าเข้าใจผิดว่าเป็นแมงกะพรุนแล้วกินเข้าไป การแยกขยะที่ต้นทางจึงช่วยชีวิตเต่าได้!','🐢 Ocean trash harms sea turtles because they mistake it for jellyfish and eat it. Sorting waste at the source helps save turtles!')+'<br><br>'+L(
          'หัวใจของ "ชุมชนไร้ขยะ (ฮีโร่นักคิด พิชิตขยะ)" คือ "ไม่สร้างทางตัน...มุ่งหาทางออก...ไม่ทิ้งวัสดุลงในถังขยะ" โดยแยกเป็น 1) วัสดุขายง่าย (ล้างตากแห้งขาย/บริจาค) 2) วัสดุขายยาก เช่น ถุงพลาสติก โฟม กล่องนม (ล้างตากแห้งส่งทำเชื้อเพลิง RDF ไม่ให้หลุดลงทะเลไปทำร้ายเต่า) 3) วัสดุย่อยสลายได้ (ทำปุ๋ยหมัก/ก๊าซชีวภาพ) และ 4) ขยะอันตรายและขยะผู้ป่วย (เก็บมิดชิดส่ง อปท./รพ.สต.)',
          'Zero-Waste Principles: Sort materials into 1) Easy-to-Sell Recyclables, 2) Hard-to-Sell Plastics (clean, dry & send for RDF fuel so they never enter the ocean), 3) Biodegradable Organics (compost/biogas), and 4) Hazardous & Infectious Waste (seal for safe disposal).'
        ),
        reviews: S7_ITEMS.map(d=>{
          const s=status[d.id],b=S7_BINS.find(x=>x.id===d.bin);
          const note=s==='eaten'?L('⚠️ ชิ้นนี้ถูกเต่ากินไปก่อน ','⚠️ Eaten by turtle first — ')
            :s==='left'?L('⏳ ยังไม่ได้แยกชิ้นนี้ ','⏳ Not sorted in time — ')
            :s==='retry'?L('(ลองผิดหมวดมาก่อน จึงไม่ได้คะแนนชิ้นนี้) ','(Sorted after a wrong try — 0 pts) '):'';
          return{ok:(s==='ok'),title:`${d.e} ${L(d.name,d.name_en)} → ${b.ic} ${L(b.name,b.name_en)}`,desc:note+L(d.desc,d.desc_en)};
        })
      }));
    }

    let last=performance.now();
    function loop(now){
      if(ended||G.ended)return;
      if(G.paused){last=now;G.raf=requestAnimationFrame(loop);return;}
      const dt=Math.min(.05,(now-last)/1000);last=now;

      items.forEach(o=>{
        if(o.gone||o.held)return;
        o.x+=o.vx*dt;o.y+=o.vy*dt;o.ph+=dt*2.0;
        if(o.x<lo){o.x=lo;o.vx=Math.abs(o.vx)}if(o.x>hi){o.x=hi;o.vx=-Math.abs(o.vx)}
        if(o.y<lo2){o.y=lo2;o.vy=Math.abs(o.vy)}if(o.y>hi2){o.y=hi2;o.vy=-Math.abs(o.vy)}
        put(o,74,64,Math.sin(o.ph)*4);
      });
      jellies.forEach(j=>{
        if(!j.alive){j.back-=dt;if(j.back<=0){j.alive=true;j.el.style.display='';j.x=lo+Math.random()*(hi-lo);j.y=lo2+Math.random()*(hi2-lo2)}return}
        j.x+=j.vx*dt;j.y+=j.vy*dt;
        if(Math.random()<dt*.4){j.vx=rv();j.vy=rv()}
        if(j.x<lo){j.x=lo;j.vx=Math.abs(j.vx)}if(j.x>hi){j.x=hi;j.vx=-Math.abs(j.vx)}
        if(j.y<lo2){j.y=lo2;j.vy=Math.abs(j.vy)}if(j.y>hi2){j.y=hi2;j.vy=-Math.abs(j.vy)}
        put(j,44,44);
      });

      if(stun>0){stun-=dt}
      else{
        tt-=dt;
        // หากเป้าหมายปัจจุบันเป็นแมงกะพรุน แต่มีขยะลอยออกมา ให้เต่าเปลี่ยนเป้าหมายไปหาขยะทันที
        const hasTrash=items.some(o=>!o.gone&&!o.held);
        if(!target||target.gone||target.held||target.alive===false||tt<=0||(hasTrash&&!target.d)){
          target=pickTarget();tt=.35;
        }
        if(target){
          const dx=target.x-turtle.x,dy=target.y-turtle.y,d=Math.hypot(dx,dy)||1;
          const m=Math.min(d,(BASE+STEP*speedN)*K*dt);
          turtle.x+=dx/d*m;turtle.y+=dy/d*m;
          if(Math.abs(dx)>4)turtle.el.firstChild.style.transform=`scaleX(${(dx>0)===TURTLE_FACES_LEFT?-1:1})`;
          if(d<26)eat(target);
        }
      }
      put(turtle,60,60,Math.sin(now/300)*3);
      if(!ended&&!G.ended)G.raf=requestAnimationFrame(loop);
    }

    for(let i=0;i<2;i++)spawnItem();
    hud();
    ctx();startS7BGM();
    G.timers.push(setInterval(spawnItem,SPAWN_MS));
    addStageCountdown(TIME,sec=>{if(ended||G.ended)return;time=sec;hud()},()=>{if(ended||G.ended)return;time=0;hud();endGame()});
    G.raf=requestAnimationFrame(loop);
  };

  const renderS7Intro=()=>{
    const s=getStage(id);
    root().innerHTML=`
      <div class="card" style="text-align:center">
        <div style="font-size:3.2rem">${s.icon}</div>
        <div style="font-size:.88rem;color:var(--sea);font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-weight:600">${stZone(s)}</div>
        <h2 style="margin:4px 0 6px">${L(`ด่านที่ ${id}: ${stName(s)}`,`Stage ${id}: ${stName(s)}`)}</h2>
        <div class="inner-scroll-box">
        <div class="s7-motto">
          🌱 <b>${L('ชุมชนไร้ขยะ · ฮีโร่นักคิด พิชิตขยะ','Zero-Waste Community · Eco Hero')}</b><br>
          <span style="font-size:.85rem;font-weight:400;opacity:.95">${L('"ไม่สร้างทางตัน... มุ่งหาทางออก... ไม่ทิ้งวัสดุลงในถังขยะ"','"Turn waste into resources. Sort materials before they reach the ocean!"')}</span>
        </div>
        <p style="margin:6px 0;font-size:.94rem;color:var(--txt);text-align:left">
          ${L('เต่าทะเลมักเข้าใจผิดว่าขยะในน้ำคือแมงกะพรุน! มาอ่าน <b>4 ช่องทางจัดการวัสดุ</b> ก่อนลงมือช่วยเต่ากัน:','Sea turtles often mistake floating trash for jellyfish! Review the <b>4 Material Sorting Channels</b> before rescuing the turtle:')}
        </p>
        <div class="s7-guide-grid">
          <div class="s7-guide-card" style="background:#fff8db;border-left-color:#f5b700;color:#4a3400">
            <b>${L('🟡 1. วัสดุขายง่าย (ขอบบนซ้าย)','🟡 1. Easy-to-Sell Recyclables (Top-Left)')}</b>
            <div>${L('เช่น 🍾 ขวดน้ำพลาสติกใส, 🥫 กระป๋องโลหะ, แก้ว, กระดาษ','e.g., 🍾 Clear PET bottles, 🥫 Aluminum cans, glass, paper')}</div>
            <span class="way">${L('👉 ทางออก: ล้างตากให้แห้ง ขายสร้างรายได้ หรือบริจาค','👉 Action: Rinse, dry, sell or donate for recycling')}</span>
          </div>
          <div class="s7-guide-card" style="background:#e6f4ff;border-left-color:#1d78c1;color:#0b3c66">
            <b>${L('🔵 2. วัสดุขายยาก (ขอบบนขวา)','🔵 2. Hard-to-Sell Plastics (Top-Right)')}</b>
            <div>${L('เช่น 🛍️ ถุงพลาสติก, 🥡 กล่องโฟม, 🧃 กล่องนม UHT, ซองขนม','e.g., 🛍️ Plastic bags, 🥡 Foam boxes, 🧃 UHT cartons')}</div>
            <span class="way">${L('👉 ทางออก: ล้างตากให้แห้ง รวบรวมส่งทำเชื้อเพลิง (RDF)/แปรรูป','👉 Action: Clean, dry & send for RDF fuel / upcycling')}</span>
          </div>
          <div class="s7-guide-card" style="background:#e8f8ed;border-left-color:#2fa84f;color:#145226">
            <b>${L('🟢 3. วัสดุย่อยสลายได้ (ขอบล่างซ้าย)','🟢 3. Biodegradable / Organic (Bottom-Left)')}</b>
            <div>${L('เช่น 🍌 เปลือกผลไม้, เศษอาหาร, 🍂 ใบไม้และกิ่งไม้','e.g., 🍌 Fruit peels, food scraps, 🍂 Dry leaves & twigs')}</div>
            <span class="way">${L('👉 ทางออก: ฝังกลบ เลี้ยงสัตว์ ทำปุ๋ยหมัก หรือทำก๊าซชีวภาพ','👉 Action: Compost, animal feed, or biogas')}</span>
          </div>
          <div class="s7-guide-card" style="background:#ffebef;border-left-color:#e0314b;color:#6e1020">
            <b>${L('🔴 4. ขยะอันตราย & ติดเชื้อ (ขอบล่างขวา)','🔴 4. Hazardous & Infectious (Bottom-Right)')}</b>
            <div>${L('เช่น 🔋 ถ่านไฟฉาย, 💡 หลอดไฟ, 😷 หน้ากากอนามัยใช้แล้ว','e.g., 🔋 Batteries, 💡 Light bulbs, 😷 Used face masks')}</div>
            <span class="way">${L('👉 ทางออก: ห่อ/ผูกถุงให้มิดชิด ส่ง อบต./เทศบาล หรือ รพ.สต.','👉 Action: Seal securely & hand over for hazardous disposal')}</span>
          </div>
        </div>
        <div class="fact" style="margin:10px 0;font-size:.92rem">
          ${L(
            '🎮 <b>กติกาการเล่น:</b><br>• ขยะจะ<b>ทยอยลอยออกมาทีละ 2–3 ชิ้น</b> (รวมทั้งหมด 10 ชิ้น) ปะปนกับแมงกะพรุน<br>• ใช้นิ้วลากขยะไปปล่อยลงช่องทั้ง 4 มุมให้ถูกหมวดก่อนที่เต่าจะว่ายมางับ!<br>• 🐢 <b>เต่าไม่ใช่ตัวร้าย</b> แต่เข้าใจผิดว่าขยะคือแมงกะพรุน ถ้าเต่ากินขยะ = <b>เสียหัวใจ ❤️</b> (ขยะอันตรายต่อเต่า)<br>• ⭐ <b>ได้คะแนนเต็มเฉพาะชิ้นที่แยกถูกตั้งแต่ครั้งแรก</b> (วางผิดแล้วลองใหม่ได้ แต่ชิ้นนั้นจะไม่ได้คะแนน) ผ่านด่านเมื่อได้ครึ่งหนึ่งขึ้นไป',
            '🎮 <b>How to Play:</b><br>• <b>2–3 waste items</b> float out at a time (10 items total) alongside real jellyfish.<br>• Drag each waste item into the matching corner bin before the sea turtle eats it!<br>• 🐢 <b>The turtle is not the enemy</b> — it mistakes trash for jellyfish. If it eats trash, you <b>lose a heart ❤️</b> (trash harms turtles).<br>• ⭐ <b>Full points for sorting correctly on the 1st try</b> (wrong tries can be retried for 0 pts; 50% required to pass).'
          )}
        </div>
        </div>
        <button class="btn full" id="goBtn">${L('🌊 เข้าใจแล้ว! เริ่มช่วยเต่าทะเลเลย','🌊 Got It! Start Sea Turtle Rescue')}</button>
        <button class="btn ghost full" style="margin-top:8px" onclick="go('viewMap')">${L('← กลับหน้าแผนที่','← Back to Map')}</button>
      </div>
    `;
    document.getElementById('goBtn').onclick=startS7Game;
  };
  G.onLangChange=renderS7Intro;
  renderS7Intro();
}

/* =========================================================================
   10. เกียรติบัตรดิจิทัล (HTML5 Canvas)
   ========================================================================= */
const CERT_FONT_STACK="'Chakra Petch', 'Prompt', 'Sarabun', sans-serif";
const CERT_CONFIG={
  templateUrl:'../shared/aquaquest/cert-template.webp?v=1',
  W:1600, H:1131,
  name:  {x:800, y:482, yNoSchool:508, font:"700 70px "+CERT_FONT_STACK, color:'#0c2c61', stroke:'#ffffff', strokeW:12, shadow:'rgba(12,44,97,0.22)', maxW:1080},
  school:{x:800, y:560, font:"700 42px "+CERT_FONT_STACK, color:'#0e3b7c', stroke:'#ffffff', strokeW:8, shadow:'rgba(12,44,97,0.18)', maxW:1080},
  score: {x:800, y:630, yNoSchool:598, font:"700 38px "+CERT_FONT_STACK, color:'#085a49', stroke:'#ffffff', strokeW:8, shadow:'rgba(8,90,73,0.18)', maxW:1080},
  date:  {x:800, y:858, font:"700 34px "+CERT_FONT_STACK, color:'#0c2c61', stroke:'#ffffff', strokeW:7, shadow:'rgba(12,44,97,0.16)', maxW:1080},
  stamps:{x:320, step:160, y:800, r:52, onTemplate:false}
};
let certTpl=null;
const DEFAULT_STAGE_MAX=Object.fromEntries(STAGES_DATA.map(s=>[s.id,s.defaultMax||10]));

function setCertTemplate(src,cb){
  const img=new Image();
  if(!/^data:/.test(src)) img.crossOrigin='anonymous';
  img.onload=()=>{certTpl=img;cb&&cb(true)};
  img.onerror=()=>{cb&&cb(false)};
  img.src=src;
}

function drawCertificate(){
  const C=CERT_CONFIG, c=document.getElementById('certCanvas');
  if(!c)return;
  if(c.width!==C.W) c.width=C.W;
  if(c.height!==C.H) c.height=C.H;
  const x=c.getContext('2d');
  const name=document.getElementById('certName').value.trim()||S.name||L('นักสำรวจรุ่นเยาว์','Young Marine Explorer');
  const school=document.getElementById('certSchool').value.trim();
  const tot=STAGES_DATA.reduce((a,s)=>a+((S.stages[s.id]&&S.stages[s.id].score)||0),0);
  const maxTot=STAGES_DATA.reduce((a,s)=>a+((S.stages[s.id]&&S.stages[s.id].max)||DEFAULT_STAGE_MAX[s.id]||10),0);
  const drawText=(f,str,overrideY)=>{
    const py=overrideY||f.y;
    x.font=f.font;
    if(f.maxW){
      const m=f.font.match(/(\d+(?:\.\d+)?)px/);
      if(m){
        const basePx=parseFloat(m[1]);
        const measured=x.measureText(str).width;
        if(measured>f.maxW){
          const scaledPx=Math.max(Math.round(basePx*0.65),Math.floor(basePx*(f.maxW/measured)));
          x.font=f.font.replace(/(\d+(?:\.\d+)?)px/,scaledPx+'px');
        }
      }
    }
    if(f.stroke){
      x.save();
      x.lineJoin='round';
      x.lineCap='round';
      x.miterLimit=2;
      if(f.shadow){
        x.shadowColor=f.shadow;
        x.shadowBlur=8;
        x.shadowOffsetY=3;
      }
      x.lineWidth=f.strokeW||6;
      x.strokeStyle=f.stroke;
      x.strokeText(str,f.x,py,f.maxW);
      x.restore();
    }
    x.fillStyle=f.color;
    x.fillText(str,f.x,py,f.maxW);
  };
  x.textAlign='center';

  let useTpl=false;
  if(certTpl){
    try{
      const k=Math.max(C.W/certTpl.width,C.H/certTpl.height),w=certTpl.width*k,h=certTpl.height*k;
      x.clearRect(0,0,C.W,C.H);x.drawImage(certTpl,(C.W-w)/2,(C.H-h)/2,w,h);useTpl=true;
    }catch(e){certTpl=null}
  }
  if(!useTpl){
    const g=x.createLinearGradient(0,0,0,C.H);g.addColorStop(0,'#e8fbff');g.addColorStop(1,'#bfe9f5');
    x.fillStyle=g;x.fillRect(0,0,C.W,C.H);
    x.strokeStyle='#0b4f7c';x.lineWidth=18;x.strokeRect(40,40,1520,1050);
    x.strokeStyle='#ffc94d';x.lineWidth=6;x.strokeRect(70,70,1460,990);
    x.fillStyle='#0b4f7c';
    x.font='bold 74px Prompt, sans-serif';
    x.fillText(L('เกียรติบัตรนักสำรวจโลกใต้น้ำ','UNDERWATER EXPLORER CERTIFICATE'),800,220);
    x.font='40px Sarabun, sans-serif';
    x.fillText(L('อุทยานวิทยาศาสตร์พระจอมเกล้า ณ หว้ากอ (พิพิธภัณฑ์สัตว์น้ำหว้ากอ) มอบให้เพื่อแสดงว่า','King Mongkut Memorial Park of Science and Technology Waghor (Waghor Aquarium) certifies that'),800,315);
    x.font='42px Sarabun, sans-serif';
    x.fillText(L('ได้ผ่านภารกิจการเรียนรู้ "WAGHOR AQUA QUEST ภารกิจพิชิตโลกใต้น้ำ ครบทั้ง 7 ด่าน"','has successfully completed all 7 stages of "WAGHOR AQUA QUEST: Underwater Adventure"'),800,720);
    x.font='90px serif';x.fillText('🐢🌊🐠',800,1040);
  }

  drawText(C.name, name, school ? C.name.y : C.name.yNoSchool);
  if(school) drawText(C.school, school);
  drawText(C.score, L(`คะแนนรวม ${tot} / ${maxTot} คะแนน (ผ่านครบ 7 ด่าน)`,`Total Score: ${tot} / ${maxTot} pts (All 7 Stages Completed)`), school ? C.score.y : C.score.yNoSchool);
  drawText(C.date, LANG==='en'
    ? 'Awarded on '+new Date().toLocaleDateString('en-US',{dateStyle:'long'})
    : 'ให้ไว้ ณ วันที่ '+new Date().toLocaleDateString('th-TH',{dateStyle:'long'}));

  if(!useTpl||C.stamps.onTemplate){
    STAGES_DATA.filter(s=>typeof s.id==='number').forEach((st,i)=>{
      const cx=C.stamps.x+i*C.stamps.step, cy=C.stamps.y;
      x.fillStyle='#ffffff';x.strokeStyle='#2ec4a6';x.lineWidth=5;
      x.beginPath();x.arc(cx,cy,C.stamps.r,0,Math.PI*2);x.fill();x.stroke();
      x.font='48px serif';x.fillStyle='#16324a';x.fillText(st.icon,cx,cy+15);
    });
  }
  try{
    const prevImg=document.getElementById('certPreviewImg');
    if(prevImg){
      prevImg.src=c.toDataURL('image/png');
      prevImg.style.display='block';
      c.style.display='none';
    }
  }catch(_){}
}

async function saveOrShareCanvasImage(canvasEl, filename, titleText){
  try{
    const blob = await new Promise(res=>canvasEl.toBlob(res,'image/png',1.0));
    if(!blob) throw new Error('NoBlob');
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent||'');
    if(isMobile && navigator.canShare && window.File){
      const file = new File([blob], filename, {type:'image/png'});
      if(navigator.canShare({files:[file]})){
        try{
          await navigator.share({
            files:[file],
            title:titleText||filename
          });
          sfx.ok();
          toast(L('เลือก "บันทึกภาพ (Save Image)" เพื่อเก็บเข้าอัลบั้มรูปในมือถือได้เลย 📸','Tap "Save Image" in the share menu to save directly to your Photos 📸'));
          return;
        }catch(shareErr){
          if(shareErr && shareErr.name==='AbortError') return;
        }
      }
    }
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.download=filename;
    a.href=url;
    document.body.appendChild(a);
    a.click();
    setTimeout(()=>{a.remove();URL.revokeObjectURL(url)},4000);
    sfx.ok();
    toast(L('ดาวน์โหลดภาพเรียบร้อย! (บนมือถือสามารถแตะค้างที่รูปด้านบนแล้วกด "บันทึกรูปภาพ" เข้าอัลบั้มได้ทันที)','Image downloaded! (On mobile, you can also long-press the image above and tap "Save to Photos")'));
  }catch(e){
    try{
      const a=document.createElement('a');
      a.download=filename;
      a.href=canvasEl.toDataURL('image/png');
      a.click();
      toast(L('ดาวน์โหลดภาพเรียบร้อย หรือแตะค้างที่รูปด้านบนเพื่อบันทึกเข้าโทรศัพท์','Image downloaded, or long-press the image above to save to your phone'));
    }catch(_){
      toast(L('กรุณาแตะค้างที่ภาพเกียรติบัตรด้านบน แล้วเลือก "บันทึกรูปภาพ"','Please long-press the certificate image above and select "Save to Photos"'));
    }
  }
}

async function downloadCertificatePNG(){
  sfx.tap();
  drawCertificate();
  const c=document.getElementById('certCanvas');
  if(!c)return;
  await saveOrShareCanvasImage(c, 'waghor-certificate.png', L('เกียรติบัตรนักสำรวจโลกใต้น้ำ พิพิธภัณฑ์สัตว์น้ำหว้ากอ','Waghor Aquarium Explorer Certificate'));
}


/* =========================================================================
   11. ระบบประเมินความพึงพอใจ (Google Form + ส่งดาว 1–5 & ข้อเสนอแนะเข้า Google Sheets โดยตรง)
   ========================================================================= */
const SURVEY_CONFIG={
  googleFormUrl:'https://waghoraquarium.github.io/survey/',
  // วาง URL ของ Google Apps Script Web App ที่นี่เพื่อให้ผู้เล่นทุกคนส่งข้อมูลเข้า Google Sheet เดียวกันทันที
  sheetWebhookUrl:'https://waghor-api-gateway.waghoraquarium.workers.dev/api/aquaquest',
  // (ทางเลือก) วางลิงก์หน้าตาราง Google Sheet เพื่อให้ผู้ดูแลกดเปิดตารางจากหน้าสรุปผลได้ทันที
  sheetViewUrl:'https://docs.google.com/spreadsheets/d/1oc_WGUb8bVB6uBBLKceGwNS31lrfnbzzZtdW0HI23O8/edit?gid=2043458521#gid=2043458521'
};

let curFbStar=0;
let fbSubmitting=false;

function getActiveWebhookUrl(){
  if(AQ_IS_ADMIN) return (SURVEY_CONFIG.sheetWebhookUrl || safeStorageGet('wk_admin_webhook_url') || '').trim();
  return (SURVEY_CONFIG.sheetWebhookUrl || '').trim();
}


function getStarRatingLabel(v){
  if(!v || v<1){
    return L('👆 กรุณาแตะเลือก 1-5 ดาวก่อนไปต่อ','👆 Please tap 1-5 stars to continue');
  }
  const map={
    5: L('5 / 5 ประทับใจมากที่สุด 😍','5 / 5 — Excellent! 😍'),
    4: L('4 / 5 ดีมาก 😊','4 / 5 — Very Good 😊'),
    3: L('3 / 5 ปานกลาง 🙂','3 / 5 — Good 🙂'),
    2: L('2 / 5 พอใช้ 😐','2 / 5 — Fair 😐'),
    1: L('1 / 5 ควรปรับปรุง 🙏','1 / 5 — Needs Improvement 🙏')
  };
  return map[v]||map[5];
}
function updateFbStarLabel(){
  const rt=document.getElementById('fbRateTxt');
  if(rt){
    rt.textContent=getStarRatingLabel(curFbStar);
    rt.style.color=curFbStar>=1?'var(--deep)':'#c83e4d';
  }
  document.querySelectorAll('#fbStarRow .fb-star').forEach(btn=>{
    btn.classList.toggle('on', +btn.dataset.star<=curFbStar);
  });
  const gl=document.getElementById('googleFormLinkBtn');
  if(gl && SURVEY_CONFIG.googleFormUrl) gl.href=SURVEY_CONFIG.googleFormUrl;
}
function selectFbStar(n){
  curFbStar=n;
  if(S && typeof S==='object'){S.fbStar=n;save();}
  sfx.tap();
  updateFbStarLabel();
}

/* ---------- คิวส่งซ้ำ: เก็บชั่วคราวเฉพาะรายการที่ยังส่งไม่สำเร็จ แล้วลบทิ้งทันทีเมื่อ Sheet ตอบรับ ---------- */
const GAME_VERSION=(AQ_CFG.gameVersion||'pass');
/* ---------- ระบบนับยอดผู้เล่น (ผ่าน/ไม่ผ่าน) แยกเวอร์ชัน Pass & NoPass (ตัดฝั่ง Admin ออก) ---------- */
const SESSION_QUEUE_KEY=(AQ_CFG.sessionQueueKey||'wk_sess_queue_v1');
let sessFlushing=false;

function ensurePlaySessionId(){
  if(!S.sessionId){
    S.sessionId=(AQ_CFG.sessionIdPrefix||(GAME_VERSION==='nopass'?'np_':'pw_'))+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
  }
  return S.sessionId;
}
function sessReadQueue(){
  try{
    const raw=safeStorageGet(SESSION_QUEUE_KEY);
    if(!raw) return {};
    const obj=JSON.parse(raw);
    return (obj&&typeof obj==='object'&&!Array.isArray(obj))?obj:{};
  }catch(e){console.error('sessReadQueue error',e);return {};}
}
function sessWriteQueue(obj){
  try{
    const keys=Object.keys(obj||{});
    if(!keys.length) safeStorageRemove(SESSION_QUEUE_KEY);
    else safeStorageSet(SESSION_QUEUE_KEY,JSON.stringify(obj));
  }catch(e){console.error('sessWriteQueue error',e);}
}
async function postSessionPayload(payload){
  if(GAME_VERSION!=='pass'&&GAME_VERSION!=='nopass') return true;
  const webhook=getActiveWebhookUrl();
  if(!webhook) return false;
  const ctl=new AbortController();
  const tm=setTimeout(()=>ctl.abort(),15000);
  try{
    const res=await fetch(webhook,{
      method:'POST',
      credentials:'omit',
      redirect:'follow',
      keepalive:true,
      headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify(payload),
      signal:ctl.signal
    });
    const data=await res.json();
    return !!data&&(data.status==='ok'||data.status==='ignored_version');
  }catch(e){
    console.error('postSessionPayload failed',e);
    return false;
  }finally{
    clearTimeout(tm);
  }
}
async function flushSessionQueue(){
  if(sessFlushing||(typeof navigator!=='undefined'&&navigator.onLine===false)) return;
  const q=sessReadQueue();
  const keys=Object.keys(q);
  if(!keys.length) return;
  sessFlushing=true;
  try{
    for(const sid of keys){
      const payload=q[sid];
      if(!payload) continue;
      if(!(await postSessionPayload(payload))) break;
      const latest=sessReadQueue();
      if(latest[sid]&&latest[sid].seq===payload.seq){
        delete latest[sid];
        sessWriteQueue(latest);
      }
    }
  }finally{
    sessFlushing=false;
  }
}
function trackPlaySession(eventType,lastStageId){
  if(GAME_VERSION!=='pass'&&GAME_VERSION!=='nopass') return;
  const sid=ensurePlaySessionId();
  const passedStages=STAGES_DATA.filter(s=>S.stages[s.id]&&S.stages[s.id].passed).length;
  const totalScore=STAGES_DATA.reduce((a,s)=>a+Number((S.stages[s.id]&&S.stages[s.id].score)||0),0);
  const now=new Date();
  const yyyy=now.getFullYear();
  const mm=String(now.getMonth()+1).padStart(2,'0');
  const dd=String(now.getDate()).padStart(2,'0');
  const hh=String(now.getHours()).padStart(2,'0');
  const mi=String(now.getMinutes()).padStart(2,'0');
  const payload={
    action:'session',
    sessionId:sid,
    version:GAME_VERSION,
    eventType:eventType||'update',
    dateStr:`${yyyy}-${mm}-${dd} ${hh}:${mi}`,
    month:`${yyyy}-${mm}`,
    passedStages,
    lastStage:Number(lastStageId||0),
    totalScore,
    status:passedStages>=STAGES_DATA.length?'ผ่าน':'ยังไม่ผ่าน',
    name:(S.name||'').trim().slice(0,100),
    lang:LANG,
    rated:!!S.rated,
    seq:Date.now()
  };
  const q=sessReadQueue();
  q[sid]=payload;
  sessWriteQueue(q);
  postSessionPayload(payload).then(ok=>{
    if(ok){
      const latest=sessReadQueue();
      if(latest[sid]&&latest[sid].seq===payload.seq){
        delete latest[sid];
        sessWriteQueue(latest);
      }
      flushSessionQueue();
    }
  }).catch(err=>console.error('trackPlaySession error',err));
}
if(AQ_ENABLE_SESSION_TRACK){
  window.addEventListener('online',()=>{flushSessionQueue()});
  setTimeout(flushSessionQueue,3000);
  setInterval(flushSessionQueue,60000);
}
const FB_QUEUE_KEY=(AQ_CFG.fbQueueKey||'wk_fb_queue_v1');

const FB_MAX_COMMENT=500, FB_COOLDOWN_MS=30000, FB_MAX_QUEUE=50;
let lastFbSentAt=0, fbFlushing=false;



function fbReadQueue(){
  try{const q=JSON.parse(localStorage.getItem(FB_QUEUE_KEY)||'[]');return Array.isArray(q)?q:[]}catch(e){return []}
}
function fbWriteQueue(q){
  try{
    if(q.length) localStorage.setItem(FB_QUEUE_KEY,JSON.stringify(q.slice(-FB_MAX_QUEUE)));
    else localStorage.removeItem(FB_QUEUE_KEY);
  }catch(e){}
}
function fbNewId(){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)}

// ส่ง 1 รายการ: คืนค่า true เมื่อ Sheet ตอบรับแล้ว (หรือเป็นรายการซ้ำที่เคยรับไว้แล้ว)
async function fbPostEntry(entry){
  const webhook=getActiveWebhookUrl();
  if(!webhook) return false;
  const ctl=new AbortController();
  const tm=setTimeout(()=>ctl.abort(),15000);
  try{
    const res=await fetch(webhook,{
      method:'POST',
      credentials:'omit',
      redirect:'follow',
      headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify(entry),
      signal:ctl.signal
    });
    const data=await res.json();
    return !!data&&(data.status==='ok'||data.status==='duplicate');
  }catch(e){
    return false;
  }finally{
    clearTimeout(tm);
  }
}

// ส่งรายการค้างในคิวทีละรายการ หยุดทันทีเมื่อส่งไม่สำเร็จ
async function flushFbQueue(){
  if(fbFlushing||!getActiveWebhookUrl()) return 0;
  if(navigator.onLine===false) return 0;
  fbFlushing=true;
  let sent=0;
  try{
    while(true){
      const q=fbReadQueue();
      if(!q.length) break;
      const first=q[0];
      if(!(await fbPostEntry(first))) break;
      fbWriteQueue(fbReadQueue().filter(x=>x.id!==first.id));
      sent++;
    }
  }finally{
    fbFlushing=false;
  }
  return sent;
}
window.addEventListener('online',()=>{flushFbQueue()});
setTimeout(flushFbQueue,2500);
setInterval(flushFbQueue,60000);

async function submitPlayerFeedback(){
  if(fbSubmitting) return;
  if(!curFbStar || curFbStar<1 || curFbStar>5){
    sfx.bad();
    const sr=document.getElementById('fbStarRow');
    if(sr && sr.animate){
      sr.animate([{transform:'translateX(0)'},{transform:'translateX(-8px)'},{transform:'translateX(8px)'},{transform:'translateX(-5px)'},{transform:'translateX(0)'}],{duration:360});
    }
    return toast(L('⭐ กรุณาแตะเลือกคะแนน 1-5 ดาวก่อนรับเกียรติบัตร','⭐ Please select a 1–5 star rating before claiming your certificate'));
  }
  // กันสแปม: ช่องดักบอทถูกกรอก หรือส่งซ้ำเร็วเกินไป -> ไม่ส่งข้อมูล แต่ให้ไปหน้าเกียรติบัตรตามปกติ
  const hpEl=document.getElementById('fbWebsite');
  if((hpEl&&hpEl.value.trim())||(Date.now()-lastFbSentAt)<FB_COOLDOWN_MS){
    S.rated=true;save();sfx.win();go('viewCert');return;
  }
  const cmEl=document.getElementById('fbComment');
  const comment=(cmEl?cmEl.value:'').trim().slice(0,FB_MAX_COMMENT);
  const name=((document.getElementById('certName')&&document.getElementById('certName').value.trim())||S.name||L('นักสำรวจรุ่นเยาว์','Young Marine Explorer')).slice(0,100);
  const school=((document.getElementById('certSchool')&&document.getElementById('certSchool').value.trim())||'').slice(0,150);
  const tot=STAGES_DATA.reduce((a,s)=>a+S.stages[s.id].score,0);
  const now=new Date();
  const yyyy=now.getFullYear();
  const mm=String(now.getMonth()+1).padStart(2,'0');
  const dd=String(now.getDate()).padStart(2,'0');
  const hh=String(now.getHours()).padStart(2,'0');
  const mi=String(now.getMinutes()).padStart(2,'0');
  const entry={
    id: fbNewId(),
    ts: now.toISOString(),
    month: `${yyyy}-${mm}`,
    dateStr: `${yyyy}-${mm}-${dd} ${hh}:${mi}`,
    name,
    school,
    score: tot,
    rating: curFbStar,
    comment,
    lang: LANG,
    version: GAME_VERSION
  };

  // ล้างข้อมูลเก่าที่อาจเคยค้างใน localStorage ทิ้งทันที
  try{localStorage.removeItem('waghor_7stage_feedback_v1')}catch(e){}

  S.rated=true;
  save();
  if(AQ_ENABLE_SESSION_TRACK) trackPlaySession('rated',STAGES_DATA.length);

  const btn=document.getElementById('fbSubmitBtn');
  fbSubmitting=true;
  if(btn){
    btn.disabled=true;
    btn.textContent=L('⏳ กำลังบันทึกคะแนนและเปิดหน้าเกียรติบัตร...','⏳ Saving rating & opening certificate...');
  }

  // บันทึกลงประวัติในเครื่องและคิวส่งข้อมูล เพื่อให้หน้ากราฟแสดงผลได้ทันทีแม้สคริปต์ฝั่ง Sheet ยังไม่ได้อัปเดตเวอร์ชัน
  if(typeof fbSaveHistoryItem==='function') fbSaveHistoryItem(entry);
  const q=fbReadQueue();q.push(entry);fbWriteQueue(q);
  fbPostEntry(entry).then(ok=>{
    if(ok){
      fbWriteQueue(fbReadQueue().filter(x=>x.id!==entry.id));
      flushFbQueue();
    }
  }).catch(()=>{});

  fbSubmitting=false;
  lastFbSentAt=Date.now();
  if(btn){
    btn.disabled=false;
    btn.textContent=L('🏅 ส่งคะแนนและไปรับเกียรติบัตร ➡️','🏅 Submit Rating & Claim Certificate ➡️');
  }
  sfx.win();
  if(cmEl) cmEl.value='';
  toast(L('ขอบคุณสำหรับคะแนนความพึงพอใจ เชิญรับเกียรติบัตรได้เลย 🏅','Thank you for rating! Here is your certificate 🏅'));
  go('viewCert');
}



/* ตราประทับกระแทกลงพาสปอร์ตเมื่อผ่านด่าน */
(function(){
  const orig=finishStage;
  finishStage=function(id,score,max,...rest){
    orig(id,score,max,...rest);
    const c=document.querySelector('.card.result');
    if(!c||c.querySelector('.stamp')||!passOK(id,score,max))return;
    const s=document.createElement('div');s.className='stamp';
    s.innerHTML=L('✓ ผ่านด่านที่ '+id+'<small>พิพิธภัณฑ์สัตว์น้ำหว้ากอ</small>','✓ STAGE '+id+' PASSED<small>Waghor Aquarium</small>');
    c.appendChild(s);
    setTimeout(()=>{
      sfx.stamp();fx.vib(60);c.classList.add('thump');setTimeout(()=>c.classList.remove('thump'),320);
      const r=s.getBoundingClientRect();
      fx.burst(r.left+r.width/2,r.top+r.height/2,28,['🫧','🎉','⭐','💙','🎊'],170,1.6,300);
    },540);
  };
})();

/* ================= เริ่มต้นระบบ & กู้คืนความคืบหน้าหลังรีเฟรช ================= */
if(AQ_ENABLE_VISITOR_HANDOFF){
(function applyVisitorHandoff(){
  try{
    const usp=new URLSearchParams(window.location.search||'');
    const mode=(usp.get('mode')||'').trim().toLowerCase();
    const rawNick=(usp.get('nick')||'').trim().slice(0,50);
    if(mode==='visitor'){
      document.documentElement.dataset.waghorMode='visitor';
      if(rawNick){
        S.name=rawNick;
        save();
      }
    }
  }catch(_){}
})();
}
loadArtFiles(ART_FILES);
if(S.name){
  const nmEl=document.getElementById('nmName');if(nmEl)nmEl.value=S.name;
  const cnEl=document.getElementById('certName');if(cnEl)cnEl.value=S.name;
}
if(S.school){
  const csEl=document.getElementById('certSchool');if(csEl)csEl.value=S.school;
}
if(S.fbStar){
  curFbStar=S.fbStar;
}
applyStaticLang();renderMap();renderStart();
if(sessionExpiredOnLoad){
  setTimeout(()=>toast(L('⏰ ข้อมูลเดิมหมดอายุหลังครบ 2 ชั่วโมง เริ่มต้นรอบใหม่เรียบร้อยแล้ว','⏰ Previous session expired after 2 hours. Starting fresh!')),400);
}else if(S.activeView && S.activeView!=='viewStart'){
  const hasProgress=Boolean(S.name || countCorePassed()>0 || Object.values(S.stages||{}).some((x,i)=>i>0&&x&&x.unlocked));
  if(hasProgress){
    if(S.activeView==='viewGame' && S.activeStageId){
      const stObj=S.stages[S.activeStageId];
      if(stObj && stObj.unlocked){
        startStage(S.activeStageId);
      }else{
        go('viewMap');
      }
    }else if(['viewMap','viewRate','viewCert'].includes(S.activeView)){
      go(S.activeView);
    }
  }
}
document.addEventListener('visibilitychange',()=>{document.body.classList.toggle('anim-paused',document.hidden);if(!document.hidden)checkSessionExpiry()});
setInterval(checkSessionExpiry,60000);
if(CERT_CONFIG.templateUrl) setCertTemplate(CERT_CONFIG.templateUrl,ok=>{
  if(!ok) console.warn('โหลดรูปเทมเพลตเกียรติบัตรไม่ได้ ใช้พื้นหลังสำรองแทน');
  else if(document.getElementById('viewCert').classList.contains('active')) drawCertificate();
});
if(document.fonts){
  try{
    Promise.all([
      document.fonts.load("700 70px 'Chakra Petch'"),
      document.fonts.load("700 42px 'Chakra Petch'"),
      document.fonts.load("700 70px 'Prompt'"),
      document.fonts.load("700 42px 'Sarabun'"),
      document.fonts.ready
    ]).then(()=>{
      if(document.getElementById('viewCert') && document.getElementById('viewCert').classList.contains('active')) drawCertificate();
    }).catch(()=>{});
  }catch(_){}
}
/* ปิดการซูมด้วยนิ้ว (pinch / double-tap) */
['gesturestart','gesturechange','gestureend'].forEach(ev=>document.addEventListener(ev,e=>e.preventDefault(),{passive:false}));
document.addEventListener('touchmove',e=>{if(e.touches&&e.touches.length>1)e.preventDefault()},{passive:false});
(function(){let lt=0;document.addEventListener('touchend',e=>{const n=Date.now();if(n-lt<300&&!(e.target.closest&&e.target.closest('input,textarea')))e.preventDefault();lt=n},{passive:false})})();
window.addEventListener('beforeunload',e=>{
  if(document.getElementById('viewGame').classList.contains('active') && !G.ended){
    e.preventDefault();
    e.returnValue='';
    return '';
  }
});
(function(){
  const ulCodeEl=document.getElementById('ulCode');
  if(ulCodeEl) ulCodeEl.addEventListener('keydown',e=>{if(e.key==='Enter')tryUnlock()});
  if(window.WaghorMicroUX&&typeof window.WaghorMicroUX.bindInlineValidation==='function'){
    const nmEl=document.getElementById('nmName');
    if(nmEl) window._nmNameVal=window.WaghorMicroUX.bindInlineValidation(nmEl,v=>String(v||'').trim().length>0||L('กรุณาใส่ชื่อผู้เล่นก่อนเริ่มผจญภัย','Please enter your name first'));
    if(ulCodeEl) window._ulCodeVal=window.WaghorMicroUX.bindInlineValidation(ulCodeEl,v=>/^\d{4}$/.test(String(v||'').trim())||L('กรุณากรอกรหัสตัวเลข 4 หลัก','Please enter a 4-digit numeric code'));
  }
})();

(function(){
  /* ตรวจว่าเปิดนอกเบราว์เซอร์หลักหรือไม่ — เตือนเฉพาะเมื่อเจอหลักฐานจริง
     1) แอปแชท/WebView ที่ระบุได้ชัด  2) เก็บข้อมูลไม่ได้  3) กล้องใช้ไม่ได้ตอนกดสแกน
     หมายเหตุ: ตัวสแกนรหัส iPhone ปลอม UA เป็น Safari จึงไม่เดาจาก UA ถ้าใช้งานได้ปกติจะไม่เตือน */
  const ua=navigator.userAgent||'';
  const isIOS=/iPhone|iPad|iPod/i.test(ua) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const isIosWebView=isIOS && /AppleWebKit/i.test(ua) && (!/Safari\//i.test(ua) || !/Version\/[\d.]+/i.test(ua)) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  const isAndroidWebView=/Android/i.test(ua) && (/;\s*wv\)/i.test(ua) || /\bwv\b/i.test(ua));
  const isKnownInApp=/Line\/|FBAN|FBAV|FB_IAB|Instagram|BytedanceWebview|Musical_ly|TikTok|MicroMessenger|Twitter|Snapchat|KAKAOTALK|Zalo|GSA\/|GoogleApp|Telegram|Discord|WhatsApp|Threads|Pinterest|LinkedInApp|QQ\/|Weibo/i.test(ua);
  let isEmbedded=false;
  try{ isEmbedded=(window.self!==window.top); }catch(_){ isEmbedded=true; }
  const isInApp=isKnownInApp||isIosWebView||isAndroidWebView||isEmbedded;

  let mode='inapp'; /* inapp | storage | camera | manual */
  const seen={};
  function seenGet(m){ if(seen[m]) return true; try{ return sessionStorage.getItem('wk_iab_seen_'+m)==='1'; }catch(_){ return false; } }
  function seenSet(m){ seen[m]=true; try{ sessionStorage.setItem('wk_iab_seen_'+m,'1'); }catch(_){} }

  function storageOk(){
    try{
      const k='wk_probe_'+Date.now();
      localStorage.setItem(k,'1');
      const ok=localStorage.getItem(k)==='1';
      localStorage.removeItem(k);
      return ok;
    }catch(_){ return false; }
  }

  window.renderInAppModal=function(){
    const hl=L('ℹ️ เปิดเกมแล้วมีปัญหา? ดูวิธีเปิดใน Safari/Chrome','ℹ️ Game not working right? How to open in Safari/Chrome');
    ['iabHelpLinkStart','iabHelpLinkPause'].forEach(id=>{const e=document.getElementById(id); if(e) e.textContent=hl;});
    const t=document.getElementById('iabTitle');
    const d=document.getElementById('iabDesc');
    const s=document.getElementById('iabSteps');
    const ob=document.getElementById('iabOpenBtn');
    const xb=document.getElementById('iabCloseBtn');
    if(!t||!d||!s||!ob||!xb) return;
    const TITLES={
      inapp:['🌐 แนะนำให้เปิดผ่านเบราว์เซอร์หลัก','🌐 Open in Main Browser'],
      manual:['🌐 วิธีเปิดเกมในเบราว์เซอร์หลัก','🌐 How to Open in Your Browser'],
      camera:['📷 กล้องใช้ไม่ได้ในหน้านี้','📷 Camera Unavailable Here'],
      storage:['💾 บันทึกความคืบหน้าไม่ได้','💾 Cannot Save Progress']
    };
    const DESCS={
      inapp:[
        'คุณกำลังเปิดเกมผ่านแอปแชทหรือตัวสแกน QR ซึ่งอาจทำให้หน้าจอแสดงผลไม่สมบูรณ์ กล้องสแกนไม่ทำงาน ข้อมูลด่านหาย หรือบันทึกรูปเกียรติบัตรไม่ได้ แนะนำให้เปิดใน Safari หรือ Chrome:',
        'You are opening this game inside a chat app or QR scanner. To ensure full UI display, camera scanning, saved progress, and certificate download, please open it in Safari or Chrome:'],
      manual:[
        'หากหน้าเกมแสดงผลไม่ปกติ กล้องสแกนไม่ทำงาน หรือเห็นปุ่ม "เสร็จสิ้น" ด้านบน (แปลว่าเปิดผ่านตัวสแกนรหัสหรือแอปแชท) แนะนำให้เปิดเกมใน Safari หรือ Chrome:',
        'If the game looks odd, the camera does not work, or you see a "Done" button at the top (meaning it opened inside a code scanner or chat app), please open it in Safari or Chrome:'],
      camera:[
        'กล้องสแกนใช้ไม่ได้ในหน้านี้ (อาจเปิดผ่านตัวสแกนรหัสหรือแอปแชท) หากเพิ่งกดไม่อนุญาตกล้อง ให้อนุญาตกล้องให้เบราว์เซอร์ก่อน หรือเปิดเกมใน Safari / Chrome แล้วสแกนอีกครั้ง ระหว่างนี้ยังใช้ "ถ่ายรูปสแกน" หรือกรอกรหัส 4 หลักได้:',
        'The live camera is not available here (you may be inside a code scanner or chat app). If you just denied camera access, allow it for your browser, or open the game in Safari / Chrome and scan again. You can still use "Snap QR Photo" or the 4-digit PIN:'],
      storage:[
        'หน้านี้บันทึกความคืบหน้าไม่ได้ (อาจเปิดผ่านตัวสแกนรหัส แอปแชท หรือโหมดส่วนตัว) ความคืบหน้าอาจหายเมื่อปิดหน้านี้ แนะนำให้เปิดใน Safari หรือ Chrome:',
        'This page cannot save your progress (you may be in a code scanner, chat app, or private mode). Progress may be lost when you close it. Please open it in Safari or Chrome:']
    };
    const ti=TITLES[mode]||TITLES.inapp, de=DESCS[mode]||DESCS.inapp;
    t.textContent=L(ti[0],ti[1]);
    d.textContent=L(de[0],de[1]);
    s.innerHTML=isIOS
      ? L(
          '<strong>สำหรับ iPhone / iPad:</strong><br>1. แตะไอคอน <strong>เข็มทิศ Safari (🧭)</strong> ที่มุมล่างขวา เพื่อสลับเข้าแอป Safari ทันที<br>2. หรือแตะ <strong>จุดสามจุด (•••)</strong> / ปุ่ม <strong>แชร์ (↑)</strong> แล้วเลือก <strong>"เปิดใน Safari"</strong><br>3. หรือกด <strong>คัดลอกลิงก์</strong> ด้านล่างแล้วนำไปวางในแอป Safari',
          '<strong>For iPhone / iPad:</strong><br>1. Tap the <strong>Safari compass icon (🧭)</strong> at the bottom-right to open directly in Safari<br>2. Or tap <strong>•••</strong> / <strong>Share (↑)</strong> and choose <strong>"Open in Safari"</strong><br>3. Or tap <strong>Copy Link</strong> below and paste it into Safari'
        )
      : L(
          '<strong>สำหรับ Android:</strong><br>1. แตะไอคอน <strong>จุดสามจุด (⋮)</strong> ที่มุมขวาบน<br>2. เลือก <strong>"เปิดใน Chrome"</strong> หรือ <strong>"เปิดด้วยเบราว์เซอร์เริ่มต้น"</strong><br>3. หรือกด <strong>คัดลอกลิงก์</strong> ด้านล่างแล้วนำไปวางในแอป Chrome',
          '<strong>For Android:</strong><br>1. Tap the <strong>⋮</strong> menu at the top-right<br>2. Choose <strong>"Open in Chrome"</strong> or <strong>"Open in browser"</strong><br>3. Or tap <strong>Copy Link</strong> below and paste it into Chrome'
        );
    ob.textContent=L('🌐 เปิดในเบราว์เซอร์','🌐 Open in Browser');
    xb.textContent=(mode==='manual'||mode==='camera') ? L('ปิด','Close') : L('เล่นต่อในหน้านี้','Continue Here');
  };

  function showModal(m){
    mode=m;
    window.renderInAppModal();
    const fb=document.getElementById('iabFallbackMsg');
    if(fb){ fb.style.display='none'; fb.textContent=''; }
    const el=document.getElementById('inAppBrowserModal');
    if(el) el.classList.add('show');
  }
  window.closeInAppModal=function(){
    seenSet(mode);
    const m=document.getElementById('inAppBrowserModal');
    if(m) m.classList.remove('show');
  };
  window.openInAppHelp=function(){
    try{ sfx.tap(); }catch(_){}
    showModal('manual');
  };
  /* เรียกจากตัวสแกน QR เมื่อกล้องเปิดไม่ได้ — เด้งครั้งเดียวต่อเซสชัน */
  window.iabCameraProblem=function(name){
    if(/^(NotFoundError|DevicesNotFoundError|NotReadableError|TrackStartError|AbortError|OverconstrainedError)$/.test(name||'')) return;
    if(seenGet('camera')) return;
    showModal('camera');
  };
  function copySilent(val, cb){
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(val).then(()=>{if(cb)cb();}).catch(()=>{fallbackCopy(val);if(cb)cb();});
    }else{fallbackCopy(val);if(cb)cb();}
  }
  window.copyGameUrl=function(){
    copySilent(window.location.href, ()=>toast(L('คัดลอกลิงก์แล้ว! นำไปวางใน Safari หรือ Chrome ได้เลย','Link copied! Paste it into Safari or Chrome.')));
  };
  window.openInExternalBrowser=function(){
    try{ sfx.tap(); }catch(_){}
    const url=window.location.href;
    const fb=document.getElementById('iabFallbackMsg');
    const showFallback=()=>{
      copySilent(url, ()=>{
        const msg=isIOS
          ? L('📋 คัดลอกลิงก์ให้อัตโนมัติแล้ว! แตะไอคอน 🧭 มุมล่างขวา หรือเปิดแอป Safari แล้ววางลิงก์ได้เลย','📋 Link copied! Tap 🧭 at the bottom-right or open Safari and paste the link.')
          : L('📋 คัดลอกลิงก์ให้อัตโนมัติแล้ว! แตะเมนู ⋮ มุมขวาบนเลือก "เปิดใน Chrome" หรือนำไปวางใน Chrome ได้เลย','📋 Link copied! Tap ⋮ > "Open in Chrome" or paste the link in Chrome.');
        if(fb){ fb.textContent=msg; fb.style.display='block'; }
        toast(msg);
      });
    };
    const isAndroid=/Android/i.test(ua);
    if(isIOS){
      let left=false;
      const onHide=()=>{ if(document.hidden) left=true; };
      document.addEventListener('visibilitychange', onHide, {once:true});
      try{
        window.location.href=url.replace(/^https?:\/\//i, 'x-safari-https://');
      }catch(_){ showFallback(); return; }
      setTimeout(()=>{
        document.removeEventListener('visibilitychange', onHide);
        if(!left && !document.hidden) showFallback();
      }, 1000);
    }else if(isAndroid){
      let left=false;
      const onHide=()=>{ if(document.hidden) left=true; };
      document.addEventListener('visibilitychange', onHide, {once:true});
      try{
        const noScheme=url.replace(/^https?:\/\//i, '');
        const scheme=/^http:\/\//i.test(url) ? 'http' : 'https';
        window.location.href=`intent://${noScheme}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
      }catch(_){ showFallback(); return; }
      setTimeout(()=>{
        document.removeEventListener('visibilitychange', onHide);
        if(!left && !document.hidden) showFallback();
      }, 1200);
    }else{
      showFallback();
    }
  };
  function fallbackCopy(val){
    const ta=document.createElement('textarea');
    ta.value=val;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');}catch(e){}
    document.body.removeChild(ta);
  }

  renderInAppModal();
  let first=null;
  if(isInApp){ if(!seenGet('inapp')) first='inapp'; }
  else if(!storageOk() && !seenGet('storage')){ first='storage'; }
  if(first) setTimeout(()=>showModal(first),350);
})();

try{
  const qp=new URLSearchParams(location.search);
  const qPin=(qp.get('pin')||qp.get('unlock')||'').trim();
  if(/^\d{4}$/.test(qPin)){
    const targetSt=STAGES_DATA.find(x=>x.code===qPin);
    if(targetSt && isPrevStagePassed(targetSt.id)){
      S.stages[targetSt.id].unlocked=true;
      save();
      history.replaceState(null,'',location.pathname);
      setTimeout(()=>{go('viewMap');startStage(targetSt.id);},250);
    }
  }
}catch(_){}

/* --- ScrollCraft Aqua --- */
(function(){
  'use strict';

  var reduceMQ = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var fineMQ = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)');
  var isReduced = function(){ return !!(reduceMQ && reduceMQ.matches); };
  var isFine = function(){ return !!(fineMQ && fineMQ.matches); };
  var clamp = function(x, a, b){ return x < a ? a : x > b ? b : x; };
  var clamp01 = function(x){ return clamp(x, 0, 1); };

  var tilts = [];
  var pointerRunning = false;

  function refreshTiltTargets(){
    tilts = [];
    if(isReduced() || !isFine()) return;
    Array.prototype.forEach.call(document.querySelectorAll('#viewMap #stageList .stage'), function(el){
      tilts.push({ el: el, max: 5, x: 0, y: 0, tx: 0, ty: 0 });
    });
    if(!pointerRunning && tilts.length){
      pointerRunning = true;
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      requestAnimationFrame(pointerTick);
    }
  }

  function onPointerMove(e){
    if(e.pointerType !== 'mouse' || isReduced()) return;
    for(var i = 0; i < tilts.length; i++){
      var T = tilts[i];
      if(!T.el.offsetParent){ T.tx = 0; T.ty = 0; continue; }
      var r = T.el.getBoundingClientRect();
      if(r.bottom < -100 || r.top > window.innerHeight + 100){ T.tx = 0; T.ty = 0; continue; }
      var nx = (e.clientX - (r.left + r.width / 2)) / Math.max(r.width / 2, 1);
      var ny = (e.clientY - (r.top + r.height / 2)) / Math.max(r.height / 2, 1);
      var inside = Math.abs(nx) < 1.05 && Math.abs(ny) < 1.05;
      T.tx = inside ? clamp(ny, -1, 1) * -T.max : 0;
      T.ty = inside ? clamp(nx, -1, 1) * T.max : 0;
    }
  }

  function pointerTick(){
    var vm = document.getElementById('viewMap');
    if(!vm || !vm.classList.contains('active')){ setTimeout(function(){ requestAnimationFrame(pointerTick); }, 400); return; }
    for(var i = 0; i < tilts.length; i++){
      var T = tilts[i];
      T.x += (T.tx - T.x) * 0.11;
      T.y += (T.ty - T.y) * 0.11;
      if(Math.abs(T.x) > 0.02 || Math.abs(T.y) > 0.02){
        T.el.style.transform = 'perspective(900px) rotateX(' + T.x.toFixed(2) + 'deg) rotateY(' + T.y.toFixed(2) + 'deg)';
      } else if(T.tx === 0 && T.ty === 0 && T.el.classList.contains('sc-in') && T.el.style.transform){
        T.el.style.transform = '';
      }
    }
    requestAnimationFrame(pointerTick);
  }

  var mapIO = null;
  function enhanceMapCards(){
    var list = document.getElementById('stageList');
    if(!list) return;
    var cards = list.querySelectorAll('.stage');
    if(mapIO){ mapIO.disconnect(); mapIO = null; }
    if(isReduced() || !('IntersectionObserver' in window)){
      Array.prototype.forEach.call(cards, function(c){ c.classList.add('sc-in'); });
      refreshTiltTargets();
      return;
    }
    Array.prototype.forEach.call(cards, function(c, idx){
      c.classList.add('sc-map-item');
      c.style.transitionDelay = (idx * 48) + 'ms';
    });
    mapIO = new IntersectionObserver(function(entries){
      entries.forEach(function(e){
        if(!e.isIntersecting) return;
        e.target.classList.add('sc-in');
        mapIO.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.02 });
    Array.prototype.forEach.call(cards, function(c){ mapIO.observe(c); });
    refreshTiltTargets();
  }

  function animateCounter(el, target, prefix, suffix, decimals, duration, delay){
    if(!el) return;
    prefix = prefix || '';
    suffix = suffix || '';
    decimals = decimals || 0;
    duration = duration || 1750;
    delay = delay || 260;

    if(el.__scTimer){ clearTimeout(el.__scTimer); el.__scTimer = null; }
    if(el.__scRaf){ cancelAnimationFrame(el.__scRaf); el.__scRaf = null; }

    var fmt = function(v){
      return prefix + (decimals ? v.toFixed(decimals) : String(Math.round(v))) + suffix;
    };

    if(isReduced() || isNaN(target) || target <= 0){
      el.textContent = fmt(isNaN(target) ? 0 : target);
      return;
    }

    el.textContent = fmt(0);
    el.__scTimer = setTimeout(function(){
      var t0 = null;
      function step(now){
        if(t0 === null) t0 = now;
        var p = clamp01((now - t0) / duration);
        var ease = 1 - Math.pow(1 - p, 2.1);
        el.textContent = fmt(target * ease);
        if(p < 1){
          el.__scRaf = requestAnimationFrame(step);
        } else {
          el.textContent = fmt(target);
          el.__scRaf = null;
        }
      }
      el.__scRaf = requestAnimationFrame(step);
    }, delay);
  }

  function animatePlaySummary(){
    if(isReduced()) return;
    var bodyEl = document.getElementById('fbrPlayBody');
    if(!bodyEl) return;

    var kpis = bodyEl.querySelectorAll('.ps-kpi b');
    Array.prototype.forEach.call(kpis, function(el, idx){
      var val = parseInt(el.textContent.replace(/[^0-9]/g, ''), 10);
      if(!isNaN(val) && val > 0){
        animateCounter(el, val, '', '', 0, 1750, 260 + idx * 110);
      }
    });

    var pctEl = bodyEl.querySelector('.ps-donut-pct');
    if(pctEl){
      var pct = parseFloat(pctEl.textContent.replace(/[^0-9.]/g, ''));
      if(!isNaN(pct) && pct > 0){
        animateCounter(pctEl, pct, '', '%', 0, 1800, 320);
      }
    }
    var ring = bodyEl.querySelector('.ps-donut-wrap circle[stroke-dasharray]');
    if(ring){
      var finalDash = ring.getAttribute('stroke-dasharray');
      var parts = (finalDash || '').trim().split(/\s+/);
      var circ = parts[1] || '132';
      ring.setAttribute('stroke-dasharray', '0 ' + circ);
      setTimeout(function(){
        ring.classList.add('sc-donut-go');
        requestAnimationFrame(function(){
          ring.setAttribute('stroke-dasharray', finalDash);
        });
      }, 280);
    }

    var cols = bodyEl.querySelectorAll('.ps-col-bar');
    Array.prototype.forEach.call(cols, function(bar, idx){
      bar.classList.remove('sc-col-go');
      bar.classList.add('sc-col-prep');
      bar.style.transitionDelay = (280 + idx * 95) + 'ms';
    });
    if(cols.length){
      requestAnimationFrame(function(){
        requestAnimationFrame(function(){
          Array.prototype.forEach.call(cols, function(bar){
            bar.classList.remove('sc-col-prep');
            bar.classList.add('sc-col-go');
          });
        });
      });
    }
  }

  function animateFeedbackSummary(){
    if(isReduced()) return;
    var cEl = document.getElementById('fbrCountVal');
    var aEl = document.getElementById('fbrAvgVal');
    if(cEl){
      var cnt = parseInt(cEl.textContent.replace(/[^0-9]/g, ''), 10);
      if(!isNaN(cnt) && cnt > 0) animateCounter(cEl, cnt, '', '', 0, 1750, 280);
    }
    if(aEl){
      var avg = parseFloat(aEl.textContent.replace(/[^0-9.]/g, ''));
      if(!isNaN(avg) && avg > 0) animateCounter(aEl, avg, '⭐ ', '', 2, 1900, 340);
    }

    var bars = document.querySelectorAll('#fbrDistBox .fb-dist-bar i');
    Array.prototype.forEach.call(bars, function(bar, idx){
      bar.classList.remove('sc-bar-go');
      bar.classList.add('sc-bar-prep');
      bar.style.transitionDelay = (260 + idx * 90) + 'ms';
    });
    if(bars.length){
      requestAnimationFrame(function(){
        requestAnimationFrame(function(){
          Array.prototype.forEach.call(bars, function(bar){
            bar.classList.remove('sc-bar-prep');
            bar.classList.add('sc-bar-go');
          });
        });
      });
    }
  }

  if(typeof window.renderMap === 'function'){
    var _origRenderMap = window.renderMap;
    window.renderMap = function(){
      var res = _origRenderMap.apply(this, arguments);
      enhanceMapCards();
      return res;
    };
  }
  if(typeof window.renderPlaySummaryCharts === 'function'){
    var _origRenderPlay = window.renderPlaySummaryCharts;
    window.renderPlaySummaryCharts = function(){
      var res = _origRenderPlay.apply(this, arguments);
      animatePlaySummary();
      return res;
    };
  }
  if(typeof window.renderFeedbackReport === 'function'){
    var _origRenderFb = window.renderFeedbackReport;
    window.renderFeedbackReport = function(){
      var res = _origRenderFb.apply(this, arguments);
      animateFeedbackSummary();
      return res;
    };
  }
})();

/* --- Service Worker Registration --- */
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn((window.AQUAQUEST_CONFIG && window.AQUAQUEST_CONFIG.swLogTag || '[AquaQuest SW]') + ' register failed:', err);
    });
  });
}

/* --- Global ESC Modal Handler --- */
document.addEventListener('keydown', function(e){
  if(e.key !== 'Escape') return;
  if(document.getElementById('pauseModal')?.classList.contains('show')){ resumeGame(); return; }
  if(document.getElementById('unlockModal')?.classList.contains('show') && typeof closeModal==='function'){ closeModal(); return; }
  if(document.getElementById('resetModal')?.classList.contains('show')){ closeResetModal(); return; }
  if(document.getElementById('staffModal')?.classList.contains('show') && typeof closeStaffPin==='function'){ closeStaffPin(); return; }
  if(document.getElementById('qrAdminModal')?.classList.contains('show') && typeof closeAdminQrGallery==='function'){ closeAdminQrGallery(); return; }
  if(document.getElementById('feedbackReportModal')?.classList.contains('show') && typeof closeFeedbackReport==='function'){ closeFeedbackReport(); return; }
  if(document.getElementById('inAppBrowserModal')?.classList.contains('show')){ closeInAppModal(); return; }
});

/* --- GSAP Stagger --- */
(function () {
  'use strict';
  if (window.__waghorGsapStaggerInit_AquaQuest) return;
  window.__waghorGsapStaggerInit_AquaQuest = true;

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  var ran = false;
  var activeTl = null;
  var obs = null;
  var pollTimer = null;
  var fallbackTimer = null;

  function isVisible(el) {
    if (!el || el.hidden) return false;
    var cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
  }

  function pick(selector, limit) {
    var nodes = Array.prototype.slice.call(document.querySelectorAll(selector)).filter(isVisible);
    return typeof limit === 'number' ? nodes.slice(0, limit) : nodes;
  }

  function cleanup() {
    if (obs) { try { obs.disconnect(); } catch (_) {} obs = null; }
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
  }

  function runStagger() {
    if (ran) return;
    if (typeof window.gsap === 'undefined') return;
    ran = true;
    cleanup();
    try {
      var tl = window.gsap.timeline({ defaults: { ease: 'power2.out', clearProps: 'transform,opacity' } });
      activeTl = tl;
      var startView = document.getElementById('viewStart');
      if (!startView || !startView.classList.contains('active')) return;
      var logo = pick('#viewStart #startLogo');
      var titles = pick('#viewStart #stMainTitle, #viewStart #stSubTitle');
      var dots = pick('#viewStart #startDots > *');
      var actions = pick('#viewStart #startWarnBanner, #viewStart #startBtn, #viewStart #sndNote, #viewStart #startInfo, #viewStart #devCredit');

      tl.addLabel('brand');
      if (logo.length) tl.from(logo, { y: -16, scale: 0.88, opacity: 0, duration: 0.46, ease: 'back.out(1.4)' }, 'brand');
      if (titles.length) tl.from(titles, { y: 16, opacity: 0, duration: 0.38, stagger: 0.08 }, 'brand+=0.16');
      if (dots.length) tl.from(dots, { scale: 0.5, opacity: 0, duration: 0.28, stagger: 0.045 }, 'brand+=0.28');
      if (actions.length) tl.from(actions, { y: 14, opacity: 0, duration: 0.34, stagger: 0.065 }, 'brand+=0.34');
    } catch (err) {
      if (window.console && console.error) console.error('[GSAP Stagger AquaQuest]', err);
    }
  }

  function isSplashGone() {
    return true;
  }

  function isAppReady() {
    return (true);
  }

  function checkAndRun() {
    if (ran) return;
    if (typeof window.gsap !== 'undefined' && isSplashGone() && isAppReady()) {
      requestAnimationFrame(runStagger);
    }
  }

  function boot() {
    checkAndRun();
    if (ran) return;
    if (window.MutationObserver && document.body) {
      obs = new MutationObserver(checkAndRun);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    pollTimer = setInterval(checkAndRun, 120);
    fallbackTimer = setTimeout(function () {
      if (!ran && typeof window.gsap !== 'undefined') runStagger();
      else cleanup();
    }, 5000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window.addEventListener('pagehide', function () {
    cleanup();
    if (activeTl) { try { activeTl.kill(); } catch (_) {} activeTl = null; }
  });
})();

/* --- Impeccable Overdrive --- */
(function(){
  'use strict';
  const reducedMotion = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Overdrive #1: Web Animations API helper replacing forced-reflow animation retriggers */
  const _anims = new WeakMap();
  const PRESETS = {
    bounce: {
      kf: [{transform:'scale(1)'},{transform:'scale(1.07)',offset:.4},{transform:'scale(.97)',offset:.74},{transform:'scale(1)'}],
      opt: {duration:420,easing:'cubic-bezier(0.22,1,0.36,1)'}
    },
    shake: {
      kf: [{transform:'translateX(0)'},{transform:'translateX(-6px)',offset:.2},{transform:'translateX(6px)',offset:.42},{transform:'translateX(-4px)',offset:.66},{transform:'translateX(3px)',offset:.85},{transform:'translateX(0)'}],
      opt: {duration:340,easing:'ease-in-out'}
    },
    pulse: {
      kf: [{transform:'scale(1)',boxShadow:'0 0 0 0 rgba(35,115,73,0)'},{transform:'scale(1.05)',boxShadow:'0 0 0 10px rgba(240,191,74,.42)',offset:.45},{transform:'scale(1)',boxShadow:'0 0 0 16px rgba(35,115,73,0)'}],
      opt: {duration:360,easing:'ease-out'}
    },
    evo: {
      kf: [{transform:'scale(.88)',filter:'brightness(1)'},{transform:'scale(1.16)',filter:'brightness(1.32)',offset:.45},{transform:'scale(.96)',filter:'brightness(1.06)',offset:.76},{transform:'scale(1)',filter:'brightness(1)'}],
      opt: {duration:480,easing:'cubic-bezier(0.2,0.9,0.25,1)'}
    },
    hit: {
      kf: [{transform:'translateX(0)'},{transform:'translateX(-7px)',offset:.25},{transform:'translateX(6px)',offset:.58},{transform:'translateX(0)'}],
      opt: {duration:280,easing:'ease-out'}
    },
    certReady: {
      kf: [{transform:'scale(.98)',boxShadow:'0 0 0 0 rgba(240,191,74,0)'},{transform:'scale(1.015)',boxShadow:'0 0 26px 6px rgba(240,191,74,.45)',offset:.5},{transform:'scale(1)',boxShadow:'0 6px 20px rgba(29,58,82,.14)'}],
      opt: {duration:600,easing:'ease-out'}
    }
  };
  window.wgAnimate = function(el, name, extraOpt){
    if(!el || typeof el.animate !== 'function' || reducedMotion()) return null;
    const p = PRESETS[name];
    if(!p) return null;
    const prev = _anims.get(el);
    if(prev && typeof prev.cancel === 'function') prev.cancel();
    const anim = el.animate(p.kf, extraOpt ? Object.assign({}, p.opt, extraOpt) : p.opt);
    _anims.set(el, anim);
    const done = () => { if(_anims.get(el) === anim) _anims.delete(el); };
    anim.onfinish = done;
    anim.oncancel = done;
    return anim;
  };

  /* Overdrive #2: Canvas Bubble/Sparkle Celebration on #viewCert (2.5s auto-stop rAF) */
  let _activeCel = null;
  window.runCertCelebration = function(){
    if(reducedMotion()) return;
    const cert = document.getElementById('viewCert');
    const rate = document.getElementById('viewRate');
    if(!cert || !cert.classList.contains('active')) return;
    if(rate && rate.classList.contains('active')) return;
    if(_activeCel) _activeCel();

    const DUR = 2500;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden','true');
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:65;';
    document.body.appendChild(cv);
    const c = cv.getContext('2d');
    if(!c){ cv.remove(); return; }

    let w = window.innerWidth, h = window.innerHeight;
    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      cv.width = Math.max(1, Math.floor(w * dpr));
      cv.height = Math.max(1, Math.floor(h * dpr));
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const bubbles = Array.from({length:30}, () => ({
      x: Math.random() * w, y: h + Math.random() * h * 0.4,
      r: 5 + Math.random() * 13, vy: 95 + Math.random() * 135,
      amp: 10 + Math.random() * 20, freq: 1.5 + Math.random() * 2.2,
      ph: Math.random() * Math.PI * 2, a: 0.24 + Math.random() * 0.34
    }));
    const sparkles = Array.from({length:36}, () => ({
      x: Math.random() * w, y: h * (0.22 + Math.random() * 0.72),
      s: 3 + Math.random() * 5.5, vx: (Math.random() - .5) * 60,
      vy: -55 - Math.random() * 100, ph: Math.random() * Math.PI * 2,
      sp: 4 + Math.random() * 5, col: Math.random() < .7 ? '#f0bf4a' : '#fff3b0'
    }));

    let raf = 0, dead = false;
    const t0 = performance.now();
    let prevT = t0;
    const stop = () => {
      if(dead) return;
      dead = true;
      if(raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      cv.remove();
      if(_activeCel === stop) _activeCel = null;
    };
    _activeCel = stop;
    window.addEventListener('resize', resize, {passive:true});

    const frame = (now) => {
      if(dead) return;
      const el = now - t0;
      if(el >= DUR){ stop(); return; }
      const dt = Math.min((now - prevT) / 1000, 0.05);
      prevT = now;
      const t = el / 1000;
      const fade = el > DUR - 600 ? Math.max(0, (DUR - el) / 600) : 1;
      c.clearRect(0, 0, w, h);

      for(let i=0;i<bubbles.length;i++){
        const b = bubbles[i];
        b.y -= b.vy * dt;
        const bx = b.x + Math.sin(t * b.freq + b.ph) * b.amp;
        c.save();
        c.globalAlpha = b.a * fade;
        c.beginPath(); c.arc(bx, b.y, b.r, 0, Math.PI * 2);
        c.fillStyle = 'rgba(127,192,216,0.28)'; c.fill();
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.78)'; c.stroke();
        c.restore();
      }
      for(let i=0;i<sparkles.length;i++){
        const sp = sparkles[i];
        sp.x += sp.vx * dt; sp.y += sp.vy * dt;
        const tw = 0.45 + 0.55 * Math.sin(t * sp.sp + sp.ph);
        c.save();
        c.translate(sp.x, sp.y);
        c.globalAlpha = tw * fade;
        c.fillStyle = sp.col;
        c.beginPath();
        for(let k=0;k<4;k++){
          const ang = k * Math.PI / 2;
          c.lineTo(Math.cos(ang) * sp.s, Math.sin(ang) * sp.s);
          c.lineTo(Math.cos(ang + Math.PI / 4) * sp.s * 0.32, Math.sin(ang + Math.PI / 4) * sp.s * 0.32);
        }
        c.closePath(); c.fill();
        c.restore();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };

  /* Overdrive #3: Next-Stage Asset Prefetch */
  const _seen = new Set();
  const S56 = ['batfish','dolphin','dugong','grouper','seacucumber','seahorse','seastar','stingray'];
  const MAP = {
    1: ['g1_snakehead','g1_parrot','g1_blackchin','g1_guppy','g1_pacu','g1_featherback','g1_silverbarb','g1_alligatorgar'],
    2: ['mahseer','hab_waterfall','s2_featherback','hab_river','mudskipper','clownfish','whaleshark','hab_opensea'],
    3: ['s3_jellyfish','aid_vinegar','aid_hotwater'],
    4: ['s4_striped_snakehead','s4_fusilier','shark','puffer'],
    5: S56,
    6: S56,
    7: ['turtleside','plasticbag','bottle','can','battery','fruit','bulb','foam','leaves','mask','milkbox','bin_hazard','bin_organic','bin_hard','bin_easy']
  };
  window.prefetchNextStageAssets = function(stageId){
    if(navigator.connection && navigator.connection.saveData) return 0;
    const keys = MAP[Number(stageId) + 1];
    if(!keys) return 0;
    let n = 0;
    for(let i=0;i<keys.length;i++){
      const url = '../shared/aquaquest/' + keys[i] + '.webp?v=20261221';
      if(_seen.has(url)) continue;
      _seen.add(url);
      const im = new Image();
      im.decoding = 'async';
      im.src = url;
      n++;
    }
    return n;
  };
})();
