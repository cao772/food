'use strict'
const assert = require('node:assert/strict')
const {meta, match, rank} = require('../miniprogram/utils/kitchen.js')
const {recipes} = require('../miniprogram/utils/book.js')
const {evaluate} = require('../automation/evaluate.js')

const ids = rows => rows.map(row=>row.recipe.id)
const dish = (id, names, country = '甲', minutes = 15) => ({
  id, country, minutes, ingredients:names.map(name=>[name, 1, '份'])
})
const custom = {
  ...dish('custom', ['番茄', '鸡蛋', '青椒', '盐']),
  mains:['西红柿', '鸡蛋', '番茄'],
  occasion:'周末午饭', benefit:'一锅快炒', pair:'配一碗热米饭。'
}
const stock = [{name:'西红柿'}, {name:'鸡蛋'}]
assert.deepEqual(meta(custom), {
  occasion:custom.occasion, benefit:custom.benefit, pair:custom.pair, mains:['番茄', '鸡蛋']
})
assert.deepEqual(match(custom, stock), {
  percent:100, have:['番茄', '鸡蛋'], missing:[], extra:['青椒', '盐'], total:2
})
assert.equal(match(custom, ['番茄','西红柿']).percent, 50)
const invalid = {...custom, mains:['番茄', '不存在的主料']}
assert.deepEqual(meta(invalid).mains, ['番茄','鸡蛋','青椒'])
assert.equal(match(invalid,stock).percent, 67)
assert.deepEqual(meta({...custom, mains:[]}).mains, meta(invalid).mains)
assert.match(rank([custom],stock,[])[0].reason, /主料齐全.*2 种辅料/)
assert.match(rank([custom],['鸡蛋'],[])[0].reason, /还缺番茄/)
assert.match(rank([custom],[],[])[0].reason, /食材库为空/)

const many = dish('many', ['番茄','鸡蛋','青椒','土豆'])
const few = dish('few', ['番茄','土豆'])
const list = [many, few, custom]
const likes = ['many', 'custom']
const before = JSON.stringify({list,stock,likes})
// 最高匹配度优先，同分时缺一项的菜应排在已收藏但缺两项的菜之前。
assert.deepEqual(ids(rank(list,stock,['custom'],{favorites:likes})), ['custom','few','many'])
assert.deepEqual(ids(rank(list,stock,['few'],{mode:'all'})), ['custom','many','few'])
assert.deepEqual(ids(rank(list,stock,['many'],{mode:'new'})), ['custom','few'])
assert.deepEqual(ids(rank(list,stock,['few'],{mode:'learned'})), ['few'])
assert.deepEqual(ids(rank(list,stock,[],{limit:0})), [])
assert.deepEqual(ids(rank(list,stock,[],{limit:1})), ['custom'])
assert.match(rank(list,stock,['custom'],{favorites:likes})[0].reason, /做过.*已收藏/)
assert.doesNotMatch(rank(list,stock,[],null)[0].reason, /已收藏/)
assert.equal(JSON.stringify({list,stock,likes}),before)

const ties = ['甲','甲','乙','乙','丙'].map((country,i)=>dish('d'+i,['鸡蛋'],country,[16,0,15,12,35][i]))
assert.deepEqual(ids(rank(ties,stock,[])), ['d0','d2','d4','d1','d3'])
assert.deepEqual(ids(rank(ties,stock,[],{favorites:['d3'],limit:2})), ['d3','d0'])
assert.deepEqual(ids(rank(ties,stock,[],{maxMinutes:15})), ['d2','d3'])
assert.deepEqual(ids(rank(ties,stock,['d2'],{mode:'new',maxMinutes:15,limit:1})), ['d3'])
assert.equal(rank(ties,stock,[],{maxMinutes:0}).length, ties.length)

// 对扩充过的库和只有新菜的库都能评估。失败报告不得包含来自用户的菜谱正文。
for (const sample of [recipes, [custom,...recipes], [custom]]) {
  const report = evaluate(sample)
  assert.ok(report.passed, JSON.stringify(report.cases.filter(c=>!c.passed)))
  assert.equal(report.recipeCount, sample.length)
  assert.equal(report.failedCount, 0)
  assert.equal(report.passedCount, report.cases.length)
  assert.deepEqual(JSON.parse(JSON.stringify(report)), evaluate(sample))
}
for (const sample of [[], [null], [custom,custom], [invalid], [{...custom,ingredients:[]}]]) {
  const report = evaluate(sample)
  assert.equal(report.passed,false)
  assert.ok(report.failedCount>0)
  assert.equal(report.cases.find(c=>c.id==='catalog').passed,false)
  assert.doesNotMatch(JSON.stringify(report),/不存在的主料|一锅快炒/)
}
console.log('已验证扩展菜谱、推荐顺序、筛选、解释及推荐自动评测。')
