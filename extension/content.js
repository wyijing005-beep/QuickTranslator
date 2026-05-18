(function () {
  const HOST_ID = "quick-translator-host";
  const MAX_CHARS = 500;

  const FONT_SIZES = ["12px", "14px", "16px"];

  const SPEECH_LANG = {
    en: "en-US",
    "zh-CN": "zh-CN",
    ja: "ja-JP",
    ko: "ko-KR",
    fr: "fr-FR",
    es: "es-ES",
  };

  let shadow;
  let els = {};
  let fabVisible = false;
  let hideFabTimer = null;

  function speechLangForCode(code) {
    if (!code || code === "auto") return "en-US";
    const c = String(code).toLowerCase();
    if (c.startsWith("zh")) return "zh-CN";
    if (c.startsWith("en")) return "en-US";
    if (c.startsWith("ja")) return "ja-JP";
    if (c.startsWith("ko")) return "ko-KR";
    if (c.startsWith("fr")) return "fr-FR";
    if (c.startsWith("es")) return "es-ES";
    return SPEECH_LANG[code] || "en-US";
  }

  function getHost() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement("div");
      host.id = HOST_ID;
      host.setAttribute("data-quick-translator", "1");
      host.style.cssText =
        "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:visible;";
      (document.documentElement || document.body).appendChild(host);
      shadow = host.attachShadow({ mode: "open" });
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = chrome.runtime.getURL("panel.css");
      shadow.appendChild(link);
      const wrap = document.createElement("div");
      wrap.className = "qt-wrap";
      wrap.innerHTML = `
        <button type="button" class="qt-fab" id="qt-fab" style="display:none;pointer-events:auto;" aria-label="翻译">翻译</button>
        <div class="qt-backdrop" id="qt-backdrop" style="display:none;pointer-events:auto;"></div>
        <div class="qt-panel" id="qt-panel" style="display:none;pointer-events:auto;">
          <div class="qt-header">
            <span class="qt-title">QuickTranslator</span>
            <div class="qt-header-actions">
              <button type="button" class="qt-btn" id="qt-font" title="字体大小">A</button>
              <button type="button" class="qt-btn" id="qt-copy" title="复制译文">复制</button>
              <button type="button" class="qt-btn" id="qt-speak-src" title="朗读原文">读原文</button>
              <button type="button" class="qt-btn" id="qt-speak-tgt" title="朗读译文">读译文</button>
              <button type="button" class="qt-btn qt-btn-close" id="qt-close" title="关闭">×</button>
            </div>
          </div>
          <div class="qt-body" id="qt-body">
            <div class="qt-loading" id="qt-loading">翻译中…</div>
          </div>
          <div class="qt-footer" id="qt-footer"></div>
        </div>
      `;
      shadow.appendChild(wrap);
      els = {
        fab: wrap.querySelector("#qt-fab"),
        backdrop: wrap.querySelector("#qt-backdrop"),
        panel: wrap.querySelector("#qt-panel"),
        body: wrap.querySelector("#qt-body"),
        footer: wrap.querySelector("#qt-footer"),
        loading: wrap.querySelector("#qt-loading"),
        fontBtn: wrap.querySelector("#qt-font"),
        copyBtn: wrap.querySelector("#qt-copy"),
        speakSrc: wrap.querySelector("#qt-speak-src"),
        speakTgt: wrap.querySelector("#qt-speak-tgt"),
        closeBtn: wrap.querySelector("#qt-close"),
      };
      els.fab.addEventListener("click", onFabClick);
      els.backdrop.addEventListener("click", closePanel);
      els.closeBtn.addEventListener("click", closePanel);
      els.fontBtn.addEventListener("click", cycleFontSize);
      els.copyBtn.addEventListener("click", onCopy);
      els.speakSrc.addEventListener("click", () => speakStored("src"));
      els.speakTgt.addEventListener("click", () => speakStored("tgt"));
    }
    return document.getElementById(HOST_ID);
  }

  let stored = { sourceText: "", translatedText: "", detectedLang: "auto", targetLang: "zh-CN" };
  let fontSizeIndex = 1;

  async function loadUiPrefs() {
    const d = await chrome.storage.sync.get({
      theme: "light",
      fontSizeIndex: 1,
    });
    fontSizeIndex =
      typeof d.fontSizeIndex === "number" && d.fontSizeIndex >= 0 && d.fontSizeIndex < FONT_SIZES.length
        ? d.fontSizeIndex
        : 1;
    applyThemeClass(d.theme === "dark" ? "dark" : "light");
    applyFontSize();
  }

  function applyThemeClass(mode) {
    if (!els.panel) return;
    els.panel.classList.remove("qt-theme-light", "qt-theme-dark");
    els.panel.classList.add(mode === "dark" ? "qt-theme-dark" : "qt-theme-light");
  }

  function applyFontSize() {
    if (!els.panel) return;
    const px = FONT_SIZES[fontSizeIndex] || "14px";
    els.panel.style.setProperty("--qt-font", px);
  }

  async function cycleFontSize() {
    fontSizeIndex = (fontSizeIndex + 1) % FONT_SIZES.length;
    await chrome.storage.sync.set({ fontSizeIndex });
    applyFontSize();
  }

  function onCopy() {
    const t = stored.translatedText || "";
    if (!t) return;
    navigator.clipboard.writeText(t).catch(() => {});
  }

  function speakStored(which) {
    const text = which === "src" ? stored.sourceText : stored.translatedText;
    if (!text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const code = which === "src" ? stored.detectedLang : stored.targetLang;
    u.lang = speechLangForCode(code);
    window.speechSynthesis.speak(u);
  }

  function setPanelPosition() {
    const p = els.panel;
    const margin = 12;
    p.style.left = "50%";
    p.style.top = "50%";
    p.style.transform = "translate(-50%, -50%)";
    p.style.right = "auto";
    const maxW = Math.min(window.innerWidth - margin * 2, 560);
    p.style.maxWidth = maxW + "px";
  }

  function showFabAt(left, top) {
    getHost();
    const fab = els.fab;
    fab.style.display = "block";
    const w = fab.offsetWidth || 64;
    const h = fab.offsetHeight || 32;
    let x = left;
    let y = top;
    x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    y = Math.max(8, Math.min(y, window.innerHeight - h - 8));
    fab.style.left = x + "px";
    fab.style.top = y + "px";
    fab.style.position = "fixed";
    fabVisible = true;
  }

  function hideFab() {
    fabVisible = false;
    if (els.fab) els.fab.style.display = "none";
  }

  function getSelectedText() {
    const a = document.activeElement;
    if (
      a &&
      (a.tagName === "TEXTAREA" ||
        (a.tagName === "INPUT" &&
          /^(text|search|url|email|tel|password)$/i.test(a.type || "")))
    ) {
      const start = a.selectionStart;
      const end = a.selectionEnd;
      if (
        typeof start === "number" &&
        typeof end === "number" &&
        start < end
      ) {
        return String(a.value).slice(start, end).trim();
      }
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return "";
    return sel.toString().trim();
  }

  function selectionInsideOurUi(sel) {
    if (!sel || sel.rangeCount === 0) return false;
    let node = sel.anchorNode;
    if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
    const root = node?.getRootNode?.();
    if (root instanceof ShadowRoot && root.host && root.host.id === HOST_ID) return true;
    while (node && node !== document.documentElement) {
      if (node.id === HOST_ID) return true;
      node = node.parentElement;
    }
    return false;
  }

  let pendingFabText = "";

  function scheduleFabCheck() {
    if (hideFabTimer) clearTimeout(hideFabTimer);
    hideFabTimer = setTimeout(updateFabForSelection, 80);
  }

  function updateFabForSelection() {
    getHost();
    if (els.panel && els.panel.style.display !== "none") {
      hideFab();
      return;
    }
    const sel = window.getSelection();
    if (selectionInsideOurUi(sel)) {
      hideFab();
      return;
    }
    const text = getSelectedText();
    if (!text || text.length > MAX_CHARS) {
      hideFab();
      return;
    }
    pendingFabText = text;
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === "TEXTAREA" ||
        (active.tagName === "INPUT" &&
          /^(text|search|url|email|tel|password)$/i.test(active.type || "")))
    ) {
      const r = active.getBoundingClientRect();
      const vw = window.innerWidth;
      const left = Math.min(r.left, vw - 72 - 12);
      showFabAt(left, r.bottom + 8);
      return;
    }
    if (!sel || sel.rangeCount === 0) {
      hideFab();
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) {
      hideFab();
      return;
    }
    const vw = window.innerWidth;
    const left = Math.min(rect.left, vw - 72 - 12);
    showFabAt(left, rect.bottom + 8);
  }

  function onFabClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const text = pendingFabText || getSelectedText();
    hideFab();
    if (text) openPanelWithTranslate(text);
  }

  function renderResult(sourceText, translated, detectedLang, targetLang) {
    stored = {
      sourceText,
      translatedText: translated,
      detectedLang: detectedLang || "auto",
      targetLang: targetLang || "zh-CN",
    };
    els.body.innerHTML = `
      <div class="qt-col">
        <div class="qt-label">原文</div>
        <div class="qt-text" id="qt-src"></div>
      </div>
      <div class="qt-col">
        <div class="qt-label">译文</div>
        <div class="qt-text" id="qt-tgt"></div>
      </div>
    `;
    els.body.querySelector("#qt-src").textContent = sourceText;
    els.body.querySelector("#qt-tgt").textContent = translated;
    els.footer.textContent = `检测到源语言: ${detectedLang || "auto"} · 目标: ${targetLang}`;
  }

  function renderError(msg) {
    els.body.innerHTML = `<div class="qt-error">${escapeHtml(msg)}</div>`;
    els.footer.textContent = "";
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function openPanelWithTranslate(text) {
    getHost();
    await loadUiPrefs();
    els.backdrop.style.display = "block";
    els.panel.style.display = "flex";
    els.panel.style.flexDirection = "column";
    setPanelPosition();
    els.body.innerHTML = `<div class="qt-loading">翻译中…</div>`;
    els.footer.textContent = "";

    const settings = await chrome.storage.sync.get({ targetLang: "zh-CN" });

    chrome.runtime.sendMessage(
      { type: "translate", text, targetLangOverride: settings.targetLang },
      (res) => {
        if (chrome.runtime.lastError) {
          renderError(chrome.runtime.lastError.message || "扩展通信失败");
          return;
        }
        if (!res || !res.ok) {
          renderError((res && res.error) || "翻译失败");
          return;
        }
        renderResult(text, res.translated, res.detectedLang, settings.targetLang);
      }
    );
  }

  function closePanel() {
    if (els.backdrop) els.backdrop.style.display = "none";
    if (els.panel) els.panel.style.display = "none";
    window.speechSynthesis.cancel();
  }

  async function showToast(msg) {
    getHost();
    await loadUiPrefs();
    els.backdrop.style.display = "block";
    els.panel.style.display = "flex";
    els.panel.style.flexDirection = "column";
    setPanelPosition();
    renderError(msg);
  }

  document.addEventListener("mouseup", scheduleFabCheck, true);
  document.addEventListener("keyup", scheduleFabCheck, true);
  document.addEventListener(
    "selectionchange",
    () => {
      scheduleFabCheck();
    },
    true
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.theme) {
      applyThemeClass(changes.theme.newValue === "dark" ? "dark" : "light");
    }
    if (changes.fontSizeIndex) {
      const v = changes.fontSizeIndex.newValue;
      if (typeof v === "number" && v >= 0 && v < FONT_SIZES.length) {
        fontSizeIndex = v;
        applyFontSize();
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "shortcut-translate") {
      const text = getSelectedText();
      if (!text) {
        void showToast("请先选中要翻译的文本（不超过 " + MAX_CHARS + " 字）");
        sendResponse({ ok: false });
        return true;
      }
      if (text.length > MAX_CHARS) {
        void showToast("选中文本超过 " + MAX_CHARS + " 字符，请缩短选区");
        sendResponse({ ok: false });
        return true;
      }
      openPanelWithTranslate(text);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  getHost();
})();
