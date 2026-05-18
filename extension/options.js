const DEFAULTS = {
  targetLang: "zh-CN",
  translationService: "deepseek",
  translateProxyBase: "",
  deepseekApiKey: "",
  theme: "light",
  fontSizeIndex: 1,
  shortcutPreset: "Ctrl+Shift+T",
};

function $(id) {
  return document.getElementById(id);
}

function setStatus(text, isErr) {
  const el = $("status");
  el.textContent = text || "";
  el.classList.toggle("err", !!isErr);
}

async function refreshShortcutDisplay() {
  try {
    const cmds = await chrome.commands.getAll();
    const c = cmds.find((x) => x.name === "translate-selection");
    $("shortcutCurrent").textContent = c?.shortcut || "（未绑定，请到扩展快捷键页设置）";
  } catch {
    $("shortcutCurrent").textContent = "—";
  }
}

function isFirefox() {
  return typeof browser !== "undefined" && browser.runtime?.id;
}

function initShortcutHint() {
  const span = $("shortcutPageHint");
  if (isFirefox()) {
    span.textContent = "about:addons → 齿轮 → 管理扩展快捷键";
  }
}

async function load() {
  initShortcutHint();
  const stored = await chrome.storage.sync.get(DEFAULTS);
  $("targetLang").value = stored.targetLang;
  $("translationService").value = stored.translationService;
  $("translateProxyBase").value = stored.translateProxyBase || "";
  $("deepseekApiKey").value = stored.deepseekApiKey || "";
  const themeEl = document.querySelector(
    `input[name="theme"][value="${stored.theme}"]`
  );
  if (themeEl) themeEl.checked = true;
  else document.querySelector('input[name="theme"][value="light"]').checked = true;
  const fsEl = document.querySelector(
    `input[name="fontSize"][value="${String(stored.fontSizeIndex)}"]`
  );
  if (fsEl) fsEl.checked = true;
  else document.querySelector('input[name="fontSize"][value="1"]').checked = true;

  const preset = stored.shortcutPreset || DEFAULTS.shortcutPreset;
  const sel = $("shortcutPreset");
  let matched = false;
  for (let i = 0; i < sel.options.length; i++) {
    if (sel.options[i].value === preset) {
      sel.selectedIndex = i;
      matched = true;
      break;
    }
  }
  if (!matched) {
    sel.value = DEFAULTS.shortcutPreset;
  }

  await refreshShortcutDisplay();
}

document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setStatus("");

  const targetLang = $("targetLang").value;
  const translationService = $("translationService").value;
  const theme = document.querySelector('input[name="theme"]:checked')?.value || "light";
  const fontSizeIndex = parseInt(
    document.querySelector('input[name="fontSize"]:checked')?.value || "1",
    10
  );
  const shortcutPreset = $("shortcutPreset").value;
  const translateProxyBase = $("translateProxyBase").value.trim();
  const deepseekApiKey = $("deepseekApiKey").value.trim();

  await chrome.storage.sync.set({
    targetLang,
    translationService,
    translateProxyBase,
    deepseekApiKey,
    theme,
    fontSizeIndex,
    shortcutPreset,
  });

  try {
    await chrome.commands.update({
      name: "translate-selection",
      shortcut: shortcutPreset,
    });
    setStatus("已保存。");
  } catch (err) {
    setStatus(
      "设置已保存，但快捷键未能更新（可能被系统占用或不支持该组合）。请到扩展快捷键页面手动设置。 " +
        (err?.message || String(err)),
      true
    );
  }

  await refreshShortcutDisplay();
});

load().catch((err) => setStatus(String(err), true));
