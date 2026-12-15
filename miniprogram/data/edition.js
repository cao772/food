// 首版扩库与公开来源的增量稿分开维护。保留稳定 ID，收藏和采购单按 ID 恢复。
const groups = [
  require('./edition/veg.js'), require('./edition/meat.js'),
  require('./edition/bowls.js'), require('./edition/world.js')
]
module.exports = groups.flat().map(recipe => ({
  ...recipe, edition:true, sourceLabel:'一口世界 · AI 编写'
}))
