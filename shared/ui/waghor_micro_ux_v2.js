(function (w, d) {
      'use strict';
      if (w.WaghorMicroUX) return;

      var copyStateMap = new WeakMap();
      var activeUndo = null;
      var toastStackEl = null;
      var ptrIndicatorEl = null;

      function ensureToastStack() {
        if (!d.body) return null;
        if (!toastStackEl || !toastStackEl.isConnected) {
          toastStackEl = d.querySelector('.wmi-toast-stack');
          if (!toastStackEl) {
            toastStackEl = d.createElement('div');
            toastStackEl.className = 'wmi-toast-stack';
            toastStackEl.setAttribute('aria-live', 'polite');
            d.body.appendChild(toastStackEl);
          }
        }
        return toastStackEl;
      }

      function ensurePtrIndicator() {
        if (!d.body) return null;
        if (!ptrIndicatorEl || !ptrIndicatorEl.isConnected) {
          ptrIndicatorEl = d.querySelector('.wmi-ptr-indicator');
          if (!ptrIndicatorEl) {
            ptrIndicatorEl = d.createElement('div');
            ptrIndicatorEl.className = 'wmi-ptr-indicator';
            ptrIndicatorEl.setAttribute('role', 'status');
            ptrIndicatorEl.setAttribute('aria-live', 'polite');
            var sp = d.createElement('span');
            sp.className = 'wmi-ptr-spinner';
            sp.setAttribute('aria-hidden', 'true');
            var tx = d.createElement('span');
            tx.className = 'wmi-ptr-text';
            tx.textContent = 'ดึงลงเพื่อรีเฟรช';
            ptrIndicatorEl.appendChild(sp);
            ptrIndicatorEl.appendChild(tx);
            d.body.appendChild(ptrIndicatorEl);
          }
        }
        return ptrIndicatorEl;
      }

      function fallbackExecCopy(str) {
        try {
          if (!d.body) return false;
          var ta = d.createElement('textarea');
          ta.value = str;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none;';
          d.body.appendChild(ta);
          ta.select();
          if (ta.setSelectionRange) ta.setSelectionRange(0, str.length);
          var ok = false;
          try { ok = d.execCommand('copy'); } catch (_) { ok = false; }
          if (ta.parentNode) ta.parentNode.removeChild(ta);
          return Boolean(ok);
        } catch (_) {
          return false;
        }
      }

      function copyWithFeedback(btnOrText, textOrBtn, opts) {
        var btnEl = null;
        var text = '';
        var options = opts || {};
        if (btnOrText && typeof btnOrText === 'object' && btnOrText.nodeType === 1) {
          btnEl = btnOrText;
          text = textOrBtn == null ? '' : String(textOrBtn);
        } else {
          text = btnOrText == null ? '' : String(btnOrText);
          if (textOrBtn && typeof textOrBtn === 'object' && textOrBtn.nodeType === 1) {
            btnEl = textOrBtn;
          }
        }
        var label = typeof options.label === 'string' && options.label ? options.label : '✓ คัดลอกแล้ว!';
        var duration = Number(options.duration) > 0 ? Number(options.duration) : 2000;

        function applyBtnFeedback() {
          if (!btnEl) return;
          var prev = copyStateMap.get(btnEl);
          var frag;
          if (prev && prev.timer) {
            clearTimeout(prev.timer);
            frag = prev.frag;
          } else {
            frag = d.createDocumentFragment();
            for (var i = 0; i < btnEl.childNodes.length; i++) {
              frag.appendChild(btnEl.childNodes[i].cloneNode(true));
            }
          }
          btnEl.textContent = label;
          btnEl.classList.add('wmi-copied');
          var timer = setTimeout(function () {
            var cur = copyStateMap.get(btnEl);
            if (!cur || cur.timer !== timer) return;
            btnEl.classList.remove('wmi-copied');
            while (btnEl.firstChild) btnEl.removeChild(btnEl.firstChild);
            btnEl.appendChild(cur.frag.cloneNode(true));
            copyStateMap.delete(btnEl);
          }, duration);
          copyStateMap.set(btnEl, { timer: timer, frag: frag });
        }

        var writePromise;
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          writePromise = navigator.clipboard.writeText(text).then(function () {
            return true;
          }).catch(function () {
            return fallbackExecCopy(text);
          });
        } else {
          writePromise = Promise.resolve(fallbackExecCopy(text));
        }

        return writePromise.then(function (ok) {
          if (ok) {
            applyBtnFeedback();
            if (typeof options.onSuccess === 'function') {
              try { options.onSuccess(); } catch (_) {}
            }
          } else if (typeof options.onError === 'function') {
            try { options.onError(new Error('Clipboard copy failed')); } catch (_) {}
          }
          return Boolean(ok);
        });
      }

      function withLoading(btn, asyncFn, opts) {
        var options = opts || {};
        if (btn && (btn.disabled || btn.getAttribute('aria-busy') === 'true')) {
          return Promise.resolve(undefined);
        }
        var savedFrag = null;
        if (btn) {
          if (options.loadingText) {
            savedFrag = d.createDocumentFragment();
            for (var i = 0; i < btn.childNodes.length; i++) {
              savedFrag.appendChild(btn.childNodes[i].cloneNode(true));
            }
          }
          btn.disabled = true;
          btn.setAttribute('aria-busy', 'true');
          btn.classList.add('wmi-btn-loading');
          if (options.loadingText) {
            btn.textContent = String(options.loadingText);
          }
        }
        return Promise.resolve().then(function () {
          return asyncFn();
        }).finally(function () {
          if (btn) {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
            btn.classList.remove('wmi-btn-loading');
            if (savedFrag) {
              while (btn.firstChild) btn.removeChild(btn.firstChild);
              btn.appendChild(savedFrag.cloneNode(true));
            }
          }
        });
      }

      function bindInlineValidation(inputEl, validateFn, opts) {
        if (!inputEl || typeof validateFn !== 'function') {
          return { validateNow: function () { return true; }, clear: function () {}, reset: function () {} };
        }
        var options = opts || {};
        var targetEl = options.targetEl || inputEl;
        var getValue = typeof options.getValue === 'function'
          ? options.getValue
          : function () { return inputEl && 'value' in inputEl ? String(inputEl.value || '') : ''; };
        var errorEl = options.errorEl || null;
        if (!errorEl && targetEl.parentNode) {
          errorEl = d.createElement('span');
          errorEl.className = 'wmi-field-err';
          errorEl.setAttribute('role', 'alert');
          errorEl.hidden = true;
          targetEl.parentNode.insertBefore(errorEl, targetEl.nextSibling);
        }
        var touched = false;

        function applyResult(res) {
          var isValid = res === true || res === '' || res === null || res === undefined;
          if (isValid) {
            targetEl.classList.remove('wmi-invalid');
            targetEl.removeAttribute('aria-invalid');
            if (errorEl) {
              errorEl.textContent = '';
              errorEl.hidden = true;
            }
            return true;
          }
          var msg = (typeof res === 'string' && res.trim()) ? res : (options.defaultMsg || 'กรุณาตรวจสอบข้อมูลให้ถูกต้อง');
          targetEl.classList.add('wmi-invalid');
          targetEl.setAttribute('aria-invalid', 'true');
          if (errorEl) {
            errorEl.textContent = msg;
            errorEl.hidden = false;
          }
          return false;
        }

        function runValidate() {
          return applyResult(validateFn(getValue(), inputEl));
        }

        if ('value' in inputEl) {
          inputEl.addEventListener('blur', function () {
            touched = true;
            runValidate();
          });
        } else {
          inputEl.addEventListener('focusout', function (e) {
            if (e.relatedTarget && inputEl.contains(e.relatedTarget)) return;
            touched = true;
            runValidate();
          });
        }

        inputEl.addEventListener('input', function () {
          if (touched || targetEl.classList.contains('wmi-invalid')) {
            runValidate();
          }
        });
        inputEl.addEventListener('change', function () {
          if (touched || targetEl.classList.contains('wmi-invalid')) {
            runValidate();
          }
        });

        return {
          validateNow: function () {
            touched = true;
            return runValidate();
          },
          clear: function () {
            targetEl.classList.remove('wmi-invalid');
            targetEl.removeAttribute('aria-invalid');
            if (errorEl) {
              errorEl.textContent = '';
              errorEl.hidden = true;
            }
          },
          reset: function () {
            touched = false;
            targetEl.classList.remove('wmi-invalid');
            targetEl.removeAttribute('aria-invalid');
            if (errorEl) {
              errorEl.textContent = '';
              errorEl.hidden = true;
            }
          }
        };
      }

      function flushPendingUndo() {
        if (!activeUndo) return Promise.resolve(undefined);
        var rec = activeUndo;
        activeUndo = null;
        clearTimeout(rec.timer);
        if (rec.toastEl && rec.toastEl.parentNode) {
          rec.toastEl.parentNode.removeChild(rec.toastEl);
        }
        if (typeof rec.commit === 'function') {
          return Promise.resolve().then(function () { return rec.commit(); }).catch(function () {});
        }
        return Promise.resolve(undefined);
      }

      function showUndoToast(message, onCommit, onUndo, opts) {
        flushPendingUndo();
        var options = opts || {};
        var duration = Number(options.duration) > 0 ? Number(options.duration) : 5000;
        var undoLabel = options.undoLabel || 'ยกเลิก';
        var stack = ensureToastStack();
        var toastEl = d.createElement('div');
        toastEl.className = 'wmi-toast';
        toastEl.setAttribute('role', 'status');

        var msgEl = d.createElement('span');
        msgEl.className = 'wmi-toast-msg';
        msgEl.textContent = String(message || '');

        var undoBtn = d.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'wmi-toast-undo';
        undoBtn.textContent = undoLabel;

        var barEl = d.createElement('div');
        barEl.className = 'wmi-toast-bar';
        barEl.style.transitionDuration = duration + 'ms';

        toastEl.appendChild(msgEl);
        toastEl.appendChild(undoBtn);
        toastEl.appendChild(barEl);

        if (stack) {
          stack.appendChild(toastEl);
          if (typeof w.requestAnimationFrame === 'function') {
            w.requestAnimationFrame(function () {
              w.requestAnimationFrame(function () {
                barEl.style.transform = 'scaleX(0)';
              });
            });
          } else {
            setTimeout(function () { barEl.style.transform = 'scaleX(0)'; }, 20);
          }
        }

        var record = {
          timer: null,
          toastEl: toastEl,
          commit: onCommit
        };

        record.timer = setTimeout(function () {
          if (activeUndo !== record) return;
          activeUndo = null;
          if (toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
          if (typeof onCommit === 'function') {
            Promise.resolve().then(function () { return onCommit(); }).catch(function () {});
          }
        }, duration);

        undoBtn.addEventListener('click', function () {
          if (activeUndo !== record) return;
          activeUndo = null;
          clearTimeout(record.timer);
          if (toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
          if (typeof onUndo === 'function') {
            try { onUndo(); } catch (_) {}
          }
        });

        activeUndo = record;
        return {
          cancel: function () {
            if (activeUndo !== record) return;
            activeUndo = null;
            clearTimeout(record.timer);
            if (toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
          },
          commitNow: function () {
            if (activeUndo === record) return flushPendingUndo();
            return Promise.resolve(undefined);
          }
        };
      }

      w.addEventListener('pagehide', function () {
        flushPendingUndo();
      });

      function isModalVisible(m) {
        if (!m) return false;
        if (m.hidden || m.classList.contains('hidden')) return false;
        if (m.closest && m.closest('[hidden], .hidden')) return false;
        if (m.style && m.style.display === 'none') return false;
        try {
          var cs = w.getComputedStyle(m);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
        } catch (_) {}
        return true;
      }

      function hasOpenModal() {
        if (d.querySelector('.modal-backdrop.open, .modal-backdrop.is-open, .modal.show, .tank-sheet-backdrop.is-open, .mort-modal-backdrop.is-open')) {
          return true;
        }
        var modals = d.querySelectorAll('[aria-modal="true"]');
        for (var i = 0; i < modals.length; i++) {
          if (isModalVisible(modals[i])) return true;
        }
        return false;
      }

      function attachPullToRefresh(containerOrOpts, onRefresh) {
        var container = d.documentElement;
        var shouldIgnore = null;
        var cb = onRefresh;
        if (typeof containerOrOpts === 'function') {
          cb = containerOrOpts;
        } else if (containerOrOpts && typeof containerOrOpts === 'object') {
          if (containerOrOpts.nodeType === 1) {
            container = containerOrOpts;
          } else {
            if (containerOrOpts.container) container = containerOrOpts.container;
            if (typeof containerOrOpts.shouldIgnore === 'function') shouldIgnore = containerOrOpts.shouldIgnore;
          }
        }
        if (typeof cb !== 'function') return function () {};

        var IGNORE_SEL = '[data-no-ptr], #wg-eb-wrap, #wg-eb-hit, #waghor-pwa-hub-back, .modal-backdrop.open, .modal-backdrop.is-open, .modal.show, .tank-sheet-backdrop.is-open, .mort-modal-backdrop.is-open, input, textarea, select, canvas, .aq-map-viewport, .map-viewport';
        var tracking = false;
        var activePull = false;
        var refreshing = false;
        var startX = 0;
        var startY = 0;
        var lastDy = 0;

        function setPtrUI(state, text) {
          var el = ensurePtrIndicator();
          if (!el) return;
          var txt = el.querySelector('.wmi-ptr-text');
          if (txt && text) txt.textContent = text;
          el.classList.toggle('is-pulling', state === 'pulling');
          el.classList.toggle('is-refreshing', state === 'refreshing');
        }

        function onTouchStart(e) {
          if (refreshing || !e.touches || e.touches.length !== 1) {
            tracking = false;
            return;
          }
          var winTop = w.scrollY || d.documentElement.scrollTop || (d.body ? d.body.scrollTop : 0) || 0;
          var contTop = (container && container !== d.documentElement && container !== d.body) ? (container.scrollTop || 0) : 0;
          if (winTop > 2 || contTop > 0) {
            tracking = false;
            return;
          }
          var t = e.touches[0];
          startX = t.clientX;
          startY = t.clientY;
          if (startX < 28) {
            tracking = false;
            return;
          }
          var target = e.target;
          if (target && target.closest) {
            if (target.closest(IGNORE_SEL)) {
              tracking = false;
              return;
            }
            var am = target.closest('[aria-modal="true"]');
            if (am && isModalVisible(am)) {
              tracking = false;
              return;
            }
          }
          if (hasOpenModal()) {
            tracking = false;
            return;
          }
          if (shouldIgnore && shouldIgnore(e)) {
            tracking = false;
            return;
          }
          tracking = true;
          activePull = false;
          lastDy = 0;
        }

        function onTouchMove(e) {
          if (!tracking || refreshing || !e.touches || e.touches.length !== 1) return;
          var t = e.touches[0];
          var dx = t.clientX - startX;
          var dy = t.clientY - startY;
          if (dy <= 0) {
            lastDy = 0;
            activePull = false;
            setPtrUI('idle');
            return;
          }
          if (dy > Math.abs(dx) * 1.25) {
            lastDy = dy;
            if (dy > 18) {
              activePull = true;
              setPtrUI('pulling', dy >= 72 ? 'ปล่อยเพื่อรีเฟรช' : 'ดึงลงเพื่อรีเฟรช');
            }
          } else {
            tracking = false;
            activePull = false;
            lastDy = 0;
            setPtrUI('idle');
          }
        }

        function onTouchEnd() {
          if (!tracking) return;
          var shouldTrigger = activePull && lastDy >= 72 && !refreshing;
          tracking = false;
          activePull = false;
          lastDy = 0;
          if (shouldTrigger) {
            refreshing = true;
            setPtrUI('refreshing', 'กำลังซิงก์ข้อมูล...');
            Promise.resolve().then(function () {
              return cb();
            }).catch(function () {}).finally(function () {
              refreshing = false;
              setPtrUI('idle');
            });
          } else {
            setPtrUI('idle');
          }
        }

        var listenTarget = (container && container !== d.documentElement && container !== d.body) ? container : d;
        listenTarget.addEventListener('touchstart', onTouchStart, { passive: true });
        listenTarget.addEventListener('touchmove', onTouchMove, { passive: true });
        listenTarget.addEventListener('touchend', onTouchEnd, { passive: true });
        listenTarget.addEventListener('touchcancel', onTouchEnd, { passive: true });

        return function () {
          listenTarget.removeEventListener('touchstart', onTouchStart);
          listenTarget.removeEventListener('touchmove', onTouchMove);
          listenTarget.removeEventListener('touchend', onTouchEnd);
          listenTarget.removeEventListener('touchcancel', onTouchEnd);
        };
      }

      w.WaghorMicroUX = {
        copyWithFeedback: copyWithFeedback,
        withLoading: withLoading,
        bindInlineValidation: bindInlineValidation,
        showUndoToast: showUndoToast,
        flushPendingUndo: flushPendingUndo,
        attachPullToRefresh: attachPullToRefresh
      };
    })(window, document);
