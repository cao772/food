'use strict'
const assert=require('node:assert/strict')
const {fingerprint,classify,normalizeTitle}=require('../automation/dedupe.js')
const builtins=require('../miniprogram/data/recipes.js')

const original={
  id:'scramble',name:'西红柿炒鸡蛋',country:'中国',
  ingredients:[['鸡蛋',3,'个'],['西红柿',250,'克'],['食盐',2,'克']],
  steps:[['处理','西红柿切块，鸡蛋打散。'],['合炒','先炒鸡蛋，盛出后炒番茄，倒回鸡蛋翻炒均匀。']],
  sourceUrl:'https://kitchen.example/recipes/egg/?id=9&lang=cn&utm_source=feed#steps'
}
const copy={
  id:'copy',name:'🍅【超简单】番茄炒蛋（家常版）',country:'China',
  ingredients:[['盐',2,'g'],['番茄',0.25,'kg'],['土鸡蛋','３','个']],
  steps:[['备料','番茄切块、 鸡蛋打散！'],['第二步','先炒鸡蛋，盛出后炒番茄。倒回鸡蛋翻炒均匀！']],
  sourceUrl:'https://other.example/food/23'
}
const soup={
  id:'soup',name:'番茄鸡蛋汤',country:'中国',ingredients:original.ingredients,
  steps:[['备料','番茄切块，鸡蛋打散。'],['煮汤','番茄加水煮开，慢慢淋入蛋液至凝固。']],
  sourceUrl:'https://kitchen.example/recipes/egg?lang=cn&id=10#steps'
}
const moved='https://KITCHEN.example:443/recipes/egg?spm=tracking&lang=cn&fbclid=321&id=9#photo'
const snapshot=JSON.stringify([original,copy,soup,builtins])
function decide(candidate,status,targetId='scramble',existing=[original]) {
  const result=classify(candidate,existing)
  assert.equal(result.status,status,JSON.stringify(result))
  assert.equal(result.targetId,targetId)
  assert.ok(result.reason.length>0 && result.score>=0 && result.score<=1)
  return result
}

assert.match(fingerprint(original),/^[a-f0-9]{64}$/)
assert.equal(fingerprint(original),fingerprint(copy))
assert.equal(normalizeTitle('【零失败】西红柿炒鸡蛋的做法'),normalizeTitle(copy.name))
assert.notEqual(normalizeTitle('番茄炒鸭蛋'),normalizeTitle('番茄炒蛋'))
assert.equal(normalizeTitle(' ＣＡＦÉ　& TOAST! '),normalizeTitle('Cafe and toast'))
assert.equal(normalizeTitle('Crème-Brûlée Recipe'),normalizeTitle('Creme Brulee'))
assert.equal(normalizeTitle('家常豆腐'), '家常豆腐')
assert.notEqual(normalizeTitle('清蒸鸡腿'), normalizeTitle('红烧鸡腿'))

assert.equal(decide(copy,'duplicate').score,1)
assert.equal(decide({...copy,sourceUrl:moved},'duplicate').score,1)
decide({...copy,ingredients:[...copy.ingredients,['小葱',1,'根']]},'review')
decide({...copy,steps:copy.steps.slice().reverse()},'review')
decide({...copy,ingredients:copy.ingredients.map(([n,v,u])=>[n,Number(v)||4,u])},'review')
decide({...copy,steps:soup.steps},'review')
decide({...copy,steps:[]},'review','')
decide({...copy,steps:[['第 1 步','']]},'review','')
decide({...copy,ingredients:[]},'review','')
decide({...copy,ingredients:[null]},'review','')
decide({...copy,name:''},'review','')
decide({...soup,sourceUrl:moved},'review')
decide({...soup,id:'scramble'},'review')
decide(soup,'unique','')
decide({...soup,sourceUrl:'bad link'},'unique','',[{...original,sourceUrl:'bad link'}])
decide({...soup,sourceUrl:'https://kitchen.example/recipes/egg?id=19&lang=cn'},'unique','')
decide({...soup,ingredients:[['鸡蛋',3,'个'],['葱',1,'根']]},'unique','')
decide({...copy,name:'金黄番茄炒蛋',steps:[copy.steps[0],['合炒','先炒鸡蛋，盛出后炒番茄，倒回鸡蛋快速翻炒均匀。']]},'review')
decide({...copy,name:'另一篇改名转载'},'review')
decide({...copy,name:'盐水煮番茄',steps:[['煮','煮熟。']]},'unique','',[{...original,steps:[['煮','煮熟。']]}])
// 同源旧版本先被扫到也不能遮住已收录的更新版本。
decide({...copy,sourceUrl:moved},'duplicate','scramble',[{...soup,sourceUrl:moved},original])
decide(copy,'duplicate','a',[{...original,id:'z'},{...original,id:'a'}])
decide(copy,'unique','',[])
for(const [x,y] of [['1.5','15'],['1/2','12'],['3-5','35']]){
  const digest=n=>fingerprint({...original,steps:[['计量','加入'+n+'克盐']]})
  assert.notEqual(digest(x),digest(y))
}
assert.equal(new Set(builtins.map(fingerprint)).size,builtins.length)
for(const r of builtins){
  decide(r,'duplicate',r.id,builtins)
  decide(r,'unique','',builtins.filter(b=>b.id!==r.id))
}
assert.equal(JSON.stringify([original,copy,soup,builtins]),snapshot)
console.log('通过，已验证内容指纹、别名与单位、同源更新、相近菜谱复核，以及 '+builtins.length+' 道内置菜的去重边界。')
