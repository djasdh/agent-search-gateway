# ASG 0.7 Python 工具速查

在 MCP 的 `python` 工具或 `node bin/asg.mjs python script.py` 中，以下函数可直接调用。每次执行使用独立的解释器。用 `print()` 返回需要交给模型的结果；HTTP MCP 的工作目录是临时的，需保留的文件请在脚本结束前用 `publish()` 发布。

## 搜索与分页

`search(query, **kwargs)` 返回分页对象。用 `result["results"]` 取当前页，直接迭代则按需翻页，`break` 后不会预读下一页。`limit` 控制每页数量，旧参数 `num_results` 不是别名。

```python
for row in search("关键词", limit=5):
    print(row["ref"])
```

搜索 ID 在 7 天内有效。读取快照不重新请求上游，显式翻页只接受搜索 ID、`page` 和可选的 `fields`。

```python
rows = search("城市热岛效应", categories=["science"], limit=5)
if rows["results"]:
    print(fetch(rows[0]).get("text", "")[:500])
if rows["total_pages"] > 1:
    print(search(rows["search_id"], page=2, fields=["title", "ref"])["results"])
```

- `engines` 和 `categories` 接受非空列表，例如 `engines=["exa"]`。指定的来源需已配置并可用。
- `language` 和 `safesearch` 控制语言与安全搜索；`min_score` 设置最低相关度分数。
- `recall_limit` 设置单个来源的召回目标，`fanout` 控制每批同时查询的轮换来源数。
- `timeout_ms`：本次搜索的总时间预算（毫秒），默认使用网关配置。超时后返回已完成的结果。若预算耗尽且没有可用结果，搜索失败并报告 `SEARCH_TIMEOUT`。显式翻页时不能传 `timeout_ms`。
- `partial` 表示结果是否不完整。若有提示，顶层 `warnings` 是非空字符串数组，无提示时省略该键。翻页和 `fields` 投影均保留已有的提示。

## 读取网页与对象

### `fetch(target, *, offset=0, max_chars=None, render=None, format=None, **kwargs)`

目标可按位置传入，也可写 `target=`，旧 `url=` 不保留别名。支持普通 URL、搜索候选和对象引用，例如 `book@123`（需对应适配器）。对象返回的 `links` 中的单条记录可直接传给 `fetch()`。

```python
url = "https://docs.python.org/zh-cn/3/tutorial/"
first = fetch(target=url, max_chars=500)
print(first["text"][:500])
if first["next_offset"] is not None:
    second = fetch(url, offset=first["next_offset"], max_chars=500)
    print(second["text"])
```

普通 URL 可用 `render="auto"`、`"always"` 或 `"never"` 控制渲染。`web@` 引用直接使用内置 Web 抓取，不接受 `source` 或 `render` 覆盖。两者都通过 `source` 公开实际使用的来源，支持 `max_chars` 和 `offset` 续读。`offset` 从 0 开始按 Unicode 码点计算，`next_offset` 为 `None` 表示读完。每次按当前页面内容定位，没有 `fetch_id`，页面更新后位置可能变化。

`web@` 结果中的 `data` 不重复携带 `text` 正文，其余结构化字段保留。其他适配器对象不支持通用的 `offset` 和 `max_chars`，请按对应对象的关联地址继续读取。

### 读取 JSON 响应

读取 JSON API 用 `fetch(target, format="json")`，直接返回解析后的 Python 原生值（`dict`、`list`、字符串、整数等），读取完整原始 JSON 正文，不受默认 20000 显示上限截断，也不会在返回值里重复附带 `text`。解析在 Python 侧使用 `json.loads`，大整数等保持原精度。

```python
data = fetch("https://example.com/api/items", format="json")
print(len(data["items"]), data["items"][0])
web_data = fetch("web@https://example.com/api/items", format="json")
print(web_data)
```

`format="json"` 仅支持普通 URL 与 `web@` 引用，不能和 `max_chars` 或非零 `offset` 同时使用（`offset=0` 与省略等价）。失败会抛出带稳定 `code` 的 `AsgError`：`FETCH_JSON_NOT_JSON`（响应不是 JSON Content-Type）、`FETCH_JSON_INVALID`（声明为 JSON 但内容非法）、`FETCH_JSON_INCOMPLETE`（响应体超 `fetch.max_bytes` 或上游截断，未完整读取）、`FETCH_JSON_TOO_LARGE`（完整 JSON 超过 Python 桥接单条约 1 MiB 上限）、`FETCH_JSON_UNSUPPORTED`（当前抓取来源未返回原始 JSON，例如商业源转换后的文本）。遇到 `FETCH_JSON_UNSUPPORTED` 时可指定 `source="builtin:web"`，或先用 `discover(tool="fetch")` 查看可用抓取来源再指定 `source`（必要时安装/发现对应适配器）。超过桥接上限时请缩小请求范围或改用默认分页读取。

未传 `format` 时，真实 JSON 响应（`application/json` 等）在未指定 `max_chars` 且 `offset` 为 0（默认值或显式传 `offset=0` 等价，都不触发续读）且可完整交付时，`text` 直接是无 Markdown 围栏的原始 JSON 文本，可直接 `json.loads`；指定 `max_chars` 或非零 `offset` 时保持原有围栏文本分页契约。其他内容默认 `text` 仍可能受显示上限截断，读取结构化 JSON 优先用 `format="json"`。普通 MCP `fetch` 的展示行为不变。

## 查找和安装适配器

`discover()` 查看本地能力。加 `repository=True` 查询已启用的仓库，`group_by="adapter"` 按适配器聚合。选定后把单条记录传给 `install()`，查看返回的 `availability` 和 `missing`，确认本机是否具备所需软件和凭据。

```python
adapters = discover("历史天气", repository=True, group_by="adapter")
for item in adapters["results"]:
    print(item["adapterId"], item["requires"])
```

更多参数和示例可在工具中运行 `help(search)`、`help(fetch)`、`help(discover)` 或 `help(install)` 查看。
