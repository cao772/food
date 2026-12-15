// 只生成建议和待确认的变更。写入食材库由页面上的确认动作单独触发。
const book = require('./book.js')
const kitchen = require('./kitchen.js')
const {pair}=require('./pair.js')

const reply = text => ({type:'reply', text})
const display = item => item.name + (item.note ? ' ' + item.note : '')
const help = '可以问“家里有什么”“用鸡蛋能做什么”，也可以说“鸡蛋还剩 3 个”或“鸡蛋用完了”。'
const quantity = /^([0-9]+(?:\.[0-9]+)?|[一二两三四五六七八九十百半零]+)(?:千克|公斤|毫升|公升|kg|ml|[gGlL克斤两袋盒杯盘包瓶罐根条个只枚颗粒片份碗块把捆棵头张支升])?$/i
const ambiguous = /[?？吗么呢嘛吧呀]|几|多少|谁|啥|知道|想问|是不是|有没有|是否|能否|可否|可以|请问|能做|做什么|咋|为何|怎么|哪些|为什么|如何|请教|别|不|未|无须|无需|无法|无意|没(?!了$)|如果|万一|假如|假设|可能|好像|快用完|快吃完|快没|差点|差不多|大概|快要|打算|准备|才会|想买|要买|还要|记得|计划|例如|比如|举例|似乎|建议|需要|帮我看|推荐|确认|还是|或者|除了|应该|过几天|先别|要是|帮我查|明天|下次|说|提醒|取消/
const changeWord = /删除|移除|删掉|去掉|用完|吃完|用光|吃光|没了|买了|采购了|入库|更新为|改成|改为|还剩|新增|添加|录入|补货/

function propose(text, pantry) {
  if (ambiguous.test(text)) return null
  const value = text.replace(/^(?:(?:请|帮我|麻烦|我家里|我家|我|家里|冰箱里|库存里|食材库里|刚刚|刚|今天|已经|把|将)\s*)+/, '').trim()
  const declaration = text.match(/^(?:我家里|我家|我|家里|冰箱里)(?:现在)?(?:还有|有|只有)(.+)$/)
  const add = value.match(/^(?:买了|采购了|买回了|买回来|入库|新增|添加|录入|补货|加上|购入|买到|采购到|新买了)(.+)$/) || declaration
  const remove = value.match(/^(?:删除|移除|删掉|去掉|清掉)(.+)$/) ||
    value.match(/^(.+?)(?:都|已经|全都|刚刚|刚|全|都已经)?(?:用完了?|吃完了?|用光了?|吃光了?|没了|删掉|移除|删除)$/)
  const update = value.match(/^(.+?)(?:还剩下?|只剩下?|剩下?|还有|改成|改为|更新为|数量为|设为)(.+)$/)
  let mode='upsert', items=[]
  if (remove && !declaration) {
    mode='remove'
    const names = remove[1].split(/[ ,，、和及\s]+/).filter(Boolean).map(kitchen.canon)
    const matched = pantry.filter(i=>names.includes(kitchen.canon(i.name)))
    if (!names.length || new Set(names).size !== matched.length) {
      return reply('有食材没在库里找到，暂时没有改动。发“家里有什么”可以核对名称。')
    }
    items=matched
  } else if (update && !declaration) {
    const name = update[1].trim().replace(/(?:的)?数量$/,'')
    const note = update[2].replace(/\s+/g,'').replace(/了$/,'')
    if (!quantity.test(note) || !/^[a-zA-Z\u3400-\u9fff]{1,24}$/.test(name) || changeWord.test(name)) return null
    if (/^(?:0+(?:\.0+)?|零)(?![.0-9])/.test(note)) return propose('删除'+name,pantry)
    items=[{name,note}]
  } else if (add) {
    if (changeWord.test(add[1]) || /[。！!]|然后|接下来|以后|之前|但是|吃|太多|想做|还想|烹饪|今天|菜谱|搭配|煮|炒|想|做|试试|食材库/.test(add[1])) return null
    items=kitchen.parseItems(add[1].replace(/[和及]/g,'、'))
    if (!items.length || items.some(i=>/^(?:0+(?:\.0+)?|零)(?![.0-9])/.test(i.note))) return null
  } else return null
  if (items.length>20) return reply('一次最多确认 20 种食材，请分批发送。')
  const changes = items.map(item=>{
    const old = pantry.find(i=>kitchen.canon(i.name)===kitchen.canon(item.name))
    if (mode==='remove') return '移除 '+display(old)
    if (!old) return '新增 '+display(item)
    item.name=old.name
    if (!item.note) item.note=old.note || ''
    return '更新 '+old.name+'  '+(old.note||'未标数量')+' → '+(item.note||'未标数量')
  })
  return {type:'change', mode, items, changes, text:mode==='remove'?'请确认要移除的食材。':'请核对入库清单。已登记食材会按这次填写的总量更新。'}
}

function stock(pantry) {
  return reply(pantry.length ? '食材库有 '+pantry.length+' 种食材。\n'+pantry.map(display).join('、') : '食材库还是空的。可以告诉我“买了鸡蛋6个，西红柿2个”。')
}

function recommend(text, pantry, cooked, favorites) {
  const fresh = /没做过|未做过|新菜|没试过|尝鲜|没学过/.test(text)
  const known = !fresh && /我会|会做的|已做过|做过的|拿手菜|学会的/.test(text)
  const title = fresh ? '还没做过的菜' : known ? '我会的菜' : '菜谱'
  let list = book.recipes.filter(r=>fresh ? !cooked.includes(r.id) : !known || cooked.includes(r.id))
  if (!list.length) return reply(known ? '“我会的菜”里还没有记录。跟着菜谱做完并打卡后，我就能从里面挑菜了。' : '所有菜都已打卡，可以再导入新菜。')
  const country = book.recipes.map(r=>r.country).sort((a,b)=>b.length-a.length).find(name=>text.includes(name))
  if (country) list=list.filter(r=>r.country===country)
  const time = text.match(/(\d+)\s*分钟/)
  const limit = time ? Number(time[1]) : /半小时|快手/.test(text) ? 30 : 0
  if (limit) list=list.filter(r=>r.minutes>0 && r.minutes<=limit)
  if (/主料齐|100%|齐全|不缺|不买菜|不采购/.test(text)) list=list.filter(r=>kitchen.match(r,pantry).percent===100)
  if (/早饭|早餐/.test(text)) list=list.filter(r=>/早餐|早午|早晨/.test(kitchen.meta(r).occasion) || r.tags.includes('早餐'))
  const choices=list.slice()
  const named=book.recipes.find(r=>text.includes(r.name))
  const ingredients = text.match(/^(.+?)(?:能做|可以做|能煮|可以煮|怎么做|做什么|做啥)/)
  const words = ['西红柿','鸡肉','牛肉','土豆','西蓝花','牛排','海鲜','意面','素食','甜品','日式','泰式','虾']
  for (const recipe of book.recipes) {
    for (const name of kitchen.meta(recipe).mains) words.push(kitchen.canon(name))
  }
  // 先提取完整食材名，避免把“紫洋葱”拆成“洋葱”或把“小番茄”拆成“番茄”。
  let rest = text
  const terms = []
  Array.from(new Set(words)).sort((a,b)=>b.length-a.length).forEach(word=>{
    if (word && rest.includes(word)) {
      terms.push(word)
      rest=rest.split(word).join(' ')
    }
  })
  if (named) list=list.filter(r=>r.id===named.id)
  else if (terms.length && !/不吃|不要|没买|不想|不喜欢|没有|除去|去掉|除了|不含|避开|过敏|别放/.test(text)) {
    const found=book.search({q:terms.join(' ')})
    list=list.filter(r=>found.includes(r))
  } else if (ingredients && !country && !known && !fresh) {
    const names = ingredients[1].replace(/^(?:请|我想|家里|我家|冰箱里|我|现在|想|有|只有|用|还有|把|拿|只用|的|这些|食材|还|都|我能|能|可以|[ ，,])+/,'')
      .replace(/[，、,和及]+/g,' ').trim()
    if (names && !/这|那|请问|可以|今天|晚餐|今晚|早上|中午|早饭|午饭|晚饭|餐|菜|里|饭后|现有|材料|时间|做过|我会|推荐|库存|分钟|什么|啥|好吃|剩|冰箱|不|没有/.test(names)) {
      const found = book.search({q:names})
      list = list.filter(r=>found.includes(r))
    }
  }
  if (!list.length) return reply('暂时找不到符合条件的'+title+'。可以少限定一种食材，或者试试“今天能做什么”。')
  const rows = kitchen.rank(list,pantry,cooked,{favorites})
  if (/搭配|配什么|配一道|搭一道|一顿|一餐/.test(text) && cooked.length) {
    const available=choices.filter(r=>cooked.includes(r.id))
    for(const base of rows){
      const picked=pair(base.recipe,available,pantry)
      if(!picked) continue
      const other=book.byId(picked.id)
      const second={recipe:other,match:kitchen.match(other,pantry)}
      const missing=Array.from(new Set(base.match.missing.concat(second.match.missing).map(kitchen.canon)))
      const note=pantry.length ? (missing.length ? '还需核对主料'+missing.join('、')+'。' : '两道菜的主料都已登记，别忘了核对用量和辅料。') : '可先在食材库登记家里的食材。'
      return {type:'recipes',rows:[base,second],text:(known?'从你做过的菜里选了这一餐。':'给这道菜配一道你做过的菜。')+base.recipe.name+'搭配'+other.name+'。'+note}
    }
  }
  let info = !pantry.length ? '食材库还空着，先看看这些'+title+'。' :
    rows[0].match.percent===0 ? '这些菜的主料尚未登记。' :
    known ? '从“我会的菜”里选出了以下菜谱。' : fresh ? '来试试这些还没做过的菜。' : '这些菜最能用上家里的食材。'
  if (pantry.length) info+='百分比按主料种类计算，份量和辅料请看详情。'
  return {type:'recipes', text:info, rows}
}

function plan(input, state) {
  const text=String(input||'').normalize('NFKC').trim().replace(/[!。！\s]+$/g,'')
  const {pantry=[],cooked=[]}=state || {}
  const intent=propose(text,pantry)
  if (intent) return intent
  if (/(?:有|剩下?)(什么|啥|哪些|多少)|看.*(库存|食材|冰箱)|^(库存|食材库|冰箱|我的食材|库存清单)$/.test(text) && !/做|推荐|菜谱|搭配/.test(text)) return stock(pantry)
  if (changeWord.test(text) || /还剩|还够|剩多少/.test(text) || (/有.+吗/.test(text) && !/吃|做|推荐|菜谱|搭配/.test(text))) {
    const mentioned=pantry.filter(i=>text.includes(i.name)||text.includes(kitchen.canon(i.name)))
    return reply((mentioned.length?'目前登记的是'+mentioned.map(display).join('、')+'。':'没有改动食材库。')+'\n'+help)
  }
  if (/不吃|不要|不想|不喜欢|除去|除了|不含|避开|过敏|别放/.test(text)) return reply('暂时无法可靠排除指定食材。请打开菜谱核对全部配料和调味品。')
  if (/推荐|搭配|搭一道|配一道|菜谱|吃什么|吃啥|做什么|做啥|能做|怎么做|可以做|能煮|可以煮|我会|会做的|做过|拿手菜|新菜|尝鲜|早点|早餐|午餐|晚餐|午饭|早饭|晚饭|做点|有什么菜|想吃|下厨|配什么|吃点|快手/.test(text)) {
    return recommend(text, pantry, cooked, state && state.favorites)
  }
  return Object.assign(reply(help),{fallback:true})
}

module.exports={plan}
