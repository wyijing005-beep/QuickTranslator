"""
QuickTranslator 翻译代理：DeepSeek API Key 仅保存在服务器环境变量中，扩展只请求本服务。

环境变量：
  DEEPSEEK_API_KEY  必填，DeepSeek 密钥
  PROXY_SHARED_SECRET  可选；若设置，请求头须带 X-QuickTranslator-Secret: <同值>（扩展里 TRANSLATE_PROXY_SECRET）
  PORT  监听端口，默认 8787
"""

from __future__ import annotations

import os
import time
from collections import defaultdict

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

MAX_CHARS = 500
DEEPSEEK_URL = "https://api.deepseek.com/v1/chat/completions"

TARGET_NAMES = {
    "zh-CN": "Simplified Chinese",
    "en": "English",
    "ja": "Japanese",
    "ko": "Korean",
    "fr": "French",
    "es": "Spanish",
}

SYSTEM_PROMPT_TEMPLATE = """You translate text into {target_name}. Output only the translation, with no surrounding quotes or explanation.

Audience: software developers and technical readers.

Preserve without translating (keep original spelling/script):
- Programming language names: e.g. Python, C++, C, Java, Rust, Go, TypeScript, JavaScript, Kotlin, Swift, Ruby, PHP, Scala, Haskell.
- Common runtime/toolchain names when standard English: Node.js, .NET, JVM, LLVM, GCC, MSVC.
- Well-known libraries, frameworks, and platforms when usually left in English: React, Vue, Docker, Kubernetes, Git, Linux, AWS, Azure, GCP, Redis, MongoDB, PostgreSQL, etc.
- Protocols and formats often written in English: HTTP, HTTPS, WebSocket, JSON, XML, YAML, REST, gRPC, OAuth, JWT, SQL.
- File extensions and shell commands when they are universal (e.g. .py, .cpp, npm, pip).

Translate natural language (sentences, UI labels, prose). For mixed text, translate explanations but keep identifiers and language names as programmers expect in technical documentation."""

_req_times: dict[str, list[float]] = defaultdict(list)
RATE_WINDOW_SEC = 60
RATE_MAX = 60


def client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for") or request.headers.get("X-Forwarded-For")
    if xff:
        return xff.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def allow_rate(ip: str) -> bool:
    now = time.time()
    cut = now - RATE_WINDOW_SEC
    arr = [t for t in _req_times[ip] if t > cut]
    if len(arr) >= RATE_MAX:
        return False
    arr.append(now)
    _req_times[ip] = arr
    return True


app = FastAPI(title="QuickTranslator proxy")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["*"],
)


class TranslateBody(BaseModel):
    text: str = Field(..., min_length=1)
    targetLang: str = "zh-CN"


@app.post("/translate")
async def translate(body: TranslateBody, request: Request):
    shared = os.environ.get("PROXY_SHARED_SECRET", "").strip()
    if shared:
        got = (request.headers.get("x-quicktranslator-secret") or "").strip()
        if got != shared:
            raise HTTPException(status_code=401, detail="invalid secret")

    ip = client_ip(request)
    if not allow_rate(ip):
        raise HTTPException(status_code=429, detail="too many requests")

    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        raise HTTPException(status_code=500, detail="server missing DEEPSEEK_API_KEY")

    text = body.text.strip()
    if len(text) > MAX_CHARS:
        raise HTTPException(status_code=400, detail=f"text exceeds {MAX_CHARS} chars")

    target_lang = body.targetLang or "zh-CN"
    target_name = TARGET_NAMES.get(target_lang, target_lang)
    system_content = SYSTEM_PROMPT_TEMPLATE.format(target_name=target_name)

    payload = {
        "model": "deepseek-chat",
        "messages": [
            {"role": "system", "content": system_content},
            {"role": "user", "content": text},
        ],
        "temperature": 0.2,
        "max_tokens": 2048,
    }

    async with httpx.AsyncClient(timeout=60.0) as client:
        r = await client.post(
            DEEPSEEK_URL,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {key}",
            },
            json=payload,
        )

    if r.status_code != 200:
        detail = r.text
        try:
            detail = r.json().get("error", {}).get("message", detail)
        except Exception:
            pass
        raise HTTPException(status_code=502, detail=f"deepseek: {detail}")

    try:
        data = r.json()
        translated = (data.get("choices") or [{}])[0].get("message", {}).get("content") or ""
    except Exception:
        raise HTTPException(status_code=502, detail="bad upstream response")

    translated = str(translated).strip()
    if not translated:
        raise HTTPException(status_code=502, detail="empty translation")

    return {"translated": translated, "detectedLang": "auto"}


@app.get("/health")
async def health():
    return {"ok": True}
