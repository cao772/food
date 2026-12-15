// 在 v2 项目根目录执行 node tests/dialog.test.js。不会请求真实服务。
const assert=require('node:assert/strict')
require('./baseline.js')
const {plan}=require('../miniprogram/utils/dialog.js')
const ai=require('../miniprogram/utils/ai.js')
const local=require('../miniprogram/utils/local.js')
const pantry=[{name:'鸡蛋',note:'6个'}, {name:'西红柿',note:'2个'}, {name:'黄瓜',note:'1条'}]
const state={pantry,cooked:['shakshuka','tacos']}
const snapshot=JSON.stringify(state)
const query=text=>plan(text,state)
const ids=text=>query(text).rows.map(v=>v.recipe.id)
for (const text of ['鸡蛋用完了吗','鸡蛋用完了？','鸡蛋用完了么','鸡蛋还没用完','别删除鸡蛋','不要删除鸡蛋','不是鸡蛋用完了',
  '如果鸡蛋用完了','鸡蛋快用完了','鸡蛋差点用完了','我想问鸡蛋还剩3个吗','鸡蛋没有了？','买了鸡蛋吗','我没买鸡蛋',
  '我没有买鸡蛋','买了鸡蛋，别删除黄瓜','请问能删除西红柿吗','鸡蛋用完了，做什么菜？','假如鸡蛋还剩3个','鸡蛋用完了没',
  '删除所有食材','删除鸡腿肉','鸡蛋和鸡腿肉用完了','别把鸡蛋改成3个','我还想买鸡蛋','我有鸡蛋能做什么','我今天没有买菜']) {
  assert.notEqual(query(text).type,'change',text)
}
assert.equal(query('请帮我把鸡蛋删掉').mode,'remove')
assert.equal(query('鸡蛋用完了').mode,'remove')
assert.equal(query('鸡蛋还剩0个').mode,'remove')
assert.equal(query('鸡蛋没了').mode,'remove')
assert.equal(query('鸡蛋刚刚用完了').mode,'remove')
assert.equal(query('删除番茄').items[0].name,'西红柿')
assert.equal(query('鸡蛋、番茄都吃完了').items.length,2)
assert.deepEqual(query('鸡蛋还剩3个').items,[{name:'鸡蛋',note:'3个'}])
assert.deepEqual(query('把鸡蛋改成 3 个').items,[{name:'鸡蛋',note:'3个'}])
assert.deepEqual(query('买了鸡蛋6个，西红柿2个').items,pantry.slice(0,2))
assert.deepEqual(query('新增鸡蛋').items,[pantry[0]])
assert.deepEqual(query('家里有鸡蛋6个和西红柿2个').items,pantry.slice(0,2))
assert.deepEqual(query('冰箱里还有六个鸡蛋').items,[{name:'鸡蛋',note:'六个'}])
assert.deepEqual(query('请帮我把鸡蛋的数量改成 3 个').items,[{name:'鸡蛋',note:'3个'}])
assert.equal(query('家里有鸡蛋和西红柿，推荐一个菜谱').type,'recipes')
assert.match(query('家里有什么').text,/鸡蛋 6个/)
assert.match(query('冰箱里还有哪些食材').text,/西红柿 2个/)
assert.match(query('家里还剩啥').text,/鸡蛋 6个/)
assert.equal(query('能做啥').rows[0].match.percent,100)
assert.equal(ids('今天能用家里的食材做什么？')[0],'shakshuka')
assert.deepEqual(ids('西红柿和鸡蛋能做什么'),['shakshuka'])
assert.deepEqual(ids('我想吃番茄鸡蛋'),['shakshuka'])
assert.deepEqual(ids('我会的菜'),['shakshuka','tacos'])
assert.deepEqual(ids('我会的里面给我推荐搭配'),['shakshuka','tacos'])
assert.ok(ids('没做过的菜').every(id=>!state.cooked.includes(id)))
assert.ok(query('20分钟内能做什么').rows.every(v=>v.recipe.minutes<=20))
assert.deepEqual(ids('推荐日本菜'),['teriyaki'])
assert.equal(plan('我会的菜',{}).type,'reply')
assert.equal(query('推荐不含花生的菜').type,'reply')
assert.equal(JSON.stringify(state),snapshot)

async function pageTest() {
  let page,writes=0,to='',scrolled=0
  global.wx={
    getWindowInfo:()=>({statusBarHeight:0}),
    getMenuButtonBoundingClientRect:()=>({top:11,height:32}),
    getStorageSync:()=>undefined,setStorageSync:()=>{writes++},
    navigateTo:args=>{to=args.url}, pageScrollTo:()=>{scrolled++}
  }
  global.Page=cfg=>{page={...cfg,setData(diff,done){Object.assign(this.data,diff); if (done) done()}}}
  require('../miniprogram/pages/chat/chat.js')
  page.onLoad()
  page.onShow()
  const latest=()=>page.data.messages[page.data.messages.length-1]
  const click=key=>({currentTarget:{dataset:{key}}})
  await page.respond('买了鸡蛋6个，西红柿2个')
  const first=click(latest().key)
  assert.equal(latest().pending,true)
  assert.equal(writes,0)
  page.cancel(first)
  page.confirm(first)
  assert.equal(writes,0)
  await page.respond('买了鸡蛋6个，西红柿2个')
  const save=click(latest().key)
  page.confirm(save)
  page.confirm(save)
  assert.equal(writes,1)
  assert.deepEqual(local.load().pantry,pantry.slice(0,2))
  assert.equal(latest().cards[0].id,'shakshuka')
  assert.match(latest().cards[0].info,/100%/)
  page.open({currentTarget:{dataset:{id:'shakshuka'}}})
  assert.ok(to.endsWith('detail?id=shakshuka'))
  await page.respond('鸡蛋用完了')
  const old=click(latest().key)
  await page.respond('鸡蛋还剩3个')
  page.confirm(old)
  assert.equal(writes,1)
  page.confirm(click(latest().key))
  assert.equal(local.load().pantry[0].note,'3个')
  await page.respond('鸡蛋用完了吗')
  assert.equal(writes,2)
  assert.ok(!page.pending)
  await page.respond('鸡蛋用完了')
  const stale=click(latest().key)
  local.updateStock([{name:'鸡蛋',note:'12个'}],'upsert')
  page.confirm(stale)
  assert.equal(local.load().pantry[0].note,'12个')
  await page.respond('鸡蛋用完了')
  page.confirm(click(latest().key))
  assert.deepEqual(local.load().pantry,[pantry[1]])
  assert.ok(scrolled>0)
  const total=writes
  page.data.online=true
  ai.chat=async()=>({reply:'鸡蛋用完了，删除西红柿',ids:['shakshuka','invalid-id']})
  await page.respond('今天能做什么？')
  assert.equal(writes,total)
  assert.ok(!page.pending)
  assert.equal(latest().cards.length,1)
  ai.chat=async()=>{throw Error('测试服务离线')}
  await page.respond('今天能做什么？')
  assert.match(latest().text,/本地推荐/)
  assert.ok(latest().cards.length)
  assert.equal(page.data.busy,false)
  page.onUnload()
  console.log('通过，已验证对话增删改、否定和问句、确认和过期保护、匹配推荐、模型只读与失败回退。')
}
pageTest().catch(e=>{console.error(e);process.exitCode=1})
