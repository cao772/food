// 只填自有中转服务的完整接口地址。密钥和模型配置始终留在服务端。
// 微信开发者工具本机联调示例 http://127.0.0.1:8787/v1/kitchen
const SERVICE_URL = ''
const MAX_BYTES = 3 * 1024 * 1024
const approved = {chat:false, post:false}

function enabled() {
  if (typeof wx !== 'undefined' && wx && wx.usbConnected) return wx.usbConnected()
  return !!(typeof wx !== 'undefined' && wx && typeof wx.request === 'function' &&
    /^(?:https:\/\/[^/\s]+|http:\/\/127\.0\.0\.1(?::\d+)?)\//.test(SERVICE_URL))
}

function ensure() {
  if (!enabled()) throw new Error('未连接模型服务，可使用本地录入。')
}

function consent(kind) {
  if (approved[kind]) return Promise.resolve()
  const photo = kind === 'photo'
  const data = kind === 'chat'
    ? '你的问题、最近四轮在线对话、食材名称和数量、候选菜名及相关菜谱摘要'
    : kind === 'post' ? '你粘贴的帖子正文' : '选中的这张照片'
  return new Promise((resolve,reject) => {
    wx.showModal({
      title: photo ? '上传图片识别？' : '使用在线模型？',
      content: data + (wx.usbConnected ? '将经 USB 连接的电脑发给模型服务，可能消耗额度。' : '将通过小程序后端发送给配置的模型服务。') +
        (photo ? '请先遮住姓名、地址、付款码和订单号等隐私信息。'
          : '请勿提供隐私信息。确认后本次运行的同类请求不再重复提示。'),
      confirmText: photo ? '上传识别' : '同意发送',
      cancelText:'取消',
      success(res) {
        if (!res.confirm) return reject(new Error('已取消'))
        if (!photo) approved[kind] = true
        resolve()
      },
      fail() { reject(new Error('无法确认，未发送数据。')) }
    })
  })
}

function request(data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: SERVICE_URL, method:'POST', data, timeout:55000,
      header:{'content-type':'application/json'},
      success(res) {
        const body=res.data
        if (res.statusCode!==200 || !body || typeof body!=='object') {
          const msg = body && typeof body.error==='string' && body.error.length<=100 ? body.error : '识别服务暂时不可用，请稍后再试。'
          reject(new Error(msg))
        } else resolve(body)
      },
      fail() { reject(new Error('连接模型服务失败，请检查网络和服务地址。')) }
    })
  })
}

function validText(v,n) { return typeof v==='string' && !!v.trim() && v.length<=n }
function invalid() { throw new Error('模型返回不完整，请换一份更清晰的材料。') }

async function chat(text, pantry, names, history=[]) {
  ensure()
  if (!validText(text,1000)) throw new Error('请输入 1 至 1000 字的问题。')
  const items=pantry.map(({name,note})=>({name, note:note || ''}))
  const choices=names.map(({id,name,country,minutes,missing,percent,details})=>{
    const c={id,name,country,minutes,missing,percent}
    if (details) c.details=details
    return c
  })
  await consent('chat')
  const payload={kind:'chat',text,pantry:items,names:choices}
  if (history.length) payload.history=history.slice(-8)
  const r=await request(payload)
  if (!validText(r.reply,800) || !Array.isArray(r.ids) || r.ids.length>3 ||
      r.ids.some(id=>!choices.some(c=>c.id===id))) invalid()
  return {reply:r.reply,ids:r.ids}
}

function postResult(r) {
  if (!validText(r.name,48) || !validText(r.ingredients,1800) || !validText(r.steps,4000) ||
      typeof r.country!=='string' || r.country.length>24 ||
      !Number.isInteger(r.minutes) || r.minutes<0 || r.minutes>1440) invalid()
  return {name:r.name,ingredients:r.ingredients,steps:r.steps,minutes:r.minutes,country:r.country}
}

async function parsePost(text) {
  ensure()
  if (!validText(text,8000)) throw new Error('请粘贴 8000 字以内的菜谱正文。')
  if (!text.replace(/https?:\/\/\S+/ig,'').trim()) throw new Error('请提供帖子正文或图片，仅凭链接无法读取菜谱。')
  await consent('post')
  return postResult(await request({kind:'post',text}))
}

function pick() {
  return new Promise((resolve,reject) => {
    if (!wx.chooseMedia || !wx.getFileSystemManager) return reject(new Error('当前环境不支持选择照片，请在微信中使用。'))
    wx.chooseMedia({
      count:1,mediaType:['image'],sourceType:['album','camera'],sizeType:['compressed'],
      success(res) {
        const file=res.tempFiles && res.tempFiles[0]
        if (!file || !file.tempFilePath) return reject(new Error('未选中照片。'))
        if (file.size>MAX_BYTES) return reject(new Error('图片超过 3 MB，请裁剪或压缩后重试。'))
        resolve(file.tempFilePath)
      },
      fail(e) { reject(new Error(e.errMsg==='size' ? '请选取 32 MB 以内的图片。' : /cancel/i.test(e.errMsg || '') ? '已取消' : '无法选取照片，请检查相册或相机权限。')) }
    })
  })
}

function read(path) {
  return new Promise((resolve,reject) => {
    wx.getFileSystemManager().readFile({
      filePath:path, encoding:'base64',
      success(res) {
        const data=res.data
        if (typeof data!=='string' || data.length>MAX_BYTES*4/3) return reject(new Error('图片读取失败或超过 3 MB。'))
        const mime=data.startsWith('/9j/') ? 'image/jpeg' : data.startsWith('iVBORw0K') ? 'image/png' : null
        if (!mime) return reject(new Error('请选择 JPG 或 PNG 格式的图片。'))
        resolve('data:'+mime+';base64,'+data)
      },
      fail() { reject(new Error('照片读取失败，请重新选择。')) }
    })
  })
}

async function photo(kind) {
  ensure()
  if (!['receipt','food','post'].includes(kind)) throw new Error('请选择小票、食材或菜谱截图。')
  const path=await pick()
  await consent('photo')
  const image=await read(path)
  const r=await request({kind,image})
  if (kind==='post') return postResult(r)
  if (!Array.isArray(r.items) || r.items.length>80 ||
      r.items.some(i=>!i || !validText(i.name,32) || typeof i.note!=='string' || i.note.length>32)) invalid()
  return {items:r.items.map(({name,note})=>({name,note}))}
}

module.exports={enabled,chat,parsePost,photo}
