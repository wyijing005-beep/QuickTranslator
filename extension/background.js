const MAX_CHARS = 500;

/** 商店上架（用户自带 Key）时保持为空。仅本机调试可临时填写；勿将含真实 Key 的文件提交到公开仓库。选项页中的 Key 优先。 */
const DEEPSEEK_BUILTIN_KEY = "";

/** 商店上架（用户自带 Key）时保持为空。仅发布者自建代理并代付 DeepSeek 时填写；选项页「翻译代理」优先于本常量。 */
const TRANSLATE_PROXY_BASE = "";

/** 与自建代理的 PROXY_SHARED_SECRET 对应；无代理时保持为空。 */
const TRANSLATE_PROXY_SECRET = "";

const GOOGLE_LANG = {
  en: "en",
  "zh-CN": "zh-CN",
  ja: "ja",
  ko: "ko",
  fr: "fr",
  es: "es",
};

async function translateGoogle(text, targetLang) {
  // 获取目标语言的代码，如果找不到则使用传入的原始值
  const tl = GOOGLE_LANG[targetLang] || targetLang;
  // 构建 Google 翻译 API 的请求 URL
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
    tl
  )}&dt=t&q=${encodeURIComponent(text)}`;
  // 发送请求到 Google 翻译 API
  const res = await fetch(url);
  // 如果响应不是 2xx，则抛出错误
  if (!res.ok) throw new Error(`翻译请求失败: ${res.status}`);
  // 解析响应的 JSON 数据
  const data = await res.json();
  let translated = "";
  // 检查返回的数据是否为有效的翻译数组
  if (Array.isArray(data[0])) {
    // 将所有翻译片段拼接成最终翻译结果
    for (const part of data[0]) {
      if (part && part[0]) translated += part[0];
    }
  }
  const detected = typeof data[2] === "string" ? data[2] : "auto";
  return { translated, detectedLang: detected };
}

function mapToLibre(code) {
  const m = {
    en: "en",
    "zh-CN": "zh",
    ja: "ja",
    ko: "ko",
    fr: "fr",
    es: "es",
  };
  return m[code] || code;
}

const DEEPSEEK_TARGET_NAMES = {
  "zh-CN": "Simplified Chinese",
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  es: "Spanish",
};

async function translateDeepSeek(text, targetLang, apiKey) {
  const targetName = DEEPSEEK_TARGET_NAMES[targetLang] || targetLang;
  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        {
          role: "system",
          content: `You translate text into ${targetName}. Output only the translation, with no surrounding quotes or explanation.

Audience: software developers and technical readers.

Preserve without translating (keep original spelling/script):
- Programming language names: e.g. Python, C++, C, Java, Rust, Go, TypeScript, JavaScript, Kotlin, Swift, Ruby, PHP, Scala, Haskell.
- Common runtime/toolchain names when standard English: Node.js, .NET, JVM, LLVM, GCC, MSVC.
- Well-known libraries, frameworks, and platforms when usually left in English: React, Vue, Docker, Kubernetes, Git, Linux, AWS, Azure, GCP, Redis, MongoDB, PostgreSQL, etc.
- Protocols and formats often written in English: HTTP, HTTPS, WebSocket, JSON, XML, YAML, REST, gRPC, OAuth, JWT, SQL.
- File extensions and shell commands when they are universal (e.g. .py, .cpp, npm, pip).

Translate natural language (sentences, UI labels, prose). For mixed text, translate explanations but keep identifiers and language names as programmers expect in technical documentation.`,
        },
        { role: "user", content: text },
      ],
      temperature: 0.2,
      max_tokens: 2048,
    }),
  });
  const raw = await res.text();
  if (!res.ok) {
    let detail = raw;
    try {
      const j = JSON.parse(raw);
      detail = j.error?.message || raw;
    } catch {
      /* use raw */
    }
    throw new Error(`DeepSeek 请求失败 (${res.status}): ${detail}`);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("DeepSeek 返回非 JSON");
  }
  const translated = String(data.choices?.[0]?.message?.content ?? "").trim();
  if (!translated) throw new Error("DeepSeek 返回空内容");
  return { translated, detectedLang: "auto" };
}

function normalizeProxyBase(base) {
  const s = String(base || "").trim();
  if (!s) return "";
  return s.replace(/\/$/, "");
}

async function translateViaProxy(text, targetLang, baseUrl) {
  const root = normalizeProxyBase(baseUrl);
  const url = `${root}/translate`;
  const headers = { "Content-Type": "application/json" };
  const secret = String(TRANSLATE_PROXY_SECRET || "").trim();
  if (secret) headers["X-QuickTranslator-Secret"] = secret;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ text, targetLang }),
  });
  const raw = await res.text();
  if (!res.ok) {
    let detail = raw;
    try {
      const j = JSON.parse(raw);
      detail = Array.isArray(j.detail) ? JSON.stringify(j.detail) : j.detail || j.error || raw;
    } catch {
      /* use raw */
    }
    throw new Error(`翻译代理失败 (${res.status}): ${detail}`);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("翻译代理返回非 JSON");
  }
  const translated = String(data.translated ?? "").trim();
  if (!translated) throw new Error("翻译代理返回空内容");
  return { translated, detectedLang: data.detectedLang || "auto" };
}

async function translateLibre(text, targetLang) {
  const target = mapToLibre(targetLang);
  const res = await fetch("https://libretranslate.com/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: text,
      source: "auto",
      target,
      format: "text",
    }),
  });
  if (!res.ok) throw new Error(`LibreTranslate 失败: ${res.status}`);
  const data = await res.json();
  return {
    translated: data.translatedText || "",
    detectedLang: data.detectedLanguage?.language || "auto",
  };
}

async function getSettings() {
  const d = await chrome.storage.sync.get({
    targetLang: "zh-CN",
    translationService: "deepseek",
    deepseekApiKey: "",
    translateProxyBase: "",
  });
  return d;
}

function isNetworkFailure(err) {
  const msg = String(err?.message || err || "");
  if (msg === "Failed to fetch") return true;
  if (err?.name === "TypeError" && /fetch|Failed to fetch|network|load failed/i.test(msg)) {
    return true;
  }
  return false;
}

function formatTranslateError(err) {
  const raw = String(err?.message || err || "翻译失败");
  if (isNetworkFailure(err) || raw === "Failed to fetch") {
    return "无法连接翻译服务（常见于网络限制或 Google 不可用）。已自动尝试备用接口；若仍失败，请在扩展设置中切换「翻译服务」或检查网络/代理。";
  }
  return raw;
}

async function translateWithFallback(text, targetLang, preferred) {
  const primary =
    preferred === "libretranslate"
      ? () => translateLibre(text, targetLang)
      : () => translateGoogle(text, targetLang);
  const secondary =
    preferred === "libretranslate"
      ? () => translateGoogle(text, targetLang)
      : () => translateLibre(text, targetLang);
  try {
    return await primary();
  } catch (e) {
    if (!isNetworkFailure(e)) throw e;
    return await secondary();
  }
}

function resolveDeepseekKey(storedKey) {
  const fromOptions = String(storedKey || "").trim();
  if (fromOptions) return fromOptions;
  return String(DEEPSEEK_BUILTIN_KEY || "").trim();
}

async function translatePipeline(text, targetLang, preferred, deepseekApiKey, translateProxyBase) {
  if (preferred === "deepseek") {
    const proxyBase =
      normalizeProxyBase(translateProxyBase) || normalizeProxyBase(TRANSLATE_PROXY_BASE);
    if (proxyBase) {
      try {
        return await translateViaProxy(text, targetLang, proxyBase);
      } catch (e) {
        if (!isNetworkFailure(e)) throw e;
        try {
          return await translateGoogle(text, targetLang);
        } catch (e2) {
          if (!isNetworkFailure(e2)) throw e2;
          return await translateLibre(text, targetLang);
        }
      }
    }
    const key = resolveDeepseekKey(deepseekApiKey);
    if (!key) {
      throw new Error(
        "请配置翻译：在选项页填写「翻译代理」地址，或填写 DeepSeek API Key（亦可在 background.js 中设置 TRANSLATE_PROXY_BASE / DEEPSEEK_BUILTIN_KEY）。"
      );
    }
    try {
      return await translateDeepSeek(text, targetLang, key);
    } catch (e) {
      if (!isNetworkFailure(e)) throw e;
      try {
        return await translateGoogle(text, targetLang);
      } catch (e2) {
        if (!isNetworkFailure(e2)) throw e2;
        return await translateLibre(text, targetLang);
      }
    }
  }
  return translateWithFallback(text, targetLang, preferred);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "translate") {
    (async () => {
      try {
        const text = String(message.text || "").trim();
        if (!text) {
          sendResponse({ ok: false, error: "没有可翻译的文本" });
          return;
        }
        if (text.length > MAX_CHARS) {
          sendResponse({
            ok: false,
            error: `文本超过 ${MAX_CHARS} 字符，请缩短选区`,
          });
          return;
        }
        const { targetLang, translationService, deepseekApiKey, translateProxyBase } =
          await getSettings();
        const tl = message.targetLangOverride || targetLang;
        const svc = message.serviceOverride || translationService;
        const result = await translatePipeline(text, tl, svc, deepseekApiKey, translateProxyBase);
        sendResponse({ ok: true, ...result });
      } catch (e) {
        sendResponse({
          ok: false,
          error: formatTranslateError(e),
        });
      }
    })();
    return true;
  }
  return false;
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== "translate-selection") return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { type: "shortcut-translate" }).catch(() => {});
  });
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id) {
    chrome.runtime.openOptionsPage();
  }
});
