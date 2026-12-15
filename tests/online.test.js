// node tests/online.test.js：使用真实页面和请求封装，只替换微信运行时与服务地址。
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const local=require('../miniprogram/utils/local')
const book=require('../miniprogram/utils/book')
const endpoint='https://kitchen.invalid/v1/kitchen'
const copy=value=>JSON.parse(JSON.stringify(value))
const event=dataset=>({currentTarget:{dataset}})
const events=[], requests=[], prompts=[]
let approved=false, answer, photo, writes=0, config

global.wx={
  getStorageSync(){}, setStorageSync(){writes++}, showToast(){}, pageScrollTo(){},
  showModal(opts){
    prompts.push(opts.content)
    events.push('授权')
    opts.success({confirm:approved})
  },
  chooseMedia(opts){
    events.push('选图')
    opts.success({tempFiles:[{tempFilePath:'wxfile://private',size:photo.length}]})
  },
  getFileSystemManager:()=>({readFile(opts){
    events.push('读取')
    opts.success({data:photo.toString('base64')})
  }}),
  request(opts){
    events.push('发送')
    requests.push(copy(opts))
    opts.success({statusCode:200,data:copy(answer)})
  }
}
global.Page=definition=>{config=definition}
function page(name) {
  require('../miniprogram/pages/'+name+'/'+name)
  const p={...config,data:copy(config.data),setData(patch,done){Object.assign(this.data,patch);if(done)done()}}
  p.onLoad({})
  if(p.onShow)p.onShow()
  assert.equal(p.data.online,true)
  return p
}

// 只在测试进程内启用在线模式，仓库中的地址保持原样。
const file=require.resolve('../miniprogram/utils/ai')
const source=fs.readFileSync(file,'utf8').replace(/const SERVICE_URL\s*=\s*['"][^'"]*['"]/,
  "const SERVICE_URL = '"+endpoint+"'")
const mod={}
vm.runInNewContext(source,{module:mod,wx})
Object.assign(require(file),mod.exports)

async function chatTest() {
  const p=page('chat')
  const last=()=>p.data.messages.at(-1)
  const history=[]
  async function change(text,after) {
    const eventCount=events.length, count=writes
    await p.respond(text)
    assert.equal(last().pending,true)
    assert.equal(writes,count)
    p.confirm(event({key:last().key}))
    assert.equal(writes,count+1)
    assert.deepEqual(local.load().pantry,after)
    assert.equal(events.length,eventCount,'库存操作不应触发授权或联网')
  }
  async function talk(text,reply,ids=[]) {
    const count=requests.length, before=writes
    answer={reply,ids}
    await p.respond(text)
    assert.equal(requests.length,count+1,text)
    assert.equal(writes,before)
    assert.equal(last().text,reply)
    assert.deepEqual(last().cards.map(c=>c.id),ids)
    const data=requests.at(-1).data
    assert.equal(data.kind,'chat')
    assert.equal(data.text,text)
    assert.deepEqual(data.pantry,local.load().pantry)
    assert.deepEqual(data.history,history.length?history.slice(-8):undefined)
    history.push({role:'user',content:text},{role:'assistant',content:reply.slice(0,300)})
    assert.ok(data.names.length<=60)
    const details=data.names.filter(c=>'details' in c)
    assert.ok(details.length<=2)
    for(const c of details)assert.ok(c.details.length>0 && c.details.length<=400)
    return data.names
  }

  const chicken={name:'鸡腿肉',note:'350克'}
  await change('买了鸡腿肉350克，鸡蛋6个',[chicken,{name:'鸡蛋',note:'6个'}])
  await p.respond('推荐一道快手菜')
  assert.deepEqual(events,['授权'])
  assert.match(prompts[0],/四轮.*食材.*摘要/)
  assert.match(last().text,/已取消/)
  approved=true
  const first=await talk('今天能用家里的食材做什么？','试试照烧鸡腿饭。',['teriyaki'])
  assert.ok(first.every(c=>!('details' in c)))
  assert.equal(first.find(c=>c.id==='teriyaki').percent,33)
  await change('鸡蛋还剩3个',[chicken,{name:'鸡蛋',note:'3个'}])
  await change('鸡蛋用完了',[chicken])
  const n=events.length
  await p.respond('家里有什么')
  assert.equal(events.length,n)
  assert.match(last().text,/鸡腿肉/)

  const named=await talk('照烧鸡腿饭怎么做？','先焯菜，再煎鸡腿。',['teriyaki'])
  assert.deepEqual(named.map(c=>c.id),['teriyaki'])
  assert.ok(named[0].details.includes(book.byId('teriyaki').steps[0][1]))
  const next=await talk('西兰花可以换什么？','可以试试芦笋。')
  assert.equal(next.find(c=>c.id==='teriyaki').details,named[0].details)
  await talk('怎样收汁？','小火慢慢收汁。'.repeat(55))
  await talk('什么时候关火？','酱汁略稠时关火。')
  await talk('还能配什么蔬菜？','胡萝卜也可以。')
  assert.equal(requests.at(-1).data.history.length,8)
  assert.equal(prompts.length,2,'同意后，同一轮运行不重复询问文字对话授权')
  assert.equal(writes,3)
  p.onUnload()
}

async function imageTest() {
  const home=page('home'), importer=page('importer')
  home.switchTo('pantry')
  const before=writes
  for(const kind of ['receipt','food','post']) {
    const post=kind==='post', jpeg=kind==='food'
    const pick=()=>post?importer.extract(event({kind:'photo'})):home.photo(event({kind}))
    photo=fs.readFileSync(path.join(__dirname,'../miniprogram/assets',jpeg?'food/teriyaki.jpg':'icons/brand.png'))
    answer=post?{name:'葱炒蛋',country:'中国',ingredients:'鸡蛋 2个\n葱 1根',steps:'打蛋\n炒熟',minutes:10}:
      {items:[{name:jpeg?'西兰花':'鸡蛋',note:'2个'}]}
    const start=events.length
    approved=false
    await pick()
    assert.deepEqual(events.slice(start),['选图','授权'])
    assert.match(prompts.at(-1),/隐私/)
    approved=true
    await pick()
    assert.deepEqual(events.slice(start+2),['选图','授权','读取','发送'])
    assert.deepEqual(requests.at(-1).data,
      {kind,image:'data:image/'+(jpeg?'jpeg':'png')+';base64,'+photo.toString('base64')})
    assert.equal(writes,before,'识别成功也只生成草稿')
    if(post) {
      assert.equal(importer.data.stage,'edit')
      assert.equal(importer.data.name,answer.name)
      assert.equal(importer.data.steps,answer.steps)
    } else {
      assert.equal(home.data.review[0].name,answer.items[0].name)
      home.cancelReview()
    }
  }
}

async function run() {
  await chatTest()
  await imageTest()
  for(const req of requests) {
    assert.equal(req.method,'POST')
    assert.equal(req.url,endpoint)
    assert.deepEqual(req.header,{'content-type':'application/json'})
  }
  console.log('通过，已模拟在线追问、菜谱摘要、库存操作仅本地确认，以及小票、实物和截图逐张授权。未联网。')
}
run().catch(err=>{console.error(err);process.exitCode=1})
