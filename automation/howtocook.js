// 只读取固定公开源的文本。所有返回值均为候选草稿；由上层决定如何审核、去重和发布。
'use strict'
const {createHash}=require('node:crypto')
const repo='Anduin2017/HowToCook'
const api='https://api.github.com/repos/'+repo
const ref='master'
const verifiedLicense='fdddb29aa445bf3d6a5d843d6dd77e10a9f99657'
const sha=/^[0-9a-f]{40}$/
const maxRecipeBytes=128*1024
const encode=path=>path.split('/').map(encodeURIComponent).join('/')
const link=(rev,path)=>'https://github.com/'+repo+'/blob/'+rev+'/'+encode(path)

function isDish(path) {
  return typeof path==='string' && path.length<=512 &&
    /^dishes\/[^/]+\/.+\.md$/i.test(path) && !/[\x00-\x1f\x7f\\]/.test(path) &&
    !path.split('/').some(part=>!part || part.startsWith('.') || /^(template|templates|README\.md|index\.md)$/i.test(part))
}
function plain(s) {
  return s.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
    .replace(/<[^>]*>/g,'').replace(/https?:\/\/\S+/gi,'')
    .replace(/\*\*|__|~~|`/g,'').replace(/\s+/g,' ').trim()
}
function splitSections(markdown) {
  const out={intro:[],food:[],calc:[],method:[]}
  let section='intro',name='',code=false,versions=0,optional=false
  // 限制逐行 Markdown 匹配的工作量，超长行留待人工检查。
  if(markdown.split('\n').some(line=>line.length>4096))throw Error('菜谱单行过长')
  for(const raw of markdown.replace(/<!--[\s\S]*?-->/g,'').replace(/^\uFEFF/,'').split(/\r?\n/)) {
    const line=raw.trim()
    if(/^(?:```|~~~)/.test(line)){code=!code;continue}
    if(!line || code)continue
    if(/^#\s/.test(line) && !name) {
      name=plain(line.slice(1)).replace(/的做法[。！!]?$/,'').trim()
      continue
    }
    if(/^##\s/.test(line)){
      const label=plain(line.slice(2)).replace(/\s+/g,'')
      if(/原料|食材|材料|配料|用料/.test(label))section='food'
      else if(/计算|用量|配比/.test(label))section='calc'
      else if(/操作|步骤|做法|制作方法|烹饪流程/.test(label))section='method'
      else section=''
      continue
    }
    if(section==='method' && /^###\s.*版本/.test(line))versions++
    if(section==='food' && /^###\s.*可选/.test(line))optional=true
    if(!section || (section==='method' && versions>1) || /^#|^\s*\|/.test(line))continue
    const item=/^([-+*]|\d+[.、)])\s*/.exec(line)
    if(!item && section!=='method' && section!=='intro' && section!=='calc')continue
    const content=plain(item?line.slice(item[0].length):line)
    if(content)out[section].push({item:!!item,content})
  }
  return {...out,name,versions,optional}
}

const simple={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10,半:0.5}
const number='(?:\\d+(?:\\.\\d+)?(?:/\\d+)?|[一二两三四五六七八九十半])'
const units='(?:千克|公斤|毫升|公升|大勺|小勺|汤匙|茶匙|kg|ml|g|l|克|斤|两|升|片|颗|个|枚|块|瓣|粒|根|棵|碗|杯|勺|只|条|支|头|朵|袋|包|盒|段|把|张|撮|滴|罐|瓶|串|匙)'
const amountRE=new RegExp('^(.+?)(?:\\s*[=：:×*]?\\s*(?:大约|约)?\\s*)('+number+')\\s*('+units+')(.*)$','i')
const leadingRE=new RegExp('^('+number+')\\s*('+units+')\\s*([^\\d]+)$','i')
const servingsRE=new RegExp('(?:一份(?:正好)?(?:够|可供|供)?|默认|按|以下(?:为|是)|以|适合|可供|供|^|[，。：:])\\s*('+number+')\\s*(?:个人|人份|人食用|人量|人版本|人食)','m')
const unitAliases={kg:'千克',g:'克',l:'升',ml:'毫升',公升:'升',公斤:'千克'}
const tools=/刀具|厨具|剪刀|锅(?:具|铲)?$|砧板|案板|菜板|^盘子?$|^碗$|筷子|烤箱|料理机|漏勺|滤网|打蛋器|蒸笼|计时器|保鲜膜|烘焙纸|厨房纸|容器|量杯|压蒜器|搅拌机|微波炉|工具|(?:原料|配料|材料|食材|调味料)[：:]?$/
function quantity(text){
  if(simple[text])return simple[text]
  const [a,b=1]=text.split('/').map(Number)
  return a/b
}
function food(line) {
  const s=line.normalize('NFKC').replace(/\([^()]*\)/g,'').replace(/[。；，,;]+$/,'').trim()
  if(!s || s.length>200 || tools.test(s))return null
  const normal=s.match(amountRE),lead=s.match(leadingRE)
  let name=s,amount=0,unit='适量'
  if(normal || lead) {
    const [,left,right,next,tail='']=normal||lead
    name=normal?left:next
    const n=quantity(normal?right:left)
    const short=(normal?next:right).toLowerCase()
    if(n>0 && n<=100000 && /^\s*(?:[xX*×]\s*(?:份数|人数|人份|份量))?\s*$/.test(tail)){
      amount=Math.round(n*1000)/1000
      unit=unitAliases[short]||short
    }
  }
  name=name.replace(/[\s=:×*]+$/,'').replace(/(?:约|大约)?\s*\d+(?:\.\d+)?\s*[-~至—–]\s*$/,'')
    .replace(/(?:少许|适量|适当|若干|少量|可选)$/,'').replace(/[\s:=*]+$/,'').trim()
  if(!name || name.length>28 || /[=|:<>+*×，,。/\d]/.test(name) || tools.test(name))return null
  if(/(?:\d\s*[-~至—–]\s*\d|向上取整|四舍五入)/.test(s))amount=0
  return [name,amount,amount?unit:'适量']
}
function estimate(intro){
  const value=intro.match(/(?:总?(?:耗时|时长|用时)|(?:预计|预估|制作|烹饪)(?:制作|烹饪)?(?:时间|时长|用时|耗时)?|从.{1,30}到.{1,12}?|只需|需要|约)\s*(?:为|是|:|：)?\s*(?:大约|约|只需|需要|耗时|用时){0,2}\s*(?:(\d+(?:\.\d+)?|半)\s*个?小时(?:\s*(\d+)\s*分钟)?|(\d+)\s*分钟)/)
  if(!value)return 0
  const n=Math.round(quantity(value[1]||'0')*60+Number(value[2]||value[3]||0))
  return n>0 && n<=1440?n:0
}

function parseMarkdown(markdown,path) {
  if(typeof markdown!=='string' || Buffer.byteLength(markdown)>maxRecipeBytes)throw Error('菜谱文本过长或格式错误')
  if(!isDish(path))throw Error('非菜谱路径')
  const {name,food:basic,calc,method,intro,versions,optional}=splitSections(markdown)
  const hints=intro.concat(calc).map(r=>r.content).join('\n')
  const servings=hints.match(servingsRE)
  const minutes=estimate(intro.map(r=>r.content).join('\n'))
  const quantities=new Map(), seen=new Set(), unclear=new Set()
  for(const [rows,computed] of [[basic,false],[calc,true]]){
    for(const row of rows){
      if(!row.item)continue
      const a=food(row.content)
      if(!a || (computed && !a[1] && !/\d|适量|少许|若干/.test(row.content)))continue
      const key=a[0].replace(/^(?:活虾|鲜虾)$/,'虾')
      const old=quantities.get(key)
      if(computed && seen.has(key) && old && old[1] && a[1] && (old[1]!==a[1] || old[2]!==a[2]))unclear.add(key)
      if(computed)seen.add(key)
      if(!old || a[1])quantities.set(key,[old?old[0]:a[0],a[1],a[2]])
    }
  }
  for(const k of unclear)quantities.set(k,[quantities.get(k)[0],0,'适量'])
  const ingredients=Array.from(quantities.values())
  const steps=method.map(s=>s.content).filter(s=>s.length>1 && !/提出 Issue|Pull request/i.test(s))
    .map((s,i)=>['第 '+(i+1)+' 步',s])
  if(!name || name.length>48 || !ingredients.length || !steps.length)throw Error('缺少有效标题、食材或做法')
  if(ingredients.length>80 || steps.length>80 || steps.some(s=>s[1].length>1500))throw Error('内容超出候选格式限制')
  const count=servings?quantity(servings[1]):0
  const reviewNotes=['国别为来源默认值，发布前核对菜系、份量和步骤']
  if(versions>1)reviewNotes.push('原文提供多版做法，只取第一版步骤，复核配料是否对应')
  if(optional)reviewNotes.push('原料包含可选项，复核必需食材')
  if(!count || !minutes)reviewNotes.push('缺少明确的份数或总用时')
  if(ingredients.some(a=>!a[1]))reviewNotes.push('部分用量不明、为区间或计算式，须查阅原文')
  return {
    name,country:'中国',region:'亚洲',minutes,ingredients,steps,
    servings:Number.isInteger(count)&&count>0&&count<=100?count:0,
    sourceUrl:link(ref,path),license:'Unlicense',sourceLabel:repo,reviewNotes
  }
}

async function read(url,maxBytes,fetchImpl,deadline) {
  const ms=Math.min(15000,deadline-Date.now())
  if(ms<1)throw Error('本批达到时间上限，请下次续采')
  const res=await fetchImpl(url,{
    headers:{'User-Agent':'onebite-world-recipe-import',Accept:url.startsWith(api)?'application/vnd.github+json':'text/plain'},
    redirect:'error',signal:AbortSignal.timeout(ms)
  })
  if(!res.ok){
    if(res.body && res.body.cancel)await res.body.cancel()
    throw Error('HTTP '+res.status+([403,429].includes(res.status)?'，请稍后重试':''))
  }
  const chunks=[]
  let n=0
  for await(const b of res.body){
    n+=b.byteLength
    if(n>maxBytes)throw Error('上游响应过长')
    chunks.push(b)
  }
  return Buffer.concat(chunks)
}
async function collect({limit=8,cursor=null,fetchImpl=globalThis.fetch}={}) {
  if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('HowToCook 每批数量须为 1 至 50')
  const deadline=Date.now()+90000
  const getJson=async suffix=>JSON.parse((await read(api+suffix,8*1024*1024,fetchImpl,deadline)).toString('utf8'))
  const head=await getJson('/commits/master?per_page=1')
  const commit=head.sha,treeSha=head.commit?.tree?.sha
  if(!sha.test(commit)||!sha.test(treeSha))throw Error('HowToCook 返回的版本不完整')
  const prev=cursor?.version===1?cursor:{}
  if(prev.commit===commit && prev.complete)return {recipes:[],cursor:prev,warnings:[]}
  const tree=await getJson('/git/trees/'+treeSha+'?recursive=1')
  if(tree.sha!==treeSha || tree.truncated!==false || !Array.isArray(tree.tree))throw Error('HowToCook 文件索引不完整，保留旧游标')
  if(!tree.tree.some(v=>v.path==='LICENSE' && v.type==='blob' && v.sha===verifiedLicense))throw Error('HowToCook 许可文件已变更或缺失，请先核实使用条件')
  const entries=tree.tree.filter(v=>v.type==='blob' && ['100644','100755'].includes(v.mode) && sha.test(v.sha) && isDish(v.path))
    .sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
  if(!entries.length)throw Error('HowToCook 未找到菜谱，请检查上游结构')
  const seen=Object.create(null),pending=[],warnings=[],recipes=[]
  for(const item of entries) {
    if(prev.seen?.[item.path]===item.sha)seen[item.path]=item.sha
    else pending.push(item)
  }
  const index=pending.findIndex(r=>r.path>(prev.after||''))
  const queue=index<1?pending:pending.slice(index).concat(pending.slice(0,index))
  let after=prev.after||''
  for(const {path,sha:hash,size} of queue.slice(0,limit)){
    if(Date.now()>=deadline){warnings.push('本批达到时间上限，请下次续采');break}
    after=path
    let bytes
    try{
      if(size>maxRecipeBytes)throw Error('文件过长，请人工处理')
      bytes=await read('https://raw.githubusercontent.com/'+repo+'/'+commit+'/'+encode(path),maxRecipeBytes,fetchImpl,deadline)
      recipes.push(verifiedDish(bytes,commit,path,hash))
      seen[path]=hash
    }catch(error){
      warnings.push(path+' · '+error.message)
      if(!bytes && !/HTTP 404|文件过长/.test(error.message))break
    }
  }
  const complete=Object.keys(seen).length===entries.length
  return {recipes,cursor:{version:1,commit,seen,after:complete?'':after,complete},warnings}
}
function verifiedDish(bytes,commit,path,hash){
  const actual=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
  if(hash!==actual)throw Error('文件摘要不一致')
  const draft=parseMarkdown(new TextDecoder('utf-8',{fatal:true}).decode(bytes),path)
  return {...draft,sourceCommit:commit,sourceBlob:hash,sourceSnapshot:link(commit,path)}
}

// 固定的 15 道菜可在不同电脑复查。连接器导出的原文只在本地处理。
async function sample({records,fetchImpl=globalThis.fetch,manifest=require('./sample.json')}={}){
  const {commit,licenseBlob,files}=manifest
  if(!sha.test(commit) || licenseBlob!==verifiedLicense || !Array.isArray(files) || files.length>50 ||
    files.some(f=>!sha.test(f.sha) || !isDish(f.path)))throw Error('示例清单无效')
  if(records!==undefined && !Array.isArray(records))throw Error('离线样本应为数组')
  const offline=records && new Map(records.map(item=>[item.path,item.content]))
  const deadline=Date.now()+120000
  const recipes=[],warnings=[]
  for(const {path,sha:hash} of files){
    try{
      if(offline && typeof offline.get(path)!=='string')throw Error('缺少这份原文')
      const bytes=offline ? Buffer.from(offline.get(path)) :
        await read('https://raw.githubusercontent.com/'+repo+'/'+commit+'/'+encode(path),maxRecipeBytes,fetchImpl,deadline)
      recipes.push(verifiedDish(bytes,commit,path,hash))
    }catch(e){
      warnings.push(path+' · '+e.message)
      if(!offline)break
    }
  }
  return {recipes,warnings}
}
module.exports={collect,parseMarkdown,sample}
