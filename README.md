<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.png">
    <img src="docs/assets/banner-light.png" width="680" alt="Agent Search Gateway">
  </picture>

  <h3>不再让 Agent 困在单一网页搜索引擎里</h3>

  <p>
    一个自托管 MCP 连接，聚合 <strong>SearXNG 多引擎、知乎、知网、Exa、Tavily、以图搜图</strong>与<a href="https://github.com/djasdh/asg-adapters/tree/main/catalog"><strong>近 700 个垂直适配器</strong></a>（论文、天气、楼市、金融、视频、开发文档……），并内置本机 Python 运行时。<br>
    一次接入，所有 AI 客户端共用；重数据留在本地算，把上下文留给推理。
  </p>

  <p>
    <strong>简体中文</strong> · <a href="README.en.md">English</a>
    &nbsp;&nbsp;|&nbsp;&nbsp;
    <a href="https://github.com/djasdh/agent-search-gateway/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/djasdh/agent-search-gateway?style=flat-square&label=release&color=0d9488"></a>
    <a href="https://github.com/djasdh/agent-search-gateway/actions/workflows/release.yml"><img alt="build &amp; E2E" src="https://img.shields.io/github/actions/workflow/status/djasdh/agent-search-gateway/release.yml?branch=dev&style=flat-square&label=build%20%26%20E2E"></a>
    <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/github/license/djasdh/agent-search-gateway?style=flat-square&color=475569"></a>
  </p>

  <p>
    <a href="#同一个-agent接入-asg-前后">效果对比</a> ·
    <a href="#一个连接打通多源">多源架构</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#接入客户端">接入客户端</a> ·
    <a href="https://github.com/djasdh/asg-adapters/tree/main/catalog">浏览近 700 个适配器</a>
  </p>
</div>

<p align="center">
  <img src="docs/assets/demo-zh.gif" width="100%" alt="Agent Search Gateway 对比演示">
</p>

## 同一个 Agent，接入 ASG 前后

普通 Agent 只有“关键词搜网页 + 抓公开 HTML”；接入 ASG 后，它能按任务调动多源搜索引擎、垂直平台适配器与本机 Python：

| 交给 Agent 的真实任务 | 只有常规网页搜索 | 接入 ASG 后 |
| --- | --- | --- |
| 找知乎等中文社区的深度实测与数据表 | 频繁撞 403 / 验证码，反复重试烧掉十几万上下文仍拿不到正文 | 直连**知乎等垂直源**，1–2 次调用秒级拿到完整数据与原文出处 |
| 只有一张裁剪壁纸，找原画和作者 | 只能把画面描述成关键词盲搜，无法直接传图 | 把截图交给 **TinEye / SauceNAO 反向搜图**，再打开候选页核对署名 |
| 查国内城市公园降温论文，只看知网结果 | 只能搜到被普通引擎收录的零散网页，查不到学术索引 | 点名**知网搜索引擎**检索题录，按访问权限读取摘要或全文 |
| 去年每周二、四早八晚六骑车上班，有几趟淋雨？ | 最多查到全年雨天总数，8,760 条逐时记录根本塞不进上下文 | 用 **Open-Meteo 适配器**拉取逐时降水，**本机 Python** 一次算出早晚遇雨次数 |
| 对比北京与上海的房价走势和夏季高温，导出 Excel | 只能翻零散报道，无法跨源对齐数据、更生成不了工作簿 | **一次 Python 调用**组合 `China Macro` + `Open-Meteo`，交叉汇总并直接导出 Excel |
| 昨天搜了一半的结果今天接着看，不重复扣额度 | 重搜排序会变，还会再次消耗上游搜索额度 | 凭搜索 ID 续翻**本地 7 天快照**，重启后仍可用、零额外请求 |

## 一个连接，打通多源

把**多源检索、垂直适配器、统一抓取与本地计算**收束到一个自托管网关里：

| 维度 | ASG 怎么解决 |
| --- | --- |
| **全网多源融合** | 内置本地 **SearXNG**，零商业 API Key 即可起步；可随时叠加 **Exa、Tavily、Firecrawl** 或已有外部 MCP 搜索服务。多源命中自动去重、融合排序并保留出处，支持按类别设置固定启用、轮询、无结果兜底与配额上限。 |
| **垂直与反图检索** | 原生支持按类别查论文、视频、图片，点名直查**知网 / 知乎**等专业源，或用 **TinEye / SauceNAO** 以图搜图。 |
| **近 700 个按需适配器** | 覆盖学术、气象、金融、宏观经济、楼市、开发文档、模型报价等垂直领域。Agent 可从[官方目录](https://github.com/djasdh/asg-adapters/tree/main/catalog)或第三方仓库现查现装，也可为你自己的数据源写私有适配器。 |
| **统一抓取与对象寻址** | 网页、PDF、动态渲染页面统一由 `fetch()` 分段读取；结构化结果自带地址 `ref` 与关联 `links`，先用 `fields` 轻筛、用 `scope` 限定文档内查证，找到一次就沿着引用继续查。 |
| **本机 Python 批处理** | Agent 写代码、ASG 在本机执行（发行包内置 Polars / XlsxWriter）。一次调用串联多个适配器批量取数、交叉计算、导出文件，**只把结论和证据带回对话**。 |

### 对象寻址 + 跨源 Python 组合

读网页、查模型报价、按坐标查英国剑桥天气，跨平台都用同一个 `fetch()`——不再重复搜关键词撞同名或旧数据：

```python
model = fetch("ai-pricing-guru-3151bb54@model=gpt-5.5")
price = fetch(model["links"]["price"])
print(price["data"])
```

面对全年 **8,760 条逐小时气象记录**或多平台明细，直接交给本机 `python` 工具算完再汇总，原始数据完全不占模型上下文：

<details>
<summary>代码示例：一次调用组合两个垂直适配器，跨源取数并落盘</summary>

同时读取北京、上海的住宅价格指数与夏季逐时气温（[China Macro](https://github.com/djasdh/asg-adapters/tree/main/adapters/china-macro-849efd14) 直连远程服务，[Open-Meteo](https://github.com/djasdh/asg-adapters/tree/main/adapters/open-meteo-cmer81) 需要本机有 `npx`）：

```python
import json

prices, weather = "china-macro-849efd14", "open-meteo-cmer81"
for name in (prices, weather):
    adapter = install(f"official:{name}")
    if adapter["availability"] != "full":
        raise RuntimeError((name, adapter.get("missing")))

records = {}
for city, coords in [("Beijing", "39.90,116.41"), ("Shanghai", "31.23,121.47")]:
    records[city] = {
        "housing": fetch(f"{prices}@house-price=city:{city}")["data"],
        "weather": fetch(f"{weather}@weather_archive={coords},2025-07-01,2025-07-07")["data"],
    }

# 只向对话返回城市名和文件引用，原始明细不占上下文
with open("cities.json", "w", encoding="utf-8") as file:
    json.dump(records, file, ensure_ascii=False)
print(list(records), publish("cities.json")["ref"])
```

用 `discover("历史天气", repository=True, group_by="adapter")` 按用途查找适配器，选中的记录可直接传给 `install()`；调用 `publish()` 保留生成文件。详见 [Python 工具速查](docs/python.md)。

</details>

## 快速开始

### 方式一：让 Agent 帮我安装

把下面这段话交给能执行命令和修改客户端配置的 Agent：

> 请按照 https://github.com/djasdh/agent-search-gateway 的 README，帮我安装 Agent Search Gateway，并接入我正在使用的 AI 客户端。先检查是否已有安装，保留现有配置和密钥。先用免费的搜索源，不开通付费服务。安装后，请通过客户端搜索一个问题，打开其中一条结果，告诉我读到了什么，附上原文链接和本机安装位置。不要在回复里显示密钥。

### 方式二：手动安装

[正式版安装包](https://github.com/djasdh/agent-search-gateway/releases/latest)支持 **Linux x64 / ARM64**（本地 SearXNG 需 Python 3.11+ 与 `venv`）和 **Windows x64**。安装器会自动准备 Node.js、本地 SearXNG 和浏览器组件，并尝试注册用户自启服务。

```bash
# Linux
curl -fsSL https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.sh | bash

# Linux（复用已有 SearXNG 实例）
curl -fsSL https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.sh | bash -s -- --searxng-url http://127.0.0.1:8888
```

```powershell
# Windows PowerShell
irm https://raw.githubusercontent.com/djasdh/agent-search-gateway/master/scripts/install.ps1 | iex
```

默认安装到用户主目录的 `agent-search-gateway`（若仅存在旧版 `agent_search_gateway` 会自动沿用），实际配置路径与地址以安装器最后输出为准。

## 接入客户端

在支持 MCP 的客户端中添加服务器：

| 设置项 | 值 |
| --- | --- |
| 名称 | `asg` |
| 传输方式 | Streamable HTTP |
| 地址 | `http://127.0.0.1:3000/mcp`（本机） |
| 请求头 | `Authorization: Bearer <令牌>`（取自安装目录 `secrets.yaml` 的 `gateway.token`） |

Claude Code 一行接入：

```bash
claude mcp add --transport http asg http://127.0.0.1:3000/mcp --header "Authorization: Bearer <令牌>"
```

> 网关默认仅监听本机。`python` 工具会以网关用户权限执行代码，请仅把令牌交给可信客户端。

重新连接客户端后，发送下面这句话验证是否装好：

> 请用 asg 搜索“Python 官方教程”，打开其中一条官方文档，列出前两个章节的标题，附上你实际读取的链接。

<details>
<summary>代用户安装的 Agent 验收清单（v0.7.1）</summary>

1. 通过刚接入的 MCP 调用 `search`：`{"query":"Python 官方教程","limit":5,"fields":["title","url","ref"]}`。
2. 选一条 `docs.python.org` 结果，将其 `ref` 或 URL 传给 `fetch` 的 `target`，核对章节标题并附上原文链接。
3. 通过 `python` 执行 `print(discover(tool="search")["total"])` 验证本地能力发现；若用户指定了垂直领域，用 `discover` 查适配器仓库并实测。如客户端需要重启才生效，明确告知用户。

</details>

## 自托管与数据流向

- **来源与配额**：可按类别配置固定启用、轮询或无结果兜底的搜索源，并为各来源设置配额上限。
- **本地存储**：配置、路由规则与密钥保存在本机；搜索结果快照保留 7 天，下载文件默认存于 `data/downloads/`。
- **外部请求与反图隐私**：选中的搜索源与目标网页会收到对应请求；使用云端模型时，客户端可能将工具返回内容发给模型。TinEye 反图需要公网可访问 URL，默认路径可能将本地图片上传至公共图床，可在 `gateway.yaml` 中将 `search.reverse_image.publish.enabled` 设为 `false` 关闭。

## 常用命令与排查

在安装目录执行（系统未装 `node` 时，改用 `./data/toolchain/node/bin/node` 或 `.\data\toolchain\node\node.exe`）：

```sh
node bin/asg.mjs status
node bin/asg.mjs search "城市热岛效应" --categories science --num-results 5
node bin/asg.mjs fetch https://docs.python.org/zh-cn/3/tutorial/ --max-chars 1500
```

| 问题 | 排查方式 |
| --- | --- |
| 客户端连不上 | 访问 `http://127.0.0.1:3000/health`；未启动则运行 `node bin/asg.mjs start`，`/mcp` 返回 `401` 时核对令牌。 |
| 搜不到结果 | 运行 `node bin/asg.mjs engines status` 查看来源与余量，或用 `search_capabilities` 检查支持类别。 |
| 调整源或密钥 | 参考 [gateway.yaml.example](gateway.yaml.example) 与 [secrets.yaml.example](secrets.yaml.example)，运行 `node bin/asg.mjs config validate && node bin/asg.mjs restart`。 |

---

[MCP 速查](docs/usage.md) · [Python 速查](docs/python.md) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/djasdh/agent-search-gateway/issues) · [MIT 许可证](LICENSE) · [第三方许可](THIRD_PARTY_LICENSES.md)
