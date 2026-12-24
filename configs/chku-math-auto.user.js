// ==UserScript==
// @name         CHKU Math Auto-Solver
// @namespace    https://cheeeeku-x-other.vercel.app/
// @version      2.0
// @description  Automatically starts, solves, and clicks all 69 math quiz answers in CHKU Coins Bot Mini App
// @match        https://cheeeeku-x-other.vercel.app/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  // ===== CONFIG =====
  const POLL_MS = 120;
  const CLICK_DELAY_MS = 180;
  const RETRY_AFTER_MS = 1000;
  const TOTAL_QUESTIONS = 69;
  const AUTO_START_TASK = /*__AUTO_START__*/true/*__END_AUTO_START__*/;

  if (window.__chkuMathCleanup) window.__chkuMathCleanup();

  let enabled = true;
  let autoStart = AUTO_START_TASK;
  let lastKey = null;
  let lastClickAt = 0;
  let retriedForKey = false;
  let pendingTimer = null;
  let finished = false;
  let startClickedAt = 0;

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
    const t = (text || '').trim().replace(/,/g, '').replace(/\s+/g, '');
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
      finished = false;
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

    function getProgress() {
      const els = document.querySelectorAll('div, span, p');
      for (const el of els) {
        if (panel.contains(el) || el.children.length > 0 || !isVisible(el)) continue;
        const m = (el.textContent || '').trim().match(/^(\d+)\s*\/\s*(\d+)$/);
        if (m) return { done: Number(m[1]), total: Number(m[2]) };
      }
      return null;
    }

    function getQuestionNumber() {
      const els = document.querySelectorAll('div, span, p, h1, h2, h3, h4, label');
      for (const el of els) {
        if (panel.contains(el) || el.children.length > 0 || !isVisible(el)) continue;
        const m = (el.textContent || '').trim().match(/^Question\s*#?\s*(\d+)$/i);
        if (m) return m[1];
      }
      return '';
    }

    function findQuestion() {
      const els = document.querySelectorAll('div, span, p, h1, h2, h3, h4, strong, b');
      const exprPattern = /^[(\d\s+\-*/×✕✖÷−–—%^.)xX]+=\s*\??$/;

      for (const el of els) {
        if (panel.contains(el) || el.children.length > 0 || !isVisible(el)) continue;
        const raw = (el.textContent || '').trim();
        if (!raw || raw.length > 60) continue;
        if (!exprPattern.test(raw)) continue;

        const expr = normalizeExpr(raw);
        if (!/[+\-*/%^]/.test(expr)) continue;

        return { raw, expr, el };
      }
      return null;
    }

    function findAnswerElement(answer, questionEl) {
      const buttons = document.querySelectorAll('button, [role="button"]');
      for (const btn of buttons) {
        if (panel.contains(btn) || !isVisible(btn) || btn.disabled) continue;
        if (isNumericMatch(btn.textContent, answer)) return btn;
      }

      const allLeaves = document.querySelectorAll('div, span, p, a, li');
      let fallback = null;
      for (const el of allLeaves) {
        if (panel.contains(el) || el === questionEl || !isVisible(el)) continue;
        if (el.children.length > 0) continue;
        if (!isNumericMatch(el.textContent, answer)) continue;

        const style = window.getComputedStyle(el);
        const parentStyle = el.parentElement ? window.getComputedStyle(el.parentElement) : null;
        const isClickable =
          style.cursor === 'pointer' ||
          (parentStyle && parentStyle.cursor === 'pointer');

        if (isClickable) {
          return parentStyle && parentStyle.cursor === 'pointer' && el.parentElement.children.length <= 2
            ? el.parentElement
            : el;
        }
        if (!fallback) fallback = el;
      }
      return fallback;
    }

    function findStartTaskButton() {
      const els = document.querySelectorAll('button, [role="button"], div, span');
      for (const el of els) {
        if (panel.contains(el) || !isVisible(el) || el.children.length > 2) continue;
        if (/^\s*[^\w\s]*\s*start\s*task\s*$/i.test(el.textContent || '')) {
          return el.closest('button, [role="button"]') || el;
        }
      }
      return null;
    }

    function tick() {
      if (!enabled) return;

      const prog = getProgress();
      if (prog && prog.total > 0 && prog.done >= prog.total) {
        if (!finished) {
          finished = true;
          clearTimeout(pendingTimer);
          setStatus(`DONE ${prog.done}/${prog.total} ✓`, '#22c55e');
        }
        return;
      }

      const startBtn = findStartTaskButton();
      if (startBtn) {
        finished = false;
        lastKey = null;
        retriedForKey = false;
        if (autoStart && Date.now() - startClickedAt > 1500) {
          startClickedAt = Date.now();
          smartClick(startBtn);
          setStatus('Auto-starting task...', '#3b82f6');
        } else if (!autoStart) {
          setStatus('Ready — click Start Task', '#f5b942');
        }
        return;
      }

      const q = findQuestion();
      if (!q) return;

      const qNum = getQuestionNumber();
      const key = `${qNum}|${q.expr}`;

      if (key === lastKey) {
        if (!retriedForKey && Date.now() - lastClickAt > RETRY_AFTER_MS) {
          const answer = evalMath(q.expr);
          const target = answer !== null ? findAnswerElement(answer, q.el) : null;
          if (target) {
            retriedForKey = true;
            lastClickAt = Date.now();
            smartClick(target);
            setStatus(`Q${qNum || '?'}/${TOTAL_QUESTIONS}: retried ${answer}`, '#f5b942');
          }
        }
        return;
      }

      const answer = evalMath(q.expr);
      if (answer === null) {
        lastKey = key;
        setStatus(`Can't solve: ${q.raw}`, '#ef4444');
        return;
      }

      const target = findAnswerElement(answer, q.el);
      if (!target) {
        setStatus(`Q${qNum || '?'}: ${q.expr} = ${answer} (waiting)`, '#3b82f6');
        return;
      }

      lastKey = key;
      retriedForKey = false;
      lastClickAt = Date.now();
      clearTimeout(pendingTimer);

      setStatus(`Q${qNum || '?'}/${TOTAL_QUESTIONS}: ${q.expr} = ${answer}`, '#3b82f6');
      pendingTimer = setTimeout(() => {
        if (!enabled || finished) return;
        const liveTarget = findAnswerElement(answer, q.el) || target;
        smartClick(liveTarget);
        setStatus(`Q${qNum || '?'}/${TOTAL_QUESTIONS}: ${answer} ✓`, '#22c55e');
      }, CLICK_DELAY_MS);
    }

    const intervalId = setInterval(tick, POLL_MS);
    setStatus(autoStart ? 'Ready — watching...' : 'Ready — click Start Task', '#f5b942');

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
