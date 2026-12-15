// Local photos are independent of the model bridge and the recipe/pantry store.
// The leading semicolon also allows concatenation after the Android wx shim.
;(() => {
  const photos = new Map()
  const picking = new Map()
  const retired = new Map()
  let hydrated = false
  wx.personalPhotosReady = () => hydrated
  let version = 0
  function prefixFor(id) {
    if (typeof id!=='string' || !/^[a-z0-9_-]+$/i.test(id)) throw Error('请先选择菜谱。')
    return id+'/'
  }
  function keyFor(id,slot) {
    if (!/^(cover|[1-9]\d*)$/.test(slot)) throw Error('请选择菜谱封面或具体步骤。')
    return prefixFor(id)+slot
  }
  function refresh() {
    const page=currentPage()
    if (page?.refreshPhotos) page.refreshPhotos()
    else page?.refresh?.()
    if (!retired.size) return
    // A chat card or hidden page may still hold an old key. Keep an alias to
    // the current image only for as long as the page stack references it.
    const referenced=JSON.stringify(pages.map(p=>p.data))
    for (const [old,key] of retired) {
      if (referenced.includes(JSON.stringify(old))) {
        assets[old]=assets[photos.get(key)] || assets['/assets/icons/own.png']
      } else {
        delete assets[old]
        retired.delete(old)
      }
    }
  }
  function display(key,blob) {
    const old=photos.get(key)
    if (old) {
      const url=assets[old]
      retired.set(old,key)
      photos.delete(key)
      // Let the pending page update replace any mounted <img> first.
      setTimeout(()=>URL.revokeObjectURL(url),0)
    }
    if (!blob) return
    const src='/private/'+key+'/'+(++version)
    photos.set(key,src)
    assets[src]=URL.createObjectURL(blob)
  }
  function transaction(db,mode,run) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('photos',mode)
      tx.onabort=()=>reject(tx.error)
      const request=run(tx.objectStore('photos'))
      tx.oncomplete=()=>resolve(request.result)
    })
  }
  const ready=new Promise((resolve,reject)=>{
    const req=indexedDB.open('onebite.personal.photos',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('photos',{keyPath:'key'})
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(Error('无法打开照片存储。'))
    req.onsuccess=()=>resolve(req.result)
  }).then(async db=>{
    db.onversionchange=()=>db.close()
    // Blob references in IndexedDB avoid retaining full base64 strings in JS.
    const rows=await transaction(db,'readonly',store=>store.getAll())
    for (const {key,blob} of rows) display(key,blob)
    hydrated=true
    if (rows.length) refresh()
    return db
  }).catch(()=>{
    wx.showToast({title:'本机照片暂时无法读取，请检查设备存储。'})
    return null
  })
  async function write(run) {
    const db=await ready
    if (!db) throw Error('本机照片存储不可用。')
    try { await transaction(db,'readwrite',run) }
    catch (_) { throw Error('照片未能保存，请检查设备存储空间。') }
  }
  function pick() {
    return new Promise((resolve,reject)=>wx.chooseMedia({
      success:r=>resolve(r.tempFiles[0].tempFilePath),
      fail:e=>reject(Error(e?.errMsg==='size' ? '请选择 32 MB 以内的图片。' :
        e?.errMsg==='cancel' ? '已取消' : '无法选择照片。'))
    }))
  }
  async function compress(filePath) {
    const result=await new Promise((success,fail)=>wx.getFileSystemManager().readFile({
      filePath,encoding:'base64',success,fail:()=>fail(Error('无法读取这张照片，请换一张。'))
    }))
    if (!result.data || result.data.length>4*1024*1024) throw Error('请换一张较小的图片。')
    const raw=atob(result.data)
    const bytes=new Uint8Array(raw.length)
    for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i)
    return new Blob([bytes],{type:'image/jpeg'})
  }
  wx.personalPhoto=(id,slot)=>photos.get(keyFor(id,slot)) || ''
  wx.setPersonalPhoto=async (id,slot)=>{
    const key=keyFor(id,slot), token=Symbol()
    picking.set(key,token)
    try {
      const blob=await compress(await pick())
      if (picking.get(key)!==token) throw Error('已取消')
      await write(store=>store.put({key,blob}))
      display(key,blob)
      refresh()
      return photos.get(key)
    } finally {
      if (picking.get(key)===token) picking.delete(key)
    }
  }
  wx.removePersonalPhoto=async (id,slot)=>{
    const key=keyFor(id,slot)
    picking.delete(key)
    await write(store=>store.delete(key))
    display(key,null)
    refresh()
    return true
  }
  wx.removeDishPhotos=async id=>{
    const prefix=prefixFor(id)
    for (const key of picking.keys()) if (key.startsWith(prefix)) picking.delete(key)
    await write(store=>store.delete(IDBKeyRange.bound(prefix,prefix+'\uffff')))
    for (const key of photos.keys()) if (key.startsWith(prefix)) display(key,null)
    refresh()
    return true
  }
})()
