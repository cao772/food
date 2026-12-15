const book = require('./book.js')
const { canon } = require('./kitchen.js')
const photos = require('./photos.js')
const drawPlate = require('./plate.js')
const key = 'onebite.world.v2'
const legacy = 'onebite.world.v1'
let memory = null
let pendingTab = null
const features = ['paella', 'pancakes', 'teriyaki', 'tacos']

function toast(title) { wx.showToast({ title, icon:'none', duration:1800 }) }
const clean = (text, limit) => typeof text === 'string' ? text.trim().slice(0,limit) : ''

function validRecipe(r,allowTemp=false) {
  return !!(r && /^mine\d+$/.test(r.id) && typeof r.id === 'string' && clean(r.name,28) &&
    typeof r.country==='string' && Array.isArray(r.tags) && Number.isFinite(r.minutes) &&
    r.minutes>0 && r.minutes<=1440 &&
    Array.isArray(r.ingredients) && r.ingredients.length > 0 && r.ingredients.length<=50 &&
    r.ingredients.every(a=>Array.isArray(a) && clean(a[0],40) && Number.isFinite(a[1]) && a[1]>=0 && typeof a[2]==='string') &&
    Array.isArray(r.steps) && r.steps.length>0 && r.steps.length<=50 &&
    r.steps.every(a=>Array.isArray(a) && typeof a[0]==='string' && clean(a[1],500)) &&
    photos.valid(r,allowTemp) &&
    JSON.stringify(Object.assign({},r,{cover:undefined,stepPhotos:undefined})).length<=12000)
}

function pantryItems(items) {
  const values=new Map()
  if (Array.isArray(items)) items.forEach(row=>{
    const name=clean(row && row.name,32)
    const k=canon(name)
    if (k) values.set(k,{name,note:clean(row.note,32)})
  })
  return Array.from(values.values())
}
function normalize(s) {
  const state=book.sanitize(s)
  state.pantry=pantryItems(s.pantry)
  state.custom=Array.isArray(s.custom) ? s.custom.slice() : []
  state.cookLog={}
  for(const id of state.cooked){
    const value=s.cookLog && s.cookLog[id]
    state.cookLog[id]=Number.isSafeInteger(value) && value>0 ? value : 1
  }
  return state
}
function load() {
  if (!memory) {
    let s={}
    try { s = wx.getStorageSync(key) || wx.getStorageSync(legacy) || {} }
    catch (_) { toast('未能读取本地记录') }
    if (typeof s!=='object' || !s) s={}
    s.custom=(Array.isArray(s.custom)?s.custom:[]).map(photos.restore).filter(r=>validRecipe(r))
    book.register(s.custom)
    memory=normalize(s)
  }
  return normalize(memory)
}
function save(s,message) {
  const state=normalize(s)
  try {
    wx.setStorageSync(key,state)
    memory=state
  } catch (_) { toast('保存失败，请检查设备存储空间'); return false }
  if (message) toast(message)
  return true
}
function favorite(id) {
  const state=load()
  const had=state.favorites.includes(id)
  state.favorites=had?state.favorites.filter(v=>v!==id):[id].concat(state.favorites)
  return save(state,had?'已取消收藏':'已加入收藏') ? !had : had
}
function updateStock(items,mode) {
  const state=load()
  const batch=pantryItems(items)
  const map=new Map(state.pantry.map(v=>[canon(v.name),v]))
  for(const item of batch) {
    const k=canon(item.name)
    if(mode==='remove') map.delete(k)
    else if(mode==='upsert') map.set(k,item)
  }
  state.pantry=Array.from(map.values())
  return save(state)
}
function setPantry(items,mode) {
  updateStock(items,mode)
  return load().pantry
}
function saveRecipe(recipe,replaceId='') {
  const s=load()
  const old=replaceId && s.custom.find(item=>item.id===replaceId)
  const draft=replaceId?Object.assign({},recipe,{id:replaceId}):recipe
  if(!validRecipe(draft) || (replaceId?!old:book.byId(draft.id))) {
    toast('请核对菜名、用时、食材、步骤和图片')
    return false
  }
  const prior=old && withPhotos(old)
  const inherited=photos.files(prior)
  if((old && !canEdit(old)) || photos.files(draft).some(path=>
    photos.oldSlot(path,draft.id) && !inherited.includes(path))) {
    toast('本机相册已变化，请重新打开')
    return false
  }
  const entry=photos.stable(draft)
  const before=s.custom
  s.custom=old?before.map(item=>item===old?entry:item):[entry].concat(before)
  // 采购单勾选取决于配方用量。按新配方重新核对，写入失败时恢复原目录。
  book.register(s.custom)
  if(!save(s)) { book.register(before); return false }
  if(old) {
    photos.discard(inherited,s.custom)
    retireOldPhotos(prior,withPhotos(entry))
  }
  return true
}
async function saveWithPhotos(recipe,replaceId='') {
  const state=load()
  const old=replaceId && state.custom.find(item=>item.id===replaceId)
  const entry=Object.assign({},recipe,replaceId?{id:replaceId}:{})
  if(!validRecipe(entry,true) || (replaceId?!old:book.byId(entry.id))) {
    toast('请核对菜名、用时、食材、步骤和图片')
    return false
  }
  const created=[]
  let committed=false
  try {
    const saved=await photos.persist(entry,created)
    if(old && book.byId(replaceId)!==old) {
      toast('菜谱已有变化，请重新打开')
      return false
    }
    committed=saveRecipe(saved,replaceId)
    if(committed)photos.release(entry)
    return committed
  } catch (_) {
    toast('照片保存失败，请核对照片和剩余空间')
    return false
  } finally {
    if(!committed)await photos.discard(created,load().custom)
  }
}
function removeRecipe(id) {
  if(!/^mine\d+$/.test(id)) return false
  const s=load()
  const old=s.custom.find(r=>r.id===id)
  if(!old)return false
  s.custom=s.custom.filter(r=>r.id!==id)
  s.favorites=s.favorites.filter(v=>v!==id)
  s.cooked=s.cooked.filter(v=>v!==id)
  delete s.cart[id]
  if(!save(s)) return false
  book.register(s.custom)
  photos.discard(photos.files(old),s.custom)
  return true
}
function stamp(id) {
  const state=load()
  if (!book.byId(id)) return false
  state.cooked=[id].concat(state.cooked.filter(v=>v!==id))
  state.cookLog[id]=(state.cookLog[id]||0)+1
  return save(state)
}
function navbar() {
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const m = wx.getMenuButtonBoundingClientRect()
    const top = info.statusBarHeight || 0
    return { top, nav: m && m.height && m.top >= top ? Math.max(m.height + (m.top - top) * 2, 42) : 46 }
  } catch (e) { return { top: 24, nav: 46 } }
}
function showTab(tab) {
  pendingTab = tab
  const pages=getCurrentPages()
  if (pages.length>1 && (!pages[0].route || pages[0].route==='pages/home/home')) {
    wx.navigateBack({delta:pages.length-1})
  } else wx.reLaunch({url:'/pages/home/home'})
}
function takeTab() {
  const tab=pendingTab
  pendingTab=null
  return tab
}
const builtInPhotos=new Set(book.builtin.map(recipe=>recipe.id))
function canEdit(item) {
  if(!item)return false
  const old=item.cover==null || item.stepPhotos==null || photos.files(item).some(p=>photos.oldSlot(p,item.id))
  return !old || typeof wx==='undefined' || !wx.personalPhotosReady || wx.personalPhotosReady()
}
function personal(id,slot) {
  return typeof wx!=='undefined' && wx.personalPhoto && wx.personalPhoto(id,String(slot)) || ''
}
function ownImage(item,slot) {
  if(slot!=='cover' && Number(slot)>item.steps.length)return ''
  const path=slot==='cover'?item.cover:item.stepPhotos && item.stepPhotos[Number(slot)-1]
  // 老菜谱缺字段才回读旧图。新手账清空照片后，不能再按现在的步骤序号找回旧图。
  if(path==null)return personal(item.id,slot)
  const original=photos.oldSlot(path,item.id)
  return original ? personal(item.id,original) : path
}
function withPhotos(item) {
  if(!item || !/^mine\d+$/.test(item.id))return item
  return Object.assign({},item,{cover:ownImage(item,'cover'),stepPhotos:item.steps.map((_,i)=>ownImage(item,i+1))})
}
function retireOldPhotos(before,after) {
  if(typeof wx==='undefined' || !wx.removePersonalPhoto)return
  const keep=new Set(photos.files(after))
  for(const path of new Set(photos.files(before))){
    const slot=photos.oldSlot(path,before.id)
    if(!slot || keep.has(path) || personal(before.id,slot)!==path)continue
    // 新记录已落盘，再释放确认删除的槽位，失败不撤销新菜谱。
    Promise.resolve().then(()=>wx.removePersonalPhoto(before.id,slot))
      .catch(()=>toast('旧照片清理失败，请检查本机相册'))
  }
}
function imageFor(id,slot='cover') {
  if(!/^(cover|[1-9]\d*)$/.test(slot))return ''
  const item=book.byId(id)
  if(item && /^mine\d+$/.test(id))return ownImage(item,slot)
  if(typeof wx==='undefined')return ''
  const files=wx.gallery && wx.gallery[id]
  return personal(id,slot) || (files && files[slot] && files[slot].key) || ''
}
function thumb(id) {
  return imageFor(id) || (builtInPhotos.has(id)?'/assets/food/'+id+'.jpg':'/assets/icons/own.png')
}
function plate(recipe,mains) {
  return builtInPhotos.has(recipe.id) || imageFor(recipe.id)?null:drawPlate(recipe,mains)
}
function cover(id) {
  return imageFor(id) || (features.includes(id)?'/assets/food/'+id+'-wide.jpg':thumb(id))
}
module.exports={load,save,toast,favorite,navbar,showTab,takeTab,features,cover,thumb,plate,imageFor,canEdit,withPhotos,
  stamp,saveRecipe,saveWithPhotos,removeRecipe,updateStock,setPantry}
