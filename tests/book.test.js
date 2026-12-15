// 在项目根目录执行 node tests/book.test.js
const assert = require('assert').strict
require('./baseline.js')
const { recipes, byId, search, ingredients, basket, sanitize, initial } =
  require('../miniprogram/utils/book.js')

const ids = filters => search(filters).map(recipe => recipe.id)
const line = (list, name) => list.find(item => item.name === name)

// 数据完整性、唯一 ID 及 2 人份还原
assert.ok(recipes.length > 0)
assert.equal(new Set(recipes.map(recipe => recipe.id)).size, recipes.length)
assert.equal(byId('unknown'), undefined)
assert.equal(byId('__proto__'), undefined)
recipes.forEach(recipe => {
  assert.equal(byId(recipe.id), recipe)
  assert.ok(recipe.ingredients.length && recipe.steps.length)
  assert.ok(recipe.minutes > 0 && ['入门', '家常', '进阶'].includes(recipe.level))
  const scaled = ingredients(recipe.id, 2)
  recipe.ingredients.forEach(([name, value, unit], i) => {
    assert.ok(name && unit && Number.isFinite(value) && value > 0)
    assert.deepEqual(scaled[i], { name, amount: value + ' ' + unit })
  })
})

// 按原文、别名和多个条件取交集，保留数据顺序
assert.deepEqual(search(), recipes)
assert.deepEqual(search({ q: '  , ，、  ', max: 0 }), recipes)
assert.deepEqual(ids({ q: '印度' }), ['butterchicken'])
assert.deepEqual(ids({ q: '  西红柿， 鸡蛋、北非  ' }), ['shakshuka'])
assert.deepEqual(ids({ q: '鸡肉 西蓝花', country: '日本', max: 25 }), ['teriyaki'])
assert.deepEqual(ids({ q: 'BANH MI' }), ['banhmi'])
assert.deepEqual(ids({ q: 'Rosti 马铃薯' }), ['rosti'])
assert.deepEqual(ids({ q: '牛肉 蒜香', region: '美洲' }), ['chimichurri'])
assert.deepEqual(ids({ q: '虾 海鲜', level: '家常', max: 25 }), ['tomyum'])
assert.deepEqual(ids({ q: '虾 海鲜', level: '家常', max: 24 }), [])
assert.deepEqual(ids({ q: '意面', region: '美洲', country: '意大利' }), [])
assert.deepEqual(ids({ q: '鸡肉 蓝莓' }), [])
assert.deepEqual(ids({ q: '汤' }), ['tomyum'])
assert.deepEqual(ids({ q: '生姜 花生' }), ['kungpao'])
assert.deepEqual(search({ region: '亚洲', max: 30 }),
  recipes.filter(r => r.region === '亚洲' && r.minutes <= 30))
assert.ok(search({ q: '辣' }).every(r => !r.tags.includes('不辣')))
assert.ok(search({ q: '面粉' }).every(r => !r.tags.includes('无面粉')))

// 用量上下限、小数及缺失的菜谱
assert.equal(line(ingredients('kungpao'), '鸡腿肉').amount, '280 克')
assert.equal(line(ingredients('kungpao', 3), '鸡腿肉').amount, '420 克')
assert.equal(line(ingredients('kungpao', 20), '鸡腿肉').amount, '1120 克')
assert.equal(line(ingredients('paella', 1), '姜黄粉').amount, '0.25 克')
assert.deepEqual(ingredients('missing', 2), [])

// 购物清单按名称和单位合并。变动后保留总量未变的勾选。
const state = initial()
state.favorites.push('kungpao')
state.cart.kungpao = 2
state.cart.banhmi = 1
assert.deepEqual(initial(), { favorites: [], cooked: [], cart: {}, checked: [] })
const first = basket(state)
assert.equal(first.filter(item => item.name === '鸡腿肉').length, 1)
assert.equal(line(first, '鸡腿肉').amount, '420 克')
const chicken = line(first, '鸡腿肉').key
const carrot = line(first, '胡萝卜').key
state.checked = [chicken, carrot]
assert.equal(line(basket(state), '鸡腿肉').done, true)
state.cart.kungpao = 3
const updated = basket(state)
assert.equal(line(updated, '鸡腿肉').amount, '560 克')
assert.equal(line(updated, '鸡腿肉').done, false)
assert.equal(line(updated, '胡萝卜').done, true)
assert.deepEqual(sanitize(state).checked, [carrot])
assert.deepEqual(state.checked, [chicken, carrot])

// 旧存档可能有重复、已下架的菜谱及非法数值
assert.deepEqual(sanitize(null), initial())
assert.deepEqual(basket(null), [])
const stale = {
  favorites: ['missing', 'banhmi', 'banhmi', 'kungpao'],
  cooked: ['constructor', 'tomyum', 'tomyum'],
  cart: { missing: 1, banhmi: '1', kungpao: 99, bibimbap: 'x', tacos: -1 },
  checked: ['obsolete', carrot, carrot]
}
const snapshot = JSON.stringify(stale)
const clean = sanitize(stale)
assert.deepEqual(clean, {
  favorites: ['banhmi', 'kungpao'], cooked: ['tomyum'],
  cart: { banhmi: 1, kungpao: 8 }, checked: [carrot]
})
assert.deepEqual(sanitize(clean), clean)
assert.equal(JSON.stringify(stale), snapshot)
console.log('通过，已验证 ' + recipes.length + ' 道菜谱、搜索、人数换算、清单合并和存档修复。')
