// 以下内容由 build.js 在打包时放进闭包。所有模板表达式均已编译，动态文字通过文本节点显示。
const root = document.getElementById('wx-page')
const toast = document.getElementById('toast')
const dialog = document.getElementById('question')
const viewer = document.getElementById('photo-view')
const cache = Object.create(null)
const store = new Map()
const handledClicks = new WeakSet()
const pages = []
let toastTimer, queued = false, visiblePage = null
let serial = 0, moving = false, memoryWarning = false
const session = Date.now().toString(36) + Math.random().toString(36).slice(2)

function load(id) {
  if (!cache[id]) {
    const m = cache[id] = {exports:{}}
    modules[id](m, load, config=>{m.exports=config}, wx, ()=>pages.slice())
  }
  return cache[id].exports
}
const currentPage = () => pages[pages.length-1]

// 兼容 setData({'directions[0].text': ...})，不允许写入继承属性。
function updateFields(target,changes) {
  for (const [key,value] of Object.entries(changes)) {
    const fields=key.replace(/\[(\d+)\]/g,'.$1').split('.')
    if (fields.some(k=>!k || k==='__proto__' || k==='prototype' || k==='constructor')) continue
    let node=target
    for(let i=0;i<fields.length-1;i++) {
      const k=fields[i]
      if(!Object.prototype.hasOwnProperty.call(node,k) || !node[k] || typeof node[k]!=='object') {
        node[k]=/^\d+$/.test(fields[i+1]) ? [] : {}
      }
      node=node[k]
    }
    node[fields[fields.length-1]]=value
  }
}

function update() {
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    const page = currentPage()
    if (page !== visiblePage) {
      root.replaceChildren()
      root.setAttribute('data-route',page.route)
      toast.hidden = true
      visiblePage = page
    }
    patch(root, templates[page.route](page.data), page)
    if (page.scrollNext != null) {
      window.scrollTo(0, page.scrollNext)
      page.scrollNext = null
    }
  })
}

function parseUrl(url) {
  const [path, qs] = String(url).split('?')
  const route = path.replace(/^\//,'')
  if (!routes.includes(route)) return null
  return { route, query:Object.fromEntries(new URLSearchParams(qs)), serial:++serial }
}

// 浏览器历史仅保存各层路由与必要的路由参数，不把聊天或食材数据带进历史。
function recordHistory(method) {
  try {
    history[method]({onebite:session, stack:pages.map(p=>p.entry)},'')
  } catch (_) { /* 禁用 History API 时，页面内的返回按钮仍可用。 */ }
}

function openPage(entry, method) {
  const {route, query} = entry
  const old = currentPage()
  if (old) {
    old.scrollNext = window.scrollY
    old.onHide?.()
  }
  const config = load(route+'.js')
  const page = {
    ...config, entry, route, scrollNext:0,
    data: JSON.parse(JSON.stringify(config.data)),
    setData(changes, callback) {
      updateFields(this.data,changes)
      update()
      if (callback) queueMicrotask(()=>callback.call(this))
    }
  }
  pages.push(page)
  if (method) recordHistory(method)
  page.onLoad?.(query || {})
  if (currentPage()===page) page.onShow?.()
  update()
}

// 一次退多层时不要短暂唤醒中间页面，否则会提前消耗首页的待切换标签。
function trimStack(keep) {
  if (pages.length<=keep) return
  currentPage().onHide?.()
  while (pages.length>keep) {
    const page=pages.pop()
    page.onUnload?.()
    releaseTempPhotos(page)
  }
  if (keep) {
    currentPage().onShow?.()
    update()
  }
}

// 图片只在本机处理。菜谱中仅保存图片的路径，不把照片写入 localStorage 或浏览器历史。
const photoRoot='wxfile://usr'
const photoKey=/^wxfile:\/\/usr\/onebite-[a-z0-9]+\.jpg$/
const tempPhotos=new Map()
const photoUrls=new Map()
let nextPhoto=0, photoDB

function database() {
  if (!photoDB) {
    photoDB=new Promise((resolve,reject)=>{
      const req=indexedDB.open('onebite.world.photos',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('photos')
      req.onerror=()=>reject(req.error)
      req.onsuccess=()=>{
        const db=req.result
        db.onversionchange=()=>{db.close();photoDB=null}
        resolve(db)
      }
    }).catch(e=>{photoDB=null;throw e})
  }
  return photoDB
}
async function photoRecord(action,key,blob) {
  if (!photoKey.test(key)) throw Error('无效的图片路径')
  const db=await database()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('photos',action==='get'?'readonly':'readwrite')
    const store=tx.objectStore('photos')
    const req=action==='add'?store.add(blob,key):store[action](key)
    // 写入完成需以事务提交为准，避免配额不足时留下无法显示的图片路径。
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=tx.onerror=()=>reject(tx.error || Error('照片存储失败'))
  })
}

function releasePhoto(path) {
  const pending=photoUrls.get(path)
  if(pending)pending.then(url=>URL.revokeObjectURL(url),()=>{})
  photoUrls.delete(path)
}
function releaseTempPhotos(page) {
  for(const [key,entry] of tempPhotos)if(entry.owner===page) {
    releasePhoto(key)
    tempPhotos.delete(key)
  }
}
function photoUrl(path) {
  if (!photoUrls.has(path)) {
    const temp=tempPhotos.get(path)
    const pending=(temp ? Promise.resolve(temp.blob) : photoRecord('get',path)).then(blob=>{
      if(!blob || blob.type!=='image/jpeg') throw Error('无法读取图片')
      return URL.createObjectURL(blob)
    })
    photoUrls.set(path,pending)
    pending.catch(()=>{if(photoUrls.get(path)===pending)photoUrls.delete(path)})
  }
  return photoUrls.get(path)
}
function displayPicture(el,path) {
  el.pictureKey=path
  if (Object.prototype.hasOwnProperty.call(assets,path)) {
    el.src=assets[path]
    return
  }
  if (!path) {el.removeAttribute('src');return}
  if (!tempPhotos.has(path) && !photoKey.test(path)) throw Error('项目缺少图片 '+path)
  el.src=assets['/assets/icons/own.png']
  // 切换步骤时，旧照片的异步读取可能更晚结束。
  photoUrl(path).then(url=>{
    if(el.pictureKey===path)el.src=url
  },()=>{if(el.pictureKey===path)el.alt='照片暂时无法读取'})
}

async function shrinkPhoto(file) {
  if (!/^image\/(?:jpeg|webp|png|heic|heif)$/i.test(file.type) || !file.size) throw Error('请选择手机相片')
  const img=new Image(),url=URL.createObjectURL(file)
  try {
    await new Promise((resolve,reject)=>{
      img.onload=resolve
      img.onerror=()=>reject(Error('无法解码照片'))
      img.src=url
    })
    const w=img.naturalWidth,h=img.naturalHeight
    if (!w || !h)throw Error('照片尺寸无效')
    const canvas=document.createElement('canvas')
    for (const [side,quality] of [[1280,.84],[1120,.73],[900,.65]]) {
      const scale=Math.min(1,side/Math.max(w,h))
      canvas.width=Math.max(1,Math.round(w*scale))
      canvas.height=Math.max(1,Math.round(h*scale))
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#fffaf1'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))
      if(blob?.type==='image/jpeg' && blob.size && (blob.size<=250*1024 || side===900))return blob
    }
    throw Error('无法压缩照片')
  }finally{URL.revokeObjectURL(url)}
}

function pickPhoto({success,fail}) {
  const owner=currentPage()
  const input=document.createElement('input')
  input.type='file'
  input.accept='image/jpeg,image/png,image/webp,image/heic,image/heif'
  input.hidden=true
  document.body.append(input)
  let done=false
  const finish=async()=>{
    if(done)return
    done=true
    const file=input.files?.[0]
    window.removeEventListener('focus',refocus)
    input.remove()
    if (!file || !pages.includes(owner))return fail?.({errMsg:'chooseMedia:fail cancel'})
    try {
      const blob=await shrinkPhoto(file)
      if (!pages.includes(owner))return fail?.({errMsg:'chooseMedia:fail cancel'})
      const tempFilePath='wxfile://tmp/'+session+(++nextPhoto)+'.jpg'
      tempPhotos.set(tempFilePath,{owner,blob})
      success?.({tempFiles:[{tempFilePath,size:blob.size,fileType:'image'}],type:'image'})
    }catch(_){fail?.({errMsg:'chooseMedia:fail 无法读取照片，请换一张 JPG 或 PNG 图片'})}
  }
  const refocus=()=>{setTimeout(finish,1200)}
  // 旧版浏览器关闭选择器后不发送 cancel 事件。
  if(!('oncancel' in input))window.addEventListener('focus',refocus,{once:true})
  input.onchange=input.oncancel=finish
  try{input.click()}catch(_){finish()}
}

const photoFiles={
  async saveFile({tempFilePath,filePath,success,fail}) {
    try {
      const entry=tempPhotos.get(tempFilePath)
      if(!entry)throw Error('照片已过期')
      await photoRecord('add',filePath,entry.blob)
    }catch(_){return fail?.({errMsg:'saveFile:fail 请允许浏览器使用本地存储并检查剩余空间'})}
    success?.({savedFilePath:filePath})
  },
  async unlink({filePath,success,fail}) {
    try {
      await photoRecord('delete',filePath)
      releasePhoto(filePath)
    }catch(_){return fail?.({errMsg:'unlink:fail'})}
    success?.({})
  }
}

function previewPhoto({urls,current,fail,success}) {
  const visible=urls.filter(p=>photoKey.test(p) || tempPhotos.has(p) || Object.prototype.hasOwnProperty.call(assets,p))
  if(!visible.length || !viewer)return fail?.({errMsg:'previewImage:fail'})
  const image=viewer.querySelector('img')
  const count=viewer.querySelector('span')
  const [close,prev,next]=viewer.querySelectorAll('button')
  let index=Math.max(0,visible.indexOf(current))
  function move(step) {
    index=(index+step+visible.length)%visible.length
    displayPicture(image,visible[index])
    count.textContent=(index+1)+' / '+visible.length
  }
  close.onclick=()=>viewer.close()
  prev.hidden=next.hidden=visible.length<=1
  prev.onclick=()=>move(-1)
  next.onclick=()=>move(1)
  viewer.onclick=e=>{if(e.target===viewer || e.target===image)viewer.close()}
  viewer.onkeydown=e=>{
    if(e.key==='ArrowLeft')move(-1)
    if(e.key==='ArrowRight')move(1)
  }
  viewer.onclose=()=>{image.pictureKey=null;image.removeAttribute('src')}
  move(0)
  if(!viewer.open)viewer.showModal()
  success?.({})
}

const wx = {
  env:{USER_DATA_PATH:photoRoot},
  chooseMedia:typeof File==='function' && typeof globalThis.URL?.createObjectURL==='function' ? pickPhoto : undefined,
  getFileSystemManager:()=>photoFiles,
  previewImage:previewPhoto,
  getWindowInfo:()=>({statusBarHeight:0}),
  getMenuButtonBoundingClientRect:()=>({top:11,height:32}),
  setKeepScreenOn() {},
  getStorageSync(key) {
    if (store.has(key)) return JSON.parse(store.get(key))
    try {
      const raw=localStorage.getItem(key)
      const value=JSON.parse(raw)
      if (raw) store.set(key,raw)
      return value
    } catch (_) { return null }
  },
  setStorageSync(key, value) {
    const json = JSON.stringify(value)
    try { localStorage.setItem(key,json) }
    catch (error) {
      // 若现在或以前有关联照片，不能只保存文字会话，否则重开会关联已删照片。
      if (error?.name==='QuotaExceededError' || json?.includes(photoRoot) || store.get(key)?.includes(photoRoot)) throw error
      if (!memoryWarning) {
        memoryWarning=true
        setTimeout(()=>wx.showToast({title:'浏览器未允许本地存储，仅保留本次会话中的更改。',duration:3800}),0)
      }
    }
    store.set(key,json)
  },
  pageScrollTo({scrollTop=0,success}) {
    currentPage().scrollNext = Math.max(0, Number(scrollTop)||0)
    update()
    if (success) queueMicrotask(()=>success({}))
  },
  navigateTo({url,success,fail}) {
    const entry=parseUrl(url)
    if (!entry) return fail?.({errMsg:'预览中找不到该页面'})
    openPage(entry,'pushState')
    success?.({})
  },
  navigateBack({delta=1,success}={}) {
    if (moving || pages.length<=1) return
    const depth = pages.length
    const count = Math.min(Math.max(1,Math.floor(Number(delta)||1)),depth-1)
    const last = currentPage().entry
    trimStack(depth-count)
    try {
      const state=history.state
      if (state?.onebite===session && state.stack.length===depth && state.stack[depth-1].serial===last.serial) {
        moving=true
        history.go(-count)
        setTimeout(()=>{moving=false},300)
      }
    } catch (_) { moving=false }
    success?.({})
  },
  reLaunch({url=routes[0],success,fail}={}) {
    const entry=parseUrl(url)
    if (!entry) return fail?.({errMsg:'预览中找不到该页面'})
    trimStack(0)
    openPage(entry,'replaceState')
    success?.({})
  },
  showToast({title,duration}) {
    clearTimeout(toastTimer)
    toast.textContent=title
    toast.hidden=false
    toastTimer=setTimeout(()=>{toast.hidden=true}, duration || 1500)
  },
  showModal({title, content, confirmText, cancelText, showCancel=true, success}) {
    dialog.querySelector('strong').textContent=title
    dialog.querySelector('p').textContent=content
    const buttons=dialog.querySelectorAll('button')
    buttons[0].hidden=!showCancel
    buttons[0].textContent=cancelText || '取消'
    buttons[1].textContent=confirmText || '确定'
    dialog.returnValue='no'
    dialog.onclose=()=>success?.({confirm:dialog.returnValue==='yes',cancel:dialog.returnValue!=='yes'})
    if (!dialog.open) dialog.showModal()
  }
}

// 输入法合成期间保留原节点与光标。只增删本轮需要的文本和属性，不将用户输入解析为 HTML。
function patch(parent, children, page) {
  let i=0
  for (const v of children.flat(Infinity)) {
    if (v==null) continue
    let el = parent.childNodes[i++]
    if (typeof v==='string') {
      if (el?.nodeType===Node.TEXT_NODE) {
        if (el.nodeValue!==v) el.nodeValue=v
      } else if (el) el.replaceWith(document.createTextNode(v))
      else parent.append(document.createTextNode(v))
      continue
    }
    if (el?.localName!==v.tag || el.wxKey!==v.key) {
      const next=document.createElement(v.tag)
      if (el) el.replaceWith(next)
      else parent.append(next)
      el=next
    }
    el.wxKey=v.key
    const attrs=v.attrs
    const old=el.wxAttrs||{}
    el.wxAttrs=attrs
    for (const k of Object.keys(old)) if (!(k in attrs)) {
      if(k==='src')el.pictureKey=null
      if(k==='mode')el.removeAttribute('data-image-mode')
      el.removeAttribute(k)
    }
    for (const [k,value] of Object.entries(attrs)) {
      if (old[k]===value && k!=='value') continue
      if (k==='src') {
        displayPicture(el,value)
        el.alt=''
        el.draggable=false
      } else if(k==='mode' && v.tag==='img') {
        el.setAttribute('data-image-mode',value)
      } else if (k==='value' && (v.tag==='input'||v.tag==='textarea')) {
        const text=value==null?'':String(value)
        if (!el.composing && el.value!==text) el.value=text
      } else if (k==='disabled'||k==='readonly'||k==='hidden') {
        el.toggleAttribute(k,Boolean(value) && value!=='false')
      } else if (k==='type' && v.tag==='input' && (value==='digit'||value==='number')) {
        el.setAttribute('inputmode',value==='digit'?'decimal':'numeric')
      } else if (k==='maxlength' && Number(value)<0) {
        el.removeAttribute('maxlength')
      } else if (k==='style') {
        el.style.cssText=String(value).replace(/(-?(?:\d*\.)?\d+)rpx/g,'calc($1 * var(--rpx))')
      } else if (k==='confirm-type') el.enterKeyHint=value
      else if (!/^(?:bind|catch|lazy-load|hover-class|placeholder-class|mode|current|circular)/.test(k)) {
        el.setAttribute(k,String(value))
      }
    }
    if (attrs.bindtap || attrs.catchtap) {
      el.setAttribute('role','button')
      el.tabIndex=0
      el.onclick=e=>{
        // Rendering may reuse an ancestor for another action during this same click.
        if (handledClicks.has(e)) return
        handledClicks.add(e)
        if (attrs.catchtap) e.stopPropagation()
        if (currentPage()===page) page[attrs.catchtap||attrs.bindtap]({currentTarget:el,target:e.target,detail:{}})
      }
      el.onkeydown=e=>{
        if(e.target===el && ['Enter',' '].includes(e.key)) {
          e.preventDefault()
          e.stopPropagation()
          el.click()
        }
      }
    } else if (old.bindtap||old.catchtap) {
      el.removeAttribute('role')
      el.removeAttribute('tabindex')
      el.onclick=el.onkeydown=null
    }
    if (v.tag==='input'||v.tag==='textarea') {
      if (!el.inputReady) {
        el.inputReady=true
        el.addEventListener('compositionstart',()=>{el.composing=true})
        el.addEventListener('compositionend',()=>{el.composing=false;el.oninput?.()})
        el.addEventListener('keydown', e=>{
          // 多行输入保留回车。中文输入法选择候选词时，不发送消息。
          if (el.localName!=='input'||e.key!=='Enter'||el.composing||e.isComposing||e.keyCode===229) return
          e.preventDefault()
          e.stopPropagation()
          const method=el.wxAttrs.bindconfirm
          if (method && currentPage()===page && !e.repeat) {
            page[method]({currentTarget:el,target:el,detail:{value:el.value}})
          } else if (!method) el.blur()
        })
      }
      el.oninput=e=>{
        if (attrs.bindinput && !el.composing && !e?.isComposing && el.isConnected!==false && currentPage()===page) {
          page[attrs.bindinput]({currentTarget:el,target:el,detail:{value:el.value,cursor:el.selectionStart}})
        }
      }
    }
    patch(el,v.children,page)
    if (v.tag==='wx-swiper') swiper(el,page)
  }
  while (parent.childNodes.length>i) parent.lastChild.remove()
}

function swiper(el,page) {
  const active=Number(el.wxAttrs.current)||0
  Array.from(el.children).forEach((child,i)=>{
    child.toggleAttribute('data-active',i===active)
    child.inert = i!==active
    child.setAttribute('aria-hidden',String(i!==active))
  })
  if(el.gestures) return
  el.gestures=true
  let start=null, suppress=false
  el.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button!==0) return
    suppress=false
    start={x:e.clientX,y:e.clientY}
    e.target.setPointerCapture?.(e.pointerId)
  })
  el.addEventListener('pointercancel',()=>{start=null})
  el.addEventListener('pointerup',e=>{
    if (!start||!e.isPrimary) return
    const dx=e.clientX-start.x, dy=e.clientY-start.y
    start=null
    if (Math.hypot(dx,dy)>10) suppress=true
    if (Math.abs(dx)<25 || Math.abs(dx)<=Math.abs(dy)) return
    const total=el.childElementCount
    const current=(Number(el.wxAttrs.current)+(dx>0?-1:1)+total)%total
    page[el.wxAttrs.bindchange]({currentTarget:el,detail:{current}})
  })
  el.addEventListener('click',e=>{
    if (suppress && e.detail!==0) {
      suppress=false
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  },true)
}

try {
  history.scrollRestoration='manual'
} catch (_) {}
window.addEventListener('popstate',e=>{
  moving=false
  if(dialog.open) dialog.close()
  if(viewer?.open)viewer.close()
  if (e.state?.onebite!==session) return
  const next=e.state.stack
  if (!Array.isArray(next)||!next.length||!next.every(p=>p && routes.includes(p.route))) return
  let keep=0
  while (keep<pages.length && keep<next.length && next[keep].serial===pages[keep].entry.serial) keep++
  trimStack(keep)
  for (const entry of next.slice(keep)) openPage(entry)
})
/* platform adapter */
openPage(parseUrl(routes[0]),'replaceState')
if (showJournal) {
  currentPage().switchTo('own')
  openPage(parseUrl('pages/importer/importer?mode=sample'),'pushState')
}
