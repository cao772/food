'use strict'
// 全部输入和网络响应在内存中构造，不下载或保存上游菜谱。
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {collect,parseMarkdown}=require('../automation/howtocook')
const a='dishes/test/a/番茄 #1.md', b='dishes/test/b.md', c='dishes/test/c.md'
const fixture=[
  '# 番茄紫苏碗的做法',
  '![照片](./test.jpg)',
  '从清洗到拌匀，预计制作时长约 12 分钟。',
  '## 必备原料和工具',
  '- 番茄','- 紫苏','- **盐** 少许','- 菜板（工具）','- 砧板','- 平底锅',
  '## 计算',
  '以下为 2 人份',
  '* 番茄 = 150g','* 紫苏 3-5 片','* 半个洋葱','* 油 1/2 汤匙',
  '## 操作','1. 将[番茄](https://example.org)切块。','2. 混合其他材料。','![步骤图](./b.png)',
  '## 附加内容','- 这里不参与计算'
].join('\n')
const dish=parseMarkdown(fixture,a)
assert.equal(dish.name,'番茄紫苏碗')
assert.equal(dish.minutes,12)
assert.equal(dish.servings,2)
const approx=parseMarkdown(fixture.replace('以下为 2 人份','每份：').replace('番茄 = 150g','番茄 约 150 g'),a)
assert.equal(approx.servings,0)
assert.deepEqual(approx.ingredients[0],['番茄',150,'克'])
assert.equal(approx.ingredients.length,5)
assert.deepEqual(dish.ingredients,[['番茄',150,'克'],['紫苏',0,'适量'],['盐',0,'适量'],['洋葱',0.5,'个'],['油',0.5,'汤匙']])
assert.deepEqual(dish.steps,[['第 1 步','将番茄切块。'],['第 2 步','混合其他材料。']])
assert.ok(dish.sourceUrl.endsWith('/blob/master/dishes/test/a/'+encodeURIComponent('番茄 #1.md')))
assert.equal(dish.license,'Unlicense')
const variant=[
  '# 凉拌豆苗','## 食材','- 豆苗','### 可选原料','- 葱花','## 计算',
  '- 豆苗 150 g','- 豆苗 300 g','- 葱花 2g * 豆苗重量',
  '## 做法','### A 版本','- 拌匀后静置 3 分钟。','### B 版本','- 换一种做法。'
].join('\r\n')
const basic=parseMarkdown(variant,b)
assert.deepEqual(basic.ingredients,[['豆苗',0,'适量'],['葱花',0,'适量']])
assert.equal(basic.minutes,0)
assert.equal(basic.servings,0)
assert.equal(basic.steps.length,1)
assert.ok(basic.reviewNotes.some(s=>s.includes('多版')))
assert.equal(parseMarkdown(variant.replace('## 食材','总耗时 1 小时 10 分钟\n## 食材'),b).minutes,70)
assert.throws(()=>parseMarkdown('## 食材\n- 水',a),/缺少/)
assert.throws(()=>parseMarkdown(fixture,'dishes/a/../b.md'),/路径/)
assert.throws(()=>parseMarkdown(fixture,'dishes/test/README.md'),/路径/)

const hash=raw=>createHash('sha1').update('blob '+Buffer.byteLength(raw)+'\0').update(raw).digest('hex')
function network(files,options={}){
  const calls=[],sha=options.sha||'1'.repeat(40),treeSha='2'.repeat(40)
  const tree=[{type:'blob',path:'LICENSE',sha:options.license||'fdddb29aa445bf3d6a5d843d6dd77e10a9f99657'}]
  for(const [path,raw] of Object.entries(files)){
    tree.push({type:'blob',mode:'100644',path,sha:hash(raw),size:Buffer.byteLength(raw)})
  }
  const fetchImpl=async(url,init)=>{
    const path=decodeURIComponent(url)
    calls.push(path)
    assert.equal(init.redirect,'error')
    assert.ok(init.signal)
    assert.equal(init.headers.Authorization,undefined)
    const base='https://api.github.com/repos/Anduin2017/HowToCook'
    if(path===base+'/commits/master?per_page=1'){
      return new Response(JSON.stringify({sha,commit:{tree:{sha:treeSha}}}),{status:options.headStatus||200})
    }
    if(path===base+'/git/trees/'+treeSha+'?recursive=1'){
      return new Response(JSON.stringify({sha:treeSha,truncated:!!options.truncated,tree}))
    }
    const prefix='https://raw.githubusercontent.com/Anduin2017/HowToCook/'+sha+'/'
    assert.ok(path.startsWith(prefix))
    const file=path.slice(prefix.length)
    assert.ok(Object.hasOwn(files,file))
    return new Response(options.modified||files[file],{status:options.status||200})
  }
  return {calls,fetchImpl}
}
async function main(){
  const files={[b]:variant,[a]:fixture,'dishes/README.md':'','dishes/test/non-food.jpg':''}
  const http=network(files)
  const first=await collect({fetchImpl:http.fetchImpl,limit:1})
  assert.equal(first.recipes.length,1)
  assert.deepEqual(first.warnings,[])
  assert.equal(first.cursor.complete,false)
  assert.equal(first.recipes[0].sourceBlob,hash(fixture))
  assert.ok(first.recipes[0].sourceSnapshot.includes(first.cursor.commit))
  const second=await collect({fetchImpl:http.fetchImpl,cursor:JSON.parse(JSON.stringify(first.cursor))})
  assert.equal(second.recipes[0].name,'凉拌豆苗')
  assert.equal(second.cursor.complete,true)
  assert.equal(http.calls.length,6)
  const third=await collect({fetchImpl:http.fetchImpl,cursor:second.cursor})
  assert.equal(third.recipes.length,0)
  assert.equal(http.calls.length,7)
  const edited=network({...files,[a]:fixture.replace('150g','160g')},{sha:'3'.repeat(40)})
  const next=await collect({fetchImpl:edited.fetchImpl,cursor:third.cursor})
  assert.equal(edited.calls.length,3)
  assert.equal(next.recipes.length,1)
  assert.equal(next.recipes[0].sourceUrl,first.recipes[0].sourceUrl)
  assert.notEqual(next.recipes[0].sourceBlob,first.recipes[0].sourceBlob)
  assert.equal(next.recipes[0].ingredients[0][1],160)
  const broken=network({[a]:'invalid',[c]:fixture})
  const skipped=await collect({fetchImpl:broken.fetchImpl,limit:1})
  assert.match(skipped.warnings[0],/缺少/)
  assert.equal(skipped.cursor.complete,false)
  const resumed=await collect({fetchImpl:broken.fetchImpl,limit:1,cursor:skipped.cursor})
  assert.equal(resumed.recipes.length,1)
  const retry=await collect({fetchImpl:broken.fetchImpl,limit:1,cursor:resumed.cursor})
  assert.match(retry.warnings[0],/缺少/)
  for(const [options,message] of [[{truncated:true},/索引/],[{license:'0'.repeat(40)},/许可/],[{headStatus:403},/403/]]){
    const fake=network(files,options)
    await assert.rejects(collect({fetchImpl:fake.fetchImpl}),message)
    assert.ok(fake.calls.length<=2)
  }
  for(const [options,message] of [[{modified:'tampered'},/摘要/],[{status:429},/429/]]){
    const fake=network(files,options)
    const bad=await collect({fetchImpl:fake.fetchImpl})
    assert.equal(bad.recipes.length,0)
    assert.match(bad.warnings[0],message)
    assert.equal(bad.cursor.complete,false)
    if(options.status===429)assert.equal(fake.calls.length,3)
  }
  for(const limit of [0,-1,1.5,51])await assert.rejects(collect({fetchImpl:http.fetchImpl,limit}),/数量/)
  const sample=require('../automation/howtocook').sample
  const manifest={commit:'1'.repeat(40),licenseBlob:'fdddb29aa445bf3d6a5d843d6dd77e10a9f99657',files:[{path:a,sha:hash(fixture)}]}
  const read=await sample({manifest,records:[{path:a,content:fixture}]})
  assert.equal(read.recipes[0].sourceBlob,hash(fixture))
  assert.equal(read.recipes[0].sourceCommit,manifest.commit)
  const wrong=await sample({manifest,records:[{path:a,content:fixture+'?'}]})
  assert.equal(wrong.recipes.length,0)
  assert.match(wrong.warnings[0],/摘要/)
  console.log('HowToCook 公开源解析、增量采集与异常处理通过')
}
main().catch(error=>{console.error(error);process.exitCode=1})
