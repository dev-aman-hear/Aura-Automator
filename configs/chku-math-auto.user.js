// ==UserScript==
// @name         CHKU Math Auto-Solver
// @namespace    https://cheeeeku-x-other.vercel.app/
// @version      2.2
// @description  Automatically starts, solves, and clicks all 45 math quiz answers in CHKU Coins Bot Mini App
// @match        https://chkucoin.ffapi.pro/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  // ===== CONFIG =====
  const POLL_MS = 120;
  const CLICK_DELAY_MS = 180;
  const AUTO_START_TASK = /*__AUTO_START__*/true/*__END_AUTO_START__*/;

  if (window.__chkuMathCleanup) window.__chkuMathCleanup();

  // Warn immediately if pasted into the outer Telegram Web ("top") frame instead of the Mini App iframe
  if (location.hostname.includes('web.telegram.org')) {
    const warn = document.createElement('div');
    warn.style.cssText = [
      'position:fixed', 'top:10px', 'left:10px', 'z-index:2147483647',
      'background:#0a0b0e', 'color:#f5b942', 'padding:8px 14px',
      'border-radius:999px', 'font:700 12px/1.3 system-ui,sans-serif',
      'border:1px solid #f5b942', 'box-shadow:0 6px 20px rgba(0,0,0,0.55)',
      'cursor:pointer'
    ].join(';');
    warn.textContent = 'Wrong frame! Switch Console "top" → chkucoin.ffapi.pro & paste again (click to dismiss)';
    warn.onclick = () => warn.remove();
    (document.body || document.documentElement).appendChild(warn);
    console.warn('[CHKU Math] You pasted into the outer web.telegram.org ("top") frame. Switch the DevTools Console context dropdown from "top" to "chkucoin.ffapi.pro" and paste again.');
    window.__chkuMathCleanup = () => warn.remove();
    return;
  }

  let enabled = true;
  let autoStart = AUTO_START_TASK;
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

  function init() {
    if (!document.body) {
      setTimeout(init, 100);
      return;
    }

    const panel = document.createElement('div');
    panel.id = '__chku_math_panel__';
    panel.style.cssText = [
      'position:fixed', 'top:8px', 'left:8px', 'z-index:999999',
      'background:#0a0b0e', 'color:#f8fafc', 'padding:7px 12px',
      'border-radius:999px', 'font:600 11px/1.2 system-ui,sans-serif',
      'border:1px solid #f5b942', 'display:flex',
      'align-items:center', 'gap:8px', 'box-shadow:0 6px 20px rgba(0,0,0,0.55)'
    ].join(';');

    const statusEl = document.createElement('span');
    statusEl.style.color = '#f5b942';

    const makeBtn = (label, bg, fg = '#0a0b0e') => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = `padding:3px 9px;border:none;border-radius:999px;cursor:pointer;font-weight:700;font-size:10px;color:${fg};background:${bg};`;
      return b;
    };

    const toggleBtn = makeBtn('ON', '#22c55e');
    const autoBtn = makeBtn(autoStart ? 'AUTO' : 'MANUAL', autoStart ? '#3b82f6' : '#334155', '#ffffff');
    const closeBtn = makeBtn('✕', '#ef4444', '#ffffff');

    toggleBtn.onclick = () => {
      enabled = !enabled;
      if (!enabled) cancelPending();
      toggleBtn.textContent = enabled ? 'ON' : 'OFF';
      toggleBtn.style.background = enabled ? '#22c55e' : '#f5b942';
      setStatus(enabled ? 'Running...' : 'Paused');
    };

    autoBtn.onclick = () => {
      autoStart = !autoStart;
      autoBtn.textContent = autoStart ? 'AUTO' : 'MANUAL';
      autoBtn.style.background = autoStart ? '#3b82f6' : '#334155';
    };

    closeBtn.onclick = () => cleanup();

    panel.append(statusEl, toggleBtn, autoBtn, closeBtn);
    document.body.appendChild(panel);

    function setStatus(msg, color = '#f5b942') {
      statusEl.textContent = msg;
      statusEl.style.color = color;
      console.log('[CHKU Math]', msg);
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
    setStatus(autoStart ? 'Ready — watching...' : 'Ready — click Start', '#f5b942');

    function cleanup() {
      clearInterval(intervalId);
      clearTimeout(pendingTimer);
      panel.remove();
      delete window.__chkuMathCleanup;
      console.log('[CHKU Math] Stopped.');
    }

    window.__chkuMathCleanup = cleanup;
  }

  init();
})();
