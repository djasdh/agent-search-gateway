# Agent Search Gateway

**[近 700 个适配器](https://github.com/djasdh/asg-adapters/tree/main/catalog) · 可自由扩展的搜索范围 · 一个 MCP 连接**

Agent Search Gateway（ASG）是面向 AI Agent 的自托管搜索网关。查学术论文、读开发文档，查天气、看楼市、追踪金融行情，搜视频、找原图、翻社区讨论……Agent 可以跨平台查找资料，把不同领域的信息放在一起分析。

ASG 通过适配器连接专业平台。Agent 可以从[官方仓库](https://github.com/djasdh/asg-adapters)按需查找和安装适配器。你也可以接入已有的 MCP 搜索服务、添加第三方适配器仓库，或为自己的数据源编写适配器。新的信息源接入后，多个 AI 客户端都能共用。

ASG 运行在你的电脑或服务器上。Agent 可以用内置的 `python` 工具在本地批量处理数据，只把关键证据和结果带回对话，**显著减少复杂任务的 Token 用量，把上下文留给推理**。

[让 Agent 帮我安装](#让-agent-帮我安装) · [自己安装](#自己安装) · [接入客户端](#接入客户端) · [浏览适配器目录](https://github.com/djasdh/asg-adapters/tree/main/catalog)

## 主要功能

- **多源搜索**：用本地 SearXNG 聚合多个搜索引擎，无需商业 API Key 即可起步。也可以接入知乎、Exa、Tavily、Firecrawl 或已有的 MCP 搜索服务。多个来源命中同一结果时，ASG 合并重复项，综合各来源的排名排序，并保留出处。
- **垂直搜索**：按类别查找论文、视频、图片，或用图片反查出处。也可以点名搜索引擎，把查询限定在指定来源。
- **原文阅读**：从搜索结果直接打开网页、提取 PDF 正文，按需渲染动态页面，分段读取长文。
- **对象寻址**：网页、地点、论文等搜索结果都有可供 Agent 继续读取的地址。跨平台使用同一个 `fetch` 工具，既能读取选中的结果，也能沿着它提供的关联地址继续查。
- **Python 工具**：Agent 编写程序，ASG 在本机执行。一次调用可以组合多个适配器，批量取数、交叉核对、计算并导出 Excel。用户无需编程。

## 同一个 Agent，接入 ASG 前后

以下对比假设 Agent 原本只能用关键词搜索和阅读公开网页。接入 ASG 后，Agent 可以直接调用已配置的专业搜索源，按需安装适配器，并在本机运行 Python。

| 交给 Agent 的任务 | 只有网页搜索和阅读 | 接入 ASG 后 |
| --- | --- | --- |
| 只有一张裁剪过的壁纸，找原画和作者 | 只能把画面描述成关键词，无法把图片本身交给反向搜图引擎。 | 用这张截图向 TinEye、SauceNAO 等来源发起**以图搜图**，再打开候选页面核对署名和出处。 |
| 查国内城市公园降温效果的论文，只看知网检索结果 | 能搜到被网页搜索引擎收录的论文页面，不能直接查询知网的学术索引。 | 指定**知网搜索引擎**检索题录，按访问权限读取摘要或全文，保留论文出处。 |
| 去英国剑桥出差，查当地的天气预报 | 需要从天气页面重新辨认地点，排除美国的同名城市。 | 核对国家和坐标后，直接按**该地点的坐标**读取预报，避免再次按地名匹配。 |
| 去年每周二、四骑车上班，早八晚六有多少趟会淋雨？ | 能查到全年有多少个雨天，但不能直接调用气象接口批量提取指定地点的逐小时记录。 | 用 **Open-Meteo 适配器**分段读取逐小时降水数据，用 Python 筛出当地时间周二、周四的 8 点和 18 点，分别统计早晚遇雨次数。 |
| 在北京和上海之间选工作，想把房价走势和夏季高温天数放进一份 Excel | 能分别找到楼市报道和气候资料，无法在本机执行程序、生成工作簿。 | 在**一次 Python 调用**里组合 China Macro 和 Open-Meteo 两个适配器，按城市和月份汇总数据，生成 Excel 文件。 |
| 昨天那批搜索结果看了一半，今天接着看，不重复消耗搜索额度 | 如果对话里只留下第一页，重新搜索可能得到不同的排序，也会再次请求上游。 | 凭搜索 ID 读取**本地保存的同一批结果**。7 天内可继续翻页，重启后也能用，无需再次请求搜索源。 |

## 对象寻址：找到一次，沿着结果继续查

例如，Agent 已经找到了一个模型，现在要查它的价格。重新用模型名搜索，可能搜到旧报价或相近型号。支持对象寻址的适配器可以直接给出**这条模型记录对应的价格地址**。

ASG 把这类地址叫作 `ref`，把对象之间的关联放在 `links` 里。对 Agent 来说，读网页、查模型报价、从地点查天气，都用同一个 `fetch()`。例如，安装 [AI Pricing Guru](https://github.com/djasdh/asg-adapters/tree/main/adapters/ai-pricing-guru-3151bb54) 后，在 ASG 的 `python` 工具里可以这样读取：

```python
model = fetch("ai-pricing-guru-3151bb54@model=gpt-5.5")
price = fetch(model["links"]["price"])
print(price["data"])
```

| 环节 | Agent 的调用方式 | 带来的好处 |
| --- | --- | --- |
| 选择工具 | 按任务查找适配器和对象类型，按需获取调用示例。 | 减少需要放进模型上下文的平台接口说明。 |
| 筛选结果 | 先取标题、来源和 `ref`，选中后再读正文。 | 减少无关正文占用的上下文，留出空间比较更多候选。 |
| 核对细节 | 对支持内部检索的文档或集合，用 `scope` 限定搜索范围。 | 只在选定的资料中查证，避免混入其他文档的内容。 |
| 继续追查 | 将 `ref` 或 `links` 中的记录直接传给 `fetch()`。 | 少一次关键词搜索，也少一次把相似名称误认成同一对象的机会。 |

## Python 模式：组合多个适配器，减少 Token 消耗

以通勤遇雨统计为例，平年有 **8,760 条逐小时降水记录**。你关心的可能只有两个数字：早上有多少趟遇雨，晚上有多少趟遇雨。

| 处理方式 | 进入模型上下文的内容 |
| --- | --- |
| 逐批把原始数据交给模型统计 | 每批逐小时记录、重复的字段名，以及多轮工具调用的中间结果。 |
| 用 ASG 的 `python` 工具在本地统计 | Agent 写的脚本，以及脚本输出的早晚次数、统计口径和数据来源。明细可另存为文件。 |

同样的做法可以跨平台使用。比较北京和上海的住房与气候时，Agent 可以在一段程序里用 **China Macro** 查住宅价格指数，用 **Open-Meteo** 查逐小时气温。Python 按城市和月份汇总，模型只需阅读对比表，就能结合你之前提出的预算和高温偏好分析取舍。

<details>
<summary>代码示例：一次调用读取两个平台的数据，明细存为文件</summary>

以下示例读取两地的房价指数和一周的逐时气温。[China Macro](https://github.com/djasdh/asg-adapters/tree/main/adapters/china-macro-849efd14) 直接连接远程服务，[Open-Meteo](https://github.com/djasdh/asg-adapters/tree/main/adapters/open-meteo-cmer81) 需要本机有 `npx`。

```python
import json

prices = "china-macro-849efd14"
weather = "open-meteo-cmer81"

for name in (prices, weather):
    adapter = install(f"official:{name}")
    if adapter["availability"] != "full":
        raise RuntimeError((name, adapter.get("missing")))

records = {}
for city, coords in [("Beijing", "39.90,116.41"), ("Shanghai", "31.23,121.47")]:
    housing = fetch(f"{prices}@house-price=city:{city}")
    summer = fetch(f"{weather}@weather_archive={coords},2025-07-01,2025-07-07")
    records[city] = {"housing": housing["data"], "weather": summer["data"]}

# 只向对话返回城市名和文件引用，不打印整份明细。
with open("cities.json", "w", encoding="utf-8") as file:
    json.dump(records, file, ensure_ascii=False)
print(list(records), publish("cities.json")["ref"])
```

`discover("历史天气", repository=True, group_by="adapter")` 可以按用途查找适配器，选中的单条记录可直接传给 `install()`。发行包自带 Polars 和 XlsxWriter，Agent 可以用 `publish()` 保留生成的文件。详见 [Python 工具速查](docs/python.md)。

</details>

## 自托管与数据流向

- **来源管理**：可按类别指定每次查询、轮流查询或仅在其他来源均无结果时使用的搜索源，并设置各自的用量上限。
- **本地存储**：搜索源、路由规则和密钥保存在自己的设备上。搜索结果快照在本地保留 7 天，翻页时直接读取；下载的文件默认放在安装目录的 `data/downloads/`。
- **外部请求**：选中的搜索服务会收到查询，访问的网站会收到请求。使用云端模型时，客户端也可能把工具返回的内容发给模型。
- **用本地图片反查时**：TinEye 需要能从公网读取图片。默认配置下，选用这条路径时可能把图片上传到公共图床。可在 `gateway.yaml` 中将 `search.reverse_image.publish.enabled` 设为 `false`，关闭这一步。

## 让 Agent 帮我安装

把下面这段话交给能在你电脑上执行命令、修改客户端配置的 Agent：

> 请按照 https://github.com/djasdh/agent-search-gateway 的 README，帮我安装 Agent Search Gateway，并接入我正在使用的 AI 客户端。先检查是否已有安装，保留现有配置和密钥。先用免费的搜索源，不开通付费服务。安装后，请通过客户端搜索一个问题，打开其中一条结果，告诉我读到了什么，附上原文链接和本机安装位置。不要在回复里显示密钥。

## 自己安装

[正式版安装包](https://github.com/djasdh/agent-search-gateway/releases/latest)提供 **Linux x64 / ARM64** 和 **Windows x64**。安装器会准备 Node.js、本地 SearXNG 和浏览器等组件，并尝试注册用户自启服务。首次安装需要联网下载依赖。

### Linux

本地运行 SearXNG 需要 Python 3.11 或更新版本及 `venv`。

```bash
curl -fsSL https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.sh | bash
```

已有 SearXNG 时，把上面命令末尾的 `bash` 换成 `bash -s -- --searxng-url http://127.0.0.1:8888`，并填入你的实例地址。

### Windows PowerShell

```powershell
irm https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.ps1 | iex
```

全新安装默认放在用户主目录的 `agent-search-gateway` 下。重装时若检测到旧版 `agent_search_gateway` 安装且新目录不存在，会沿用旧目录。**以安装器最后打印的配置路径和网关地址为准。**

## 接入客户端

在支持 MCP 的客户端中添加一个服务器：

| 设置项 | 填写内容 |
| --- | --- |
| 名称 | `asg` |
| 传输方式 | Streamable HTTP |
| 地址 | `http://127.0.0.1:3000/mcp`（客户端与网关在同一台电脑时） |
| 请求头 | `Authorization: Bearer <令牌>`，将 `<令牌>` 替换为安装目录下 `secrets.yaml` 中 `gateway.token` 的值 |

例如，使用 Claude Code 时，可以在终端执行：

```bash
claude mcp add --transport http asg http://127.0.0.1:3000/mcp --header "Authorization: Bearer <令牌>"
```

网关默认只监听本机。`/mcp` 提供的 `python` 工具能以网关用户的权限执行代码，请只把访问令牌交给可信客户端。

### 验证是否装好

重新连接客户端，试着对 Agent 说：

> 请用 asg 搜索“Python 官方教程”，打开其中一条官方文档，列出前两个章节的标题，附上你实际读取的链接。

<details>
<summary>代用户安装的 Agent：如何验收（v0.7.0）</summary>

1. 通过刚接入的 MCP 调用 `search`，参数为 `{"query":"Python 官方教程","limit":5,"fields":["title","url","ref"]}`。
2. 选一条来自 `docs.python.org` 的结果，将实际返回的 `ref` 或 URL 填入 `fetch` 的 `target`。核对章节标题，附上原文链接。
3. 通过 `python` 调用 `print(discover(tool="search")["total"])` 验证本地能力发现。若用户指定了垂直领域，用 `discover` 查询适配器仓库，再用实际问题验证。如果客户端需要重启才能加载配置，告诉用户还差哪一步。

</details>

## 日常使用与排查

[MCP 搜索与抓取速查](docs/usage.md) · [Python 工具速查](docs/python.md)

在安装目录打开终端，按需执行下面的命令。若系统找不到 `node`，可将它替换为安装器下载的 `./data/toolchain/node/bin/node`（Linux）或 `.\data\toolchain\node\node.exe`（Windows）。

```sh
node bin/asg.mjs status
node bin/asg.mjs search "城市热岛效应" --categories science --num-results 5
node bin/asg.mjs fetch https://docs.python.org/zh-cn/3/tutorial/ --max-chars 1500
```

| 遇到的问题 | 先检查这里 |
| --- | --- |
| 客户端连不上 | 在网关所在机器打开 `http://127.0.0.1:3000/health`。服务未启动时运行 `node bin/asg.mjs start`；若 `/mcp` 返回 `401`，核对客户端请求头和令牌。 |
| 网页能打开，但搜不到结果 | 运行 `node bin/asg.mjs engines status` 查看来源和剩余额度；让 Agent 用 `search_capabilities` 查本地支持的类别。 |
| 想换搜索源或添加密钥 | 对照 [gateway.yaml.example](gateway.yaml.example) 调整来源，把密钥写入 [secrets.yaml](secrets.yaml.example)。运行 `node bin/asg.mjs config validate` 检查配置，再运行 `node bin/asg.mjs restart`。 |

---

[更新日志](CHANGELOG.md) · [反馈问题](https://github.com/djasdh/agent-search-gateway/issues) · [MIT 许可证](LICENSE) · [第三方许可](THIRD_PARTY_LICENSES.md)
