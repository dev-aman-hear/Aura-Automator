(() => {
  'use strict';

  // Built-in Aura Automator solver for CHKU Coins Bot Mini App (no Tampermonkey needed)
  if (!location.hostname.includes('cheeeeku-x-other.vercel.app')) return;
  if (window.__auraChkuCleanup) window.__auraChkuCleanup();

  const POLL_MS = 120;
  const CLICK_DELAY_MS = 180;
  const RETRY_AFTER_MS = 1000;
  const TOTAL_QUESTIONS = 69;

  let enabled = true;
  let autoStart = true;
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
      finished = false;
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

    function getProgress() {
      const exact = document.getElementById('taskProgressText');
      if (exact) {
        const m = (exact.textContent || '').trim().match(/^(\d+)\s*\/\s*(\d+)$/);
        if (m) return { done: Number(m[1]), total: Number(m[2]) };
      }
      const els = document.querySelectorAll('div, span, p');
      for (const el of els) {
        if (panel.contains(el) || el.children.length > 0 || !isVisible(el)) continue;
        const m = (el.textContent || '').trim().match(/^(\d+)\s*\/\s*(\d+)$/);
        if (m) return { done: Number(m[1]), total: Number(m[2]) };
      }
      return null;
    }

    function getQuestionNumber() {
      const exact = document.getElementById('questionNumber');
      if (exact) {
        const m = (exact.textContent || '').trim().match(/(\d+)/);
        if (m) return m[1];
      }
      const els = document.querySelectorAll('div, span, p, h1, h2, h3, h4, label');
      for (const el of els) {
        if (panel.contains(el) || el.children.length > 0 || !isVisible(el)) continue;
        const m = (el.textContent || '').trim().match(/^Question\s*#?\s*(\d+)$/i);
        if (m) return m[1];
      }
      return '';
    }

    function findQuestion() {
      const exact = document.getElementById('questionText');
      if (exact && isVisible(exact)) {
        const raw = (exact.textContent || '').trim();
        const exprPattern = /^[(\d\s+\-*/×✕✖÷−–—%^.)xX]+=\s*\??$/;
        if (raw && exprPattern.test(raw)) {
          const expr = normalizeExpr(raw);
          if (/[+\-*/%^]/.test(expr)) return { raw, expr, el: exact };
        }
      }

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
      // 1. Exact Mini App answer buttons (#optionsGrid .option-btn)
      const exactBtns = document.querySelectorAll('#optionsGrid .option-btn');
      for (const btn of exactBtns) {
        if (btn.disabled || !isVisible(btn)) continue;
        if (isNumericMatch(btn.textContent, answer)) return btn;
      }

      // 2. Generic button fallback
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
        const isClickable = style.cursor === 'pointer' || (parentStyle && parentStyle.cursor === 'pointer');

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
      const exact = document.getElementById('taskStartBtn');
      if (exact && !exact.disabled && isVisible(exact) && /start\s*task/i.test(exact.textContent || '')) {
        return exact;
      }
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
          setStatus(`DONE ${prog.done}/${prog.total} ✓`, '#10b981');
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
          setStatus('Starting task...', '#38bdf8');
        } else if (!autoStart) {
          setStatus('Click Start Task', '#f59e0b');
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
            setStatus(`Q${qNum || '?'}/${TOTAL_QUESTIONS}: retry ${answer}`, '#f59e0b');
          }
        }
        return;
      }

      const answer = evalMath(q.expr);
      if (answer === null) {
        lastKey = key;
        setStatus(`Skip: ${q.raw}`, '#ef4444');
        return;
      }

      const target = findAnswerElement(answer, q.el);
      if (!target) {
        setStatus(`Q${qNum || '?'}: ${answer} (wait)`, '#38bdf8');
        return;
      }

      lastKey = key;
      retriedForKey = false;
      lastClickAt = Date.now();
      clearTimeout(pendingTimer);

      setStatus(`Q${qNum || '?'}/${TOTAL_QUESTIONS}: ${q.expr} = ${answer}`, '#38bdf8');
      pendingTimer = setTimeout(() => {
        if (!enabled || finished) return;
        const liveTarget = findAnswerElement(answer, q.el) || target;
        smartClick(liveTarget);
        setStatus(`Q${qNum || '?'}/${TOTAL_QUESTIONS}: ${answer} ✓`, '#10b981');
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
