// 在独立 VM 里执行真实手账预览包。浏览器解码、文件选择器和 IndexedDB 用内存对象模拟。
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const vm=require('node:vm')
const {execFileSync}=require('node:child_process')
function bundle(mobile) {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'onebite-journal-'))
  try {
    const dest=path.join(tmp,'journal.html')
    execFileSync(process.execPath,[path.resolve(__dirname,'../preview/build.js'),dest,mobile?'--android':'--journal'])
    const html=fs.readFileSync(dest,'utf8')
    assert.ok(html.includes(mobile?"img-src data: blob: 'self'; connect-src 'none'":"img-src data: blob:; connect-src 'none'"))
    assert.ok(html.includes('rel="icon" href="data:image/jpeg;base64,'))
    const js=html.match(/<script>([\s\S]*?)<\/script>/)[1]
    return js.slice(0,js.lastIndexOf('})();'))+'Object.assign(out,{wx,pages,load,displayPicture,photoUrl});})();'
  } finally {fs.rmSync(tmp,{recursive:true,force:true})}
}
const js=bundle(false)

const photos=new Map(),data=new Map()
let failWrite=false,denyStorage=false
const indexedDB={
  open(name,version) {
    assert.equal(version,1)
    const legacy=name==='onebite.personal.photos'
    if(!legacy)assert.equal(name,'onebite.world.photos')
    const req={result:{
      createObjectStore(){},
      transaction(name,mode) {
        const tx={objectStore:()=>({
          getAll(){
            assert.ok(legacy)
            queueMicrotask(()=>tx.oncomplete())
            return {result:[{key:'mine123/cover',blob:{type:'image/jpeg'}}]}
          },
          add(blob,key) {
            assert.equal(mode,'readwrite')
            if(failWrite || photos.has(key)){queueMicrotask(()=>tx.onabort());return {}}
            photos.set(key,blob)
            queueMicrotask(()=>tx.oncomplete())
            return {}
          },
          get(key) {queueMicrotask(()=>tx.oncomplete());return {result:photos.get(key)}},
          delete(key) {photos.delete(key);queueMicrotask(()=>tx.oncomplete());return {}}
        })}
        return tx
      }
    }}
    queueMicrotask(()=>{req.onupgradeneeded();req.onsuccess()})
    return req
  }
}
const localStorage={
  getItem:k=>data.get(k)||null,
  setItem:(k,v)=>{if(denyStorage)throw Error('存储不可用');data.set(k,v)}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve))

function browser(source=js){
  const urls=new Map(),buttons=[{},{},{}],image={removeAttribute(){this.src=''}},count={}
  const viewer={
    querySelector:selector=>selector==='img'?image:count,
    querySelectorAll:()=>buttons,
    showModal(){this.open=true},
    close(){this.open=false;this.onclose()}
  }
  let file,serial=0
  const document={
    body:{append(){}},
    getElementById:k=>k==='photo-view'?viewer:{},
    createElement(tag) {
      if(tag==='dialog')return {open:false}
      if(tag==='input')return {
        remove(){},
        click(){this.files=file?[file]:[];if(file)this.onchange();else this.oncancel()}
      }
      assert.equal(tag,'canvas')
      return {
        getContext:()=>({fillRect(){},drawImage(){}}),
        toDataURL(type,quality) {
          assert.equal(type,'image/jpeg')
          assert.equal(quality,.87)
          assert.equal(this.width,1920)
          return 'data:image/jpeg;base64,/9j/AA=='
        },
        toBlob(fn,type){
          assert.equal(type,'image/jpeg')
          assert.ok(this.width>0 && this.width<=1280 && this.height===this.width/2)
          fn({type,size:this.width===1280?480000:150000})
        }
      }
    }
  }
  const out={},window={addEventListener(){},removeEventListener(){},scrollY:0,
    OneBite:{connected:()=>false,send(){throw Error('不应发出模型请求')}}}
  vm.runInNewContext(source,{
    out,document,window,
    history:{pushState(){},replaceState(){}},localStorage,indexedDB,URLSearchParams,
    createImageBitmap:async input=>{
      assert.strictEqual(input,file)
      return {width:4000,height:2000,close(){}}
    },
    queueMicrotask(){},setTimeout(){},clearTimeout(){},File:class{},
    Image:class{set src(value){this.naturalWidth=4000;this.naturalHeight=2000;queueMicrotask(()=>this.onload())}},
    URL:{
      createObjectURL(blob){const s='blob:local-'+(++serial);urls.set(s,blob);return s},
      revokeObjectURL(s){urls.delete(s)}
    }
  })
  return {...out,api:out.load('utils/photos.js'),urls,buttons,image,count,viewer,window,
    setFile(f){file=f},pick(f){file=f;return this.api.pick()}}
}

async function verify(){
  const a=browser()
  assert.equal(a.pages.length,2)
  assert.equal(a.pages[1].route,'pages/importer/importer')
  assert.equal(a.pages[1].entry.query.mode,'sample')
  assert.equal(a.pages[1].data.stage,'review')
  assert.equal(a.pages[1].data.review.cover,'/assets/journal/0.jpg')
  assert.equal(a.pages[1].data.review.stepPhotos.length,3)
  assert.equal(a.load('utils/local.js').load().custom.length,0)
  assert.equal(a.wx.request,undefined)
  a.pages[1].setData({'exampleRows[1].body':'小火慢炖'})
  assert.equal(a.pages[1].data.exampleRows[1].body,'小火慢炖')
  await assert.rejects(a.pick(null),/取消/)
  const first=await a.pick({type:'image/png',size:1200000})
  const second=await a.pick({type:'image/jpeg',size:900000})
  assert.equal(a.urls.size,0)
  assert.equal(photos.size,0)
  const created=[],draft={cover:first,stepPhotos:[first,second]}
  failWrite=true
  await assert.rejects(a.api.persist(draft,created),/失败/)
  failWrite=false
  const saved=await a.api.persist(draft,created)
  assert.equal(saved.cover,saved.stepPhotos[0])
  assert.notEqual(saved.cover,saved.stepPhotos[1])
  assert.equal(created.length,2)
  assert.equal(photos.size,2)
  assert.equal(photos.get(saved.cover).size,150000)
  assert.throws(()=>a.displayPicture({},'https://example.invalid/img.png'))
  a.wx.setStorageSync('webphoto.test',saved)
  assert.ok(!/data:|blob:|wxfile:\/\/tmp/.test(data.get('webphoto.test')))
  assert.ok(a.api.preview(saved.cover,[saved.cover,'/assets/journal/1.jpg']))
  a.buttons[2].onclick()
  await flush()
  assert.ok(a.image.src.startsWith('data:image/jpeg'))
  assert.equal(a.count.textContent,'2 / 2')
  a.buttons[0].onclick()
  assert.equal(a.viewer.open,false)

  const b=browser()
  const record=b.wx.getStorageSync('webphoto.test')
  assert.ok(b.api.preview(record.cover,[record.cover]))
  await flush()
  assert.ok(b.image.src.startsWith('blob:'))
  assert.equal(b.urls.size,1)
  b.buttons[0].onclick()
  denyStorage=true
  assert.throws(()=>b.wx.setStorageSync('webphoto.test',{}),/存储/)
  denyStorage=false
  await b.api.discard(created,[{cover:record.cover}])
  assert.equal(photos.size,1)
  await b.api.discard(created,[])
  await flush()
  assert.equal(photos.size,0)
  assert.equal(b.urls.size,0)

  // 实际预览包中改写示例菜谱。移动步骤后，对应的标题、图片需一起移动并持久化。
  const c=browser(),editor=c.pages[1]
  editor.back()
  editor.setPhoto(-1,await c.pick({type:'image/png',size:960000}))
  editor.setPhoto(0,await c.pick({type:'image/jpeg',size:810000}))
  editor.stepInput({currentTarget:{dataset:{index:0,field:'title'}},detail:{value:'洗净草莓'}})
  editor.moveStep({currentTarget:{dataset:{index:0,delta:1}}})
  editor.preview()
  assert.equal(editor.data.review.steps[1][0],'洗净草莓')
  await editor.save()
  assert.equal(c.pages.length,1)
  assert.equal(photos.size,2)
  const d=browser(),local=d.load('utils/local.js'),recipe=local.load().custom[0]
  assert.equal(recipe.steps[1][0],'洗净草莓')
  assert.equal(recipe.stepPhotos[0],'/assets/journal/2.jpg')
  assert.ok(photos.has(recipe.stepPhotos[1]))
  assert.ok(photos.has(recipe.cover))
  assert.ok(local.removeRecipe(recipe.id))
  await flush()
  assert.equal(photos.size,0)
  // 执行 Android 构建中的适配器。手账和识别必须使用独立的选图逻辑。
  const app=browser(bundle(true))
  assert.equal(app.pages.length,1)
  assert.equal(app.pages[0].route,'pages/home/home')
  assert.equal(app.wx.personalPhotosReady(),false)
  await flush()
  assert.equal(app.wx.personalPhotosReady(),true)
  const prior=app.wx.personalPhoto('mine123','cover')
  assert.match(prior,/^\/private\/mine123\/cover\//)
  app.wx.previewImage({current:prior,urls:[prior]})
  assert.equal(app.viewer.open,true)
  assert.ok(app.image.src.startsWith('blob:'))
  assert.equal(app.window.onKitchenBack(),true)
  assert.equal(app.viewer.open,false)
  assert.ok(Object.values(app.wx.gallery).some(slots=>slots.cover))
  const file={type:'image/jpeg',size:5000000}
  app.setFile(file)
  const raw=await new Promise((success,fail)=>app.wx.chooseMedia({success,fail}))
  assert.strictEqual(raw.tempFiles[0].tempFilePath,file)
  const img=await new Promise((success,fail)=>app.wx.getFileSystemManager().readFile({filePath:file,success,fail}))
  assert.equal(img.data,'/9j/AA==')
  app.wx.navigateTo({url:'/pages/importer/importer?mode=sample'})
  const entry=app.pages[1]
  entry.back()
  await entry.choose({currentTarget:{dataset:{index:-1}}})
  await entry.choose({currentTarget:{dataset:{index:1}}})
  assert.match(entry.data.cover,/^wxfile:\/\/tmp\//)
  assert.match(entry.data.sections[1].photo,/^wxfile:\/\/tmp\//)
  entry.preview()
  await entry.save()
  assert.equal(app.pages.length,1)
  assert.equal(photos.size,2)
  const custom=app.load('utils/local.js').load().custom[0]
  assert.ok(photos.has(custom.cover) && photos.has(custom.stepPhotos[1]))
  assert.equal(app.wx.personalPhoto('mine123','cover'),prior)
  console.log('通过，已模拟网页版和 Android 手账选图、压缩、重开、删除、旧相册及独立的识别选图。')
}
verify().catch(e=>{console.error(e);process.exitCode=1})
