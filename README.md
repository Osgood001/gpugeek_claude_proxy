# Claude Code via GPUGeek Proxy — Setup Guide

This guide walks through setting up Claude Code CLI to work through a GPUGeek API proxy on a Linux/WSL machine.

## Overview

Claude Code expects to talk to `api.anthropic.com` using `Authorization: Bearer <key>`. GPUGeek's API uses `x-api-key` for auth and has different model names. A small local Node.js proxy bridges the gap:

```
Claude Code  →  localhost:18080 (proxy)  →  api.gpugeek.com
               - strips Bearer auth
               - adds x-api-key header
               - rewrites model names
```

---

## Prerequisites

- **Node.js** (v18+) — the proxy is a single `.mjs` file
- **Claude Code CLI** installed (`npm install -g @anthropic-ai/claude-code`)
- A **GPUGeek API key** (get one from [gpugeek.com](https://gpugeek.com))

---

## Step 1: Create the Proxy Script

Save the following to `~/.claude/gpugeek-proxy.mjs`:

```js
#!/usr/bin/env node
// Proxy: translates Claude Code auth + model names for GPUGeek
import { createServer } from "http";
import { request as httpsRequest } from "https";

const PORT = 18080;
const TARGET = "api.gpugeek.com";
// Set your GPUGeek API key as environment variable
const GPUGEEK_KEY = process.env.GPUGEEK_API_KEY;

// Map Claude Code model names → GPUGeek model names
const MODEL_MAP = {
  "claude-opus-4-6":            "Vendor2/Claude-4.6-opus",
  "claude-sonnet-4-6":          "Vendor2/Claude-4.5-Sonnet",
  "claude-haiku-4-5-20251001":  "Vendor2/Claude-4.5-Sonnet",
  // Add more mappings as needed
};

function rewriteModel(bodyBuf) {
  try {
    const json = JSON.parse(bodyBuf.toString());
    if (json.model && MODEL_MAP[json.model]) {
      console.log(`  model: ${json.model} → ${MODEL_MAP[json.model]}`);
      json.model = MODEL_MAP[json.model];
      return Buffer.from(JSON.stringify(json));
    }
  } catch {}
  return bodyBuf;
}

createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    let body = Buffer.concat(chunks);
    console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);

    // Rewrite model name in request body
    body = rewriteModel(body);

    // Replace auth: Bearer → x-api-key
    const headers = { ...req.headers, "x-api-key": GPUGEEK_KEY };
    delete headers["authorization"];
    delete headers["host"];
    headers["host"] = TARGET;
    headers["content-length"] = body.length;

    const proxy = httpsRequest(
      { hostname: TARGET, port: 443, path: req.url, method: req.method, headers },
      (upstream) => {
        console.log(`  → ${upstream.statusCode}`);
        res.writeHead(upstream.statusCode, upstream.headers);
        upstream.pipe(res);
      }
    );
    proxy.on("error", (e) => {
      res.writeHead(502);
      res.end(`Proxy error: ${e.message}`);
    });
    proxy.end(body);
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`GPUGeek proxy listening on http://127.0.0.1:${PORT}`);
});
```

---

## Step 2: Configure `~/.bashrc`

Add the following block to the end of your `~/.bashrc`:

```bash
### Claude Code env (via GPUGeek proxy)

# Start GPUGeek proxy if not already running (translates Bearer→x-api-key)
gpugeek-proxy() {
  if lsof -ti:18080 >/dev/null 2>&1; then
    echo "GPUGeek proxy already running on :18080"
  else
    nohup node ~/.claude/gpugeek-proxy.mjs > /tmp/gpugeek-proxy.log 2>&1 &
    echo "GPUGeek proxy started on :18080 (log: /tmp/gpugeek-proxy.log)"
  fi
}
gpugeek-proxy

# Point Claude Code at the local proxy
export ANTHROPIC_BASE_URL="http://127.0.0.1:18080"
export ANTHROPIC_API_KEY="sk-placeholder-proxy-handles-auth"
```

Then reload:

```bash
source ~/.bashrc
```

---

## Step 3: Configure Claude Code Settings

Edit `~/.claude/settings.json`:

```json
{
  "env": {
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "Vendor2/Claude-4.6-Opus",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "Vendor2/Claude-4.6-Sonnet",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "Vendor2/Claude-4.6-Sonnet"
  },
  "model": "opus[1m]",
  "autoUpdatesChannel": "stable",
  "skipDangerousModePermissionPrompt": true
}
```

---

## Verification

1. **Check the proxy is running:**
   ```bash
   lsof -ti:18080  # should print a PID
   ```

2. **Check proxy logs:**
   ```bash
   tail -f /tmp/gpugeek-proxy.log
   ```

3. **Launch Claude Code:**
   ```bash
   claude
   ```
   You should see requests flowing through the proxy in the log.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `ECONNREFUSED 127.0.0.1:18080` | Proxy isn't running. Run `gpugeek-proxy` or `node ~/.claude/gpugeek-proxy.mjs` |
| `502 Proxy error` | GPUGeek API is down or key is invalid. Check `/tmp/gpugeek-proxy.log` |
| Wrong model responses | Verify `MODEL_MAP` in the proxy matches GPUGeek's current model names |
| `ANTHROPIC_API_KEY` errors | Make sure the dummy key is set: `export ANTHROPIC_API_KEY="sk-placeholder-proxy-handles-auth"` |

---

## File Summary

| File | Purpose |
|------|---------|
| `~/.claude/gpugeek-proxy.mjs` | Local proxy (Node.js) — rewrites auth & model names |
| `~/.claude/settings.json` | Claude Code config — model defaults & preferences |
| `~/.bashrc` | Auto-starts proxy, sets env vars for Claude Code |

---

_This repository is maintained for team use. Contact the team for support._
