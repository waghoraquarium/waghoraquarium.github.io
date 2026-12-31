(function () {
  if (window.WaghorMicroUX) return;

  var copyStateMap = new WeakMap();
  var activeUndo = null;
  var toastStackEl = null;
  var ptrIndicatorEl = null;

  function ensureToastStack() {
    if (toastStackEl && toastStackEl.isConnected) return toastStackEl;
    if (!document.body) return null;
    toastStackEl = document.createElement('div');
    toastStackEl.className = 'wmi-toast-stack';
    toastStackEl.setAttribute('aria-live', 'polite');
    toastStackEl.setAttribute('aria-atomic', 'false');
    document.body.appendChild(toastStackEl);
    return toastStackEl;
  }

  function ensurePtrIndicator() {
    if (ptrIndicatorEl && ptrIndicatorEl.isConnected) return ptrIndicatorEl;
    if (!document.body) return null;
    ptrIndicatorEl = document.createElement('div');
    ptrIndicatorEl.className = 'wmi-ptr-indicator';
    ptrIndicatorEl.setAttribute('aria-live', 'polite');
    var spinner = document.createElement('span');
    spinner.className = 'wmi-ptr-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    var label = document.createElement('span');
    label.className = 'wmi-ptr-label';
    label.textContent = 'ดึงลงเพื่อรีเฟรช';
    ptrIndicatorEl.appendChild(spinner);
    ptrIndicatorEl.appendChild(label);
    document.body.appendChild(ptrIndicatorEl);
    return ptrIndicatorEl;
  }

  function cloneChildrenToFragment(el) {
    var frag = document.createDocumentFragment();
    if (!el) return frag;
    for (var i = 0; i < el.childNodes.length; i++) {
      frag.appendChild(el.childNodes[i].cloneNode(true));
    }
    return frag;
  }

  function restoreChildrenFromFragment(el, frag) {
    if (!el || !frag) return;
    while (el.firstChild) el.removeChild(el.firstChild);
    el.appendChild(frag.cloneNode(true));
  }

  async function writeTextSafe(str) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        return true;
      } catch (e) {}
    }
    var ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    var host = document.body || document.documentElement;
    if (!host) return false;
    host.appendChild(ta);
    ta.select();
    try { ta.setSelectionRange(0, str.length); } catch (e) {}
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ta.parentNode) ta.parentNode.removeChild(ta);
    return ok;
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
    opts = opts || {};
    var label = opts.label || '✓ คัดลอกแล้ว!';
    var duration = typeof opts.duration === 'number' ? opts.duration : 2000;

    var ok = await writeTextSafe(text);
    if (!ok) {
      if (typeof opts.onError === 'function') {
        try { opts.onError(); } catch (e) {}
      }
      return false;
    }

    if (btnEl) {
      var st = copyStateMap.get(btnEl);
      if (!st) {
        st = { timer: null, frag: cloneChildrenToFragment(btnEl) };
        copyStateMap.set(btnEl, st);
      } else if (st.timer) {
        clearTimeout(st.timer);
        st.timer = null;
      }
      btnEl.textContent = label;
      btnEl.classList.add('wmi-copied');
      st.timer = setTimeout(function () {
        var cur = copyStateMap.get(btnEl);
        if (!cur) return;
        copyStateMap.delete(btnEl);
        restoreChildrenFromFragment(btnEl, cur.frag);
        btnEl.classList.remove('wmi-copied');
      }, duration);
    }

    if (typeof opts.onSuccess === 'function') {
      try { opts.onSuccess(); } catch (e) {}
    }
    return true;
  }

  async function withLoading(btn, asyncFn, opts) {
    opts = opts || {};
    if (btn && (btn.disabled || btn.getAttribute('aria-busy') === 'true')) {
      return undefined;
    }
    var frag = null;
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.classList.add('wmi-btn-loading');
      if (opts.loadingText) {
        frag = cloneChildrenToFragment(btn);
        btn.textContent = opts.loadingText;
      }
    }
    try {
      return await Promise.resolve().then(function () {
        return asyncFn();
      });
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        btn.classList.remove('wmi-btn-loading');
        if (frag) {
          restoreChildrenFromFragment(btn, frag);
        }
      }
    }
  }

  function bindInlineValidation(inputEl, validateFn, opts) {
    if (!inputEl || typeof validateFn !== 'function') {
      return { validateNow: function () { return true; }, clear: function () {}, reset: function () {} };
    }
    opts = opts || {};
    var targetEl = opts.targetEl || inputEl;
    var touched = false;
    var isExternalErr = Boolean(opts.errorEl);
    var errEl = opts.errorEl || null;

    if (!errEl) {
      errEl = document.createElement('span');
      errEl.className = 'wmi-field-err';
      errEl.setAttribute('role', 'alert');
      errEl.setAttribute('hidden', '');
      inputEl.insertAdjacentElement('afterend', errEl);
    }

    function getVal() {
      if (typeof opts.getValue === 'function') return opts.getValue();
      return inputEl.value != null ? String(inputEl.value) : '';
    }

    function hideErr() {
      if (!errEl) return;
      errEl.textContent = '';
      errEl.setAttribute('hidden', '');
      if (isExternalErr) errEl.classList.add('hidden');
    }

    function showErr(msg) {
      if (!errEl) return;
      errEl.textContent = msg;
      errEl.removeAttribute('hidden');
      if (isExternalErr) errEl.classList.remove('hidden');
    }

    function clear() {
      targetEl.classList.remove('wmi-invalid');
      inputEl.removeAttribute('aria-invalid');
      if (targetEl !== inputEl) targetEl.removeAttribute('aria-invalid');
      hideErr();
    }

    function run() {
      var res = validateFn(getVal(), inputEl);
      var valid = (res === true || res === '' || res === null || res === undefined);
      if (!valid) {
        var msg = (typeof res === 'string' && res) ? res : (opts.defaultMsg || 'กรุณาตรวจสอบข้อมูลให้ถูกต้อง');
        targetEl.classList.add('wmi-invalid');
        inputEl.setAttribute('aria-invalid', 'true');
        if (targetEl !== inputEl) targetEl.setAttribute('aria-invalid', 'true');
        showErr(msg);
        return false;
      }
      clear();
      return true;
    }

    function reset() {
      touched = false;
      clear();
    }

    function validateNow() {
      touched = true;
      return run();
    }

    var isControl = /^(INPUT|SELECT|TEXTAREA)$/.test(inputEl.tagName);
    if (isControl) {
      inputEl.addEventListener('blur', function () {
        touched = true;
        run();
      });
      inputEl.addEventListener('input', function () {
        if (touched || targetEl.classList.contains('wmi-invalid')) {
          run();
        }
      });
      inputEl.addEventListener('change', function () {
        if (touched || targetEl.classList.contains('wmi-invalid')) {
          run();
        }
      });
    } else {
      inputEl.addEventListener('focusout', function (e) {
        if (e.relatedTarget && inputEl.contains(e.relatedTarget)) return;
        touched = true;
        run();
      });
      inputEl.addEventListener('change', function () {
        if (touched || targetEl.classList.contains('wmi-invalid')) {
          run();
        }
      });
    }

    return { validateNow: validateNow, clear: clear, reset: reset };
  }

  function flushPendingUndo() {
    if (!activeUndo || activeUndo.settled) return Promise.resolve();
    var u = activeUndo;
    activeUndo = null;
    u.settled = true;
    clearTimeout(u.timer);
    if (u.toastEl && u.toastEl.parentNode) {
      u.toastEl.parentNode.removeChild(u.toastEl);
    }
    try {
      return Promise.resolve(typeof u.commitFn === 'function' ? u.commitFn() : undefined);
    } catch (e) {
      console.error('WaghorMicroUX flushPendingUndo error:', e);
      return Promise.resolve();
    }
  }

  function showUndoToast(message, onCommit, onUndo, opts) {
    flushPendingUndo();
    opts = opts || {};
    var duration = typeof opts.duration === 'number' ? opts.duration : 5000;
    var undoLabel = opts.undoLabel || 'ยกเลิก';
    var stack = ensureToastStack();

    var toast = document.createElement('div');
    toast.className = 'wmi-toast';
    toast.setAttribute('role', 'status');

    var msgSpan = document.createElement('span');
    msgSpan.className = 'wmi-toast-msg';
    msgSpan.textContent = String(message || '');

    var undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'wmi-toast-undo';
    undoBtn.textContent = undoLabel;

    var bar = document.createElement('span');
    bar.className = 'wmi-toast-bar';
    bar.setAttribute('aria-hidden', 'true');
    bar.style.transition = 'transform ' + duration + 'ms linear';

    toast.appendChild(msgSpan);
    toast.appendChild(undoBtn);
    toast.appendChild(bar);
    if (stack) stack.appendChild(toast);

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        bar.style.transform = 'scaleX(0)';
      });
    });

    var record = {
      timer: null,
      toastEl: toast,
      commitFn: onCommit,
      settled: false
    };
    activeUndo = record;

    function cancel() {
      if (record.settled) return;
      record.settled = true;
      if (activeUndo === record) activeUndo = null;
      clearTimeout(record.timer);
      if (toast.parentNode) toast.parentNode.removeChild(toast);
      if (typeof onUndo === 'function') {
        try { onUndo(); } catch (e) { console.error(e); }
      }
    }

    function commitNow() {
      if (record.settled) return Promise.resolve();
      record.settled = true;
      if (activeUndo === record) activeUndo = null;
      clearTimeout(record.timer);
      if (toast.parentNode) toast.parentNode.removeChild(toast);
      if (typeof onCommit === 'function') {
        try { return Promise.resolve(onCommit()); } catch (e) { console.error(e); }
      }
      return Promise.resolve();
    }

    undoBtn.addEventListener('click', cancel);
    record.timer = setTimeout(commitNow, duration);
    return { cancel: cancel, commitNow: commitNow };
  }

  window.addEventListener('pagehide', function () {
    if (activeUndo && !activeUndo.settled) {
      flushPendingUndo();
    }
  });

  function isExcludedPtrTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest(
      '[data-no-ptr], #wg-eb-wrap, #wg-eb-hit, #waghor-pwa-hub-back, ' +
      '.modal-backdrop.open, .modal-backdrop.is-open, .modal.show, ' +
      '[aria-modal="true"]:not(.hidden):not([hidden]), [role="dialog"]:not(.hidden):not([hidden]), ' +
      '[id^="modal-"]:not(.hidden):not([hidden]), ' +
      '.tank-sheet-backdrop.is-open, .mort-modal-backdrop.is-open, ' +
      'input, textarea, select, canvas, .aq-map-viewport, .map-viewport'
    ));
  }

  function attachPullToRefresh(containerOrOpts, onRefresh) {
    var container = null;
    var shouldIgnore = null;
    if (typeof containerOrOpts === 'function') {
      onRefresh = containerOrOpts;
    } else if (containerOrOpts && containerOrOpts.nodeType === 1) {
      container = containerOrOpts;
    } else if (containerOrOpts && typeof containerOrOpts === 'object') {
      container = containerOrOpts.container || null;
      shouldIgnore = containerOrOpts.shouldIgnore || null;
    }
    if (typeof onRefresh !== 'function') return function () {};

    var installed = false;
    var startX = 0;
    var startY = 0;
    var lastDy = 0;
    var tracking = false;
    var decided = false;
    var activePull = false;
    var refreshing = false;

    function resetIndicator() {
      var ind = ptrIndicatorEl;
      if (!ind) return;
      ind.classList.remove('is-pulling', 'is-refreshing');
      var lbl = ind.querySelector('.wmi-ptr-label');
      if (lbl) lbl.textContent = 'ดึงลงเพื่อรีเฟรช';
    }

    function onTouchStart(e) {
      if (refreshing || !e.touches || e.touches.length !== 1) {
        tracking = false;
        return;
      }
      var t = e.touches[0];
      if (t.clientX < 28) {
        tracking = false;
        return;
      }
      var winY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      var contY = container ? (container.scrollTop || 0) : 0;
      if (winY > 2 || contY > 0) {
        tracking = false;
        return;
      }
      if (isExcludedPtrTarget(e.target) || (typeof shouldIgnore === 'function' && shouldIgnore(e))) {
        tracking = false;
        return;
      }
      startX = t.clientX;
      startY = t.clientY;
      lastDy = 0;
      tracking = true;
      decided = false;
      activePull = false;
    }

    function onTouchMove(e) {
      if (!tracking || refreshing || !e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - startX;
      var dy = t.clientY - startY;
      if (!decided) {
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          decided = true;
          if (dy > 0 && dy > Math.abs(dx) * 1.25) {
            activePull = true;
          } else {
            tracking = false;
            resetIndicator();
            return;
          }
        } else {
          return;
        }
      }
      if (!activePull) return;
      var winY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      var contY = container ? (container.scrollTop || 0) : 0;
      if (winY > 2 || contY > 0 || dy <= 0) {
        tracking = false;
        activePull = false;
        resetIndicator();
        return;
      }
      lastDy = dy;
      if (dy > 18) {
        var ind = ensurePtrIndicator();
        if (ind) {
          ind.classList.add('is-pulling');
          ind.classList.remove('is-refreshing');
          var lbl = ind.querySelector('.wmi-ptr-label');
          if (lbl) lbl.textContent = dy >= 72 ? 'ปล่อยเพื่อรีเฟรช' : 'ดึงลงเพื่อรีเฟรช';
        }
      }
    }

    async function onTouchEnd() {
      if (!tracking) return;
      var shouldRun = activePull && lastDy >= 72 && !refreshing;
      tracking = false;
      decided = false;
      activePull = false;
      lastDy = 0;
      if (!shouldRun) {
        resetIndicator();
        return;
      }
      refreshing = true;
      var ind = ensurePtrIndicator();
      if (ind) {
        ind.classList.remove('is-pulling');
        ind.classList.add('is-refreshing');
        var lbl = ind.querySelector('.wmi-ptr-label');
        if (lbl) lbl.textContent = 'กำลังซิงก์ข้อมูล...';
      }
      try {
        await Promise.resolve().then(function () { return onRefresh(); });
      } finally {
        refreshing = false;
        resetIndicator();
      }
    }

    function onTouchCancel() {
      tracking = false;
      decided = false;
      activePull = false;
      lastDy = 0;
      if (!refreshing) resetIndicator();
    }

    function bind() {
      if (installed) return;
      var host = container || document;
      if (!host) return;
      installed = true;
      host.addEventListener('touchstart', onTouchStart, { passive: true });
      host.addEventListener('touchmove', onTouchMove, { passive: true });
      host.addEventListener('touchend', onTouchEnd, { passive: true });
      host.addEventListener('touchcancel', onTouchCancel, { passive: true });
    }

    if (document.body) {
      bind();
    } else {
      document.addEventListener('DOMContentLoaded', bind, { once: true });
    }

    return function detach() {
      if (!installed) return;
      var host = container || document;
      host.removeEventListener('touchstart', onTouchStart);
      host.removeEventListener('touchmove', onTouchMove);
      host.removeEventListener('touchend', onTouchEnd);
      host.removeEventListener('touchcancel', onTouchCancel);
      installed = false;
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
