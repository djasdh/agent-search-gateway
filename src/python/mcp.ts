/** 网关共享的 Python MCP 工具：HTTP /mcp 与 `asg python --mcp` 复用同一注册与执行契约。 */
import process from "node:process";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { GATEWAY_VERSION } from "../version.js";
import { MAX_TIMEOUT_MS, type PythonRunResult } from "./runner.js";
import { createPythonSession, REQUIREMENT_PATTERN, TIMEOUT_MS, type PythonSession } from "./session.js";

const PYTHON_DESCRIPTION =
  "ASG 联网 Python。专业数据、指定平台或跨源查询必须先发现能力，再取数。第一段代码从下面两行开始，把 q 换成业务短语，不要先猜网址、搜网页或调用 requests/urllib：\n" +
  "q = '业务短语'\n" +
  "local = [x for x in discover(q, limit=3)['results'] if x['available']]\n" +
  "本地没有匹配能力时，必须在同一段代码查仓库：\n" +
  "rows = discover(q, repository=True, group_by='adapter', limit=3)['results']\n" +
  "for a in rows: print(a['adapterId'], a['verification'], a['requires'], [c['capability'].get('refSyntax') for c in a['capabilities']])\n" +
  "有符合需求且依赖可满足的可信适配器就用 install(a) 安装单条仓库记录，优先 verification='passed'。未安装时 available=False 是正常的。检查回执 availability 和 missing，依照 refSyntax 或 examples 用 fetch(ref)['data'] 读取并核实。多次调用间变量不保留，可用 install('仓库名:adapterId') 复用。没有匹配项、不可用或取数失败才回退通用搜索或官方 API。\n\n" +
  "普通网页搜索用 search('关键词', limit=5)['results']。用户直接给出的 URL 或 ref 可直接 fetch(target)，网页取 ['text']，JSON API 用 fetch(url, format='json') 直接得到 Python 值。枚举仓库用 discover(repository=True, group_by='adapter')。内置函数无需导入，只 print 关键结果与来源。\n" +
  "按需遍历全部搜索结果（每页 5 条，break 可提前停止）：\nfor row in search(\"关键词\", limit=5): print(row[\"ref\"])\n\n" +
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
