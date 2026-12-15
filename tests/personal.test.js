'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const src=fs.readFileSync(path.join(__dirname,'../android/personal.js'),'utf8')
const tick=()=>new Promise(resolve=>setTimeout(resolve,5))

// Model atomic IndexedDB commits and re-open the same records in a fresh page.
const rows=new Map()
let abort=false
function open() {
  const db={
    transaction() {
      const tx={}
      const next=new Map(rows)
      tx.objectStore=()=>({
        getAll:()=>({result:Array.from(next.values())}),
        put(entry) { next.set(entry.key,entry); return {result:entry.key} },
        delete(key) {
          if (typeof key==='string') next.delete(key)
          else for (const k of next.keys()) if (k>=key.min && k<=key.max) next.delete(k)
          return {}
        }
      })
      queueMicrotask(()=>{
        if (abort) return tx.onabort()
        rows.clear()
        for (const [k,v] of next) rows.set(k,v)
        tx.oncomplete()
      })
      return tx
    }
  }
  const req={result:db}
  queueMicrotask(()=>req.onsuccess())
  return req
}
function boot() {
  const assets={'/assets/icons/own.png':'placeholder'}
  const active=new Map()
  let n=0
  const URL={
    createObjectURL(blob){ const url='blob:'+ ++n; active.set(url,blob); return url },
    revokeObjectURL(url){active.delete(url)}
  }
  const page={data:{draft:'未完成的清单'},updates:0,refreshPhotos(){this.updates++}}
  const pages=[page]
  const wx={
    chooseMedia({success}) { success({tempFiles:[{tempFilePath:'picked'}]}) },
    getFileSystemManager:()=>({readFile({filePath,success}){
      assert.equal(filePath,'picked')
      success({data:Buffer.from('local jpeg').toString('base64')})
    }})
  }
  vm.runInNewContext(src,{wx,assets,URL,Blob,atob,setTimeout,pages,currentPage:()=>page,
    indexedDB:{open},IDBKeyRange:{bound:(min,max)=>({min,max})}})
  return {wx,assets,active,page,pages}
}

async function run() {
  const {wx,assets,active,page,pages}=boot()
  const first=await wx.setPersonalPhoto('mine1','cover')
  assert.equal(wx.personalPhoto('mine1','cover'),first)
  assert.equal(await active.get(assets[first]).text(),'local jpeg')
  const pick=wx.chooseMedia
  wx.chooseMedia=({fail})=>fail({errMsg:'cancel'})
  await assert.rejects(wx.setPersonalPhoto('mine1','cover'),/已取消/)
  wx.chooseMedia=pick
  abort=true
  await assert.rejects(wx.setPersonalPhoto('mine1','cover'),/设备存储/)
  abort=false
  assert.equal(wx.personalPhoto('mine1','cover'),first)
  const originalUrl=assets[first]
  pages.unshift({data:{pic:first}})
  const second=await wx.setPersonalPhoto('mine1','cover')
  assert.notEqual(second,first)
  assert.equal(assets[first],assets[second])
  await tick()
  assert(!active.has(originalUrl))
  pages.shift()
  await wx.setPersonalPhoto('mine1','1')
  await wx.setPersonalPhoto('mine10','cover')
  assert(!Object.hasOwn(assets,first))
  assert.equal(rows.size,3)
  assert.equal(page.data.draft,'未完成的清单')
  const restored=boot()
  await tick()
  assert.equal(restored.page.updates,1)
  const after=restored.wx
  assert(after.personalPhoto('mine1','1') && after.personalPhoto('mine1','cover'))
  await after.removePersonalPhoto('mine1','1')
  assert.equal(after.personalPhoto('mine1','1'),'')
  assert(after.personalPhoto('mine1','cover'))
  let resume
  after.chooseMedia=({success})=>{resume=()=>success({tempFiles:[{tempFilePath:'picked'}]})}
  const late=after.setPersonalPhoto('mine1','2')
  await after.removeDishPhotos('mine1')
  resume()
  await assert.rejects(late,/已取消/)
  await tick()
  assert.equal(after.personalPhoto('mine1','cover'),'')
  assert(after.personalPhoto('mine10','cover'))
  assert.deepEqual([...rows.keys()],['mine10/cover'])
  assert.equal(restored.active.size,1)
  await after.removeDishPhotos('mine10')
  await tick()
  assert.equal(restored.active.size,0)
  assert.deepEqual(Object.keys(restored.assets),['/assets/icons/own.png'])
  assert.equal(rows.size,0)
  console.log('通过，个人成品与步骤照片的取消、更新、失败回滚、重开恢复、整菜清理和延迟回调。')
}
run().catch(e=>{console.error(e);process.exitCode=1})
