// 从项目根目录执行 node tests/kitchen.test.js
const assert = require('node:assert/strict')
const recipes = require('../miniprogram/data/recipes.js')
const { meta, canon, match, rank, parseItems } = require('../miniprogram/utils/kitchen.js')
const get = id => recipes.find(r => r.id === id)

for (const recipe of recipes) {
  const { occasion, benefit, pair, mains } = meta(recipe)
  assert.ok(occasion && benefit && pair, recipe.name)
  assert.ok(mains.length >= 2 && mains.length <= 5, recipe.name)
  assert.equal(new Set(mains.map(canon)).size, mains.length, recipe.name)
  assert.ok(mains.every(main => recipe.ingredients.some(row => row[0] === main)), recipe.name)
  const none = match(recipe,[])
  assert.equal(none.percent, 0)
  assert.deepEqual(none.missing,mains)
  assert.equal(none.total, mains.length)
  const stock = recipe.ingredients.map(([name]) => ({name, note:''}))
  const full = match(recipe,stock)
  assert.equal(full.percent, 100)
  assert.deepEqual(full.have,mains)
  assert.equal(full.extra.length,0)
  assert.equal(full.missing.length,0)
}
assert.equal(canon('新鲜鸡蛋'),canon('鸡蛋'))
assert.equal(canon(' 带皮去骨鸡腿肉 '),canon('鸡腿肉'))
assert.equal(canon('有机西蓝花'),canon('西兰花'))
assert.equal(canon('西红柿'),canon('番茄'))
for (const [a,b] of [['鸡蛋','鸭蛋'],['鸡腿肉','鸡胸肉'],['鸡腿肉','带骨鸡腿'],['鲜虾','虾仁'],['大米','米饭'],['蒜末','蒜苗'],['芝麻油','食用油'],['小番茄','番茄'],['番茄泥','番茄'],['高筋面粉','低筋面粉']]) {
  assert.notEqual(canon(a),canon(b))
}

const pantry = parseItems('西红柿2个，鸡蛋6个')
const snapshot = JSON.stringify({recipes,pantry})
const list = rank(recipes,pantry,[])
assert.equal(list[0].recipe.id,'shakshuka')
assert.equal(list[0].match.percent,100)
assert.ok(list[0].match.extra.includes('洋葱'))
assert.ok(list[0].match.extra.includes('盐'))
assert.equal(JSON.stringify({recipes,pantry}),snapshot)
const chicken = match(get('teriyaki'),parseItems('鸡腿肉200克 米饭1碗 生抽'))
assert.equal(chicken.percent,67)
assert.deepEqual(chicken.missing,['西兰花'])
assert.deepEqual(chicken.have,['带皮去骨鸡腿肉','米饭'])
assert.deepEqual(chicken.extra,['味醂','水','白砂糖','熟白芝麻'])
assert.equal(match(get('teriyaki'),parseItems('鸡腿肉1克 米饭 西蓝花')).percent,100)

const home={id:'mine', ingredients:[['西红柿',1,'个'],['鸡蛋',2,'个'],['番茄',1,'个'],['食盐',1,'克'],['水',10,'毫升']]}
assert.equal(match(home,pantry).percent,100)
assert.equal(match(home,pantry).total,2)
assert.deepEqual(match(home,pantry).extra,['食盐','水'])
assert.ok(meta({id:'mine2',ingredients:[['盐',2,'克']]}).mains.length)
assert.equal(match({id:'mine3',ingredients:[]},[]).percent,0)
const ranked = rank([get('shakshuka'), home, get('teriyaki')],pantry,['shakshuka'])
assert.deepEqual(ranked.map(r=>r.recipe.id),['mine','shakshuka','teriyaki'])
const empty = rank([get('tomyum'),home,get('teriyaki')],[],[])
assert.deepEqual(empty.map(r=>r.recipe.id),['mine','teriyaki','tomyum'])

assert.deepEqual(parseItems('鸡蛋6个，西红柿2个，米饭'),[
  {name:'鸡蛋',note:'6个'}, {name:'西红柿',note:'2个'}, {name:'米饭',note:''}
])
assert.deepEqual(parseItems('土豆 500g'),[{name:'土豆',note:'500g'}])
assert.deepEqual(parseItems('1000克鸡腿肉，西红柿×2个，牛奶 250 ml × 6'),[
  {name:'鸡腿肉',note:'1000克'}, {name:'西红柿',note:'2个'}, {name:'牛奶',note:'250ml×6'}
])
assert.deepEqual(parseItems('鸡蛋 牛奶 大蒜').map(r=>r.name),['鸡蛋','牛奶','大蒜'])
assert.deepEqual(parseItems('半斤茭白 3个鸡蛋，牛奶 １２５ ｍｌ\n番茄1个；西红柿2个、纯牛奶'),[
  {name:'茭白',note:'半斤'}, {name:'鸡蛋',note:'3个'}, {name:'牛奶',note:'125ml'}, {name:'番茄',note:'2个'}
])
assert.deepEqual(parseItems('小熊便利店\n商品名称 数量 单价 金额\n黄瓜 2根 3.90\n鸡蛋6个 ￥7.8\n001土豆0.2kg × 12.00 2.40\n苹果3.55\n环保袋 1个 0.2\n收银员 张三\n合计 17.85\n微信支付 17.85'),[
  {name:'黄瓜',note:'2根'}, {name:'鸡蛋',note:'6个'}, {name:'土豆',note:'0.2kg'}, {name:'苹果',note:''}
])
assert.deepEqual(parseItems('12345\nhttps://example.org/item/test\n10.4\n￥35.2\n家用洗衣液\n'+'长'.repeat(60)),[])
assert.deepEqual(parseItems('鸡蛋 0个 罐头 0.5kg'),[{name:'罐头',note:'0.5kg'}])
assert.deepEqual(parseItems(null),[])
assert.deepEqual(parseItems('冰草 1盒，珊瑚菌 200克').map(x=>x.name),['冰草','珊瑚菌'])
console.log('已验证 '+recipes.length+' 道菜的主料与搭配、别名、百分比、推荐排序及手工和小票输入。')
