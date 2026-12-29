/** 网关共享的 Python MCP 工具：HTTP /mcp 与 `asg python --mcp` 复用同一注册与执行契约。 */
import process from "node:process";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { GATEWAY_VERSION } from "../version.js";
import { MAX_TIMEOUT_MS, type PythonRunResult } from "./runner.js";
import { createPythonSession, REQUIREMENT_PATTERN, TIMEOUT_MS, type PythonSession } from "./session.js";

const PYTHON_DESCRIPTION =
  "用 Python 联网搜索、读取专业数据并在本地计算。内置函数无需导入，仅 print 所需结果和来源。\n\n" +
  "指定平台、专业数据或多源任务：第一次调用先用 discover(平台名或业务短语) 查本地能力。缺少合适能力时，主动在同一脚本查仓库，先于猜 API 或手写爬虫：\n" +
  "rows = discover('历史天气', repository=True, group_by='adapter', limit=3)['results']\n" +
  "for a in rows: print(a['adapterId'], a['verification'], a['requires'], [c['capability'].get('refSyntax') for c in a['capabilities']])\n" +
  "按任务替换查询词。未加载时 available=False 不代表不能安装。核对 capabilities 和依赖，优先已验证、无需额外凭据的匹配项；按需 install(选中的单条仓库记录)，不要盲装首项。检查回执 availability（full/partial/none）和 missing，按 refSyntax 或 examples 构造引用，用 fetch(ref)['data'] 实际取数。没有合适适配器或调用失败时改用官方 API。枚举仓库用 discover(repository=True, group_by='adapter')。\n\n" +
  "普通搜索直接用 search('关键词', limit=5)['results']；已知 URL 或 ref 直接 fetch(target)。网页读 ['text']；JSON API 用 fetch(url, format='json') 直接得到 Python 值，无需 json.loads。需要原始响应可指定 source='builtin:web'。\n" +
  "其他内置函数：resolve、publish、fuzzy_search、fuzzy_match、parse_text。用 help(函数名) 查用法。每次调用使用独立解释器，以网关或 CLI 用户权限运行，非沙箱。HTTP 临时目录调用后清理，需保留的文件用 publish()。非零退出仍为 isError=false，检查 structuredContent 的 exit_code、stdout、stderr。";

const pythonInputSchema = z.strictObject({
  code: z.string().describe("Python 源码"),
  packages: z
    .array(z.string().regex(REQUIREMENT_PATTERN, "包声明仅接受 name 或 name==version"))
    .optional()
    .describe("额外 Python 依赖列表，每项为 name 或 name==version。首次安装可能联网，pip 安装超时 30 秒，安装结果缓存于 data/python/ 并自动复用。可通过 ASG_PYTHON_WHEELHOUSE 配置离线安装。"),
  timeout_ms: z
    .number()
    .int()
    .min(1)
    .max(MAX_TIMEOUT_MS)
    .optional()
    .describe(`执行超时时间（毫秒），默认 ${TIMEOUT_MS}，可按需调整。`),
});
const pythonOutputSchema = z.strictObject({
  stdout: z.string(),
  stderr: z.string(),
  exit_code: z.number().int(),
  truncated: z.boolean().optional(),
  total_chars: z.number().int().min(0).optional(),
  returned_chars: z.number().int().min(0).optional(),
  stdout_truncated: z.boolean().optional(),
  stdout_total_chars: z.number().int().min(0).optional(),
  stdout_returned_chars: z.number().int().min(0).optional(),
  stderr_truncated: z.boolean().optional(),
  stderr_total_chars: z.number().int().min(0).optional(),
  stderr_returned_chars: z.number().int().min(0).optional(),
});
const TEXT_LIMIT = 4096;
const TRUNCATED_HINT = "\n…（输出已截断，完整内容见 structuredContent）";
const STRUCTURED_TRUNCATED_HINT =
  "\n…（输出已截断，structuredContent 也受 1 MiB 上限截断，详见 truncated/total_chars/returned_chars）";

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

function truncatedHint(result: PythonRunResult): string {
  return result.truncated ? STRUCTURED_TRUNCATED_HINT : TRUNCATED_HINT;
}

function renderText(result: PythonRunResult): string {
  const chunks: string[] = [];
  if (result.exitCode !== 0) chunks.push(`Python 退出码 ${result.exitCode}`);
  for (const part of [result.stdout, result.stderr]) {
    const trimmed = part.trimEnd();
    if (trimmed) chunks.push(trimmed);
  }
  const full = chunks.join("\n") || (result.exitCode === 0 ? "Python 执行完成（无输出）" : "");
  if (full.length <= TEXT_LIMIT) return full;
  const hint = truncatedHint(result);
  return `${full.slice(0, TEXT_LIMIT - hint.length)}${hint}`;
}

export function registerPythonTool(
  server: McpServer,
  session: PythonSession,
  resolveSignal: (signal: AbortSignal) => AbortSignal = (signal) => signal,
): void {
  server.registerTool(
    "python",
    { description: PYTHON_DESCRIPTION, inputSchema: pythonInputSchema, outputSchema: pythonOutputSchema },
    async (args, extra) => {
      try {
        const result = await session.run(args, resolveSignal(extra.signal));
        const { exitCode, ...rest } = result;
        return {
          content: [{ type: "text" as const, text: renderText(result) }],
          structuredContent: { ...rest, exit_code: exitCode },
          isError: false,
        };
      } catch (error) {
        return { content: [{ type: "text" as const, text: errorMessage(error) }], isError: true };
      }
    },
  );
}

/** 仅 stdio：退出事件只唤醒主 Promise，finally 统一清理监听器并关闭 server/session。 */
export async function servePythonMcp(root: string, cwd: string): Promise<void> {
  const session = createPythonSession(root, cwd);
  const server = new McpServer(
    { name: "agent-search-gateway", version: GATEWAY_VERSION },
    { capabilities: { tools: {} } },
  );
  const transport = new StdioServerTransport();
  const saved = { log: console.log, info: console.info, debug: console.debug };
  const redirect = console.error.bind(console);
  console.log = redirect;
  console.info = redirect;
  console.debug = redirect;

  let finish!: () => void;
  const exited = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const onExit = (): void => finish();
  const cleanup = (): void => {
    process.stdin.off("end", onExit);
    process.stdin.off("close", onExit);
    process.stdin.off("error", onExit);
    process.off("SIGINT", onExit);
    process.off("SIGTERM", onExit);
    server.server.onclose = undefined;
    console.log = saved.log;
    console.info = saved.info;
    console.debug = saved.debug;
  };

  try {
    registerPythonTool(server, session);
    server.server.onclose = onExit;
    process.stdin.on("end", onExit);
    process.stdin.on("close", onExit);
    process.stdin.on("error", onExit);
    process.on("SIGINT", onExit);
    process.on("SIGTERM", onExit);
    await server.connect(transport);
    await exited;
  } finally {
    cleanup();
    await server.close().catch(() => undefined);
    await session.close().catch(() => undefined);
  }
}
