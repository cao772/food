'use strict'
const assert = require('node:assert/strict')
const net = require('node:net')
const vm = require('node:vm')
const fs = require('node:fs')
const {once} = require('node:events')
const {attach} = require('../server/usb')
const {createKitchen} = require('../server/index')
const {library} = require('../miniprogram/utils/book')

async function main() {
  let calls=0, approved=false, connected=true, online=true
  const kitchen=createKitchen({DEEPSEEK_API_KEY:'mock-only'},async(url,opts)=>{
    calls++
    const text=JSON.parse(JSON.parse(opts.body).messages[1].content)
    assert.equal(text.question,'土豆怎么切？')
    return Response.json({choices:[{message:{content:JSON.stringify({reply:'去皮后切片。',ids:[]})}}]})
  })
  const server=net.createServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const phone=net.connect(server.address().port,'127.0.0.1')
  const [mac]=await once(server,'connection')
  try {
    const wx={showModal(opts){opts.success({confirm:approved})}}
    const window={OneBite:{connected:()=>connected,send(raw){phone.write(raw+'\n')}},addEventListener(){}}
    const pages=[{setData(data){online=data.online}}]
    const context={window,wx,pages,clearTimeout,setTimeout,module:{}}
    vm.runInNewContext(fs.readFileSync('android/runtime.js','utf8'),context)
    vm.runInNewContext(fs.readFileSync('miniprogram/utils/ai.js','utf8'),context)
    const ai=context.module.exports
    const ready=new Promise(resolve=>attach(mac,kitchen,(count,icon)=>resolve({count,icon})))
    let line=''
    phone.setEncoding('utf8')
    phone.on('data',chunk=>{
      line+=chunk
      while(line.includes('\n')) {
        const n=line.indexOf('\n'), part=line.slice(0,n)
        line=line.slice(n+1)
        if(part==='ONEBITE/1') {
          phone.write('ONEBITE/1\n{"rea')
          phone.write('dy":'+library.length+',"icon":1254}\n')
        } else window.onKitchen(part)
      }
    })
    assert.deepEqual(await ready,{count:library.length,icon:1254})
    assert(ai.enabled())
    await assert.rejects(ai.chat('土豆怎么切？',[],[]),/已取消/)
    assert.equal(calls,0)
    approved=true
    assert.equal((await ai.chat('土豆怎么切？',[],[])).reply,'去皮后切片。')
    const result=await new Promise((success,fail)=>wx.request({data:{kind:'illegal'},timeout:2000,success,fail}))
    assert.equal(result.statusCode,400)
    connected=false
    window.onKitchen('{"online":false}')
    assert(!ai.enabled() && !online)
    await assert.rejects(ai.chat('土豆怎么切？',[],[]),/未连接/)
    assert.equal(calls,1)
    console.log('通过，App 授权、USB 握手、分段传输、模拟模型、请求校验和离线回退。')
  } finally {
    phone.destroy()
    mac.destroy()
    server.close()
  }
}
const timeout=setTimeout(()=>{throw Error('USB 模拟测试超时')},8000)
main().finally(()=>clearTimeout(timeout)).catch(err=>{console.error(err);process.exitCode=1})
