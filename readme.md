# QuickTranslator（浏览器扩展）

划词翻译：选中文本后出现「翻译」按钮，或使用快捷键（默认 `Ctrl+Shift+T` / Mac `⌘⇧T`），最多 500 字。

## 商店上架：用户自带 DeepSeek Key（推荐、零服务器）

适合：**不在扩展里放你的 Key**，由每位用户在选项页填写 [DeepSeek](https://platform.deepseek.com) 上自己申请的 API Key。

**发布前检查：**

1. **`extension/background.js`** 中 **`DEEPSEEK_BUILTIN_KEY`、`TRANSLATE_PROXY_BASE`、`TRANSLATE_PROXY_SECRET`** 均为空字符串（不要提交真实密钥）。
2. 商店说明与隐私政策中写明：用户需自行提供 DeepSeek Key；Key 存储在用户浏览器本地，用于请求 `api.deepseek.com`，**不经过扩展作者的服务器**（若你未部署代理，如实写即可）。
3. 打包 **`extension`** 目录为 zip，按 Chrome / Edge / Firefox 商店流程提交。

安装后用户操作：打开扩展 **选项** → 选择「DeepSeek」→ 粘贴自己的 API Key → 保存。

翻译行为：面向技术文档，**Python、C++** 等语言名与常见技术词尽量保留英文写法。

---

## 可选：发布者自建代理（代用户付 DeepSeek）

若你希望用户**不填 Key**、由你在服务器上保存 `DEEPSEEK_API_KEY`，可使用本仓库 **`proxy/`**，并在扩展中配置「翻译代理」或 `TRANSLATE_PROXY_BASE`（详见下文旧版说明或代码注释）。需在 `manifest.json` 的 `host_permissions` 中加入你的代理 HTTPS 域名。

本地调试代理：

```bash
cd proxy && pip install -r requirements.txt
# 设置环境变量 DEEPSEEK_API_KEY 后：
uvicorn main:app --host 127.0.0.1 --port 8787
```

扩展选项「翻译代理」可填 `http://127.0.0.1:8787`；manifest 已包含本机 HTTP 权限。

---

## 安装（开发）

Chrome / Edge：`chrome://extensions` → 开发者模式 → 加载已解压的 `extension` 目录。

## 项目结构

- `extension/` — 浏览器扩展  
- `proxy/` — 可选：DeepSeek 翻译代理（Python）
