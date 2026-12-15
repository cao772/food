'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {stage,draft,finalize}=require('./catalog')
const {evaluate}=require('./evaluate')
const builtin=require('../miniprogram/data/recipes').concat(require('../miniprogram/data/edition'))
const root=path.resolve(__dirname,'..')
const home=path.resolve(process.env.FOOD_HOME || path.join(root,'.food'))
const file=(...parts)=>path.join(home,...parts)
const production=path.join(root,'miniprogram/data/extra.js')
const prefix='module.exports = '
const stringify=value=>JSON.stringify(value,null,2)+'\n'
const load=(p,fallback)=>fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):fallback
const idsOf=lib=>new Set(lib.map(r=>r.id))
function atomic(target,data){
  const tmp=target+'.'+process.pid+'.tmp'
  try{
    fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600})
    fs.renameSync(tmp,target)
  }finally{fs.rmSync(tmp,{force:true})}
}
function readExtra(){
  const src=fs.readFileSync(production,'utf8')
  if(!src.startsWith(prefix))throw Error('增量数据文件格式已变更，停止写入')
  const list=JSON.parse(src.slice(prefix.length))
  if(!Array.isArray(list))throw Error('增量菜谱格式错误')
  return list
}
function files(dir){
  if(!fs.existsSync(dir))return []
  return fs.readdirSync(dir,{withFileTypes:true}).filter(d=>d.isFile() && d.name.endsWith('.json'))
    .map(d=>path.join(dir,d.name)).sort()
}
function parse(argv){
  const action=argv[0], args=argv.slice(1)
  if(!['demo','collect','sample','publish'].includes(action))throw Error('命令为 demo、collect、sample 或 publish')
  const options={action,limit:8,source:'all',offline:false}
  while(args.length){
    const opt=args.shift()
    if(action==='sample' && opt==='--offline'){options.offline=true;continue}
    if(action!=='collect')throw Error('此命令无附加参数')
    if(opt==='--limit')options.limit=Number(args.shift())
    else if(opt==='--offline')options.offline=true
    else if(opt==='--source')options.source=args.shift()
    else throw Error('未知参数')
  }
  if(!Number.isSafeInteger(options.limit) || options.limit<1 || options.limit>50)throw Error('每个线上来源支持 1 到 50 条')
  if(!['all','howtocook','web'].includes(options.source))throw Error('来源为 all、howtocook 或 web')
  return options
}
function demo(){
  const a={name:'番茄黄瓜小沙拉',servings:2,minutes:8,sourceLabel:'测试厨房',license:'自写示例',
    sourceUrl:'https://example.org/food/1',ingredients:[['番茄',2,'个'],['黄瓜',1,'根']],
    steps:[['拌匀','洗净后切成小块，拌匀装盘。']]}
  const b={...a,name:'西红柿黄瓜小沙拉',ingredients:[['黄瓜',1,'根'],['西红柿',2,'个']],sourceUrl:'https://example.org/food/2'}
  const c={...a,steps:[['切片','把洗净的黄瓜和番茄切成薄片，交替摆放。']]}
  const queue={}
  const first=stage([a,b,c],[],queue)
  const replay=stage([a,b,c],[],queue)
  if(first.added!==1 || first.duplicate!==1 || first.review!==1 || replay.duplicate!==3)throw Error('去重自检失败')
  return {first,replay}
}

async function collect(state,library,options){
  const batches=[]
  for(const source of ['howtocook','web']){
    if(options.offline || !['all',source].includes(options.source))continue
    const result={source,warnings:[],errors:[]}
    batches.push(result)
    try{
      const web=source==='web'
      const sources=web?load(path.join(__dirname,'sources.json'),[]):[]
      if(web && Array.isArray(sources) && !sources.length){
        result.skipped='没有登记网页来源'
        if(options.source==='web')result.errors.push(result.skipped)
        continue
      }
      const adapter=web?require('./jsonld'):require('./howtocook')
      const batch=await adapter.collect({sources,limit:options.limit,cursor:state.cursors[source]})
      Object.assign(result,stage(batch.recipes,library,state.queue),{warnings:batch.warnings})
      if(!result.errors.length)state.cursors[source]=batch.cursor
    }catch(e){result.errors.push(e instanceof SyntaxError?'来源数据不符合 JSON 格式':e.message)}
  }
  if(options.offline || options.source==='all'){
    const inbox=files(path.join(__dirname,'inbox'))
    if(options.offline && !inbox.length)throw Error('请先将获准来源的 JSON 数组放入 automation/inbox/')
    inbox.forEach((p,i)=>{
      const result={source:'inbox-'+(i+1),warnings:[],errors:[]}
      batches.push(result)
      try{
        if(fs.statSync(p).size>5*1024*1024)throw Error('单个文件限 5 MiB')
        const rows=load(p)
        if(!Array.isArray(rows) || rows.length>500)throw Error('每份 JSON 须为最多 500 项的数组')
        Object.assign(result,stage(rows,library,state.queue))
      }catch(e){result.errors.push(e instanceof SyntaxError?'请检查 JSON 格式':e.message)}
    })
  }
  return batches
}
function directorySize(dir){
  return fs.readdirSync(dir,{withFileTypes:true}).reduce((total,entry)=>{
    const p=path.join(dir,entry.name)
    return total+(entry.isDirectory()?directorySize(p):fs.statSync(p).size)
  },0)
}
function isSkipped(id){
  const edit=load(file('drafts',id+'.json'))
  return edit?.id===id && edit.decision==='skip' && edit.reviewed===false &&
    typeof edit.reason==='string' && edit.reason.trim().length>0
}
function publish(state,extra){
  const library=builtin.concat(extra)
  const existing=idsOf(library)
  const additions=[]
  for(const [id,ticket] of Object.entries(state.queue)){
    if(existing.has(id))continue
    const edit=load(file('drafts',id+'.json'))
    if(edit?.reviewed!==true)continue
    try{
      if(additions.length>=3)throw Error('单轮最多发布 3 道，请保留其余草稿待下轮复核')
      const r=finalize(ticket,edit,library)
      library.push(r)
      additions.push(r)
    }catch(e){throw Error(id+' · '+e.message)}
  }
  const report=evaluate(library)
  if(!report.passed)throw Error('推荐检查失败，已取消写入')
  if(additions.length){
    const content=prefix+stringify(extra.concat(additions))
    const bytes=Buffer.byteLength(content)
    if(bytes>240*1024 || directorySize(path.join(root,'miniprogram'))-fs.statSync(production).size+bytes>1950*1024)
      throw Error('超出本项目本地菜谱体积预算，请规划分包或远程目录。旧菜谱未修改。')
    atomic(production,content)
  }
  return {library,report,published:additions.map(r=>({id:r.id,name:r.name}))}
}

async function run(options){
  if(options.action==='demo')return demo()
  fs.mkdirSync(file('drafts'),{recursive:true,mode:0o700})
  const lock=file('running.lock')
  try{fs.writeFileSync(lock,String(process.pid),{flag:'wx'})}
  catch(e){if(e.code==='EEXIST')throw Error('任务锁已存在，请核对是否有另一个任务在运行');throw e}
  try{
    const extra=readExtra()
    const state=load(file('state.json'),{version:1,cursors:{},queue:{}})
    if(state.version!==1 || !state.cursors || !state.queue || Object.keys(state.queue).some(id=>!/^dish[a-f0-9]{16}$/.test(id)))
      throw Error('状态格式无法识别，保留原文件')
    let library=builtin.concat(extra),report=evaluate(library),published=[],batches=[]
    if(options.action==='collect' || options.action==='sample'){
      if(options.action==='sample'){
        const records=options.offline?load(file('snapshot.json'),null):undefined
        if(records===null)throw Error('请提供本地 snapshot.json')
        const {recipes,warnings}=await require('./howtocook').sample({records})
        batches=[{source:'sample',warnings,...stage(recipes,library,state.queue)}]
      }else batches=await collect(state,library,options)
      // 游标和对应的原始候选一起落盘。草稿丢失可重建，保留已有的编辑。
      atomic(file('state.json'),stringify(state))
      const live=idsOf(library)
      for(const [id,t] of Object.entries(state.queue)){
        const p=file('drafts',id+'.json')
        if(!live.has(id) && !fs.existsSync(p))atomic(p,stringify(draft(t)))
      }
    }else{
      const out=publish(state,extra)
      library=out.library
      published=out.published
      report=out.report
    }
    const live=idsOf(library)
    const waiting=Object.entries(state.queue).filter(([id])=>!live.has(id))
    const skipped=waiting.filter(([id])=>isSkipped(id)).map(([id])=>id)
    const hidden=new Set(skipped)
    const pending=waiting.filter(([id])=>!hidden.has(id)).map(([id,t])=>
      ({id,name:t.raw.name,status:t.match.status,target:t.match.targetId,issues:t.issues}))
    const ok=report.passed && batches.every(r=>!r.errors.length && !r.warnings.length)
    const summary={at:new Date().toISOString(),action:options.action,ok,batches,published,pending,skipped,report}
    atomic(file(options.action+'.json'),stringify(summary))
    return {ok,batches,published,skipped:skipped.length,pending:pending.length,catalog:library.length,
      checks:report.passedCount,failures:report.failedCount,report:file(options.action+'.json')}
  }finally{fs.unlinkSync(lock)}
}
module.exports={parse,run,demo}
if(require.main===module){
  Promise.resolve().then(()=>run(parse(process.argv.slice(2)))).then(result=>{
    console.log(JSON.stringify(result,null,2))
    if(result.ok===false)process.exitCode=1
  }).catch(e=>{console.error(e instanceof SyntaxError?'JSON 读取失败，请检查本地文件':e.message);process.exitCode=1})
}
