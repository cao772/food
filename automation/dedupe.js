// Node 18+。只有完整内容指纹相同才自动跳过。链接、名称和相似度仅用于提请复核。
'use strict'
const {createHash} = require('node:crypto')
const {canon} = require('../miniprogram/utils/kitchen.js')

function fold(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
    .replace(/[\u200b-\u200d\ufeff]/gu, '').trim()
}

function compact(value) {
  return fold(value).replace(/&amp;|&/g, ' and ')
    // 保留步骤中的小数、分数、时间与范围，避免 1.5 克变成 15 克。
    .replace(/(\d)([.,/⁄:~–—-])(?=\d)/g, (_,n,c) => n + (
      c === '.' ? '点' : c === '/' || c === '⁄' ? '分之' : c === ':' ? '时' : c === ',' ? '与' : '至'))
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '')
    .replace(/西红柿/g, '番茄').replace(/马铃薯/g, '土豆')
    .replace(/西蓝花/g, '西兰花').replace(/番茄炒鸡蛋/g, '番茄炒蛋')
}

function normalizeTitle(raw) {
  const name=fold(raw)
    .replace(/^(?:easy|simple|homemade|best|quick)\s+/i, '')
    .replace(/\s+(?:recipe|step.by.step)$/i, '')
  return compact(name)
    .replace(/^(?:家常版|家常做法|家常菜|快手菜|超简单|超详细|懒人版|新手必看|零失败|零基础|保姆级教程|快手版|\d+分钟搞定)+/, '')
    .replace(/(?:的做法|做法大全|的家常做法|家常做法|简单做法|家常版|图文教程|视频教程|详细教程|\d+人份|recipe)+$/, '')
    .replace(/^家常番茄炒蛋$/, '番茄炒蛋')
}

const tracking = /^(?:utm(?:_.*)?|fbclid|gclid|dclid|msclkid|igshid|spm|from|ref|share(?:_.*)?|xsec_token|xsec_source|mc_cid|mc_eid)$/i
function source(value) {
  if (!value) return ''
  try {
    const u = new URL(value)
    if (u.protocol!=='https:' && u.protocol!=='http:') return ''
    u.hash=''
    // 搜索参数中的菜品 id 必须保留，同一域名下常有形如 ?id=123 的详情页。
    for (const key of new Set(u.searchParams.keys())) if (tracking.test(key)) u.searchParams.delete(key)
    u.searchParams.sort()
    u.pathname=u.pathname.replace(/\/+$/, '')
    return u.href
  } catch { return '' }
}

const units=new Map([['g','克'],['kg','千克'],['公斤','千克'],['ml','毫升'],['l','升']])

function ingredient(row) {
  if (!Array.isArray(row)) return ['',null,'']
  const [name,qty,unit]=row
  const value=fold(qty)
  const numeric=/^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value))
  const rawUnit=fold(unit)
  let measure=units.get(rawUnit) || rawUnit
  let amount=numeric ? Number(value) : value
  if (numeric && (measure==='千克'||measure==='升')) {
    amount=Number((amount*1000).toPrecision(15))
    measure=measure==='千克' ? '克' : '毫升'
  }
  return [typeof name==='string' ? canon(fold(name)) : '',amount,measure]
}

function describe(recipe) {
  if (!recipe) recipe={}
  const title=typeof recipe.name==='string' ? normalizeTitle(recipe.name) : ''
  const rows=Array.isArray(recipe.ingredients) ? recipe.ingredients.map(ingredient) : []
  const ingredients=rows.map(v=>JSON.stringify(v)).sort()
  const steps=Array.isArray(recipe.steps)
    ? recipe.steps.map(step=>Array.isArray(step) && typeof step[1]==='string' ? compact(step[1]) : '')
    : []
  const body=createHash('sha256').update(JSON.stringify([title,ingredients,steps])).digest('hex')
  const servings=recipe.servings ?? (recipe.id && !recipe.sourceUrl ? 2 : 0)
  const digest=createHash('sha256').update(JSON.stringify([body,servings,recipe.minutes||0])).digest('hex')
  return {
    id:String(recipe.id ?? ''), title, body, digest, part:recipe.sourcePart, steps:steps.join(' '), url:source(recipe.sourceUrl),
    foods:new Set(rows.map(row=>row[0]).filter(Boolean)),
    complete:!!(title && steps.length && steps.every(Boolean) && rows.length && rows.every(row=>row[0]))
  }
}

function fingerprint(recipe) { return describe(recipe).digest }

function bigrams(value) {
  const chars=Array.from(value)
  if (chars.length<2) return new Set(chars)
  const result=new Set()
  for (let i=1;i<chars.length;i++) result.add(chars[i-1]+chars[i])
  return result
}

// Dice 系数只辅助排序，不把相似度当作重复概率。
function similarity(a,b) {
  if (!a.size || !b.size) return 0
  let overlap=0
  for (const key of a) if (b.has(key)) overlap++
  return 2*overlap/(a.size+b.size)
}

function classify(candidate, existing=[]) {
  const a=describe(candidate)
  if (!a.complete) return {status:'review',reason:'菜名、食材或步骤不完整，先核对原文',targetId:'',score:0}
  const title=bigrams(a.title), steps=bigrams(a.steps)
  let best={status:'unique',reason:'未发现同源或高相似菜谱',targetId:'',score:0}
  function record(b,score,reason) {
    if (score>best.score || (score===best.score && b.id<best.targetId)) {
      best={status:score===1?'duplicate':'review',reason,targetId:b.id,score}
    }
  }
  for (const recipe of existing) {
    const b=describe(recipe)
    if (a.digest===b.digest) {
      record(b,1,'规范化菜名、食材用量和步骤一致')
    } else if (a.body===b.body) {
      record(b,0.99,'食材和做法相同，份数或总用时已变化')
    } else if (a.url && a.url===b.url && (!a.part || !b.part || a.part===b.part)) {
      record(b,0.99,'同一来源链接的菜谱内容发生变化')
    } else if (a.id && a.id===b.id) {
      record(b,0.98,'菜谱编号已存在，内容不同')
    } else if (a.title===b.title) {
      record(b,0.96,'菜名相同或为常见别名，食材用量或做法有差异')
    } else if (best.score<0.96 && b.complete) {
      const foods=similarity(a.foods,b.foods)
      if (foods<0.75) continue
      const names=similarity(title,bigrams(b.title))
      const method=similarity(steps,bigrams(b.steps))
      // 不同菜名只凭相同原料不能归并。改标题转载时，还需足够长的重合步骤。
      if ((names>=0.5 && method>=0.7) || (foods>=0.9 && method>=0.9 && steps.size>=16)) {
        const score=Math.min(0.95,Math.round((0.25*names+0.3*foods+0.45*method)*100)/100)
        record(b,score,'食材和做法高度相似，请核对是否为同一道菜的不同版本')
      }
    }
  }
  return best
}

module.exports={fingerprint,classify,normalizeTitle}
