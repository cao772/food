// 主料用于衡量能否做这道菜，完整的采购清单仍以菜谱为准。
// 每行分别是适用场景、实用特点、搭配建议、以空格分隔的主料原名。
const guide = {
  tomyum: ['晚餐开胃汤', '酸辣解腻', '配一碗茉莉香米饭和清炒时蔬，米饭可以拌汤吃。', '带壳鲜虾 口蘑 香茅 南姜 青柠叶'],
  pomodoro: ['工作日晚餐', '二十分钟上桌', '配一份希腊乡村沙拉，生脆黄瓜能衬出熟番茄的甜。', '意大利细长面 樱桃番茄 新鲜罗勒'],
  teriyaki: ['工作日午餐', '适合带饭', '配一碗豆腐味噌汤，或添几片爽脆的腌萝卜。', '带皮去骨鸡腿肉 米饭 西兰花'],
  tacos: ['朋友小聚', '适合分食', '把玉米饼和馅料分开上桌，配牛油果泥和青柠气泡水。', '软玉米饼 牛肉末 番茄 紫洋葱'],
  kungpao: ['家常晚饭', '酸甜下饭', '配白米饭和蒜蓉油麦菜，或加一碗清淡的紫菜蛋花汤。', '鸡腿肉 熟花生米 大葱 干辣椒'],
  pancakes: ['周末早餐', '不用烤箱', '搭配原味酸奶和切片香蕉，枫糖浆放在旁边按口味淋。', '中筋面粉 泡打粉 鸡蛋 牛奶 蓝莓'],
  bibimbap: ['午间简餐', '荤素同碗', '配一小碗海带汤和几片白萝卜，拌饭酱可以单独盛。', '米饭 牛肉末 鸡蛋 菠菜 胡萝卜'],
  greek: ['夏日午餐', '不用开火', '搭配烤鸡和全麦面包，面包可以蘸盘底的橄榄油醋汁。', '番茄 黄瓜 紫洋葱 去核黑橄榄 菲达奶酪'],
  butterchicken: ['周末晚餐', '浓酱拌饭', '配烤馕或长粒米饭，再拌一小碗黄瓜酸奶。', '鸡腿肉 无糖酸奶 番茄泥 黄油 淡奶油'],
  rosti: ['周末早午餐', '平底锅就能做', '配煎蛋和生菜，薯饼趁热蘸一点细香葱酸奶油。', '土豆 黄油 酸奶油'],
  paella: ['家庭聚餐', '适合整锅分享', '配柠檬角和清爽的生菜沙拉，吃前挤一点柠檬汁。', '短粒大米 带壳鲜虾 鲜青口贝 番茄'],
  shakshuka: ['早午餐', '一锅端上桌', '配烤脆的法棍或全麦吐司，用面包蘸锅底的番茄酱汁。', '鸡蛋 番茄'],
  banhmi: ['出游午餐', '方便携带', '配无糖冰茶和橙子，快吃时再夹入腌萝卜，面包更脆。', '短法棍 鸡腿肉 胡萝卜 白萝卜 黄瓜'],
  chimichurri: ['双人晚餐', '香草提味', '搭配瑞士薯饼和烤芦笋，留一点欧芹青酱给薯饼。', '西冷牛排 欧芹 大蒜'],
  ratatouille: ['周末备餐', '多种蔬菜同烤', '搭配香煎白肉鱼和脆面包，烤盘里的番茄汁也能蘸着吃。', '长茄子 西葫芦 番茄 红甜椒 洋葱'],
  moqueca: ['家庭晚餐', '鱼蔬同锅', '配白米饭和青柠角，出锅后再淋青柠汁，椰香更清爽。', '去刺白肉鱼柳 红甜椒 黄甜椒 番茄 无糖椰浆'],
  fritters: ['忙碌的早晨', '二十分钟上桌', '配原味酸奶和番茄片，煎饼蘸少许酸奶油趁热吃。', '熟甜玉米粒 鸡蛋 牛奶 中筋面粉'],
  lomo: ['平日晚餐', '主菜主食同盘', '配一份生菜黄瓜沙拉，薯条最后摆盘更脆。', '牛里脊 冷冻粗薯条 米饭 番茄 紫洋葱'],
  tagine: ['周末午餐', '适合慢炖', '配蒸好的古斯米或米饭，拌进柠檬橄榄炖汁。', '带骨鸡腿 洋葱 柠檬 去核绿橄榄'],
  kanelbullar: ['周末下午茶', '适合分批烤', '搭配不加糖的咖啡或热牛奶，肉桂香和甜味更突出。', '高筋面粉 牛奶 即发干酵母 无盐黄油 肉桂粉'],
  hummus: ['聚会前菜', '不用开火', '配烤皮塔饼、黄瓜条和胡萝卜条，摆成一盘一起蘸。', '熟鹰嘴豆 白芝麻酱 柠檬汁'],
  nasigoreng: ['工作日晚餐', '一盘有饭有菜', '配凉拌黄瓜和几片番茄，清爽口感正好搭甜酱油炒饭。', '米饭 鸡腿肉 鸡蛋 黄瓜 印尼甜酱油'],
  lamington: ['聚会茶点', '适合切块分享', '配草莓和一壶红茶，用一点果酸平衡巧克力的甜。', '鸡蛋 低筋面粉 黑巧克力 淡奶油 椰蓉'],
  koshari: ['家庭午餐', '谷物豆类同碗', '配黄瓜番茄沙拉和柠檬角，脆洋葱留到开吃前再撒。', '米饭 通心粉 熟棕小扁豆 熟鹰嘴豆 罐装碎番茄']
}

// 只合并常见别名。保留生熟、部位、品种和加工形式的区别。
const synonyms = [
  ['包菜', '卷心菜', '圆白菜', '结球甘蓝'], ['去壳生板栗', '生栗子仁', '去皮生栗子仁'],
  ['鸡腿肉', '带皮去骨鸡腿肉', '带皮鸡腿肉', '去骨鸡腿肉', '去骨鸡腿', '脱骨鸡腿肉', '去骨带皮鸡腿肉'],
  ['鸡腿', '带骨鸡腿'], ['鸡蛋', '鲜鸡蛋', '土鸡蛋', '散养鸡蛋'],
  ['米饭', '白饭', '白米饭', '熟米饭', '熟白米饭'], ['大米', '生大米', '生米'],
  ['番茄', '西红柿'], ['樱桃番茄', '小番茄', '圣女果', '小西红柿'],
  ['土豆', '马铃薯', '洋芋'], ['黄瓜', '青瓜'], ['西兰花', '西蓝花', '绿花椰菜', '青花菜'],
  ['红甜椒', '红彩椒', '红灯笼椒'], ['黄甜椒', '黄彩椒', '黄灯笼椒'],
  ['紫洋葱', '紫皮洋葱', '红洋葱'], ['青柠', '青柠檬'], ['欧芹', '法香', '意大利香芹'],
  ['大蒜', '蒜', '蒜头', '蒜瓣', '大蒜头'], ['姜', '生姜', '姜块'], ['香菜', '芫荽'],
  ['牛肉末', '牛肉馅', '牛肉糜', '牛绞肉', '绞牛肉', '牛肉沫'], ['牛里脊', '牛里脊肉'],
  ['鲜虾', '带壳鲜虾', '鲜大虾', '带壳虾', '虾', '大虾'], ['青口贝', '鲜青口贝', '贻贝', '青口'],
  ['无盐黄油', '淡味黄油'], ['淡奶油', '稀奶油', '鲜奶油'],
  ['奶酪', '芝士', '起司'], ['牛奶', '纯牛奶', '鲜牛奶', '纯奶'], ['香茅', '柠檬草'],
  ['短法棍', '小法棍'], ['意大利细长面', '细长意面', '意大利直面', '意大利长面'],
  ['熟甜玉米粒', '熟甜玉米仁'], ['中筋面粉', '普通面粉', '中筋粉'], ['高筋面粉', '高筋粉'],
  ['低筋面粉', '低筋粉'], ['泡打粉', '发泡粉'], ['白砂糖', '白糖'], ['盐', '食盐', '食用盐'],
  ['食用油', '油', '食用植物油'], ['芝麻油', '香油', '麻油'], ['水', '清水', '温水', '冷水', '冰水', '开水'],
  ['熟花生米', '熟花生仁', '烤花生米'], ['熟白芝麻', '炒熟白芝麻']
]
const aliases = new Map()
synonyms.forEach(group => group.forEach(v => aliases.set(v.normalize('NFKC'), group[0])))

function canon(name) {
  if (typeof name !== 'string') return ''
  const value = name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '')
    .replace(/^(?:新鲜|鲜活|散装|有机|当季|本地)+(?=.{2})/, '')
    .replace(/\((?:散装|称重|袋装|盒装|生鲜|散)\)$/, '')
  return aliases.get(value) || value
}

const seasonings = new Set(('水 盐 食用油 白砂糖 糖 冰糖 红糖 酱油 生抽 老抽 料酒 黄酒 绍兴酒 米酒 香油 芝麻油 橄榄油 菜籽油 花生油 玉米油 ' +
  '大蒜 姜 大葱 小葱 葱 葱花 姜片 蒜末 香菜 胡椒粉 胡椒 白胡椒粉 黑胡椒粉 黑胡椒 花椒 花椒粉 五香粉 八角 桂皮 香叶 ' +
  '醋 白醋 香醋 陈醋 米醋 蚝油 鸡精 味精 淀粉 玉米淀粉 生粉 辣椒粉 干辣椒 辣椒油 豆瓣酱 甜面酱 鱼露 孜然粉 孜然').split(' '))

function ingredientNames(recipe) {
  return (Array.isArray(recipe.ingredients) ? recipe.ingredients : [])
    .map(item => Array.isArray(item) ? item[0] : typeof item === 'string' ? item : item && item.name)
    .filter(name => typeof name === 'string' && canon(name))
}

function meta(recipe) {
  const info = Object.prototype.hasOwnProperty.call(guide, recipe.id) && guide[recipe.id]
  if (info) return {occasion:info[0], benefit:info[1], pair:info[2], mains:info[3].split(' ')}
  const all = ingredientNames(recipe)
  const names = new Map()
  all.forEach(name => {
    const key = canon(name)
    if (!names.has(key)) names.set(key, name)
  })
  // 新菜标注的主料必须能在食材清单中找到。出现无效项时整组回退，
  // 避免只保留可解析的部分，导致本来缺主料的菜显示为 100%。
  const specified = Array.isArray(recipe.mains) ? [...new Set(recipe.mains.map(canon))] : []
  const mains = specified.length && specified.every(key=>names.has(key))
    ? specified.map(key=>names.get(key))
    : Array.from(names.values()).filter(name => !seasonings.has(canon(name)))
  return {
    occasion: recipe.occasion || (recipe.minutes && recipe.minutes <= 25 ? '忙碌的工作日' : '家常餐桌'),
    benefit: recipe.benefit || '可反复跟做',
    pair: recipe.pair || '可以从“我会的菜”里选一道口味互补的菜来搭配。',
    mains: mains.length ? mains : names.size ? Array.from(names.values()) : ['待补充主料']
  }
}

function pantryKeys(pantry) {
  const rows = Array.isArray(pantry) ? pantry : []
  return new Set(rows.map(r=>canon(typeof r==='string' ? r : r && r.name)).filter(Boolean))
}

// 百分比只比较主料的种类，不按用量、不把水和调味料计入分母。
function match(recipe, pantry) {
  return matchStock(recipe, pantryKeys(pantry))
}

function matchStock(recipe, stock) {
  const seen = new Set(), have = [], missing = [], extra = []
  meta(recipe).mains.forEach(name => {
    const key = canon(name)
    if (!key || seen.has(key)) return
    seen.add(key)
    if (stock.has(key)) have.push(name)
    else missing.push(name)
  })
  ingredientNames(recipe).forEach(name => {
    const key = canon(name)
    if (!seen.has(key) && !stock.has(key)) extra.push(name)
    seen.add(key)
  })
  const total = have.length + missing.length
  const percent = total ? Math.min(missing.length ? 99 : 100, Math.round(100 * have.length / total)) : 0
  return {percent, have, missing, extra, total}
}

function explain(score, recorded, learned, favorite) {
  let line
  if (!recorded) line = '食材库为空'
  else if (!score.missing.length) {
    line = score.extra.length ? '主料齐全，另核对 ' + score.extra.length + ' 种辅料' : '食材已登记，请核对用量'
  } else {
    const need = score.missing.length === 1 ? canon(score.missing[0]) : ' ' + score.missing.length + ' 种'
    line = '主料 ' + score.have.length + '/' + score.total + '，还缺' + need
  }
  return line + (learned ? ' · 做过' : ' · 没做过') + (favorite ? ' · 已收藏' : '')
}

// 先按条件过滤，再按匹配度、尝鲜、缺料数和收藏排序。
// 同分的菜按菜系交替推荐，始终保留各菜系内部的原顺序。
function rank(recipes, pantry, cooked, options = {}) {
  if (!Array.isArray(recipes)) return []
  const {favorites, maxMinutes, mode, limit} = options || {}
  const done = new Set(Array.isArray(cooked) || cooked instanceof Set ? cooked : [])
  const likes = new Set(Array.isArray(favorites) || favorites instanceof Set ? favorites : [])
  const stock = pantryKeys(pantry)
  const rounds = new Map()
  const rows = []
  recipes.forEach((recipe, i) => {
    if (!recipe || !Array.isArray(recipe.ingredients) || !recipe.ingredients.length) return
    const learned = done.has(recipe.id)
    if ((mode === 'learned' && !learned) || (mode === 'new' && learned)) return
    if (maxMinutes > 0 && !(recipe.minutes > 0 && recipe.minutes <= maxMinutes)) return
    const score = matchStock(recipe, stock)
    const favorite = likes.has(recipe.id)
    const cuisine = recipe.cuisine || recipe.country || recipe.region || ''
    const group = [score.percent, learned, score.missing.length, favorite, cuisine].join('|')
    const round = rounds.get(group) || 0
    rounds.set(group, round + 1)
    rows.push({recipe, match:score, learned, favorite, round, i})
  })
  rows.sort((a,b) => b.match.percent - a.match.percent ||
    a.learned - b.learned || a.match.missing.length - b.match.missing.length ||
    b.favorite - a.favorite || a.round - b.round || a.i - b.i)
  const count = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : rows.length
  return rows.slice(0,count).map(({recipe,match,learned,favorite})=>({
    recipe, match, reason:explain(match, stock.size, learned, favorite)
  }))
}

// 手工清单和小票文本共用解析。只把带单位的数值当作数量，避免把单价当成存量。
// 解析结果供用户核对。重复条目只更新备注，不对缺少单位或可能重复扫描的数量做加法。
const numberPart = '(?:\\d+(?:\\.\\d+)?(?:/\\d+)?|[一二三四五六七八九十两半]+)'
const unitPart = '(?:千克|公斤|毫升|公升|克|斤|两|升|枚|颗|粒|个|只|根|条|把|片|块|包|袋|盒|瓶|罐|头|棵|捆|份|张|杯|碗|盘|支|箱|kg|ml|g|l)'
const quantity = numberPart + unitPart + '(?:[x×*]' + numberPart + ')?'
const qtyEnd = new RegExp('([x×*]?' + quantity + '|[x×*]\\d+)$','i')
const qtyStart = new RegExp('^(' + quantity + ')','i')
const joinUnit = new RegExp('(' + numberPart + ')\\s+(' + unitPart + ')(?=\\s|$)','gi')
const receiptMeta = /超市|便利店|购物小票|小票|收银|自助结账|流水号|订单|单号|发票|微信支付|支付宝|银行卡|信用卡|积分|会员|电话|地址|时间|交易|折扣|优惠|条码|条形码|找零|应收|实收|应付|实付|支付|欢迎光临|谢谢|二维码|顾客|门店/
const nonFood = /购物袋|塑料袋|环保袋|纸巾|清洁剂|洗衣液|牙膏|洗洁精|洗发水|沐浴露/
const labels = /^(?:品名|商品|商品名|商品名称|品类|编码|货号|货品|品项|序号|名称|物品名称|单价|价格|总价|单位|税额|金额|数量|重量|规格|小计|总计|件数|合计|总额|共计|现金|人民币|元|折|散装|称重|条码|食材|购买|清单|小票|合计金额|找赎|qty|amount|total|price|subtotal|cash|rmb|cny|kg|ml|g|l|x)$/i

function parseItems(text) {
  if (typeof text !== 'string') return []
  const items = new Map()
  function add(name, note) {
    const key = canon(name)
    if (!key || name.length > 24 || note.length > 24 || !/^[\u3400-\u9fffA-Za-z][\u3400-\u9fffA-Za-z0-9·-]*$/.test(name)) return
    if (labels.test(name) || nonFood.test(name) || receiptMeta.test(name) || /^(?:合计|总计|小计|共计|应付|数量|金额|实付|总金额|共\d|单价|日期)/.test(name)) return
    if (/^[A-Za-z]$/.test(name) || /^0+(?:\.0+)?[^\d.]/.test(note)) return
    const prev = items.get(key)
    if (!prev) items.set(key,{name,note})
    else if (note) prev.note = note
  }
  const lines = text.slice(0,16000).normalize('NFKC')
    .replace(/(?:https?:\/\/|www\.)[^\s,;、]+/gi, ' ')
    .split(/[\r\n,;、。|]+/)
  for (let line of lines) {
    line = line.trim()
    if (!line || /^(?:小计|总计|合计|共计|日期|编号|数量|金额|商品名称)(?:$|[:\s\d])/.test(line)) continue
    if (receiptMeta.test(line)) continue
    line = line.replace(/^(?:我家有|我有|家里有|我买了|买了|还有|新增|添加|食材清单|食材|购物清单)[:\s]*/, '')
      .replace(/^[-•*#\s]+/, '').replace(/^\d{1,3}[.)]\s*(?=[\u3400-\u9fffA-Za-z])/, '')
      .replace(joinUnit, '$1$2')
    if (!qtyStart.test(line)) line = line.replace(/^(?:[0-9]{4,}|0\d{2})(?=\s|[\u3400-\u9fff])\s*/, '')
    line = line
      .replace(/^(?:生鲜|蔬菜|水果|散装)[-:·]/, '')
      .replace(/[¥$]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*元(?:\s*\/\s*\S+)?/g,' ')
      .replace(/[×*x@=]\s*\d+\.\d+(?=\s|$)/gi, ' ')
      .replace(/\((?:散装|称重|散|特价|促销)\)/g,'')
      .replace(/[()：:]/g,' ').replace(/\s*[×*x]\s*(?=\d)/ig, '×')
      .replace(/([\u3400-\u9fff])\d+\.\d+(?=\s|$)/g, '$1')
      .trim()
    const parts = line.split(/\s+/)
    let pending = ''
    for (let i=0; i<parts.length; i++) {
      let name = parts[i]
      if (!name || name.length > 48 || labels.test(name) || /^\d+(?:\.\d+)?$/.test(name)) continue
      const tail = name.match(qtyEnd)
      if (tail && tail[0] === name) { pending = name; continue }
      let note = pending
      pending = ''
      if (tail) {
        note = tail[0]
        name = name.slice(0,-note.length)
      } else {
        const head = name.match(qtyStart)
        if (head) { note = head[0]; name = name.slice(note.length) }
      }
      const next = parts[i+1]
      if (!note && next && next.length <= 24 && (next.match(qtyEnd) || [])[0] === next) note = parts[++i]
      add(name, note.replace(/^×(?=\d+\D)/, ''))
    }
  }
  return Array.from(items.values())
}

module.exports = { meta, canon, match, rank, parseItems }
