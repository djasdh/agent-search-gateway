import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { cwd } from "node:process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CapabilitySearchResult } from "../src/capabilities/catalog.js";
import { createFetchService } from "../src/fetch/service.js";
import type { NativeFetchProvider } from "../src/fetch/providers/native.js";
import { createPythonBridge } from "../src/python/bridge.js";
import { runPython } from "../src/python/runner.js";
import type { SearchService } from "../src/search/service-types.js";
import type { Settings } from "../src/settings/index.js";
import { createSourceState } from "../src/sources/state.js";
import { createSilentLogger } from "./helpers/logger.js";
import {
  deepMerge,
  fetchServiceDeps,
  makeSecrets,
  makeSettings,
  type DeepPartial,
} from "./helpers/settings.js";

const PYTHON = process.env.PYTHON?.trim() || "python3";
const LONG_PAD = "长".repeat(25000);
const LONG_JSON =
  `{"id":12345678901234567890,"big":1.234567890123456789,"dup":1,"dup":2,` +
  `"pad":"${LONG_PAD}","items":[${Array.from({ length: 500 }, (_, i) => `{"n":${i}}`).join(",")}]}`;
const OVERSIZE_JSON = `{"data":"${"a".repeat(1_100_000)}"}`;

const routes: Record<string, { contentType: string; body: string }> = {
  "/json-small": {
    contentType: "application/json; charset=utf-8",
    body: '{"b":1,"a":[1,2]}',
  },
  "/json-long": {
    contentType: "application/json; charset=utf-8",
    body: LONG_JSON,
  },
  "/json-oversize": {
    contentType: "application/json; charset=utf-8",
    body: OVERSIZE_JSON,
  },
  "/plain": {
    contentType: "text/plain; charset=utf-8",
    body: '{"looks":"json"}',
  },
  "/fenced-text": {
    contentType: "text/plain; charset=utf-8",
    body: '```json\n{"a":1}\n```',
  },
  "/html": {
    contentType: "text/html; charset=utf-8",
    body: "<html><body><h1>标题</h1><p>不是 JSON</p></body></html>",
  },
  "/bad-json": {
    contentType: "application/json",
    body: '{"broken":',
  },
};

let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const route = routes[path];
    if (!route) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": route.contentType });
    res.end(route.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function createRealBridge(overrides: DeepPartial<Settings> = {}) {
  const settings = makeSettings(deepMerge({
    fetch: {
      timeout_ms: 5000,
      max_bytes: 5 * 1024 * 1024,
      block_private_ips: false,
      private_ip_exempt_cidrs: [],
      max_output_chars: 20000,
    },
    flaresolverr: { enabled: false },
    browser: { enabled: false },
  }, overrides));
  const deps = fetchServiceDeps(settings);
  const fetchService = createFetchService(deps, createSilentLogger());
  const state = createSourceState();
  const bridge = createPythonBridge({
    search: (async () => ({ ok: true, text: "", results: [] })) as SearchService["search"],
    fetch: (params) => fetchService.fetch(params),
    resolve: (ref, params) => fetchService.resolve(ref, params),
    discover: async () => ({
      page: 1,
      page_size: 10,
      total: 0,
      total_pages: 1,
      results: [],
    }) as CapabilitySearchResult,
    publish: async () => ({ ref: "file@test" }),
  });
  return { bridge, state, settings };
}

async function runPy(
  bridge: ReturnType<typeof createRealBridge>["bridge"],
  code: string,
) {
  return runPython({
    executable: PYTHON,
    cwd: cwd(),
    code,
    timeoutMs: 20_000,
    call: (method, params, signal) => bridge(method, params, signal),
  });
}

function expectPyOk(result: Awaited<ReturnType<typeof runPy>>, stdout: string): void {
  expect(result, result.stderr).toEqual({ exitCode: 0, stdout, stderr: "" });
}

describe("Python 真实网关桥接：JSON 结构化读取", () => {
  it("默认 fetch 对超过 20k 的真实 JSON 返回完整无围栏 text，可直接 json.loads 且保留原文精度", async () => {
    const { bridge, state } = createRealBridge();
    try {
      const url = `${base}/json-long`;
      const result = await runPy(bridge, [
        "import json",
        "from asg import fetch",
        `out = fetch(${JSON.stringify(url)})`,
        "assert '```' not in out['text'], out['text'][:80]",
        "assert len(out['text']) > 20000, len(out['text'])",
        "assert out['offset'] == 0 and out['next_offset'] is None and out['truncated'] is False, out",
        "assert '\"dup\":1,\"dup\":2' in out['text']",
        "value = json.loads(out['text'])",
        "assert value['id'] == 12345678901234567890, value['id']",
        "assert value['pad'] == '长' * 25000 and len(value['items']) == 500",
        `cached = fetch(${JSON.stringify(url)}, format="json")`,
        "assert cached['id'] == 12345678901234567890 and cached['dup'] == 2",
        `zero = fetch(${JSON.stringify(url)}, offset=0)`,
        "assert zero['text'] == out['text'] and zero['next_offset'] is None",
        `zero_json = fetch(${JSON.stringify(url)}, format="json", offset=0)`,
        "assert zero_json['id'] == 12345678901234567890",
        "print('default_long_json_ok')",
      ].join("\n"));
      expectPyOk(result, "default_long_json_ok\n");
    } finally {
      state.close();
    }
  });

  it("format='json' 返回完整解析值且不重复携带 text，web@ 同样可用", async () => {
    const { bridge, state } = createRealBridge();
    try {
      const url = `${base}/json-long`;
      const result = await runPy(bridge, [
        "import json",
        "from asg import fetch",
        `value = fetch(${JSON.stringify(url)}, format="json")`,
        "assert isinstance(value, dict) and 'text' not in value and 'raw' not in value, value",
        "assert value['id'] == 12345678901234567890, value['id']",
        "assert value['dup'] == 2 and len(value['items']) == 500",
        "assert value['pad'] == '长' * 25000",
        `web = fetch(${JSON.stringify(`web@${url}`)}, format="json")`,
        "assert web == value",
        `default_web = fetch(${JSON.stringify(`web@${url}`)})`,
        "assert json.loads(default_web['text']) == value",
        "assert '```' not in default_web['text']",
        "print('format_json_ok')",
      ].join("\n"));
      expectPyOk(result, "format_json_ok\n");
    } finally {
      state.close();
    }
  });

  it("指定 max_chars 或非零 offset 保持 JSON 原有围栏分页续读契约", async () => {
    const { bridge, state } = createRealBridge();
    try {
      const url = `${base}/json-long`;
      const result = await runPy(bridge, [
        "from asg import fetch",
        `full = fetch(${JSON.stringify(url)}, max_chars=200000)`,
        `first = fetch(${JSON.stringify(url)}, max_chars=500)`,
        `second = fetch(${JSON.stringify(url)}, offset=first['next_offset'], max_chars=500)`,
        "assert full['text'].startswith('```json\\n'), full['text'][:20]",
        "assert first['text'].startswith('```json\\n') and first['truncated'] is True",
        "assert first['next_offset'] == 500",
        "assert first['text'] + second['text'] == full['text'][:1000]",
        "print('explicit_pagination_ok')",
      ].join("\n"));
      expectPyOk(result, "explicit_pagination_ok\n");
    } finally {
      state.close();
    }
  });

  it("格式与来源错误可区分：非 JSON、非法 JSON、未完整读取、超过桥接上限", async () => {
    const { bridge, state } = createRealBridge();
    const incomplete = createRealBridge({ fetch: { max_bytes: 64 } });
    try {
      const urlSmall = `${base}/json-small`;
      const urlPlain = `${base}/plain`;
      const urlFenced = `${base}/fenced-text`;
      const urlHtml = `${base}/html`;
      const urlBad = `${base}/bad-json`;
      const urlBig = `${base}/json-oversize`;
      const urlLong = `${base}/json-long`;
      const code = [
        "import json",
        "from asg import fetch",
        "def code_of(fn):",
        "    try:",
        "        fn()",
        "    except AsgError as exc:",
        "        return exc.code",
        "    raise AssertionError('未失败')",
        `assert code_of(lambda: fetch(${JSON.stringify(urlPlain)}, format="json")) == 'FETCH_JSON_NOT_JSON'`,
        `fenced = fetch(${JSON.stringify(urlFenced)})`,
        "assert fenced['text'] == '```json\\n{\"a\":1}\\n```', fenced['text']",
        `assert code_of(lambda: fetch(${JSON.stringify(urlFenced)}, format="json")) == 'FETCH_JSON_NOT_JSON'`,
        `assert code_of(lambda: fetch(${JSON.stringify(urlHtml)}, format="json")) == 'FETCH_JSON_NOT_JSON'`,
        `assert code_of(lambda: fetch(${JSON.stringify(urlBad)}, format="json")) == 'FETCH_JSON_INVALID'`,
        `assert code_of(lambda: fetch(${JSON.stringify(urlBig)}, format="json")) == 'FETCH_JSON_TOO_LARGE'`,
        "for call in (",
        `    lambda: fetch(${JSON.stringify(urlSmall)}, format="json", max_chars=10),`,
        `    lambda: fetch(${JSON.stringify(urlSmall)}, format="json", offset=1),`,
        `    lambda: fetch("book@123", format="json"),`,
        "):",
        "    try:",
        "        call()",
        "    except ValueError:",
        "        pass",
        "    else:",
        "        raise AssertionError('format=json 与分页/非 web 对象组合未拒绝')",
        "print('error_codes_ok')",
      ].join("\n");
      expectPyOk(await runPy(bridge, code), "error_codes_ok\n");

      const incompleteCode = [
        "from asg import fetch",
        "try:",
        `    fetch(${JSON.stringify(urlLong)}, format="json")`,
        "except AsgError as exc:",
        "    assert exc.code == 'FETCH_JSON_INCOMPLETE', exc.code",
        "else:",
        "    raise AssertionError('截断 JSON 未失败')",
        "print('incomplete_ok')",
      ].join("\n");
      expectPyOk(await runPy(incomplete.bridge, incompleteCode), "incomplete_ok\n");
    } finally {
      state.close();
      incomplete.state.close();
    }
  });

  it("来源只返回转换后文本时明确报 FETCH_JSON_UNSUPPORTED，并提示指定内置来源或发现来源", async () => {
    const settings = makeSettings({
      fetch: {
        timeout_ms: 5000,
        max_bytes: 5 * 1024 * 1024,
        block_private_ips: false,
        private_ip_exempt_cidrs: [],
      },
      flaresolverr: { enabled: false },
      browser: { enabled: false },
    });
    const deps = fetchServiceDeps(settings);
    const state = createSourceState();
    const provider: NativeFetchProvider = {
      id: "native:tavily",
      displayName: "转换文本源",
      enabled: true,
      available: true,
      timeoutMs: 1000,
      fetch: async () => ({ ok: true, text: '{"converted":true}' }),
    };
    deps.native = {
      settings,
      secrets: makeSecrets(),
      state,
      providers: [provider],
    };
    const fetchService = createFetchService(deps, createSilentLogger());
    const bridge = createPythonBridge({
      search: (async () => ({ ok: true, text: "", results: [] })) as SearchService["search"],
      fetch: (params) => fetchService.fetch(params),
      resolve: (ref, params) => fetchService.resolve(ref, params),
      discover: async () => ({
        page: 1,
        page_size: 10,
        total: 0,
        total_pages: 1,
        results: [],
      }) as CapabilitySearchResult,
      publish: async () => ({ ref: "file@test" }),
    });
    try {
      const result = await runPy(bridge, [
        "from asg import fetch",
        `try:`,
        `    fetch(${JSON.stringify(`${base}/json-small`)}, format="json")`,
        "except AsgError as exc:",
        "    assert exc.code == 'FETCH_JSON_UNSUPPORTED', exc.code",
        "    assert 'discover' in str(exc) and 'builtin:web' in str(exc), str(exc)",
        "else:",
        "    raise AssertionError('转换文本源未报不支持')",
        "print('unsupported_ok')",
      ].join("\n"));
      expectPyOk(result, "unsupported_ok\n");
    } finally {
      state.close();
    }
  });
});
