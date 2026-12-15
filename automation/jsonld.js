'use strict'
// 仅读取配置中逐条登记的公开菜谱。页面中的脚本、链接和远程 JSON-LD 上下文都不会执行或跟随。
const https = require('node:https')
const dns = require('node:dns').promises
const {BlockList, isIP} = require('node:net')
const {setTimeout:delay} = require('node:timers/promises')
const {createHash} = require('node:crypto')

const AGENT = 'OneBiteWorld'
const MAX_PAGE = 2 * 1024 * 1024
const MAX_ROBOTS = 512 * 1024
const array = value => value == null ? [] : Array.isArray(value) ? value : [value]
const entities = {amp:'&', quot:'"', apos:"'", lt:'<', gt:'>', nbsp:' ', frac12:'½', frac14:'¼', frac34:'¾'}
function text(value) {
  if (typeof value==='object' || value==null) return ''
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (whole,k)=>{
    if (k[0]!=='#') return Object.hasOwn(entities,k) ? entities[k] : whole
    const n = k[1].toLowerCase()==='x' ? parseInt(k.slice(2),16) : Number(k.slice(1))
    return n>0 && n<=0x10ffff ? String.fromCodePoint(n) : ' '
  }).replace(/<[^<>]{0,2048}>/g,' ').replace(/[\u0000-\u001f\u007f|]/g,' ').replace(/\s+/g,' ').trim()
}

const units = {
  '克':['g','gram','grams','gr','gramme','grammes','公克'],
  '千克':['kg','kilogram','kilograms','公斤'],
  '升':['l','liter','liters','litre','litres','公升'],
  '毫升':['ml','milliliter','milliliters','millilitre','millilitres'],
  '杯':['cup','cups','カップ'], '汤匙':['tbsp','tablespoon','tablespoons','大匙','大さじ'],
  '茶匙':['tsp','teaspoon','teaspoons','小匙','小さじ'],
  '盎司':['oz','ounce','ounces'], '磅':['lb','lbs','pound','pounds'],
  '瓣':['clove','cloves'], '片':['slice','slices'], '撮':['pinch','pinches'],
  '罐':['can','cans'], '个':['piece','pieces','pcs']
}
const unitNames = new Map()
for (const [name,aliases] of Object.entries(units)) for (const unit of [name,...aliases]) unitNames.set(unit,name)
for (const unit of '碗 勺 大勺 小勺 袋 斤 两 颗 支 包 条 把 张 块 瓶 枚 粒 只 根 棵 朵 盒 滴'.split(' ')) unitNames.set(unit,unit)
const unitPattern=[...unitNames.keys()].sort((a,b)=>b.length-a.length).map(u=>/[a-z]/.test(u)?u+'(?![a-z])':u).join('|')
const amount='(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?|[半一二三四五六七八九十两])'
const before=new RegExp('^('+amount+')\\s*('+unitPattern+')\\.?\\s*(.+)$','i')
const after=new RegExp('^(.+?)\\s*('+amount+')\\s*('+unitPattern+')\\.?$','i')
function ingredient(value) {
  const line=text(value).slice(0,300).replace(/(\d)([¼½¾⅓⅔⅛⅜⅝⅞])/g,'$1 $2').normalize('NFKC').replace(/⁄/g,'/')
  const a=line.match(before)
  const b=!a && line.match(after)
  const loose=!a && !b && line.match(new RegExp('^('+amount+')\\s+([a-zA-ZÀ-ž][^\\d]*)$'))
  if (!a && !b && !loose) return [line.replace(/\s*(?:适量|少许|to taste)$/i,'').trim(),0,'适量']
  const [,qty,unit,name]=a || (b ? [0,b[2],b[3],b[1]] : [0,loose[1],'个',loose[2]])
  const chinese='一二三四五六七八九十'
  const n=qty==='半'?0.5:qty==='两'?2:chinese.includes(qty)?chinese.indexOf(qty)+1:
    qty.split(/\s+/).reduce((sum,p)=>{
      const [x,y='1']=p.replace(',','.').split('/')
      return sum+Number(x)/Number(y)
    },0)
  if (!(n>=0.001 && n<=100000) || /[\d/–-]$/.test(name)) return [line,0,'适量']
  return [name.replace(/^[:：]|^of\s+/i,'').trim(),Math.round(n*1000)/1000,unitNames.get(unit.toLowerCase())]
}
function minutes(s) {
  const m=text(s).match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?$/i)
  if(!m)return 0
  return Math.ceil((+m[1]||0)*1440+(+m[2]||0)*60+(+m[3]||0)+(+m[4]||0)/60)
}
function servings(yieldValue) {
  for(const v of array(yieldValue)){
    const m=text(v).match(/^(?:(?:serves?|servings?[: ]*|约)\s*)?(\d{1,3})\s*(?:人份?|份|人前|servings?|portions?|people|persons?)?$/i)
    if(m)return Number(m[1])
  }
  return 0
}

function parseHtml(html, source={}) {
  if(typeof html!=='string' || Buffer.byteLength(html)>MAX_PAGE) throw Error('网页不是有效文本或超过大小限制')
  const recipes=[], nodes=[], refs=new Map()
  const scripts=/<script\b([^>]*)>/gi, close=/<\/script\s*>/gi
  let opened
  while((opened=scripts.exec(html))){
    close.lastIndex=scripts.lastIndex
    const closed=close.exec(html)
    if(!closed)break
    const attrs=opened[1], body=html.slice(scripts.lastIndex,closed.index)
    scripts.lastIndex=close.lastIndex
    if(!/(?:^|\s)type\s*=\s*["']?application\/ld\+json(?=["';\s]|$)/i.test(attrs))continue
    let obj
    try{obj=JSON.parse(body.trim())}catch{continue}
    const queue=[obj]
    for(let i=0;i<queue.length && i<20000;i++){
      const node=queue[i]
      if(!node || typeof node!=='object')continue
      const id=node['@id']
      if(typeof id==='string' && Object.keys(node).length>1)refs.set(id,node)
      if(array(node['@type']).some(t=>typeof t==='string' && /^(?:(?:https?:\/\/schema\.org\/|schema:))?Recipe$/i.test(t)))nodes.push(node)
      for(const child of Object.values(node)) if(child && typeof child==='object')queue.push(child)
    }
  }
  const resolve=value=>value && typeof value==='object' && refs.get(value['@id']) || value
  for(const node of nodes){
    if(recipes.length>=500)throw Error('单页菜谱数量超出上限')
    const name=text(node.name)
    if(!name)continue
    const ingredients=array(node.recipeIngredient || node.ingredients).slice(0,100)
      .flatMap(x=>typeof x==='string'?x.split(/\n|<br\s*\/?>/i):[x && (x.text||x.name)])
      .map(ingredient).filter(([n])=>n)
    const steps=[], seen=new Set()
    function walk(items,depth=0){
      if(depth>10)return
      for(const item of array(items)){
        if(steps.length>=100)return
        const step=resolve(item)
        if(!step)continue
        if(typeof step==='object'){
          if(seen.has(step))continue
          seen.add(step)
          if(step.itemListElement || step.item){
            walk(step.itemListElement || step.item,depth+1)
            continue
          }
        }
        const body=typeof step==='string'?step:step.text||step.description
        if(!body || typeof body!=='string')continue
        for(const part of body.split(/<br\s*\/?>|<\/li>|\r?\n/i)){
          if(steps.length>=100)return
          const line=text(part)
          if(line)steps.push([text(step.name)||'第 '+(steps.length+1)+' 步',line])
        }
      }
    }
    walk(node.recipeInstructions)
    if(!ingredients.length || !steps.length)continue
    recipes.push({name, country:text(source.country), region:text(source.region),
      minutes:minutes(node.totalTime) || (minutes(node.prepTime) && minutes(node.cookTime) ? minutes(node.prepTime)+minutes(node.cookTime) : 0),
      servings:servings(node.recipeYield),ingredients,steps, sourceUrl:source.url,
      license:text(source.license), sourceLabel:text(source.sourceLabel)})
  }
  // 同一页面可列出多道独立菜。按原标题生成页内标识，列表重排不影响它。
  if(recipes.length>1)for(const recipe of recipes){
    recipe.sourcePart=createHash('sha256').update(recipe.name.normalize('NFKC')).digest('hex')
  }
  return recipes
}

// 使用受限的公网 IPv4 地址。TLS 的服务器名和 Host 始终来自获准域名。
const excluded=new BlockList()
for(const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.31.196.0/24','192.52.193.0/24','192.88.99.0/24',
  '192.168.0.0/16','192.175.48.0/24','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
  const [ip,size]=subnet.split('/')
  excluded.addSubnet(ip,+size)
}
function validate(src) {
  if(!src || !text(src.license) || /^(?:unknown|none|n\/a|待确认|未知|未授权|未注明|待核对)$/i.test(text(src.license)) ||
      !text(src.sourceLabel)) throw Error('请先确认采集授权并填写许可、来源名')
  const url=new URL(src.url)
  const host=url.hostname
  if(Array.from(url.searchParams.keys()).some(n=>/token|password|signature|xsec_|api[_-]?key/i.test(n)))throw Error('链接含敏感参数')
  if(url.protocol!=='https:' || url.port || url.username || url.password || url.hash ||
      host!==text(src.allowedHost).toLowerCase() || isIP(host) || host.includes(':') ||
      !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(host) || /\.(?:local|localhost|internal|lan|onion|home|arpa)$/i.test(host))throw Error('仅允许精确登记的 HTTPS 公网域名与标准端口')
  return url
}
async function transport(url, {signal,headers}) {
  const addresses=await Promise.race([
    dns.lookup(url.hostname,{all:true,family:4}),
    new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  ])
  if(!addresses.length || addresses.some(a=>a.family!==4||!isIP(a.address)||excluded.check(a.address)))throw Error('地址不可用')
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const req=https.get(url,{signal,headers,agent:false,family:4,
      lookup:(_,options,cb)=>cb(null,addresses[0].address,4)
    },res=>resolve({status:res.statusCode,headers:res.headers,body:res}))
    req.once('error',reject)
  })
}
const header=(response,k)=>(response.headers?.get?.(k)||response.headers?.[k]||'').trim()
async function getPage(url, headers, max, mock) {
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),12000)
  let response
  try{
    const req={method:'GET',headers:{'User-Agent':AGENT+'/1.0','Accept-Encoding':'identity',...headers},redirect:'manual',signal:controller.signal}
    response=mock?await mock(url.href,req):await transport(url,req)
    const status=response.status
    if(response.redirected || (status>=300 && status<400 && status!==304))throw Error('跳过重定向')
    if(status!==200)return {status}
    if(!mock && !/^(?:identity)?$/i.test(header(response,'content-encoding')))throw Error('不支持的内容编码')
    if(Number(header(response,'content-length'))>max)throw Error('响应过大')
    const parts=[]
    let length=0
    const stream=response.body || [await response.text()]
    for await(const raw of stream){
      const buf=Buffer.from(raw)
      length+=buf.length
      if(length>max)throw Error('响应过大')
      parts.push(buf)
    }
    const body=Buffer.concat(parts).toString('utf8')
    const validators={}
    for(const [k,key] of [['etag','If-None-Match'],['last-modified','If-Modified-Since']]){
      const val=header(response,k)
      if(/^[\x20-\x7e]{1,512}$/.test(val))validators[key]=val
    }
    return {status,body,validators}
  }finally{
    clearTimeout(timeout)
    response?.body?.destroy?.()
    if(response?.body?.cancel && !response.body.locked)await response.body.cancel().catch(()=>{})
  }
}

function escaped(path) {
  return encodeURI(path).replace(/%25([0-9a-f]{2})/ig,(_,hex)=>{
    const c=String.fromCharCode(parseInt(hex,16))
    return /[a-zA-Z0-9._~-]/.test(c)?c:'%'+hex.toUpperCase()
  })
}
function glob(path,pattern){
  const end=pattern.endsWith('$')
  const parts=(end?pattern.slice(0,-1):pattern).split('*')
  if(!path.startsWith(parts[0]))return false
  if(parts.length===1)return !end || path===parts[0]
  let i=parts[0].length
  for(let n=1;n<parts.length;n++){
    const part=parts[n]
    if(end && n===parts.length-1)return i+part.length<=path.length && path.endsWith(part)
    const offset=path.indexOf(part,i)
    if(offset===-1)return false
    i=offset+part.length
  }
  return true
}
function policy(data){
  if(data.status===404)return {allow:()=>true,interval:1500}
  if(data.status!==200 || /<html|<!doctype|\uFFFD/i.test(data.body))throw Error('robots.txt 不可用')
  const groups=[]
  let current
  for(const line of data.body.split(/[\r\n]+/)){
    const m=line.split('#')[0].trim().match(/^([\w-]+)\s*:\s*(.*)$/)
    if(!m)continue
    const key=m[1].toLowerCase(), value=m[2].trim()
    if(key==='user-agent'){
      if(!current || current.started)groups.push(current={agents:[],rules:[],interval:0})
      current.agents.push(value.toLowerCase())
    }else if(current){
      if(key==='crawl-delay'){
        current.started=true
        if(!Number.isFinite(+value))throw Error('无法核对抓取间隔')
        current.interval=Math.max(current.interval,1000*Number(value))
      }
      if(key==='allow'||key==='disallow'){
        current.started=true
        if(!value)continue
        if(value.length>4096)throw Error('robots.txt 规则过长')
        current.rules.push({pattern:escaped(value),allow:key==='allow'})
      }
    }
  }
  if(!groups.length && data.body.replace(/#[^\n\r]*|^\s*sitemap\s*:[^\n\r]*/gim,'').trim())throw Error('无法解析 robots.txt')
  let relevant=groups.filter(g=>g.agents.includes(AGENT.toLowerCase()))
  if(!relevant.length)relevant=groups.filter(g=>g.agents.includes('*'))
  const interval=relevant.reduce((n,g)=>Math.max(n,g.interval),1500)
  if(interval>30000)throw Error('站点要求的抓取间隔较长，本批跳过')
  const rules=relevant.flatMap(g=>g.rules).sort((a,b)=>b.pattern.length-a.pattern.length || Number(b.allow)-Number(a.allow))
  return {interval,allow:url=>{
    const path=escaped(url.pathname+url.search)
    const hit=rules.find(rule=>glob(path,rule.pattern))
    return !hit || hit.allow
  }}
}

// 上次取到一页中的部分菜谱时，下次从未处理的条目继续。页面内容变化时从头读取。
async function collect({sources=[],limit=10,cursor=null,fetchImpl}={}) {
  if(!Array.isArray(sources))throw Error('sources 必须为数组')
  if(!Number.isSafeInteger(limit) || limit<1)throw Error('limit 应为正整数')
  const recipes=[],warnings=[],sites=new Map()
  const mock=fetchImpl && fetchImpl!==globalThis.fetch ? fetchImpl : null
  const keys=sources.map(s=>createHash('sha256').update(JSON.stringify(s)||'').digest('hex'))
  const state={next:0,cache:{}}
  for(const k of keys) if(cursor?.cache?.[k])state.cache[k]=cursor.cache[k]
  const first=Math.max(0,Number.isSafeInteger(cursor?.next)?cursor.next:0)
  for(let n=0;n<Math.min(limit,sources.length) && recipes.length<limit;n++){
    const i=(first+n)%sources.length, src=sources[i], key=keys[i]
    state.next=(i+1)%sources.length
    let url
    try{
      url=validate(src)
      if(!sites.has(url.origin)){
        sites.set(url.origin,null)
        const data=await getPage(new URL('/robots.txt',url),{},MAX_ROBOTS,mock)
        sites.set(url.origin,{...policy(data),last:Date.now()})
      }
      const site=sites.get(url.origin)
      if(!site || !site.allow(url))throw Error('站点抓取规则未允许此页面')
      const record=state.cache[key] || {}
      const conditional={}
      for(const h of ['If-Modified-Since','If-None-Match']){
        const val=record.validators?.[h]
        if(typeof val==='string' && /^[\x20-\x7e]{1,512}$/.test(val))conditional[h]=val
      }
      if(!mock)await delay(Math.max(0,site.last+site.interval-Date.now()))
      site.last=Date.now()
      const result=await getPage(url,conditional,MAX_PAGE,mock)
      if(result.status===304 && Object.keys(conditional).length)continue
      if(result.status===429 || result.status===503)sites.set(url.origin,null)
      if(result.status!==200)throw Error('HTTP '+result.status)
      const rows=parseHtml(result.body,src)
      if(!rows.length)throw Error('没有找到含食材和步骤的 Recipe 数据')
      const hash=createHash('sha256').update(JSON.stringify(rows)).digest('hex')
      const start=hash===record.partial && Number.isSafeInteger(record.offset) && record.offset>0 ? record.offset:0
      const batch=rows.slice(start,start+limit-recipes.length)
      recipes.push(...batch)
      if(start+batch.length<rows.length){
        state.cache[key]={partial:hash,offset:start+batch.length}
        state.next=i
      }else state.cache[key]={validators:result.validators}
    }catch(error){
      const detail=error.name==='AbortError'?'读取超时':String(error.message).split(/https?:\/\//)[0].slice(0,120)
      warnings.push('网页来源 #'+(i+1)+(url?' '+url.hostname:'')+'，'+detail)
    }
  }
  return {recipes,warnings,cursor:state}
}

module.exports={parseHtml,collect}
