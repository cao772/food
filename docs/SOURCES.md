# 登记获准采集的网页菜谱

从网站所有者提供的公开菜谱链接开始。只登记自有或许可范围覆盖本次采集与使用的页面，并保留作者、许可及必要的署名。自动化不提供站内检索、账号登录或付费内容访问。页面的技术访问规则与内容许可分别检查。

## 配置

在项目根目录编辑 `automation/sources.json`。一个数组项对应一个详情页。以下域名仅作格式示例，运行前换成实际获准的链接。没有网页来源时保留空数组即可。

```json
[
  {
    "url": "https://recipes.example/menu/tomato-pasta",
    "allowedHost": "recipes.example",
    "sourceLabel": "自有厨房 · 作者名",
    "license": "自有原创",
    "country": "意大利",
    "region": "欧洲"
  }
]
```

| 字段 | 填写方式 |
| --- | --- |
| url | 公开 HTTPS 详情页的最终地址，不放短链、鉴权参数、个人访问令牌或锚点 |
| allowedHost | 仅写与地址完全一致的主机名。子域名逐条登记，不支持通配符 |
| sourceLabel | 网站名和作者等来源说明 |
| license | 实际许可名称或可核实的授权说明。不要用示例文字代替授权 |
| country、region | 菜肴对应的国家和区域，可在复核时补充 |

## 读取方式

- 读取 UTF-8 静态页面中的 Schema.org Recipe 结构化数据，支持数组、`@graph`、同页引用和分节做法。只解析 JSON，不运行网页 JavaScript，不跟随站内外链接，不下载配图。
- 识别常见中英文计量单位、分数、ISO 8601 时长和份数，保留原文语言。未知时长、未知份数用 0 表示。无法明确计量时保留食材文字，用“适量”待核对。特别留意区间用量、包装规格和杯勺单位。
- 采集器使用 OneBiteWorld/1.0 标识，先读取站点的 robots.txt。404 视为未设置，拒绝、网络异常、无法解释的规则或重定向均跳过。相同站点的请求起始时间至少相隔 1.5 秒。更长的抓取间隔优先，超过 30 秒的站点本批跳过。
- 原生传输仅支持标准 HTTPS 端口、可解析到公网 IPv4 的获准域名。解析和建连使用同一地址。请求限时 12 秒，规则文件最大 512 KiB，网页最大 2 MiB。遇到页面返回 429 或 503，本批停止访问该站。
- 上层任务将本次 `cursor` 留给下次运行。已读完的页面使用 ETag 或 Last-Modified 条件请求，收到 304 时跳过。单页多道菜达到本批上限后，下次会重新读取该页并核对摘要，从未处理条目继续。没有条件缓存的站点由后续内容去重处理。
- 首次登记请检查采集报告。若来源只在浏览器端渲染、缺食材或步骤，联系内容提供方获取结构化导出。不要改用登录凭据、绕过限制或把受限正文直接提交到公共仓库。

## 独立自检

在项目根目录运行 `node tests/jsonld.test.js`。测试使用自写网页样例和本地响应，不联网。开发者可调用 `parseHtml(html, source)` 解析已获准的 HTML 字符串，或用 `collect({sources,limit,cursor})` 执行一批采集。返回值包括 `recipes`、`warnings`、`cursor`。批次上限同时限制本次检查的页面数和返回的菜谱数。测试专用的 `fetchImpl` 参数只用于注入内存模拟响应，正式运行应省略此参数。

参考 [Schema.org Recipe](https://schema.org/Recipe)、[RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) 和 [IANA IPv4 特殊地址登记表](https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xhtml)。
