#!/usr/bin/env node
// Proxy: translates Claude Code auth + model names for GPUGeek
import { createServer } from "http";
import { request as httpsRequest } from "https";

const PORT = 18080;
const TARGET = "api.gpugeek.com";
// Set your GPUGeek API key as environment variable: export GPUGEEK_API_KEY="your-key"
const GPUGEEK_KEY = process.env.GPUGEEK_API_KEY;

// Map Claude Code model names → GPUGeek model names
const MODEL_MAP = {
  "claude-opus-4-6":            "Vendor2/Claude-4.6-opus",
  "claude-sonnet-4-6":          "Vendor2/Claude-4.5-Sonnet",
  "claude-haiku-4-5-20251001":  "Vendor2/Claude-4.5-Sonnet",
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
    body = rewriteModel(body);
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
