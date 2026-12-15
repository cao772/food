'use strict'
// No HTTP server or provider credential on the phone. The Mac connects to a
// one-session socket through the single USB device selected by adb -d.
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const {randomBytes} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {createKitchen,publicFailure,MAX_BODY} = require('./index')
const HELLO = 'ONEBITE/1'

function attach(socket,kitchen,onReady) {
  let established = false, buffer = ''
  socket.setEncoding('utf8')
  socket.write(HELLO+'\n')
  socket.on('data',chunk=>{
    buffer += chunk
    let n
    while ((n=buffer.indexOf('\n')) >= 0) {
      const line=buffer.slice(0,n)
      buffer=buffer.slice(n+1)
      if (!established) {
        if (line!==HELLO) return socket.destroy()
        established=true
        continue
      }
      if (Buffer.byteLength(line)>MAX_BODY+128) return socket.destroy()
      let body
      try { body=JSON.parse(line) } catch { return socket.destroy() }
      if (Number.isInteger(body?.ready) && Number.isInteger(body.icon)) {
        onReady(body.ready,body.icon)
        continue
      }
      if (!Number.isSafeInteger(body?.id) || body.id<1) return socket.destroy()
      const send = result => {
        if (!socket.destroyed) socket.write(JSON.stringify({id:body.id,...result})+'\n')
      }
      kitchen.handle(()=>body.data).then(data=>send({statusCode:200,data}),error=>send(publicFailure(error)))
    }
    if(buffer.length>MAX_BODY+128) socket.destroy()
  })
}

function main() {
  const kitchen=createKitchen()
  if(!kitchen.health.configured) throw Error('请检查 server/.env 中的模型配置。')
  const sdk=process.env.ANDROID_HOME || path.join(process.env.HOME,'.local/share/food-android')
  const bin=path.join(sdk,'platform-tools/adb')
  const adb=(...args)=>execFileSync(fs.existsSync(bin)?bin:'adb',['-d',...args],{
    encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe'],
    env:{HOME:process.env.HOME,PATH:process.env.PATH}
  }).trim()
  const channel=randomBytes(24).toString('hex')
  const started=adb('shell','am','start','-W','-n','com.cao772.onebite/.MainActivity','--es','kitchenChannel',channel)
  if(!started.includes('Status: ok')) throw Error('请先安装一口世界，解锁安卓手机并授权 USB 调试。')
  const port=Number(adb('forward','tcp:0','localabstract:onebite.'+channel))
  if (!Number.isInteger(port) || port<1 || port>65535) throw Error('ADB 转发失败。')
  function cleanup() {
    try { adb('forward','--remove','tcp:'+port) } catch { /* unplugged */ }
  }
  process.once('exit',cleanup)
  const socket=net.connect({host:'127.0.0.1',port})
  let ready=false
  const timer=setTimeout(()=>socket.destroy(),15000)
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>socket.destroy())
  socket.on('error',()=>console.error('USB 连接已断开。'))
  socket.once('close',()=>{
    clearTimeout(timer)
    if (!ready) {
      process.exitCode=1
      console.error('未收到 App 就绪回执，请确认 APK 版本、解锁状态和 USB 调试连接。')
    } else console.log('已退出在线模式。')
  })
  attach(socket,kitchen,(count,icon)=>{
    if(ready)return
    clearTimeout(timer)
    ready=true
    console.log('一口世界已连接，手机内置 '+count+' 道菜，封面宽 '+icon+' 像素。按 Ctrl+C 停止。')
  })
}

module.exports={attach}
if (require.main===module) {
  try { main() }
  catch(e) {
    console.error(e.cmd ? 'ADB 无法连接。请只连接一台已授权 USB 调试的安卓手机，并安装一口世界。' : e.message)
    process.exitCode=1
  }
}
