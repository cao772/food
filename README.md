# 一口世界 · 家庭菜谱 Android App 和微信小程序

从家里的食材出发，发现新菜，复用自己做过的菜。Android App 通过本地 WebView 复用小程序页面和业务逻辑。

## 使用 Android 测试版

- 打开「发现 → 有图」，选择「茄子肉煎饼」或「湘祁米夫鸭」可逐步跟图做菜。0.5.0 内置 24 张中餐成品照、18 张步骤照。点图可看大图、摄影来源和许可。「+ 成品图」「+ 步骤图」仅保存到本机，卸载或清除应用数据会丢失个人记录和配图。
- 「发现 → 博主图文」收录 [底迪的公开目录](https://github.com/chengpeiquan/chengpeiquan.com/blob/64112abe7da2fe5587072abdcea9a2d8cda6fb0d/public/assets/json/cookbook/list/all.json) 中 136 篇文章，127 篇提供小红书入口。点开后由外部应用联网，可能需要登录。索引不计入离线菜谱。「我的菜 → 导入菜谱」支持有权使用的正文，连接助手后可选截图识别。
- 构建使用 JDK 17+、Android SDK Platform 35、Build Tools 35.0.0 和 Platform Tools，设置 JAVA_HOME 和 ANDROID_HOME。运行 `npm run android:build` 生成 `dist/onebite.apk`。连接一台已授权 USB 调试的 Android 9+ 手机，再运行 `npm run android:install` 覆盖安装。保留本机 `~/.local/share/onebite-signing` 的签名文件，勿上传。
- 离线浏览、采购和推荐无需密钥。使用在线助手时按 [服务配置](server/README.md) 在 Mac 准备好 `server/.env`，使用 Node.js 22，连接手机并双击「连接厨房助手.command」。终端保持打开，断开后可再次双击。实际模型请求可能消耗额度。

## 先跑一轮

| 用途 | 入口 |
| --- | --- |
| 让 Codex 增量采集并复核菜谱 | [CODEX_TASK.md](CODEX_TASK.md) 内含可直接粘贴的任务和执行规则 |
| 本机配置 DeepSeek | [服务端配置](server/README.md) 及 [环境变量模板](server/.env.example) |
| 采集中餐和家常菜 | [HowToCook 选源与校验](docs/HOWTOCOOK.md) |
| 补充不同国家的菜谱 | [登记已获准的多语言网页](docs/SOURCES.md) |
| 检查首次入库与重跑效果 | [15 份真实样本记录](docs/VALIDATION.md) |

0.5.0 内置 110 道菜，覆盖 44 个国家，其中中餐 67 道、30 分钟以内 87 道。美食护照固定记录最初 24 道代表菜。另有 `miniprogram/data/edition/` 的 80 道 AI 编写家常菜和 6 道经过复核的 HowToCook 菜谱。运行 `npm run audit:catalog` 检查当前数量、来源、重复和推荐结果。

在仓库根目录使用 Node.js 18 或更高版本执行，无需安装包或提供模型密钥。

```sh
npm test
npm run demo
npm run preview
```

用浏览器打开 `preview/one-bite.html`。需要开始采集时执行 `npm run daily`。首次采集将尝试读取 8 道 HowToCook 菜，另处理自行登记的网页与本地导入。脚本只执行一次，草稿保存在本机。由 Codex 按任务说明复核并运行 `npm run catalog` 后，新增菜才进入小程序。正常采集、去重、排序与评测不会调用付费模型。

## 导入微信开发者工具

克隆本仓库后，在[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)中选择“小程序”，导入含有 `project.config.json` 的 `food` 根目录。配置使用 `touristappid` 演示占位。如果工具要求 AppID，选择可用的测试号，或使用自己的小程序 AppID。不要在工程中放入 AppSecret。

直接编译即可体验本地功能，无需安装 npm 包。手机预览、相机和分享流程还需绑定自己的微信项目进行验证。本项目未发布。

## 三分钟试用

1. 进“食材库”，输入“鸡腿肉 350 克，米饭 2 碗”，核对后确认。照烧鸡腿饭显示 67%。点常用食材中的“西兰花”，匹配度变为 100%。打开详情，核对 2 人份鸡肉需 360 克，家里登记 350 克，仍需补足 10 克。页面并列显示两个数值，不自动判断重量是否足够。
2. 到“厨房助手”发送“买了鸡蛋6个，西红柿2个”。查看待写入内容，确认后能打开北非番茄炖蛋。再发“鸡蛋用完了”，试一次取消再确认，检查库存变化。
3. 到“我的菜”点“导入菜谱”，填入范例，提取草稿，核对食材和步骤后保存。香葱拌豆腐会进“想尝试”。做完步骤打卡或点“我做过”，就能在“我会的菜”中找到它。
4. 在希腊乡村沙拉和照烧鸡腿饭的详情分别点“我做过”确认。向助手发送“从我会的菜里推荐搭配”，查看两道菜的组合与缺料。
5. 在 1 至 8 人份之间切换，把多道菜加入采购单。相同名称、相同单位的食材合并。勾选后可以核对入库，实际购买量由用户填写。

示例会改变本机记录。可在食材库点击“用完了”，在菜谱详情点击“做过”撤销记录，在私房菜详情末尾删除示例。清空采购单不会删除食材库。

## 离线与在线

| 能力 | 离线体验和默认小程序 | 接好服务后的原生小程序 |
| --- | --- | --- |
| 食材录入 | 手写、常用项、小票文字、勾选的采购项 | 增加小票和食材照片识别 |
| 厨房助手 | 常用中文句式，查询、更新、删除、按库存推荐 | 增加菜谱推荐、步骤解释、替换建议与连续追问。库存变更仍由本地解析并确认 |
| 菜谱导入 | 手工录入、分段清晰的帖子正文 | 增加模型整理正文和截图 |
| 我的菜 | 本人确认后点亮，切换人数和再次跟做 | 同左 |

离线体验请用浏览器打开 HTML，部分聊天文件预览会禁止脚本。HTML 和小程序各自保存本地记录，无法互相同步。离线版不会发出模型请求。小程序默认不联网。需要拍照识别时可按 [模型服务配置说明](server/README.md) 在开发机联调。仅做过模拟模型测试，真实识别质量待验证。

## 开发与测试

微信小程序本身不依赖 Node.js。开发命令使用 Node.js 18 或更高版本，无外部依赖。进入项目根目录后运行以下命令。

```sh
node tests/run.js
npm run preview
```

- `miniprogram/data/recipes.js` 保存最初 24 道世界菜，`miniprogram/data/extra.js` 保存核对后的增量菜谱，配方以两人份为基准。食材由名称、数值、单位构成。非定量食材用数值 0 搭配“适量”“少许”等文字。
- `miniprogram/utils/kitchen.js` 定义主料、场景标签、同义词、食材解析与匹配排序。`pair.js` 挑选做过的互补菜品，`dialog.js` 区分问句、推荐和库存变更。
- `miniprogram/utils/post.js` 解析帖子和手工表单，`book.js` 负责目录、检索、按人数换算与采购汇总。`local.js` 管理本地记录，可在同一存储环境中读取上一版本的收藏、打卡和采购单。
- `miniprogram/pages/` 包含首页、菜谱、助手和导入页。首页下设独立的食材库、我的菜和采购单。
- `preview/` 将当前页面源码和本地素材打包为浏览器离线文件，只适配本项目用到的组件。测试用模拟页面和 DOM，无法替代真实浏览器、微信编译及真机测试。
- `server/` 为可选模型中转服务。本机测试服务没有多用户鉴权，不能直接公开部署。

菜谱未经逐道试做。Android 实拍图的作者、来源和许可见 [照片清单](android/photos.json)。原有 AI 示意图和食材插图不计入实拍。烹饪温度参考 [FoodSafety.gov](https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures)。上线前请试做并校对用量、过敏原、步骤与图片，完成微信隐私和设备测试。图标授权见 `LICENSE-lucide.txt`。
