# 厨房助手模型服务

这是供微信开发者工具本机联调的 Node.js 服务。厨房对话、帖子整理、购物小票、食材照片和菜谱截图均可使用同一份 DeepSeek 配置。小程序只保存后端地址。密钥只留在服务端，勿写入前端、仓库、截图或对话。

## Mac 快速启动

在仓库根目录打开 zsh 终端。需要 Node.js 18 或更高版本，无第三方依赖。先执行 `node server/server.test.js` 可在本机用模拟响应验证五个入口，无需密钥或模型额度。

只接 DeepSeek 时，下面的命令会隐藏密钥输入。启动和健康检查不调用模型，实际请求可能消耗额度。

```sh
read -rs 'DEEPSEEK_API_KEY?请输入 DeepSeek 密钥 '
echo
export DEEPSEEK_API_KEY
node server/index.js
```

也可以用 [Node.js 20.6 或更高版本的环境文件功能](https://nodejs.org/api/cli.html#--env-filefile)。复制一次配置模板，在本机编辑 `server/.env` 填入密钥。保留默认值即可让文本和图片都用 `deepseek-flash`。终端已有的同名变量会优先于文件生效。

```sh
cp -n server/.env.example server/.env
chmod 600 server/.env
```

编辑后运行 `node --env-file=server/.env server/index.js`。换密钥或模型后重启进程。

另开终端执行 `curl http://127.0.0.1:8787/health`。正常配置会返回 `{"configured":true,"provider":"deepseek"}`，这只表示本机已识别配置。上游权限和余额在实际调用时验证。未配置或配置冲突时，模型接口返回 503。

## 微信开发者工具联调

1. 修改 `miniprogram/utils/ai.js` 顶部的 `SERVICE_URL` 为 `http://127.0.0.1:8787/v1/kitchen`，在允许访问本机服务的开发环境重新编译。离线 HTML 始终只用本地规则。
2. 在厨房助手问“用家里的食材推荐一道菜”，确认发送。再用具体菜名问做法，追问“没有这个配菜，能换什么？”。网络请求应返回 200，推荐卡片只取自候选菜谱。若模型不可用，页面会回到本地推荐。查询库存、确认增删等操作由本地处理。
3. 在食材库分别试拍小票、实物。检查食材名称、数量和单位，修正后再确认入库。若取消上传，照片不会发送。
4. 在“我的菜”中导入有权使用的帖子正文或截图。核对两人份用量、步骤及时间。只有分享链接时需要补正文。保存后进入“想尝试”，不会自动打卡。
5. 停止联调时清空 `SERVICE_URL` 并关闭服务。建议不要提交临时调试地址。

手机上的 `127.0.0.1` 指向手机自身。该服务仅监听开发机回环地址，不含多用户鉴权，不能直接对公网开放。真机调试和上线前需要通过具备身份验证、额度管理和 HTTPS 的后端提供接口，设置好微信请求域名、相机和相册权限并验证隐私授权。

## 模型配置

| 环境变量 | 用途 |
| --- | --- |
| `DEEPSEEK_API_KEY` | 使用 DeepSeek 时唯一必填项。只发往 `https://api.deepseek.com/chat/completions` |
| `DEEPSEEK_MODEL` | 厨房对话与帖子正文，默认 `deepseek-flash` |
| `DEEPSEEK_VISION_MODEL` | 小票、实物、菜谱截图，默认 `deepseek-flash`。更换文本模型不影响图片模型 |
| `AI_PROVIDER` | 有两套密钥时明确填 `deepseek` 或 `compatible`。只设置一种密钥时自动选择 |
| `PORT` | 本机端口，默认 8787 |

DeepSeek 模式关闭思考并使用 JSON 输出。客户端不提交模型名、上游地址或密钥。空白、截断、非预期字段或候选清单外的 ID 会被拒绝。服务不自动重发付费请求。协议依据见 [首次调用](https://api-docs.deepseek.com/zh-cn/)、[图像理解](https://api-docs.deepseek.com/zh-cn/guides/vision/)、[思考模式](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/) 和 [JSON 输出](https://api-docs.deepseek.com/zh-cn/guides/json_mode/)。

保留百炼等兼容服务时，选择 `AI_PROVIDER=compatible`，填写 `AI_ENDPOINT`、`AI_API_KEY`、`AI_MODEL`。接口地址应为包含 `/chat/completions` 的完整 HTTPS 地址，也允许本机回环 HTTP 接口。可用 `AI_VISION_MODEL` 指定接受 Base64 图片的模型，省略时沿用文本模型。仅在该服务支持时设置 `AI_DISABLE_THINKING=1` 发送 `enable_thinking=false`。可参考[百炼接口说明](https://help.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions/)和[视觉理解说明](https://help.aliyun.com/zh/model-studio/vision)。

## 数据与测试范围

- 厨房对话发送当前问题、食材及数量、候选菜谱信息，可附最近四轮文字对话（`history` 最多 8 条，每条最多 300 字）。明确点名、追问最近推荐的菜或筛选结果较少时，可附最多两道菜的做法摘要（`names[].details` 每条最多 400 字）。对话历史不接受照片。
- 整理帖子发送正文或指定截图。两类文字请求首次发送分别确认，照片逐张确认。上传前先遮住地址、电话、支付码或订单号。
- 服务不将请求体、照片或密钥写入日志或文件。供应商的数据处理以所用服务配置为准。模型返回的内容需要用户核对，模型无权直接改动食材库存。
- 只接收 JPEG、PNG，单张最大 3 MiB。全局每分钟最多 20 次请求，最多同时处理 3 次。项目自测只使用本地模拟模型，识别精度和真机行为需要搭配真实服务验证。
