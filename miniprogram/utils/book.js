const builtin = require('../data/recipes.js')
const kitchen = require('./kitchen.js')
const extra = require('../data/extra.js')
const edition = require('../data/edition.js')
const library = builtin.concat(extra, edition)
const recipes = library.slice()

const catalog = new Map(recipes.map(recipe => [recipe.id, recipe]))
const countries = new Set(recipes.map(recipe => recipe.country))

function byId(id) {
  return catalog.get(id)
}

const aliases = [
  ['包菜', '卷心菜', '圆白菜', '结球甘蓝'], ['去壳生板栗', '生栗子仁', '去皮生栗子仁'],
  ['番茄', '西红柿'], ['樱桃番茄', '圣女果', '小番茄'],
  ['土豆', '马铃薯', '洋芋'], ['玉米', '粟米', '苞米'],
  ['西兰花', '西蓝花', '青花菜'], ['黄瓜', '青瓜'],
  ['青口贝', '贻贝', '淡菜'], ['鲜虾', '虾仁', '大虾'],
  ['香菜', '芫荽'], ['欧芹', '法香'], ['大蒜', '蒜头', '蒜瓣'],
  ['奶酪', '芝士', '起司'], ['芝麻油', '香油'], ['白砂糖', '白糖'],
  ['意面', '意大利面', '意粉', 'pasta'], ['不辣', '无辣'],
  ['甜点', '甜品'], ['早餐', '早饭'],
  ['日本', '日式', '日料'], ['韩国', '韩式', '韩餐'],
  ['中国', '中餐', '中式'], ['泰国', '泰式', '泰餐'],
  ['意大利', '意式'], ['法国', '法式', '法餐'],
  ['印度尼西亚', '印尼'], ['澳大利亚', '澳洲']
]

function fold(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
}

// 仅展开原字段中的别名，避免由一个别名连锁引入其他食材。
function indexText(recipe) {
  const food = recipe.ingredients.map(row => row[0]).join(' ')
  const {occasion,benefit} = kitchen.meta(recipe)
  const base = fold([occasion,benefit,recipe.name, recipe.local, recipe.id, recipe.country, recipe.region,
    recipe.flavor, recipe.level, recipe.tags.join(' '), food].join(' '))
  const words = [base]
  aliases.forEach(group => {
    if (group.some(term => base.includes(term))) words.push(group.join(' '))
  })
  if (/鸡腿|鸡胸|鸡翅|鸡丁/.test(food)) words.push('鸡肉')
  if (/牛排|牛柳|牛腩|牛里脊/.test(food)) words.push('牛肉')
  if (/香菇|口蘑|草菇/.test(food)) words.push('蘑菇')
  if (recipe.ingredients.some(([name]) => name === '姜')) words.push('生姜')
  if (/生抽|老抽/.test(food)) words.push('酱油')
  if (/大米|米饭/.test(food)) words.push('大米 米饭 白饭')
  return words.join(' ')
}

const index = recipes.map(indexText)

// Keep a single live array so imports immediately reach search, chat and the shopping list.
function register(personal) {
  const seen = new Set()
  recipes.splice(library.length)
  catalog.clear()
  countries.clear()
  index.length = 0
  for (const r of personal) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    recipes.push(r)
  }
  recipes.forEach(r=>{
    catalog.set(r.id,r)
    countries.add(r.country)
    index.push(indexText(r))
  })
}

function matches(recipe, text, term) {
  // “印度”与“印度尼西亚”不能仅凭子串匹配区分。
  if (countries.has(term)) return recipe.country === term
  if (recipe.tags.some(tag => ['不', '免', '无'].includes(tag[0]) && tag.slice(1) === term)) return false
  if (term === '汤') return recipe.name.includes('汤') || recipe.tags.includes('汤')
  return text.includes(term)
}

function search({ q = '', region, country, level, max } = {}) {
  const terms = fold(String(q || '')).split(/[\s,，、]+/).filter(Boolean)
  return recipes.filter((recipe, i) =>
    (!region || recipe.region === region) &&
    (!country || recipe.country === country) &&
    (!level || recipe.level === level) &&
    (!(max > 0) || (recipe.minutes > 0 && recipe.minutes <= max)) &&
    terms.every(term => matches(recipe, index[i], term))
  )
}

function portions(value) {
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) && n > 0 ? Math.min(8, Math.max(1, Math.round(n))) : 0
}

function round(amount) {
  return Math.round(amount * 1000) / 1000
}

function ingredients(id, servings) {
  const recipe = byId(id)
  if (!recipe) return []
  const ratio = (portions(servings) || 2) / 2
  return recipe.ingredients.map(([name, value, unit]) =>
    ({ name, amount: value ? round(value * ratio) + ' ' + unit : unit }))
}

function initial() {
  return { favorites: [], cooked: [], cart: {}, checked: [] }
}

function validIds(value) {
  return Array.isArray(value) ? [...new Set(value.filter(id => catalog.has(id)))] : []
}

function validCart(value) {
  const cart = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return cart
  Object.keys(value).forEach(id => {
    const count = portions(value[id])
    if (count && catalog.has(id)) cart[id] = count
  })
  return cart
}

// 用量参与勾选标识。菜单或人数改变后，只需重新核对总量发生变化的食材。
function rows(cart, checked) {
  const done = new Set(Array.isArray(checked) ? checked : [])
  const totals = new Map()
  Object.keys(cart).forEach(id => {
    byId(id).ingredients.forEach(([name, value, unit]) => {
      const key = name + '|' + unit
      const item = totals.get(key) || { name, unit, total: 0 }
      item.total += value * cart[id] / 2
      totals.set(key, item)
    })
  })
  return Array.from(totals, ([base, { name, unit, total }]) => {
    const quantity = round(total)
    const key = base + '|' + quantity
    return { key, name, amount: quantity ? quantity + ' ' + unit : unit, done: done.has(key) }
  })
}

function basket(state) {
  return rows(validCart(state && state.cart), state && state.checked)
}

function sanitize(state) {
  if (!state || typeof state !== 'object') return initial()
  const cart = validCart(state.cart)
  return {
    favorites: validIds(state.favorites),
    cooked: validIds(state.cooked),
    cart,
    checked: rows(cart, state.checked).filter(row => row.done).map(row => row.key)
  }
}

module.exports = { recipes, builtin, library, extra, edition, register, byId, search, ingredients, basket, sanitize, initial }
