# MCP 搜索与抓取速查

按 [README](../README.md) 连接网关后，直接调用 `search` 和 `fetch`。需要写脚本时参阅 [Python 工具速查](python.md)。

## 搜索与翻页

调用 `search` 时用 `limit` 指定每页数量，用 `fields` 控制展示字段。下面的请求只返回候选的标题、链接和对象引用：

```json
{"query":"城市热岛效应","limit":5,"fields":["title","url","ref"],"timeout_ms":15000}
```

`timeout_ms`：本次搜索的总时间预算（毫秒），默认使用网关配置。超时后返回已完成的结果。若预算耗尽且没有可用结果，工具报告 `SEARCH_TIMEOUT`。部分完成时 MCP 文本会提示结果可能不完整，Python 返回的 `partial` 为 `True`。

若还有下一页，把返回的搜索 ID 作为 `query`，同时指定 `page`。快照保留 7 天，翻页时可选传 `fields`，不能再传 `timeout_ms`、`limit` 等搜索选项。

```json
{"query":"上次返回的搜索 ID","page":2}
```

要指定搜索源或类别，先用 `search_capabilities` 查询本机能力，将 `sourceId` 填入 `engines` 数组，将 `capability.category` 填入 `categories` 数组。

## 阅读结果

将搜索结果的 `ref` 或 URL 传给 `fetch` 的 `target`。普通 URL 自动选源，`web@` 引用直达内置 Web。长文可按返回的下一段偏移量继续读取。

```json
{"target":"https://docs.python.org/zh-cn/3/tutorial/","max_chars":1500}
```
