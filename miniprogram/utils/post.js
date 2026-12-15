// 离线导入按常见中文菜谱标题分段。输入只用作文本，链接不参与解析。
const example = [
  '香葱拌豆腐',
  '地区：中国  用时：10 分钟',
  '食材：即食嫩豆腐 300克、香葱 2根、生抽 1勺、芝麻油 少许',
  '做法：',
  '1. 嫩豆腐沥水切块，香葱洗净切碎。',
  '2. 生抽和芝麻油搅匀，淋在豆腐上，撒上葱花。',
  '小贴士：最后再淋酱汁，豆腐不容易出水。'
].join('\n')

const clean = s => String(s == null ? '' : s).replace(/[\u200B-\u200D\uFEFF]/g, '').trim()
const url = /(?:https?:\/\/|www\.|(?:xhslink|xiaohongshu)\.com\/)[^\s，。；）】]+/ig
const units = '千克|公斤|公克|毫升|公升|大汤匙|小汤匙|汤匙|茶匙|大勺|小勺|小匙|大匙|tbsp|tsp|kg|ml|g|l|克|升|斤|两|个|枚|根|颗|只|片|块|张|条|棵|瓣|朵|粒|串|支|段|包|袋|盒|罐|听|瓶|杯|碗|盘|勺|匙|把|撮|滴|份'
const numbers = '(?:[0-9]+\\/[0-9]+|[0-9]+(?:\\.[0-9]+)?|半|[一二两三四五六七八九十])'
const loose = '适量|少许|少量|若干|适当|按需|随意'
const quantity = new RegExp('^(' + numbers + ')(' + units + ')$', 'i')
const suffix = new RegExp('^(.+?)(' + numbers + '(?:' + units + ')|' + loose + ')$', 'i')
const prefix = new RegExp('^(' + numbers + '(?:' + units + ')|' + loose + ')(.+)$', 'i')
const splitNames = new RegExp('([\\u4e00-\\u9fffA-Za-z]\\s*(?:' + numbers + '\\s*(?:' + units + ')|' + loose + '))[ \\t]+(?=[\\u4e00-\\u9fffA-Za-z])','gi')
const aliases = { g:'克', kg:'千克', ml:'毫升', l:'升', tsp:'茶匙', tbsp:'汤匙', '公克':'克', '公斤':'千克' }
const chinese = { 半:0.5, 一:1, 二:2, 两:2, 三:3, 四:4, 五:5, 六:6, 七:7, 八:8, 九:9, 十:10 }

function toNumber(value) {
  if (/^\d+\/\d+$/.test(value)) {
    const parts = value.split('/')
    return Number(parts[0]) / Number(parts[1])
  }
  return chinese[value] || Number(value)
}
function width(s) {
  return clean(s).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0)-65248))
    .replace(/[①-⑳]/g,c=>'\n'+(c.charCodeAt(0)-9311)+'. ')
    .replace(/(\d)\ufe0f?\u20e3/g,'\n$1. ')
}
function stripHead(s) {
  return clean(s).replace(/^[-*•·●◆✔✅▫▪☑\s]+/,'').replace(/^(?:第?[一二三四五六七八九十\d]+步[、.:：)）\s]*|\d+[.．、:：)）](?!\d)\s*|[一二三四五六七八九十]+、\s*)/,'').trim()
}
function ingredientLines(s) {
  return width(s).replace(/[、，,;；\n]+/g,'\n').replace(splitNames,'$1\n').split('\n')
    .map(stripHead).filter(Boolean)
}
function parseItem(line) {
  const s = clean(line).replace(/\s+/g,'').replace(/[。；]+$/,'')
    .replace(/[（(]([^（）()]+)[)）]$/, (whole,a)=>quantity.test(a) || /^(适量|少许|少量|若干)$/.test(a) ? a : whole)
  const end = s.match(suffix)
  const begin = !end && s.match(prefix)
  const ingredient = (end ? end[1] : begin ? begin[2] : s).replace(/[×*xX:：]+$/,'')
  const amount = end ? end[2] : begin ? begin[1] : '适量'
  if (!ingredient || ingredient.length>24 || !/[A-Za-z\u3400-\u9fff]/.test(ingredient) ||
      /[|<>\n]|[-+\d./]$/.test(ingredient) || quantity.test(s) || new RegExp('^(?:'+loose+')$').test(s)) {
    throw new Error('请核对食材“'+line.slice(0,14)+'”的名称、数量和单位')
  }
  const pair=amount.match(quantity)
  if (!pair) return [ingredient,0,amount]
  const v=toNumber(pair[1])
  if (!(v>=0.001 && v<=100000)) throw new Error('请核对“'+ingredient+'”的用量')
  const key=pair[2].toLowerCase()
  return [ingredient, Math.round(v*1000)/1000, aliases[key] || key]
}

function stepLines(s) {
  return width(s)
    .replace(/([^\d\s\n])\s*(?=(?:第[一二三四五六七八九十\d]+步|\d{1,2}[、.．)）](?!\d)))/g,'$1\n')
    .split(/[\n；;]+/).map(stripHead).filter(Boolean)
}
function minutesOf(s) {
  if (/^\d+$/.test(s)) return Number(s)
  const hours=s.match(/(\d+(?:\.\d+)?|半)\s*(?:小时|钟头|hours?)/i)
  const minutes=s.match(/(\d+)\s*(?:分钟|分(?:钟)?|mins?)/i)
  return (hours?toNumber(hours[1])*60:0)+(minutes?Number(minutes[1]):0)
}
function sourceText(raw) {
  const value=width(raw)
  if (!value) throw new Error('请先粘贴菜谱正文，或选择手动填写')
  if (value.length>8000) throw new Error('请把正文精简至 8000 字以内')
  const body=value.replace(url,'').replace(/(?:复制(?:本条|这条|打开|此)|打开小红书|点击链接|复制链接).*$/gm,'')
    .replace(/#([^#\s]+)\[话题\]#/g,'').trim()
  if (!body || /(?:https?:\/\/|xhslink\.com|xiaohongshu\.com)/i.test(value) &&
    !/[\n]|食材|用料|原料|配料|做法|步骤/.test(body)) {
    throw new Error('分享链接里没有菜谱内容。请粘贴帖子正文，或手动填写。')
  }
  return body
}
function parsePost(raw) {
  const body=sourceText(raw).replace(/\r\n?/g,'\n')
  const result={name:'',country:'',minutes:'',ingredients:'',steps:'',tip:''}
  const items=[], steps=[], tips=[]
  let section=''
  // 标题和短菜谱有时挤在同一行，先把分段标志移到行首。
  const list=body.replace(/[【\[]\s*(菜名|标题|材料|食材|主料|调料|配料|用料|辅料|做法|步骤|小贴士|时间|用时|地区|国家)\s*[】\]]/g,'\n$1：')
    .replace(/(菜名|标题|所需食材|食材清单|食材准备|准备食材|食材|材料|原料|主料|配料|调料|调味料|辅料|用料|制作步骤|烹饪步骤|操作步骤|详细做法|制作方法|做法|步骤|小贴士|小技巧|总时间|耗时|时长|时间|用时|国家|地区)\s*[：:]/g,'\n$1：')
    .split('\n')
  for (const rawLine of list) {
    let line=clean(rawLine).replace(/^[^\u3400-\u9fffA-Za-z0-9#(（]+/,'').trim()
    if (!line || /^#|^@|^收藏|^关注/.test(line)) continue
    const split = line.match(/^([^：]{1,8})：\s*(.*)$/)
    const label = split ? split[1] : line
    const tail = split ? split[2].trim() : ''
    if (/^(菜名|标题)$/.test(label)) {result.name=tail; section=''; continue}
    if (/^(地区|国家)$/.test(label)) {result.country=tail; section=''; continue}
    if (/^(用时|耗时|时长|时间|总时间)$/.test(label) || /^(?:用时|耗时|时长|时间|总时间)\s*(约|\d|半)/.test(line)) {
      result.minutes=String(minutesOf(tail||line)||''); section=''; continue
    }
    if (/^(食材清单|所需食材|食材准备|准备食材|食材|材料|原料|主料|配料|调料|调味料|辅料|用料)$/.test(label)) {
      section='items'; line=tail
    } else if (/^(制作步骤|烹饪步骤|操作步骤|详细做法|制作方法|做法|步骤)$/.test(label)) {
      section='steps'; line=tail
    } else if (/^(小贴士|小技巧|tips)$/i.test(label)) {
      section='tip'; line=tail
    } else if (!section && !result.name) {
      result.name=line.replace(/\s*#.*$/,'').trim()
      continue
    } else if (!section && /^\d+\s*(分钟|小时|min)/i.test(line)) {
      result.minutes=String(minutesOf(line)||'')
      continue
    } else if (section!=='tip' && /^(第?[一二三四五六七八九十\d]+步|步骤\s*\d+|\d+[.．、)）](?!\d)|[一二三四五六七八九十]+、)/.test(line)) {
      const body=stripHead(line)
      // 已标注的食材区可能采用数字列表。带用量的行仍作为食材。
      if (section!=='items' || !suffix.test(body.replace(/\s+/g,'')) || /^第|^步骤/.test(line)) section='steps'
      line=line.replace(/^步骤\s*\d+[.．、)）：:\s]*/, '')
    }
    if (!line) continue
    if (section==='steps') steps.push(line)
    else if (section==='tip') tips.push(line)
    else if (section==='items' || /\d+\s*(克|个|根|g|ml|勺)|适量|少许/i.test(line)) items.push(line)
  }
  result.ingredients=ingredientLines(items.join('\n')).join('\n')
  result.steps=stepLines(steps.join('\n')).join('\n')
  result.tip=tips.join(' ')
  if (!result.ingredients && !result.steps) throw new Error('没有找到食材或做法。请加上“食材”和“做法”分段，或手动填写。')
  return result
}

function makeRecipe(form) {
  const name=clean(form.name)
  const country=clean(form.country)||'自家厨房'
  const minutes=Number(clean(form.minutes))
  const tip=clean(form.tip)
  if (!name || name.length>28 || !/[A-Za-z0-9\u00c0-\uffef]/.test(name)) throw new Error('请填写 28 字以内的菜名')
  if (country.length>16) throw new Error('国家或地区请控制在 16 字以内')
  if (!Number.isInteger(minutes)||minutes<1||minutes>1440) throw new Error('用时请填 1 到 1440 的整数分钟')
  if (tip.length>300) throw new Error('小贴士请控制在 300 字以内')
  const lines=ingredientLines(form.ingredients)
  // 图文步骤的分界由用户决定。分号、换行和数字都保留在所属图片下。
  const rows=Array.isArray(form.sections) ? form.sections : null
  const directions=rows ? rows.map(s=>clean(s.text)) : stepLines(form.steps)
  if (!lines.length || lines.length>50) throw new Error('请填写 1 到 50 项食材，每行一项')
  if (!directions.length || directions.length>50) throw new Error('请填写 1 到 50 个步骤，每行一步')
  const ingredients=lines.map(parseItem)
  if (new Set(ingredients.map(i=>i[0])).size!==ingredients.length) throw new Error('有重名食材，请把相同的食材合成一项')
  const steps=directions.map((s,i)=>{
    if(rows) {
      const title=clean(rows[i].title)
      if(!s || s.length>500)throw Error('请为第 '+(i+1)+' 步填写 1 到 500 字的做法')
      if(title.length>30)throw Error('第 '+(i+1)+' 步的标题请控制在 30 字以内')
      return [title || '第 '+(i+1)+' 步',s]
    }
    const parts=s.match(/^([^：:]{1,12})[：:]\s*(.+)$/)
    return parts?[parts[1],parts[2]]:['第 '+(i+1)+' 步',s]
  })
  const recipe={
    id:'mine'+Date.now(), name, country, region:'私房', code:'家', local:'我的私房菜',
    minutes, level:'家常', flavor:'自家风味', tags:['私房菜'],
    intro:'这份菜谱按两人份记录，共 '+ingredients.length+' 项食材、'+steps.length+' 个步骤。',
    ingredients, steps, tip:tip||'调整人数后，请再核对一次调料用量。标记为少许或适量的食材可以按口味调整。'
  }
  if (JSON.stringify(recipe).length>12000) throw new Error('这份菜谱太长了，请精简食材或步骤')
  return recipe
}
module.exports={example,sourceText,parsePost,makeRecipe,stepLines}
