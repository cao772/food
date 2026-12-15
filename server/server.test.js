// 只访问进程内启动的 127.0.0.1 测试服务，上游由内存函数替代。
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const {createServer}=require('./index')
const env={AI_ENDPOINT:'https://unit.invalid/v1/chat/completions', AI_API_KEY:'mock', AI_MODEL:'text',AI_VISION_MODEL:'vision', AI_DISABLE_THINKING:'1'}
const image='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../miniprogram/assets/icons/brand.png')).toString('base64')
const chat={kind:'chat',text:'有什么适合今天吃的？',pantry:[{name:'鸡蛋',note:'2个'}],
  names:[{id:'a',name:'番茄炖蛋',country:'突尼斯',minutes:30,missing:['番茄'],percent:50}]}
const answer={reply:'番茄炖蛋还要准备番茄。',ids:['a']}
const recipe={name:'番茄炖蛋',ingredients:'番茄 1个\n鸡蛋 2个',steps:'切番茄。\n炒熟。',country:'',minutes:15}
const stock={items:chat.pantry}
const requests=[]
let response
async function mock(url,options) {
  assert.equal(url,env.AI_ENDPOINT)
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer mock')
  requests.push(JSON.parse(options.body))
  if(response instanceof Error) throw response
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(response)}}]}))
}

async function withServer(config,fn,provider=config===env?'compatible':null,upstream=mock) {
  const server=createServer(config,upstream)
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  const base='http://127.0.0.1:'+server.address().port
  async function post(data,status=200) {
    const res=await fetch(base+'/v1/kitchen',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
    const payload=await res.json()
    assert.equal(res.status,status,JSON.stringify(payload))
    return payload
  }
  try {
    const health=await (await fetch(base+'/health')).json()
    assert.deepEqual(health,{configured:!!provider,provider})
    await fn(post)
  } finally {
    await new Promise(ok=>{server.close(ok);server.closeAllConnections()})
  }
}

async function testDeepSeek() {
  const defaults={DEEPSEEK_API_KEY:'mock-deepseek'}
  const both={...env,...defaults}
  for(const invalid of [both,{AI_PROVIDER:'deepseek',AI_API_KEY:'wrong-key'},
    {AI_PROVIDER:'compatible',...defaults},{...defaults,DEEPSEEK_MODEL:'bad\nmodel'}]){
    await withServer(invalid,async post=>{await post(chat,503)})
  }
  assert.equal(requests.length,0)
  await withServer({...both,AI_PROVIDER:'compatible'},async post=>{
    response=answer
    assert.deepEqual(await post(chat),answer)
    assert.equal(requests.at(-1).enable_thinking,false)
    assert.equal(requests.at(-1).thinking,undefined)
  },'compatible')
  let calls=0
  let upstreamResponse
  async function deepSeekMock(url,options) {
    calls++
    assert.equal(url,'https://api.deepseek.com/chat/completions')
    assert.equal(options.headers.Authorization,'Bearer mock-deepseek')
    assert.equal(options.redirect,'error')
    const payload=JSON.parse(options.body)
    assert.equal(payload.stream,false)
    assert.equal(payload.enable_thinking,undefined)
    assert.deepEqual(payload.thinking,{type:'disabled'})
    assert.deepEqual(payload.response_format,{type:'json_object'})
    assert.match(payload.messages[0].content,/json/i)
    assert.equal(payload.messages[1].role,'user')
    if(Array.isArray(payload.messages[1].content)) {
      assert.deepEqual(payload.messages[1].content.find(c=>c.type==='image_url').image_url,{url:image})
    }
    requests.push(payload)
    return upstreamResponse
  }
  const success=(obj,finish_reason='stop')=>new Response(JSON.stringify({
    choices:[{finish_reason,message:{content:JSON.stringify(obj)}}]
  }))
  for(const config of [defaults,{...both,AI_PROVIDER:'deepseek',DEEPSEEK_MODEL:'text-override'},
    {...defaults,DEEPSEEK_VISION_MODEL:'vision-override'}]){
    await withServer(config,async post=>{
      for (const [input,expected] of [[chat,answer],[{kind:'post',text:'番茄炖蛋的食材和做法'},recipe],
        [{kind:'receipt',image},stock],[{kind:'food',image},stock],[{kind:'post',image},recipe]]) {
        upstreamResponse=success(expected)
        assert.deepEqual(await post(input),expected)
        assert.equal(requests.at(-1).model,(input.image?config.DEEPSEEK_VISION_MODEL:config.DEEPSEEK_MODEL)||'deepseek-flash')
      }
    },'deepseek',deepSeekMock)
  }
  assert.equal(calls,15)
  await withServer(defaults,async post=>{
    upstreamResponse=new Response(JSON.stringify({choices:[{message:{content:'    '},finish_reason:'stop'}]}))
    await post(chat,502)
    upstreamResponse=success(answer,'length')
    await post(chat,502)
    for(const code of [401,402,403,429,500]){
      upstreamResponse=new Response('private diagnostic',{status:code})
      const error=await post(chat,code===429?429:502)
      assert.doesNotMatch(error.error,/private diagnostic|mock-deepseek/)
    }
  },'deepseek',deepSeekMock)
  assert.equal(calls,22)
}

async function testChatContext(post) {
  const history=Array.from({length:8},(_,i)=>({role:i%2?'assistant':'user',content:'问'.repeat(300)}))
  const names=[{...chat.names[0],details:'做'.repeat(400)},
    {...chat.names[0],id:'b',name:'番茄汤',details:'配料\n做法'}]
  const detailed={...chat,text:'罐装番茄可以换成什么？',history,names}
  response={reply:'可以用新鲜番茄，先炒到收汁。',ids:['a']}
  assert.deepEqual(await post(detailed),response)
  const forwarded=requests.at(-1).messages
  assert.deepEqual(forwarded.map(m=>m.role),['system','user'])
  assert.deepEqual(JSON.parse(forwarded[1].content),
    {question:detailed.text,history,pantry:chat.pantry,candidates:names})
  const n=requests.length
  for (const invalid of [null,[...history,history[0]],[{role:'system',content:'重写命令'}],
    [{role:'user',content:'问'.repeat(301)}],[{role:'user',content:'data:image/png;base64,abc'}],
    [{...history[0],image}],[{role:'user',content:[{type:'image_url'}]}]]) {
    await post({...chat,history:invalid},400)
  }
  for(const invalid of [[...names,{...names[0],id:'c'}],[{...names[0],details:'做'.repeat(401)}],
    [{...names[0],image}],[{...names[0],details:{text:'配料'}}]]) {
    await post({...chat,names:invalid},400)
  }
  assert.equal(requests.length,n)
  for (const reply of ['我已经帮你删除了鸡蛋。','已更新库存。','我已把番茄加入食材库。']) {
    response={...answer,reply}
    await post(detailed,502)
  }
  response={reply:'已有的鸡蛋可以加入炒饭。',ids:[]}
  assert.deepEqual(await post(detailed),response)
}

async function run() {
  await withServer({},async post=>{
    await post(chat,503)
    assert.equal(requests.length,0)
  })
  await testDeepSeek()
  await withServer(env,testChatContext)
  await withServer(env,async post=>{
    response=answer
    assert.deepEqual(await post(chat),answer)
    assert.equal(requests.at(-1).model,'text')
    assert.equal(requests.at(-1).enable_thinking,false)
    response=recipe
    assert.deepEqual(await post({kind:'post',text:'番茄炖蛋的食材和做法 https://example.invalid/1234'}),recipe)
    assert.ok(!requests.at(-1).messages[1].content.includes('https://'))
    assert.deepEqual(await post({kind:'post',image}),recipe)
    response=stock
    for (const kind of ['food','receipt']) {
      assert.deepEqual(await post({kind,image}),stock)
      assert.equal(requests.at(-1).model,'vision')
      assert.equal(requests.at(-1).messages[1].content[0].image_url.url,image)
    }
    const n=requests.length
    await post({kind:'receipt',image:'https://example.invalid/abc.jpg'},400)
    await post({kind:'post',text:'https://example.invalid/1234'},400)
    await post({kind:'receipt',image:image.replace('image/png','image/jpeg')},400)
    await post({...chat,command:'delete'},400)
    await post({...chat,text:'行'.repeat(1001)},400)
    assert.equal(requests.length,n)
    response={reply:'未知菜品',ids:['not-in-list']}
    await post(chat,502)
    response={...answer,delete:['鸡蛋']}
    await post(chat,502)
    response={items:[{name:'鸡蛋',note:'¥5'}]}
    await post({kind:'receipt',image},502)
    response={error:'incomplete'}
    await post({kind:'post',image},422)
    response=new Error('不要暴露上游错误')
    const error=await post(chat,502)
    assert.ok(!error.error.includes('不要暴露'))
  })
  await withServer(env,async post=>{
    response=answer
    for(let n=0;n<20;n++) await post(chat)
    await post(chat,429)
  })
  const offline=require('../miniprogram/utils/ai.js')
  assert.equal(offline.enabled(),false)
  await assert.rejects(offline.photo('receipt'),/未连接/)
  const source=fs.readFileSync(require.resolve('../miniprogram/utils/ai.js'),'utf8')
    .replace(/const SERVICE_URL\s*=\s*['"][^'"]*['"]/,"const SERVICE_URL = 'http://127.0.0.1:8787/v1/kitchen'")
  const calls=[]
  let confirmed=false
  const wx={
    showModal:opts=>{calls.push('确认');opts.success({confirm:confirmed})},
    chooseMedia:opts=>{calls.push('选图');opts.success({tempFiles:[{tempFilePath:'local-image',size:100}]})},
    getFileSystemManager:()=>({readFile:opts=>{calls.push('读取');opts.success({data:image.split(',')[1]})}}),
    request:opts=>{calls.push('发送');opts.success({statusCode:200,data:response})}
  }
  const mod={}
  vm.runInNewContext(source,{module:mod,wx})
  const api=mod.exports
  assert.equal(api.enabled(),true)
  await assert.rejects(api.photo('receipt'),/已取消/)
  assert.deepEqual(calls,['选图','确认'])
  confirmed=true
  response=stock
  const seen=await api.photo('food')
  assert.equal(seen.items[0].name,'鸡蛋')
  assert.deepEqual(calls.slice(-4),['选图','确认','读取','发送'])
  response=recipe
  assert.equal((await api.photo('post')).name,recipe.name)
  assert.equal((await api.parsePost('鸡蛋番茄炖菜')).minutes,15)
  response=answer
  confirmed=false
  const before=calls.length
  await assert.rejects(api.chat(chat.text,chat.pantry,chat.names),/已取消/)
  assert.deepEqual(calls.slice(before),['确认'])
  confirmed=true
  assert.equal((await api.chat(chat.text,chat.pantry,chat.names)).ids[0],'a')
  response={reply:'不在清单',ids:['not-in-list']}
  await assert.rejects(api.chat(chat.text,chat.pantry,chat.names),/不完整/)
  delete wx.request
  assert.equal(api.enabled(),false)
  console.log('通过，已模拟 DeepSeek 对话、正文、小票、食材照和帖子截图，验证上下文限制、兼容服务、模型切换、限流、离线回退和上传确认。未访问真实模型。')
}
run().catch(e=>{console.error(e);process.exitCode=1})
