# HowToCook 增量采集

`automation/howtocook.js` 读取公开的 [Anduin2017/HowToCook](https://github.com/Anduin2017/HowToCook)，仅返回待审核的候选菜谱。模块本身不写文件、不更新小程序，也不需要 GitHub 令牌或模型密钥。

## 跑一次

在项目根目录用 Node.js 18 或更高版本执行离线自检。

```sh
node tests/howtocook.test.js
```

下列命令可联网试读两份，仅打印摘要。每次单独运行都从空游标开始。

```sh
node -e "require('./automation/howtocook').collect({limit:2}).then(({recipes,warnings})=>{console.table(recipes.map(r=>({name:r.name,minutes:r.minutes,count:r.ingredients.length,steps:r.steps.length})));console.log(warnings)}).catch(e=>{console.error(e.message);process.exitCode=1})"
```

定时任务使用 `collect({limit, cursor})`。首批传 `cursor: null`，返回 `{recipes,cursor,warnings}`。调用方先持久化待审核数据，再保存本次返回的游标。下次将完整游标原样传回。游标是可序列化的普通数据，重置游标会重新检查全部菜谱。

- `limit` 默认 8，允许 1 至 50 的整数，限制每批尝试的文件数。请求串行执行，单次限时 15 秒，批次预算 90 秒。
- 先通过 [提交接口](https://docs.github.com/en/rest/commits/commits#get-a-commit) 获取 master 最新提交及其根目录 SHA，再用 [Git Trees 接口](https://docs.github.com/en/rest/git/trees#get-a-tree) 读取目录。若已完成相同提交，仅查询一次提交信息。
- 只处理 `dishes/<类别>/` 下的普通 Markdown 文件，跳过说明、模板、软链接和图片。按路径与 Git blob SHA 识别新增或修改的文件。正文按提交 SHA 固定版本，逐份校验 Git blob 摘要，最大 128 KiB。不得将源文件删除视为用户要求删除已收藏菜谱。
- 上游目录截断、许可变化或索引请求失败时抛错，调用方保留旧游标。单篇失败会出现在 `warnings` 中，且不会记为已成功。下批先轮到后续条目，再重试失败项。若有长期无法识别的页面，检查报告并人工判断，避免连续空跑。遇到限流等待后续定时任务，不要密集重试。
- `fetchImpl` 仅用于注入测试响应。生产环境使用 Node.js 内置 fetch，需能访问 `api.github.com` 和 `raw.githubusercontent.com`。

## 审核与来源

本次核对的[提交](https://github.com/Anduin2017/HowToCook/tree/d9766cbec47531dd500a3b4585a2d89115606c2e)根目录 [LICENSE](https://github.com/Anduin2017/HowToCook/blob/d9766cbec47531dd500a3b4585a2d89115606c2e/LICENSE) 标注 Unlicense，Git blob SHA 为 `fdddb29aa445bf3d6a5d843d6dd77e10a9f99657`。若该文件变更，核实新条款后再更新校验值。保留仓库署名、许可和原文链接，逐条复核引用的第三方材料及特别声明。程序不访问 Markdown 内嵌的链接。

- `sourceUrl` 使用 master 下同一路径，供跨提交去重。内容有变化时应复核新版本。`sourceSnapshot`、`sourceCommit`、`sourceBlob` 供回溯原文，`sourceLabel` 和 `license` 记录来源。
- `parseMarkdown(markdown, path)` 提取标题、食材、计算、操作等章节。缺少标题、食材或步骤时抛错。时长只读取简介，未识别的时长及份数用 0 表示。区间、冲突和复杂公式按未明确用量处理，记作 `[名称, 0, "适量"]`，不自动扣减库存。
- `中国 / 亚洲` 是这个采集器的默认值，来源也包含其他国家的菜式。核对国别、实际份数、调料、可选项和工具误识别。遇到多组含“版本”的三级操作标题时只取首组步骤，配料仍需复核。查看 `reviewNotes`，确认无误后再进入推荐库。

## 五份样本验收

通过 GitHub 连接器按上述提交读取下列文件，在内存中校验五个 Git blob 摘要，并将目录和内容作为测试响应传给采集器。首批返回 5 条，无采集错误。相同游标再次执行返回 0 条。这次检查覆盖真实文本解析与增量逻辑，未验证执行机的公网直连。表中数字只反映该版本的解析结果。

| 相对仓库路径 | 用时（分钟） | 食材数 | 有数值的食材数 | 步骤数 |
| --- | ---: | ---: | ---: | ---: |
| dishes/vegetable_dish/拔丝土豆/拔丝土豆.md | 30 | 6 | 6 | 6 |
| dishes/meat_dish/宫保鸡丁/宫保鸡丁.md | 90 | 20 | 17 | 9 |
| dishes/aquatic/白灼虾/白灼虾.md | 15 | 11 | 8 | 7 |
| dishes/vegetable_dish/炒青菜.md | 10 | 6 | 5 | 8 |
| dishes/vegetable_dish/西红柿炒鸡蛋.md | 15 | 6 | 1 | 16 |

复现时，按上述提交和相对路径读取 UTF-8 正文，将正文和相对路径传入 `parseMarkdown`。可分别比较 `minutes`、`ingredients.length`、`ingredients.filter(row=>row[1]>0).length` 和 `steps.length`。离线测试只包含自写样例，不保存这些原文。
