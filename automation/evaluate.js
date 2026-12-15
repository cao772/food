'use strict'
// 只使用传入菜谱和固定的模拟库存，不读取个人收藏、采购记录或服务端凭据。
const {canon, meta, match, rank, parseItems} = require('../miniprogram/utils/kitchen.js')

function evaluate(recipes) {
  const data = Array.isArray(recipes) ? recipes : []
  const cases = []
  function check(id, label, run) {
    try {
      const [passed, detail] = run()
      cases.push({id, label, passed:Boolean(passed), detail})
    } catch (_) {
      // 错误报告只记检查项，不回显可能来自私房菜或外部采集的内容。
      cases.push({id, label, passed:false, detail:'执行异常，请检查菜谱结构'})
    }
  }

  check('catalog', '菜谱完整且主料来自实际食材', () => {
    const ids = new Set()
    let invalid = 0
    for (const r of data) {
      if (!r || typeof r.id !== 'string' || !r.id.trim() || ids.has(r.id) ||
          !Array.isArray(r.ingredients) || !r.ingredients.length) {
        invalid++
        continue
      }
      ids.add(r.id)
      const names = r.ingredients.map(row=>Array.isArray(row) ? canon(row[0]) : '')
      const all = new Set(names)
      const fromList = s=>all.has(canon(s))
      if (all.has('') || !meta(r).mains.every(fromList) ||
          (r.mains != null && (!Array.isArray(r.mains) || !r.mains.every(fromList)))) invalid++
    }
    return [data.length > 0 && !invalid, data.length + ' 道菜，' + invalid + ' 条异常']
  })

  check('empty', '空库存不会显示主料已齐', () => {
    const rows = rank(data, [], [])
    const ok = rows.length === data.length && rows.every(({match:m})=>m.percent === 0 && m.missing.length === m.total)
    return [ok, '检查 ' + rows.length + ' 个匹配结果']
  })
  check('complete', '逐道核对全部食材匹配', () => {
    const count = data.filter(r=>{
      const stock = r.ingredients.map(row=>({name:row[0]}))
      const m = match(r,stock)
      return m.percent === 100 && !m.extra.length && !m.missing.length && m.have.length === m.total
    }).length
    return [count === data.length, count + ' / ' + data.length + ' 道主辅料完全对应']
  })

  // 示例用于固定规则边界。新增菜谱不会改变这些案例的判定。
  const egg = data.find(r=>r && r.id==='shakshuka') || {
    id:'sampleEgg',minutes:30,ingredients:[['番茄'],['鸡蛋'],['盐']]
  }
  const rice = data.find(r=>r && r.id==='teriyaki') || {
    id:'sampleRice',minutes:25,ingredients:[['带皮去骨鸡腿肉'],['米饭'],['西兰花'],['生抽']]
  }
  const basket = parseItems('鸡蛋6个，西红柿2个，鸡腿肉，米饭')
  check('aliases', '主料别名和调料分开核对', () => {
    const m = match(egg, basket.concat({name:'番茄'}))
    return [m.total===2 && m.percent===100 && m.extra.includes('盐'), '番茄和西红柿只计一种，盐另行核对']
  })
  check('missing', '缺一项主料与补齐后的分数', () => {
    const a = match(rice,basket)
    const b = match(rice,basket.concat({name:'西蓝花'}))
    const c = match(rice,['鸡腿肉','大米','西兰花'])
    return [a.percent===67 && a.missing.length===1 && canon(a.missing[0])==='西兰花' &&
      b.percent===100 && c.missing.includes('米饭'), '照烧鸡腿饭补入西兰花后由 '+a.percent+'% 变为 '+b.percent+'%']
  })
  check('order', '匹配度始终优先于做过和收藏', () => {
    const rows=rank(data,basket,[egg.id],{favorites:[rice.id]})
    const valid=rows.every((v,i)=>v.reason && (!i || rows[i-1].match.percent>=v.match.percent))
    const sample=rank([rice,egg],basket,[egg.id],{favorites:[rice.id]})
    return [valid && sample[0].recipe===egg && rows.length===data.length, '按主料匹配度核对 '+rows.length+' 道菜']
  })
  check('history', '想尝试和我会的菜相互独立', () => {
    const learned = data.filter((_,i)=>i%3===0).map(r=>r.id)
    const known = new Set(learned)
    const first = rank(data,basket,learned,{mode:'learned'})
    const next = rank(data,basket,learned,{mode:'new'})
    return [first.length===known.size && first.length+next.length===data.length &&
      first.every(v=>known.has(v.recipe.id)) && next.every(v=>!known.has(v.recipe.id)),
      '模拟已做 '+first.length+' 道，未做 '+next.length+' 道']
  })
  check('time', '限时推荐排除超时及未知用时', () => {
    const sample = data.concat([{id:'clockUnknown',minutes:0,ingredients:[['鸡蛋']]},
      {id:'clockIn',minutes:20,ingredients:[['鸡蛋']]},{id:'clockOut',minutes:21,ingredients:[['鸡蛋']]}])
    const expected = sample.filter(r=>r.minutes>0 && r.minutes<=20)
    const actual = rank(sample,basket,[],{maxMinutes:20})
    return [actual.length===expected.length && actual.every(v=>v.recipe.minutes>0 && v.recipe.minutes<=20),
      '核对 20 分钟的上限和边界样例']
  })
  check('ties', '同分时先尝鲜、少补货，再兼顾收藏和菜系', () => {
    const dishes = ['甲','甲','乙','乙','丙'].map((country,i)=>({id:'tie'+i,country,ingredients:[['鸡蛋']]}))
    const rows = rank(dishes,basket,['tie4'],{favorites:['tie1','tie4'],limit:3})
    const mixed = rank(dishes,basket,[],{limit:3})
    const more = {id:'more',ingredients:[['番茄'],['鸡蛋'],['青椒'],['土豆']]}
    const less = {id:'less',ingredients:[['鸡蛋'],['青椒']]}
    const first = rank([more,less],basket,[],{favorites:['more']})[0]
    return [rows.length===3 && rows[0].recipe.id==='tie1' && !rows.some(v=>v.recipe.id==='tie4') &&
      first.recipe===less && first.match.percent===50 && new Set(mixed.map(v=>v.recipe.country)).size===3,
      '同分时前三条覆盖不同菜系，收藏不会越过尝鲜和少补货条件']
  })
  check('isolation', '不同家庭的食材和记录互不影响', () => {
    const list=[rice,egg], before=JSON.stringify(list)
    const userA={food:[{name:'鸡蛋'},{name:'番茄'}],done:[egg.id],options:{mode:'learned',favorites:[egg.id]}}
    const old=JSON.stringify(userA)
    const a=()=>rank(list,userA.food,userA.done,userA.options)
    const first=a()
    const second=rank(list,['鸡腿肉','米饭','西兰花'],[],{mode:'new'})
    return [first.length===1 && first[0].recipe===egg && second[0].recipe===rice &&
      !second[0].reason.includes('已收藏') && JSON.stringify(first)===JSON.stringify(a()) &&
      JSON.stringify(userA)===old && JSON.stringify(list)===before, '交替执行两组模拟记录，输入无变化，重复推荐结果一致']
  })
  const failedCount = cases.filter(c=>!c.passed).length
  return {passed:failedCount===0,recipeCount:data.length,passedCount:cases.length-failedCount,failedCount,cases}
}

module.exports={evaluate}
if (require.main===module) {
  const report=evaluate(require('../miniprogram/utils/book.js').recipes)
  process.stdout.write(JSON.stringify(report,null,2)+'\n')
  if (!report.passed) process.exitCode=1
}
