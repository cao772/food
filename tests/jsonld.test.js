'use strict'
// 使用自写样例和 Node 的 Response。没有一条测试访问外部网站。
const assert=require('node:assert/strict')
const {parseHtml,collect}=require('../automation/jsonld.js')
const source={url:'https://recipes.example/menu/a',allowedHost:'recipes.example',sourceLabel:'自有试验站',license:'本人原创',country:'中国',region:'亚洲'}
const chinese={
  '@context':'https://schema.org','@type':['Recipe','Thing'],name:'<b>春日</b>清汤 &amp; 青菜',
  recipeIngredient:['水 500 ml','番茄 2 个','半个土豆','盐少许'],
  recipeInstructions:[{'@type':'HowToSection',name:'开火',itemListElement:[
    {'@type':'HowToStep',name:'备料',text:'番茄<b>洗净</b>，土豆切片。'},
    {'@type':'HowToStep',text:'煮熟食材。<br>盛出。'}
  ]}],
  totalTime:'PT35M',recipeYield:'2 人份'
}
const english={'@type':'https://schema.org/Recipe',name:'Test dish',prepTime:'PT20M',cookTime:'PT1H10M',recipeYield:['8 cookies','Serves 4'],
  recipeIngredient:['1½ cups vegetable stock','3 cloves of garlic','2 eggs','1/4 tsp pepper','1 tbsp. olive oil','salt to taste'],
  recipeInstructions:[{'@id':'#mix'}]}
const script=node=>'<script type="application/ld+json">'+JSON.stringify(node)+'</script>'
const html='<html><script>throw Error()</script><script type="application/ld+json">not json</script>'+script({'@graph':[chinese,{name:'说明','@type':'Article'}]})+
  "<script nonce='example' TYPE='application/ld+json; charset=utf-8'>"+JSON.stringify([english,{'@id':'#mix','@type':'HowToStep',text:'Mix &amp; cook.'}])+'</script></html>'
const [a,b]=parseHtml(html,source)
assert.equal(a.name,'春日 清汤 & 青菜')
assert.equal(a.minutes,35)
assert.equal(a.servings,2)
assert.deepEqual(a.ingredients,[['水',500,'毫升'],['番茄',2,'个'],['土豆',0.5,'个'],['盐',0,'适量']])
assert.equal(a.steps.length,3)
assert.equal(a.steps[0][0],'备料')
assert.ok(a.steps.every(([,s])=>!s.includes('<')))
assert.equal(a.sourceUrl,source.url)
assert.equal(a.license,source.license)
assert.equal(a.sourceLabel,source.sourceLabel)
assert.equal(b.minutes,90)
assert.equal(b.servings,4)
assert.deepEqual(b.ingredients,[['vegetable stock',1.5,'杯'],['garlic',3,'瓣'],['eggs',2,'个'],['pepper',0.25,'茶匙'],['olive oil',1,'汤匙'],['salt',0,'适量']])
assert.equal(b.steps[0][1],'Mix & cook.')
const [c]=parseHtml(script({...chinese,name:'Noodles',recipeYield:'4 muffins',totalTime:undefined,recipeInstructions:'Cook the noodles.'}),source)
assert.equal(c.minutes,0)
assert.equal(c.servings,0)
assert.deepEqual(parseHtml(script({'@type':'Recipe',name:'空白'})+'<p>正文</p>',source),[])
assert.throws(()=>parseHtml('A'.repeat(2097153),source),/限制/)

const page=(body,status=200,headers={})=>new Response(body,{status,headers})
async function test() {
  const requestLog=[]
  let robots='User-agent: *\nDisallow: /\nUser-agent: OneBiteWorld\nDisallow: /menu/*\nAllow: /menu/a$'
  const fixture=async(url,opts)=>{
    requestLog.push({url,opts})
    assert.equal(opts.redirect,'manual')
    assert.ok(!opts.headers.Authorization && !opts.headers.Cookie)
    if(url.endsWith('/robots.txt'))return page(robots)
    if(opts.headers['If-None-Match']==='"a"')return page(null,304)
    return page(html,200,{etag:'"a"','last-modified':'Mon, 01 Jan 2024 00:00:00 GMT'})
  }
  const conf={sources:[source],limit:1,fetchImpl:fixture}
  const first=await collect(conf)
  assert.equal(first.warnings.length,0)
  assert.equal(first.recipes.length,1)
  assert.equal(first.recipes[0].name,a.name)
  const next=await collect({...conf,cursor:JSON.parse(JSON.stringify(first.cursor))})
  assert.equal(next.recipes.length,1)
  assert.equal(next.recipes[0].name,b.name)
  const last=await collect({...conf,cursor:next.cursor})
  assert.equal(last.recipes.length,0)
  assert.equal(last.warnings.length,0)
  assert.equal(requestLog.at(-1).opts.headers['If-Modified-Since'],'Mon, 01 Jan 2024 00:00:00 GMT')
  assert.equal(requestLog.at(-1).opts.headers['If-None-Match'],'"a"')
  const blockedUrls=['http://recipes.example/menu','https://user:pass@recipes.example/menu','https://localhost/private',
    'https://test.internal/a','https://127.0.0.1/','https://127.1/a','https://127.0.0.1.nip.local/','https://[::1]/a','https://recipes.example:8443/a']
  const invalid=blockedUrls.map(url=>({...source,url,allowedHost:new URL(url).hostname}))
  invalid.push({...source,license:''},{...source,sourceLabel:''},{...source,allowedHost:'example'})
  requestLog.length=0
  const rejected=await collect({...conf,sources:invalid,limit:invalid.length})
  assert.equal(rejected.warnings.length,invalid.length)
  assert.equal(requestLog.length,0)
  const banned={...source,url:'https://recipes.example/menu/b'}
  const mixed=await collect({...conf,sources:[banned,source],limit:4})
  assert.equal(mixed.warnings.length,1)
  assert.equal(mixed.recipes.length,2)
  assert.deepEqual(requestLog.map(x=>x.url),['https://recipes.example/robots.txt',source.url])
  for(const rule of ['User-agent: *\nDisallow: /menu','User-agent: *\nDisallow: /*/a$','User-agent: *\nDisallow: /menu/%61','<html>Login</html>','invalid robots']){
    requestLog.length=0
    robots=rule
    const deny=await collect(conf)
    assert.equal(deny.warnings.length,1,rule)
    assert.equal(requestLog.length,1)
  }
  for(const status of [301,403,410,429,500]){
    let count=0
    const deny=await collect({...conf,fetchImpl:async()=>{count++;return page('',status)}})
    assert.equal(deny.warnings.length,1)
    assert.equal(count,1)
  }
  const missing=async url=>url.endsWith('/robots.txt')?page('',404):page(script(chinese))
  assert.equal((await collect({...conf,fetchImpl:missing})).recipes.length,1)
  for(const bad of [page('',302), page('',200,{'content-length':'3000000'}), page('X'.repeat(2097153)), page('<p>hello</p>')]){
    const result=await collect({...conf,fetchImpl:async url=>url.endsWith('/robots.txt')?page('',404):bad})
    assert.equal(result.recipes.length,0)
    assert.equal(result.warnings.length,1)
  }
  assert.deepEqual((await collect({sources:[],limit:1,cursor:null})).recipes,[])
  console.log('通过，已验证 JSON-LD 多菜谱与分段、计量与时长、站点规则、授权配置、重定向限制和条件增量读取。')
}
test().catch(err=>{console.error(err);process.exitCode=1})
