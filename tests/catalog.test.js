'use strict'
// 同一进程加载真实合并库、页面与存储。没有审核通过的增量时，仅在内存中加入一条测试样例。
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const builtin = require('../miniprogram/data/recipes.js')
const extra = require('../miniprogram/data/extra.js')
const approved = extra.length
if (!approved) extra.push({
  id:'dish0123456789abcdef',name:'青椒炒蛋',local:'青椒炒蛋',country:'中国',region:'亚洲',code:'CN',
  minutes:12,level:'入门',flavor:'咸鲜',intro:'一盘家常小炒。',tags:['小炒'],
  ingredients:[['青椒',2,'个'],['鸡蛋',3,'个'],['食用油',10,'毫升'],['盐',0,'适量']],
  steps:[['备菜','青椒洗净切丝，鸡蛋打散。'],['炒制','热油，加入青椒和鸡蛋炒熟，加盐调味。']],
  tip:'临出锅调味。',mains:['青椒','鸡蛋'],occasion:'晚餐',benefit:'快手',pair:'配米饭。'
})

const book = require('../miniprogram/utils/book.js')
const kitchen = require('../miniprogram/utils/kitchen.js')
const local = require('../miniprogram/utils/local.js')
const {makeRecipe} = require('../miniprogram/utils/post.js')
const all = builtin.concat(extra, require('../miniprogram/data/edition.js'))
assert.equal(book.builtin.length,24)
assert.deepEqual(book.library,all)
assert.deepEqual(book.recipes,all)
assert.equal(new Set(all.map(r=>r.id)).size,all.length)
assert.deepEqual(book.search(),all)
assert.ok(fs.existsSync(path.join(__dirname,'../miniprogram/assets/icons/own.png')))
for (const r of extra) {
  assert.match(r.id,/^dish[a-f0-9]{16}$/)
  assert.equal(book.byId(r.id),r)
  assert.ok(book.search({q:r.id,country:r.country}).includes(r))
  assert.equal(local.thumb(r.id),'/assets/icons/own.png')
  assert.equal(local.cover(r.id),local.thumb(r.id))
  const cart = {[r.id]:2}
  const items = book.basket({cart})
  assert.ok(items.length)
  for (const [name] of r.ingredients) assert.ok(items.some(item=>item.name===name))
  const pantry = kitchen.meta(r).mains.map(name=>({name}))
  const [result] = kitchen.rank(book.recipes,pantry,[r.id],{mode:'learned'})
  assert.equal(result.recipe,r)
  assert.equal(result.match.percent,100)
}

const dish = extra[0]
const storage = {}
const copy = value=>JSON.parse(JSON.stringify(value))
global.wx = {
  getStorageSync:key=>storage[key] && copy(storage[key]),
  setStorageSync(key,value){storage[key]=copy(value)},
  pageScrollTo(){},showToast(){}
}
function page(name,query={}) {
  let config
  global.Page = value=>{config=value}
  require('../miniprogram/pages/'+name+'/'+name+'.js')
  const p = {...config,data:copy(config.data),setData(patch){Object.assign(this.data,patch)}}
  p.onLoad(query)
  p.onShow()
  return p
}
local.updateStock(kitchen.meta(dish).mains.map(name=>({name})),'upsert')
const home = page('home')
assert.ok(home.data.cards.some(c=>c.id===dish.id && c.percent===100))
const detail = page('detail',{id:dish.id})
assert.equal(detail.data.own,false)
assert.equal(detail.data.pic,local.cover(dish.id))
assert.equal(detail.data.match.percent,100)
detail.like()
detail.add()
detail.finish()
assert.equal(detail.data.stamped,true)
home.switchTo('learned')
assert.deepEqual(home.data.cards.map(c=>c.id),[dish.id])
home.switchTo('passport')
assert.equal(home.data.total,builtin.length)
assert.equal(home.data.stamped,0)
assert.equal(local.removeRecipe(dish.id),false)

// 增删私房菜会重建索引。增量菜的收藏、点亮和购物单需要在重建及重启后继续可用。
const mine = makeRecipe({name:'家里的土豆片',country:'中国',minutes:'15',ingredients:'土豆1个\n盐少许',steps:'切薄片\n炒熟调味'})
assert.ok(local.saveRecipe(mine))
assert.deepEqual(book.library,all)
assert.deepEqual(book.recipes,all.concat(mine))
assert.equal(book.byId(dish.id),dish)
assert.ok(book.search({q:dish.id}).includes(dish))
assert.ok(local.removeRecipe(mine.id))
assert.deepEqual(book.recipes,all)
delete require.cache[require.resolve('../miniprogram/utils/local.js')]
const saved = require('../miniprogram/utils/local.js').load()
assert.deepEqual(saved.favorites,[dish.id])
assert.deepEqual(saved.cooked,[dish.id])
assert.equal(saved.cookLog[dish.id],1)
assert.equal(saved.cart[dish.id],2)
assert.deepEqual(book.basket(saved),book.basket({cart:{[dish.id]:2}}))
assert.deepEqual(book.search(),all)
console.log('通过，已验证合并库、搜索、推荐、封面、采购、点亮及重新加载。增量覆盖'+(approved?approved+' 道已收录菜谱':' 1 条内存样例')+'。')
