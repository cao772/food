'use strict'
const assert = require('node:assert/strict')
const book = require('../miniprogram/utils/book')
const kitchen = require('../miniprogram/utils/kitchen')
const {audit} = require('../automation/audit')
const report = audit(book)
assert.deepEqual(report.errors,[])
assert(report.total>=100 && report.edition>=80)
assert.equal(report.duplicates+report.review,0)
const byName = name=>book.library.find(r=>r.name===name)
const cabbage=byName('爱尔兰卷心菜土豆泥')
assert.equal(kitchen.match(cabbage,['圆白菜','牛奶','土豆']).percent,100)
assert(book.search({q:'包菜'}).includes(cabbage))
const cart = {[cabbage.id]:2,[byName('手撕包菜').id]:2}
assert.equal(book.basket({cart}).find(r=>r.name==='包菜').amount,'500 克')
const chestnuts = byName('香菇栗子焖饭')
assert.equal(kitchen.match(chestnuts,['大米','香菇','去皮生栗子仁']).percent,100)
for(const r of book.edition) {
  assert.equal(kitchen.match(r,r.mains).percent,100)
  assert.deepEqual(book.ingredients(r.id,2),r.ingredients.map(([name,n,u])=>({name,amount:n?n+' '+u:u})))
  assert.equal(book.basket({cart:{[r.id]:4}}).length,r.ingredients.length)
}
let home
global.wx={getStorageSync(){},pageScrollTo(){}}
global.Page=p=>{home={...p,setData(v){Object.assign(this.data,v)}}}
require('../miniprogram/pages/home/home')
home.onLoad()
home.onShow()
function filter(value,match) {
  home.selectCollection({currentTarget:{dataset:{value}}})
  assert.deepEqual(home.data.cards.map(c=>c.id),book.library.filter(match).map(r=>r.id))
}
filter('fast',r=>r.minutes<=30)
filter('world',r=>r.country!=='中国')
filter('china',r=>r.country==='中国')
home.type({detail:{value:'蒜香拍黄瓜'}})
assert.equal(home.data.cards.length,1)
const card=home.data.cards[0]
assert.match(card.plate.art,/data:image\/svg/)
let detail
global.Page=p=>{detail={...p,setData(v){Object.assign(this.data,v)}}}
require('../miniprogram/pages/detail/detail')
detail.onLoad({id:card.id})
detail.adjust({currentTarget:{dataset:{delta:1}}})
assert.equal(detail.data.lead[0].amount,'450 克')
console.log('通过，已核对 '+report.total+' 道菜的结构、去重、别名、分类和人数换算。')
