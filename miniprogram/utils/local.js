const book = require('./book.js')
const { canon } = require('./kitchen.js')
const drawPlate = require('./plate.js')
const key = 'onebite.world.v2'
const legacy = 'onebite.world.v1'
let memory = null
let pendingTab = null
const features = ['paella', 'pancakes', 'teriyaki', 'tacos']

function toast(title) { wx.showToast({ title, icon:'none', duration:1800 }) }
const clean = (text, limit) => typeof text === 'string' ? text.trim().slice(0,limit) : ''

function validRecipe(r) {
  return !!(r && /^mine\d+$/.test(r.id) && typeof r.id === 'string' && clean(r.name,28) &&
    typeof r.country==='string' && Array.isArray(r.tags) && Number.isFinite(r.minutes) &&
    r.minutes>0 && r.minutes<=1440 &&
    Array.isArray(r.ingredients) && r.ingredients.length > 0 && r.ingredients.length<=50 &&
    r.ingredients.every(a=>Array.isArray(a) && clean(a[0],40) && Number.isFinite(a[1]) && a[1]>=0 && typeof a[2]==='string') &&
    Array.isArray(r.steps) && r.steps.length>0 && r.steps.length<=50 &&
    r.steps.every(a=>Array.isArray(a) && typeof a[0]==='string' && clean(a[1],500)) &&
    JSON.stringify(r).length<=12000)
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
    s.custom=(Array.isArray(s.custom)?s.custom:[]).filter(validRecipe)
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
function saveRecipe(recipe) {
  const s=load()
  if(!validRecipe(recipe) || book.byId(recipe.id)) { toast('请核对名称、用时、食材和步骤'); return false }
  s.custom.unshift(recipe)
  if(!save(s)) return false
  book.register(s.custom)
  return true
}
function removeRecipe(id) {
  if(!/^mine\d+$/.test(id)) return false
  const s=load()
  s.custom=s.custom.filter(r=>r.id!==id)
  s.favorites=s.favorites.filter(v=>v!==id)
  s.cooked=s.cooked.filter(v=>v!==id)
  delete s.cart[id]
  if(!save(s)) return false
  book.register(s.custom)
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
// 仅首发菜谱有本地照片，日后新增的 ID 不自动拼成不存在的图片路径。
const photos = new Set(book.builtin.map(recipe=>recipe.id))
function imageFor(id,slot='cover') {
  if (typeof wx==='undefined') return ''
  const saved=wx.personalPhoto && wx.personalPhoto(id,String(slot))
  const files=wx.gallery && wx.gallery[id]
  return saved || (files && files[slot] && files[slot].key) || ''
}
function thumb(id) {
  if (imageFor(id)) return imageFor(id)
  return photos.has(id) ? '/assets/food/'+id+'.jpg' : '/assets/icons/own.png'
}
function plate(recipe,mains) { return photos.has(recipe.id) || imageFor(recipe.id) ? null : drawPlate(recipe,mains) }
function cover(id) { return !imageFor(id) && features.includes(id)?'/assets/food/'+id+'-wide.jpg':thumb(id) }
module.exports={load,save,toast,favorite,navbar,showTab,takeTab,features,cover,thumb,plate,imageFor,stamp,saveRecipe,removeRecipe,updateStock,setPantry}
