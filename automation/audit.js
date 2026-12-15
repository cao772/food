'use strict'
const {validateRecipe,checkSource} = require('./catalog')
const {classify} = require('./dedupe')
const {meta} = require('../miniprogram/utils/kitchen')
const {evaluate} = require('./evaluate')

// All inputs here are public cookbook modules. Never read the user's pantry, queue or photos.
function audit(book) {
  const {library,builtin,edition,extra} = book
  const errors=[], seen=[], countryCodes=new Map()
  const stats={total:library.length,original:builtin.length,edition:edition.length,
    imported:extra.length,quick:0,countries:0,duplicates:0,review:0}
  if(library.length<100)errors.push('菜谱不足 100 道')
  if(builtin.length!==24)errors.push('护照菜谱数量变化')
  for(const r of library) {
    try {
      if(!/^[a-z0-9-]+$/.test(r.id) || book.byId(r.id)!==r)throw Error('ID 非法或重复')
      const passport=builtin.includes(r)
      validateRecipe(r.id,passport ? {...r,...meta(r)} : r)
      if(!passport && r.servings!==2)throw Error('用量基准应为两人份')
      if(edition.includes(r)) {
        if(!r.edition || !r.sourceLabel.includes('AI') || r.sourceUrl || r.steps.length<3)
          throw Error('首版编写来源或步骤异常')
      } else if(extra.includes(r)) {
        checkSource(r)
        if(!/^[a-f0-9]{64}$/.test(r.sourceFingerprint))throw Error('缺少原文指纹')
      }
      if(countryCodes.has(r.country) && countryCodes.get(r.country)!==r.code)throw Error('国家代码不一致')
      countryCodes.set(r.country,r.code)
      if(r.minutes<=30)stats.quick++
      if(!book.search({q:r.name}).includes(r))throw Error('无法按菜名检索')
      const match=classify(r,seen)
      if(match.status!=='unique'){
        if(match.status==='duplicate')stats.duplicates++
        else stats.review++
        errors.push(r.name+' · '+match.reason+' · '+match.targetId)
      }
    } catch(e) { errors.push(r.name+' · '+e.message) }
    seen.push(r)
  }
  stats.countries=countryCodes.size
  const report=evaluate(library)
  if(!report.passed)errors.push(...report.cases.filter(c=>!c.passed).map(c=>c.label))
  return {...stats,recommendationChecks:report.passedCount,errors}
}

module.exports={audit}
if(require.main===module) {
  const report=audit(require('../miniprogram/utils/book'))
  console.log(JSON.stringify(report,null,2))
  if(report.errors.length)process.exitCode=1
}
