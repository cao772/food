// 不依赖第三方库。在 Node 中模拟微信的页面生命周期和同步存储，覆盖原生业务事件。
const assert = require('node:assert/strict')
require('./baseline.js')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../miniprogram')
const book = require('../miniprogram/utils/book')
const clone = v => JSON.parse(JSON.stringify(v))
const stack = []
let lastConfig, storage = {}, awake = false, modalConfirm = true
const evt = dataset => ({currentTarget:{dataset}, detail:{}})
const active = () => stack[stack.length-1]
const saved = () => storage['onebite.world.v2']
const run = (route, query = {}) => {
  if (active() && active().onHide) active().onHide()
  const file = path.join(root,route+'.js')
  delete require.cache[require.resolve(file)]
  require(file)
  const p = {...lastConfig, data:clone(lastConfig.data), setData(data) { Object.assign(this.data, data) }}
  stack.push(p)
  p.onLoad(query)
  p.onShow()
  return p
}
global.Page = config => { lastConfig = config }
global.getCurrentPages = () => stack.slice()
global.wx = {
  getWindowInfo:()=>({statusBarHeight:47}),
  getMenuButtonBoundingClientRect:()=>({top:51,height:32}),
  showToast(){}, pageScrollTo(){}, setKeepScreenOn: opts=>{awake=opts.keepScreenOn},
  showModal:opts=>opts.success({confirm:modalConfirm}),
  getStorageSync(key){return storage[key] ? clone(storage[key]) : undefined},
  setStorageSync(key,v){storage[key]=clone(v)},
  navigateTo({url}) {
    const address = new URL(url,'https://local.invalid')
    run(address.pathname.slice(1), Object.fromEntries(address.searchParams))
  },
  navigateBack() {
    const p=stack.pop()
    p.onHide()
    p.onUnload()
    active().onShow()
  },
  reLaunch({url}) {
    stack.length=0
    run(url.slice(1))
  }
}

const project=JSON.parse(fs.readFileSync(path.join(root,'../project.config.json'),'utf8'))
assert.equal(path.resolve(root,'..',project.miniprogramRoot),root)
const app=require('../miniprogram/app.json')
assert.equal(app.window.navigationStyle,'custom')
for(const route of app.pages){
  for(const ext of ['js','json','wxml','wxss']) assert.ok(fs.existsSync(path.join(root,route+'.'+ext)))
  const markup=fs.readFileSync(path.join(root,route+'.wxml'),'utf8')
  for(const [,file] of markup.matchAll(/src="(\/assets\/[^"{}]+)"/g)) assert.ok(fs.existsSync(root+file),file)
  require(path.join(root,route+'.js'))
  for(const [,name] of markup.matchAll(/(?:bindtap|catchtap|bindinput|bindchange)="(\w+)"/g)){
    assert.equal(typeof lastConfig[name],'function',name)
  }
}

const h=run(app.pages[0])
assert.equal(h.data.cards.length,book.recipes.length)
assert.equal(h.data.top,47)
assert.ok(h.data.nav>=40)
assert.equal(new Set(book.recipes.map(r=>r.country)).size,h.data.total)
for(const t of h.data.tabs) for(const c of ['a','m']) assert.ok(fs.existsSync(root+'/assets/icons/'+t.icon+'-'+c+'.png'))
for(const hero of h.data.heroes) assert.ok(fs.existsSync(root+hero.pic))
h.swipe({detail:{current:1}})
assert.equal(h.data.current,1)
h.type({detail:{value:'鸡肉 西兰花'}})
assert.equal(h.data.showHero,false)
assert.deepEqual(h.data.cards.map(c=>c.id),['teriyaki'])
h.selectRegion(evt({value:'欧洲'}))
assert.equal(h.data.cards.length,0)
h.reset()
h.toggleFilters()
h.setLevel(evt({value:'入门'}))
h.setTime(evt({value:'20'}))
assert.ok(h.data.cards.length && h.data.cards.every(r=>r.level==='入门' && r.minutes<=20))
h.surprise()
assert.ok(active().data.recipe.minutes<=20)
active().back()
h.reset()
for (const r of book.recipes) {
  assert.ok(fs.existsSync(root+'/assets/food/'+r.id+'.jpg'))
  h.open(evt({id:r.id}))
  const d=active()
  assert.ok(fs.existsSync(root+d.data.pic))
  assert.equal(d.data.recipe.name,r.name)
  assert.ok(d.onShareAppMessage().path.endsWith('id='+r.id))
  d.like()
  d.adjust(evt({delta:'1'}))
  assert.deepEqual(d.data.ingredients,book.ingredients(r.id,3).map(v=>({...v,stocked:false,stockNote:''})))
  d.add()
  assert.equal(saved().cart[r.id],3)
  d.add()
  assert.equal(active().data.tab,'list')
  h.open(evt({id:r.id}))
  const cooking=active()
  assert.equal(cooking.data.people,3)
  cooking.start(evt({step:1}))
  assert.ok(awake)
  cooking.prev()
  cooking.showIngredients()
  assert.ok(cooking.data.showItems)
  for (let n=0;n<r.steps.length;n++) {
    assert.equal(cooking.data.steps[cooking.data.step].body,r.steps[n][1])
    cooking.next()
  }
  assert.ok(cooking.data.done && !awake)
  cooking.passport()
  assert.equal(h.data.tab,'recipes'); assert.equal(h.data.shelf,'passport')
  assert.ok(saved().cooked.includes(r.id))
  h.switchTo('explore')
}
assert.equal(h.data.cards.length,h.data.total)
assert.ok(h.data.cards.every(r=>r.liked && r.stamped))
h.switchTo('passport')
assert.equal(h.data.percent,100)
h.open(evt({id:'tomyum'}))
active().unstamp()
active().back()
assert.equal(h.data.stamped,h.data.total-1)
h.switchTo('likes')
h.like(evt({id:'kungpao'}))
assert.equal(h.data.cards.length,h.data.total-1)
h.switchTo('list')
const rice=h.data.items.find(row=>row.name==='短粒大米')
h.check(evt({key:rice.key}))
assert.equal(h.data.checked,1)
h.adjust(evt({id:'paella',delta:'1'}))
assert.equal(h.data.checked,0)
h.remove(evt({id:'paella'}))
assert.equal(h.data.cartCount,h.data.total-1)
modalConfirm=false
h.clearList()
assert.ok(h.data.items.length)
modalConfirm=true
h.clearList()
assert.equal(h.data.items.length,0)
assert.equal(saved().favorites.length,h.data.total-1)
stack.length=0
run('pages/detail/detail',{id:'missing'})
assert.equal(active().data.tab,'explore')
assert.ok(stack.length===1)
console.log('通过，' + h.data.total + ' 道菜均完成页面事件测试。共有 '+book.recipes.reduce((n,r)=>n+r.steps.length,0)+' 个烹饪步骤。')
