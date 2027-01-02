(() => {
  'use strict';

  // Built-in Aura Automator solver for CHKU Coins Bot Mini App (no Tampermonkey needed)
  if (location.hostname !== 'chkucoin.ffapi.pro') return;
  if (window.__auraChkuCleanup) window.__auraChkuCleanup();

  const POLL_MS = 120;
  const CLICK_DELAY_MS = 180;

  let enabled = true;
  let autoStart = true;
  let pendingTimer = null;

  function evalMath(expr) {
    let i = 0;
    const s = expr.replace(/\s+/g, '');

    function parseExpr() {
      let v = parseTerm();
      while (i < s.length && (s[i] === '+' || s[i] === '-')) {
        const op = s[i++];
        const r = parseTerm();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }

    function parseTerm() {
      let v = parsePower();
      while (i < s.length && (s[i] === '*' || s[i] === '/' || s[i] === '%')) {
        const op = s[i++];
        const r = parsePower();
        if ((op === '/' || op === '%') && r === 0) return NaN;
        if (op === '*') v *= r;
        else if (op === '/') v /= r;
        else v %= r;
      }
      return v;
    }

    function parsePower() {
      let v = parseUnary();
      if (i < s.length && s[i] === '^') {
        i++;
        v = Math.pow(v, parsePower());
      }
      return v;
    }

    function parseUnary() {
      if (s[i] === '+') { i++; return parseUnary(); }
      if (s[i] === '-') { i++; return -parseUnary(); }
      return parsePrimary();
    }

    function parsePrimary() {
      if (s[i] === '(') {
        i++;
        const v = parseExpr();
        if (s[i] !== ')') return NaN;
        i++;
        return v;
      }
      const start = i;
      while (i < s.length && /[0-9.]/.test(s[i])) i++;
      if (start === i) return NaN;
      return Number(s.slice(start, i));
    }

    const res = parseExpr();
    if (i !== s.length || !Number.isFinite(res)) return null;
    return Number(res.toFixed(6));
  }

  function normalizeExpr(raw) {
    return raw
      .replace(/=\s*\??\s*$/, '')
      .replace(/\?\s*$/, '')
      .replace(/(?<=\d),(?=\d{3}\b)/g, '')
      .replace(/[×✕✖·•]/g, '*')
      .replace(/÷/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/(\d|\))\s*[xX]\s*(\d|\()/g, '$1*$2')
      .trim();
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isNumericMatch(text, answer) {
    const t = (text || '').trim().replace(/[−–—]/g, "-").replace(/,/g, '').replace(/\s+/g, '');
    if (!/^-?\d+(?:\.\d+)?$/.test(t)) return false;
    return Math.abs(Number(t) - answer) < 1e-6;
  }

  function smartClick(el) {
    if (!el) return;
    const target = el.closest('button, [role="button"], a') || el;
    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;

    const opts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: 1,
    };

    try {
      target.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    } catch (_) {}
    target.dispatchEvent(new MouseEvent('mousedown', opts));
    try {
      target.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    } catch (_) {}
    target.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
    target.click();
  }

  function saveState() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ auraChkuEnabled: enabled, auraChkuAutoStart: autoStart });
      }
    } catch (_) {}
  }

  function loadState(cb) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get({ auraChkuEnabled: true, auraChkuAutoStart: true }, (data) => {
          enabled = Boolean(data.auraChkuEnabled);
          autoStart = Boolean(data.auraChkuAutoStart);
          cb();
        });
        return;
      }
    } catch (_) {}
    cb();
  }

  function mount() {
    if (!document.body) {
      setTimeout(mount, 100);
      return;
    }

    const panel = document.createElement('div');
    panel.id = '__aura_chku_panel__';
    panel.style.cssText = [
      'position:fixed', 'top:8px', 'left:8px', 'z-index:2147483647',
      'background:rgba(11,12,17,0.94)', 'color:#f8fafc', 'padding:6px 10px',
      'border-radius:999px', 'font:600 11px/1.2 system-ui,sans-serif',
      'border:1px solid #6c63ff', 'display:flex',
      'align-items:center', 'gap:7px', 'box-shadow:0 6px 20px rgba(0,0,0,0.5)'
    ].join(';');

    const statusEl = document.createElement('span');
    statusEl.style.color = '#a5b4fc';

    const makeBtn = (label, bg, fg = '#0b0c11') => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = `padding:3px 8px;border:none;border-radius:999px;cursor:pointer;font-weight:700;font-size:10px;color:${fg};background:${bg};`;
      return b;
    };

    const toggleBtn = makeBtn(enabled ? 'ON' : 'OFF', enabled ? '#10b981' : '#f59e0b');
    const autoBtn = makeBtn(autoStart ? 'AUTO' : 'MANUAL', autoStart ? '#6c63ff' : '#334155', '#ffffff');
    const closeBtn = makeBtn('✕', '#ef4444', '#ffffff');

    toggleBtn.onclick = () => {
      enabled = !enabled;
      if (!enabled) cancelPending();
      toggleBtn.textContent = enabled ? 'ON' : 'OFF';
      toggleBtn.style.background = enabled ? '#10b981' : '#f59e0b';
      saveState();
      setStatus(enabled ? 'Aura ready' : 'Paused', enabled ? '#a5b4fc' : '#f59e0b');
    };

    autoBtn.onclick = () => {
      autoStart = !autoStart;
      autoBtn.textContent = autoStart ? 'AUTO' : 'MANUAL';
      autoBtn.style.background = autoStart ? '#6c63ff' : '#334155';
      saveState();
    };

    closeBtn.onclick = () => cleanup();

    panel.append(statusEl, toggleBtn, autoBtn, closeBtn);
    document.body.appendChild(panel);

    function setStatus(msg, color = '#a5b4fc') {
      statusEl.textContent = msg;
      statusEl.style.color = color;
    }

    const clicked = new WeakSet();

    function cancelPending() {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }

    function inSprint() {
      return location.hostname === 'chkucoin.ffapi.pro' &&
        document.getElementById('roomTitle')?.textContent.trim() === 'Math sprint' &&
        isVisible(document.getElementById('floor'));
    }

    function readQuestion() {
      const label = document.getElementById('roomInfo')?.textContent || '';
      const match = label.match(/Question\s+(\d+)\s+of\s+(\d+)/i);
      const text = document.querySelector('#floor .ask .huge');
      if (!match || !isVisible(text) || +match[1] < 1 || +match[1] > +match[2]) return null;
      const expr = normalizeExpr(text.textContent.trim());
      if (!expr || expr.length > 60) return null;
      const answer = evalMath(expr);
      const target = answer === null ? null : Array.from(document.querySelectorAll('#floor .pair button'))
        .find(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true' &&
          isVisible(b) && isNumericMatch(b.textContent, answer));
      return { label, expr, answer, target };
    }

    function tick() {
      if (!enabled || !inSprint()) {
        if (pendingTimer !== null) cancelPending();
        return;
      }
      const intro = document.querySelector('#floor .intro h2')?.textContent.trim();
      if (intro) {
        cancelPending();
        if (/^Done for today/i.test(intro)) {
          if (statusEl.textContent !== 'Done for today') setStatus('Done for today', '#22c55e');
          return;
        }
        const start = document.querySelector('#floor .intro button.primary');
        if (autoStart && /^Answer \d+ in a row$/i.test(intro) && isVisible(start) &&
            !start.disabled && start.textContent.trim() === 'Start' && !clicked.has(start)) {
          clicked.add(start);
          smartClick(start);
          setStatus('Starting Math sprint…');
        }
        return;
      }
      if (pendingTimer !== null) return;
      const q = readQuestion();
      if (!q || !q.target || clicked.has(q.target)) return;
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        if (!enabled || !inSprint()) return;
        const live = readQuestion();
        if (!live || live.label !== q.label || live.expr !== q.expr || live.target !== q.target) return;
        clicked.add(q.target);
        smartClick(q.target);
        setStatus(q.label + ' · ' + q.answer + ' submitted', '#22c55e');
      }, CLICK_DELAY_MS);
    }

    const intervalId = setInterval(tick, POLL_MS);
    setStatus(enabled ? (autoStart ? 'Aura ready (AUTO)' : 'Aura ready') : 'Paused', enabled ? '#a5b4fc' : '#f59e0b');

    function cleanup() {
      clearInterval(intervalId);
      clearTimeout(pendingTimer);
      panel.remove();
      delete window.__auraChkuCleanup;
    }

    window.__auraChkuCleanup = cleanup;
  }

  loadState(mount);
})();
