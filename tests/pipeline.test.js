'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const {parse,demo}=require('../automation/run')
assert.throws(()=>parse(['collect','--limit','0']))
assert.throws(()=>parse(['collect','--limit','51']))
assert.throws(()=>parse(['collect','--source','unknown']))
assert.equal(demo().replay.duplicate,3)

// 在单独的临时工程中运行实际命令。测试不接触原目录的状态、来源清单和新增菜谱。
const root=fs.mkdtempSync(path.join(os.tmpdir(),'onebite-'))
const p=(...parts)=>path.join(root,...parts)
const write=(file,data)=>fs.writeFileSync(file,JSON.stringify(data))
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const env={FOOD_HOME:p('work'),PATH:process.env.PATH}
if(process.env.SystemRoot)env.SystemRoot=process.env.SystemRoot
function cli(args,error){
  const r=spawnSync(process.execPath,['automation/run.js',...args.split(' ')],{cwd:root,encoding:'utf8',env})
  if(error){assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,error);return}
  assert.equal(r.status,0,r.stderr+r.stdout)
  return JSON.parse(r.stdout)
}
try{
  for(const f of ['automation/run.js','automation/howtocook.js','automation/jsonld.js','automation/dedupe.js',
    'automation/catalog.js','automation/evaluate.js','miniprogram/data/recipes.js','miniprogram/utils/kitchen.js']){
    fs.mkdirSync(path.dirname(p(f)),{recursive:true})
    fs.copyFileSync(path.resolve(__dirname,'..',f),p(f))
  }
  fs.writeFileSync(p('miniprogram/data/edition.js'),'module.exports = []')
  fs.mkdirSync(p('automation/inbox'))
  const target=p('miniprogram/data/extra.js')
  const initial='module.exports = []\n'
  fs.writeFileSync(target,initial)
  const dish={name:'薄荷黄瓜盅',country:'中国',region:'亚洲',minutes:10,servings:2,
    sourceUrl:'https://example.org/recipe/1',license:'自写示例',sourceLabel:'示例厨房',
    ingredients:[['黄瓜',1,'根'],['薄荷',4,'片']],steps:[['切段','洗净后分段切开，摆上薄荷。']]}
  const input=p('automation/inbox/sample.json')
  write(input,[dish,dish,{...dish,ingredients:[['黄瓜',2,'根'],['薄荷',4,'片']]}])
  const {stage,draft}=require('../automation/catalog')
  const queue={}
  const batch=stage([{...dish,servings:4},{...dish,servings:2},{...dish,minutes:12}],[],queue)
  assert.deepEqual([batch.added,batch.review,batch.duplicate],[1,2,0])
  assert.equal(draft(queue[batch.tickets[0]]).servings,4)
  const page=stage([{...dish,sourcePart:'a'.repeat(64)},{...dish,name:'土豆焖饭',sourcePart:'b'.repeat(64),
    ingredients:[['大米',200,'克'],['土豆',1,'个']],steps:[['焖饭','切块后与米一起煮熟。']]}],[],{})
  assert.equal(page.added,2)
  const first=cli('collect --offline').batches[0]
  assert.deepEqual([first.added,first.review,first.duplicate],[1,1,1])
  assert.equal(cli('collect --offline').batches[0].duplicate,3)
  const [id,conflict]=first.tickets
  const file=p('work/drafts/'+id+'.json'),other=p('work/drafts/'+conflict+'.json')
  const edit=read(file), second=read(other)
  assert.equal(cli('publish').published.length,0)
  edit.reviewed=true
  edit.decision='accept'
  edit.reason='自写样例已核对人数和配方。'
  Object.assign(edit.recipe,{local:'Mint cucumber',code:'CN',level:'入门',flavor:'清新',tags:['凉菜'],intro:'薄荷黄瓜。',
    tip:'现切现吃。',mains:['黄瓜','薄荷'],occasion:'午餐',benefit:'无需开火',pair:'搭米饭。',privateNote:'never-public'})
  write(file,edit)
  write(other,{...second,reason:edit.reason,decision:'accept',reviewed:true})
  cli('publish',/同名/)
  assert.equal(fs.readFileSync(target,'utf8'),initial)
  write(other,{...second,decision:'skip',reason:'同名版本暂时保留原菜。'})
  assert.equal(cli('collect --offline').skipped,1)
  write(file,{...edit,servings:3})
  cli('publish',/两人份/)
  write(file,{...edit,recipe:{...edit.recipe,mains:['无此原料']}})
  cli('publish',/主料/)
  write(file,edit)
  cli('collect --offline')
  assert.deepEqual(read(file),edit)
  assert.equal(cli('publish').published[0].id,id)
  const actual=fs.readFileSync(target,'utf8')
  assert.ok(!actual.includes('never-public'))
  assert.equal(cli('publish').published.length,0)
  assert.equal(fs.readFileSync(target,'utf8'),actual)
  // Four well-formed approvals in one round must roll back as a batch.
  const four=['山药','莲藕','冬瓜','青笋'].map((name,i)=>({...dish,name:name+'片',
    sourceUrl:'https://example.org/vegetables/'+i,ingredients:[[name,200,'克']],
    steps:[['蒸熟',name+'切片后蒸熟。']]}))
  write(input,four)
  const ids=cli('collect --offline').batches[0].tickets
  assert.equal(ids.length,4)
  ids.forEach((ticket,i)=>{
    const draftPath=p('work/drafts/'+ticket+'.json')
    const next=read(draftPath)
    write(draftPath,{...next,reviewed:true,decision:'accept',reason:edit.reason,
      recipe:{...edit.recipe,...four[i],mains:[four[i].ingredients[0][0]]}})
  })
  cli('publish',/最多发布 3 道/)
  assert.equal(fs.readFileSync(target,'utf8'),actual)
  const lastDraft=p('work/drafts/'+ids[3]+'.json')
  write(lastDraft,{...read(lastDraft),reviewed:false,decision:'pending'})
  assert.equal(cli('publish').published.length,3)
  assert.equal(cli('publish').published.length,0)
  fs.writeFileSync(p('work/running.lock'),'test')
  cli('collect --offline',/任务锁/)
  assert.equal(fs.readFileSync(p('work/running.lock'),'utf8'),'test')
  fs.unlinkSync(p('work/running.lock'))
  env.FOOD_HOME=p('fresh')
  write(input,[dish])
  assert.equal(cli('collect --offline').pending,0)
  write(input,[{...dish,license:''}])
  cli('collect --offline',/许可/)
  fs.writeFileSync(p('fresh/state.json'),'{')
  cli('collect --offline',/JSON/)
  assert.equal(fs.readFileSync(p('fresh/state.json'),'utf8'),'{')
  console.log('通过，已验证真实命令的候选去重、并发锁、草稿保护、整批回滚、重复发布与换工作区重跑。')
}finally{fs.rmSync(root,{recursive:true,force:true})}
