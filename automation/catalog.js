'use strict'
const {createHash}=require('node:crypto')
const {fingerprint,classify}=require('./dedupe')
const {canon}=require('../miniprogram/utils/kitchen')

const fields={name:48,local:80,country:24,region:8,code:3,level:4,flavor:20,
  intro:220,tip:300,occasion:24,benefit:24,pair:180}
const valid=(s,n)=>typeof s==='string' && s.trim() && s.length<=n && !/[\x00-\x1f\x7f<>]/.test(s)
const array=(v,max)=>Array.isArray(v) && v.length>0 && v.length<=max
function check(ok,message){ if(!ok)throw Error(message) }
function publicLink(link){
  check(valid(link,1800),'缺少公开来源页')
  const url=new URL(link)
  check(url.protocol==='https:' && !url.username && !url.password && !url.hash &&
    ![...url.searchParams.keys()].some(k=>/auth|token|secret|signature|password|key|session|^x-|^utm_/i.test(k)),
    '来源必须为无凭据、无跟踪参数的公开 HTTPS 页面')
  return url.href
}

function checkSource(r){
  check(valid(r.sourceLabel,100) && valid(r.license,120),'来源或许可未填写')
  check(!/^(unknown|none|n\/a|待确认|未知|未授权|未注明|待核对)$/i.test(r.license.trim()),'未核实许可')
  if(r.sourcePart)check(/^[0-9a-f]{64}$/.test(r.sourcePart),'页内标识无效')
  publicLink(r.sourceUrl)
  if(r.sourceSnapshot) publicLink(r.sourceSnapshot)
}

// 原配方与改写稿用两个指纹。重新克隆仓库时也能跳过相同的上游记录。
function stage(rows,library,queue){
  const existing=library.concat(Object.values(queue).map(t=>t.raw))
  const known=new Set(library.map(r=>r.sourceFingerprint).filter(Boolean))
  const result={received:rows.length,added:0,review:0,duplicate:0,errors:[],tickets:[]}
  rows.forEach((r,index)=>{
    try {
      check(r && valid(r.name,200) && array(r.ingredients,200) && array(r.steps,160),'菜名、原料或步骤有误')
      checkSource(r)
      const digest=fingerprint(r)
      const id='dish'+createHash('sha256').update(r.sourceUrl+'\n'+digest).digest('hex').slice(0,16)
      const raw={...r,id}
      if(known.has(digest) || queue[id]){result.duplicate++;return}
      const match=classify(raw,existing)
      if(match.status==='duplicate'){result.duplicate++;return}
      const issues=Array.isArray(r.reviewNotes)?r.reviewNotes.slice():[]
      if(!r.servings)issues.push('未确认份数')
      if(!r.minutes)issues.push('未确认总用时')
      if(r.ingredients.some(row=>!row[1]))issues.push('有未量化的食材')
      if(match.status==='review')result.review++
      else result.added++
      queue[id]={raw,match,issues}
      result.tickets.push(id)
      existing.push(raw)
    }catch(error){result.errors.push('条目 '+(index+1)+' · '+error.message)}
  })
  return result
}

function draft(ticket){
  const {raw,match,issues}=ticket
  const recipe=Object.fromEntries(Object.keys(fields).map(k=>[k,raw[k]||'']))
  Object.assign(recipe,{minutes:raw.minutes||0,tags:[],mains:[],ingredients:raw.ingredients,steps:raw.steps})
  return {id:raw.id,reviewed:false,reason:'',match,issues,originalServings:raw.servings||0,
    source:raw.sourceSnapshot||raw.sourceUrl,license:raw.license,servings:raw.servings||0,decision:'pending',recipe}
}

function validateRecipe(id,a){
  const r={id}
  for(const [key,max] of Object.entries(fields)){
    check(valid(a[key],max),'请核对字段 '+key)
    r[key]=a[key].trim()
  }
  check(['亚洲','欧洲','美洲','非洲','大洋洲'].includes(r.region) &&
    ['入门','家常','进阶'].includes(r.level) && /^[A-Z]{2,3}$/.test(r.code),'地区、难度或国家代码无效')
  check(Number.isInteger(a.minutes) && a.minutes>0 && a.minutes<=1440,'缺少可靠的总用时')
  r.minutes=a.minutes
  check(array(a.tags,12) && a.tags.every(v=>valid(v,24)),'须提供检索标签')
  r.tags=[...new Set(a.tags)]
  const names=new Set()
  check(array(a.ingredients,60),'缺少食材')
  r.ingredients=a.ingredients.map(row=>{
    check(Array.isArray(row) && row.length===3,'请按三列填写原料')
    const [name,n,unit]=row
    check(valid(name,32) && !names.has(canon(name)) && Number.isFinite(n) && n>=0 && n<100000 &&
      valid(unit,12) && (n>0 || /^(适量|少许|若干|按需)$/.test(unit)),'用量无效或食材重复')
    names.add(canon(name))
    return [name,n,unit]
  })
  check(array(a.mains,20) && a.mains.every(m=>r.ingredients.some(row=>row[0]===m && row[1]>0)) &&
    new Set(a.mains).size===a.mains.length,'请提供可计量且名称与原料表一致的主料')
  r.mains=a.mains.slice()
  check(array(a.steps,30) && a.steps.every(t=>Array.isArray(t) && t.length===2 &&
    valid(t[0],40) && valid(t[1],500)),'步骤须有小标题和正文')
  r.steps=a.steps
  return r
}

// 只输出已知字段，来源与授权沿用采集记录，不接受草稿里自填的替换链接。
function finalize(ticket,edit,library){
  const {raw,match}=ticket
  check(edit.id===raw.id && edit.decision==='accept' && edit.reviewed===true && valid(edit.reason,600),'缺少复核标识或依据')
  check(edit.servings===2,'请将用量换算成两人份')
  check(match.status==='unique','同源变更、同名或高相似条目需单独对照，不可自动发布')
  checkSource(raw)
  const r=validateRecipe(raw.id,edit.recipe)
  Object.assign(r,{sourceLabel:raw.sourceLabel,license:raw.license,
    sourceUrl:publicLink(raw.sourceUrl),sourceFingerprint:fingerprint(raw)})
  r.servings=2
  if(raw.sourcePart)r.sourcePart=raw.sourcePart
  if(raw.sourceSnapshot)r.sourceSnapshot=publicLink(raw.sourceSnapshot)
  const comparison=classify(r,library)
  check(comparison.status==='unique',comparison.reason+' · '+comparison.targetId)
  return r
}
module.exports={stage,draft,finalize,validateRecipe,checkSource}
