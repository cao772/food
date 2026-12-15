// 用 Node 标准库构建并执行一份真实 HTML，在最小 DOM 上验证事件流，不代替真机或浏览器排版验收。
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const vm=require('node:vm')
const {execFileSync}=require('node:child_process')

function build() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'onebite-'))
  try {
    const out=path.join(dir,'check.html')
    execFileSync(process.execPath,[path.join(__dirname,'../preview/build.js'),out])
    return fs.readFileSync(out,'utf8')
  } finally { fs.rmSync(dir,{recursive:true,force:true}) }
}

class El {
  constructor(tag) {
    this.localName=tag
    this.nodeType=tag?1:3
    this.childNodes=[]
    this.style={}
    this.dataset={}
    this.attrs={}
    this.listeners={}
    this.value=''
  }
  get children(){return this.childNodes.filter(n=>n.nodeType===1)}
  get lastChild(){return this.childNodes.at(-1)}
  get childElementCount(){return this.children.length}
  get all(){return [this,...this.children.flatMap(n=>n.all)]}
  append(el){this.childNodes.push(el);el.parent=this}
  replaceChildren(){this.childNodes=[]}
  remove(){this.parent.childNodes.splice(this.parent.childNodes.indexOf(this),1)}
  replaceWith(el){this.parent.childNodes[this.parent.childNodes.indexOf(this)]=el;el.parent=this.parent}
  setAttribute(k,v){this.attrs[k]=v;if(k.startsWith('data-')) this.dataset[k.slice(5)]=String(v)}
  removeAttribute(k){delete this.attrs[k];if(k.startsWith('data-')) delete this.dataset[k.slice(5)]}
  toggleAttribute(k,v){if(v)this.setAttribute(k,'');else this.removeAttribute(k)}
  addEventListener(k,f){this.listeners[k]=f}
  blur(){}
  showModal(){this.open=true}
  close(){this.open=false;this.onclose?.()}
  querySelector(){return new El('div')}
  querySelectorAll(){return [new El('button'),new El('button')]}
}

const box=new El('main'), question=new El('dialog'), toast=new El('div')
const document={
  getElementById:key=>({'wx-page':box,question,toast})[key],
  createElement:key=>new El(key),
  createTextNode:t=>Object.assign(new El(),{nodeValue:t})
}
const window={scrollY:0,scrollTo(x,y){this.scrollY=y},addEventListener(name,fn){this[name]=fn}}
const records=[]
let cursor=-1
const history={
  get state(){return records[cursor]},
  replaceState(s){if(cursor<0)cursor=0;records[cursor]=s},
  pushState(s){records.splice(++cursor,Infinity,s)},
  go(n){cursor+=n;assert.ok(this.state);window.popstate({state:this.state})}
}
const tasks=[]
const persisted=new Map()
const localStorage={getItem:key=>persisted.get(key)||null,setItem:(key,v)=>persisted.set(key,v)}
const context={out:{},document,Node:{TEXT_NODE:3},history,window,localStorage,URLSearchParams,
  setTimeout(){},clearTimeout(){},queueMicrotask(fn){tasks.push(fn)}}
const drain=()=>{while(tasks.length) tasks.shift()()}
const html=build()
assert.ok(html.includes("connect-src 'none'"))
assert.ok(html.includes('#wx-page[data-route="pages/importer/importer"]'))
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1]
const tail=js.lastIndexOf('})();')
assert.ok(tail>0)
const testScript=js.slice(0,tail)+'Object.assign(out,{wx,pages,currentPage,load});})();'
// 首次运行保留首发菜谱的精确名次断言。重开时运行含完整增量内容的打包代码。
const start=testScript.lastIndexOf('openPage(parseUrl(routes[0])')
assert.ok(start>0)
const firstRun=testScript.slice(0,start)+"load('data/extra.js').length=0;load('data/edition.js').length=0;\n"+testScript.slice(start)
vm.runInNewContext(firstRun,context)
const {wx,pages,currentPage,load}=context.out
const current=()=>currentPage().route
const first=pred=>{
  const el=box.all.find(pred)
  assert.ok(el,'未在 '+current()+' 找到控件 '+pred)
  return el
}
const click=el=>{el.onclick({target:el,stopPropagation(){}});drain()}
const tap=(method,attrs={})=>click(first(el=>el.wxAttrs?.bindtap===method &&
  Object.entries(attrs).every(([k,v])=>el.dataset[k]===v)))
const emit=(el,event,props={})=>el.listeners[event]({stopPropagation(){},preventDefault(){},...props})
const enter=el=>emit(el,'keydown',{key:'Enter'})
drain()
assert.equal(current(),'pages/home/home')
assert.equal(wx.request,undefined)
assert.equal(wx.chooseMedia,undefined)
assert.equal(load('utils/ai.js').enabled(),false)
const input=first(n=>n.localName==='input')
emit(input,'compositionstart')
input.value='鸡肉 西兰花'
input.oninput()
assert.equal(currentPage().data.q,'')
emit(input,'compositionend')
drain()
assert.equal(currentPage().data.q,input.value)
assert.strictEqual(input,first(n=>n.localName==='input'))
assert.ok(currentPage().data.cards.some(r=>r.id==='teriyaki'))

tap('go',{tab:'chat'})
const chat=first(el=>el.wxAttrs?.bindconfirm)
const page=currentPage()
const local=load('utils/local.js')
const initialMessages=page.data.messages.length
emit(chat,'compositionstart')
chat.value='买了鸡蛋6个，西红柿2个'
enter(chat)
emit(chat,'compositionend')
drain()
emit(chat,'keydown',{key:'Enter',keyCode:229})
emit(chat,'keydown',{key:'Enter',isComposing:true})
assert.equal(page.data.messages.length,initialMessages)
enter(chat)
drain()
assert.ok(page.data.messages.length>initialMessages)
assert.equal(local.load().pantry.length,0)
tap('confirm')
assert.equal(local.load().pantry.length,2)
assert.ok(page.data.messages.at(-1).cards.some(c=>c.id==='shakshuka' && c.full))
tap('open',{id:'shakshuka'})
assert.equal(currentPage().data.recipe.id,'shakshuka')
assert.equal(pages.length,3)
local.showTab('list')
drain()
assert.equal(pages.length,1)
assert.equal(currentPage().data.tab,'list')
assert.equal(cursor,0)
history.go(2)
drain()
assert.equal(currentPage().data.recipe.id,'shakshuka')
history.go(-1)
drain()
assert.equal(current(),'pages/chat/chat')
history.go(-1)
drain()
assert.equal(current(),'pages/home/home')

tap('go',{tab:'pantry'})
const batch=first(n=>n.localName==='textarea')
batch.value='鸡腿肉 350克\n米饭 2碗'
batch.oninput()
drain()
tap('parseDraft')
assert.equal(currentPage().data.review.length,2)
assert.equal(local.load().pantry.length,2)
tap('confirmReview')
assert.equal(local.load().pantry.length,4)
assert.ok(currentPage().data.ideas.some(r=>r.id==='teriyaki' && r.percent===67))
tap('quickAdd',{name:'西兰花'})
assert.ok(currentPage().data.ideas.some(r=>r.id==='teriyaki' && r.percent===100))
tap('go',{tab:'recipes'})
tap('importPost',{mode:'post'})
const source=first(n=>n.localName==='textarea')
source.value='菜名\n西红柿炒鸡蛋'
source.oninput()
enter(source)
drain()
assert.equal(currentPage().data.source,source.value)
tap('example')
assert.ok(source.value.includes('\n'))
tap('extract',{kind:'local'})
assert.equal(currentPage().data.stage,'edit')
tap('preview')
assert.equal(currentPage().data.stage,'review')
tap('save')
assert.equal(current(),'pages/home/home')
assert.equal(cursor,0)
assert.equal(local.load().custom.length,1)
assert.equal(local.load().cooked.length,0)
tap('open',{id:local.load().custom[0].id})
assert.equal(currentPage().data.recipe.name,local.load().custom[0].name)
tap('start',{step:'0'})
for(const step of currentPage().data.steps) tap('next')
assert.equal(local.load().cooked[0],local.load().custom[0].id)
wx.reLaunch({url:'/pages/home/home'})
drain()
assert.equal(pages.length,1)
assert.equal(current(),'pages/home/home')
tap('go',{tab:'recipes'})
assert.ok(currentPage().data.cards.some(c=>c.id===local.load().custom[0].id && c.stamped))
tap('go',{tab:'chat'})
const edit=first(n=>n.wxAttrs?.bindconfirm)
edit.value='鸡蛋用完了'
edit.oninput()
drain()
enter(edit)
drain()
assert.ok(local.load().pantry.some(item=>item.name==='鸡蛋'))
tap('confirm')
assert.ok(!local.load().pantry.some(item=>item.name==='鸡蛋'))
tap('back')
wx.pageScrollTo({scrollTop:635})
drain()
assert.equal(window.scrollY,635)
let yes=false
wx.showModal({title:'确认',content:'已核对',success:r=>{yes=r.confirm}})
question.returnValue='yes'
question.close()
assert.equal(yes,true)
// 从空白创建入口和完整图文样例走到跟做界面，模板表达式也需实际执行。
tap('go',{tab:'recipes'})
tap('importPost',{mode:'manual'})
assert.equal(currentPage().data.stage,'edit')
tap('addStep')
assert.equal(currentPage().data.sections.length,2)
tap('deleteStep',{index:'1'})
tap('back')
question.returnValue='yes'
question.close()
drain()
tap('importPost',{mode:'sample'})
assert.equal(currentPage().data.stage,'review')
assert.equal(currentPage().data.review.stepPhotos.length,3)
tap('toggleMain',{index:'3'})
tap('back')
const stepTitle=first(el=>el.wxAttrs?.bindinput==='stepInput' && el.dataset.index==='0' && el.dataset.field==='title')
stepTitle.value='切开草莓'
stepTitle.oninput()
drain()
tap('moveStep',{index:'0',delta:'1'})
const moved=first(el=>el.wxAttrs?.bindinput==='stepInput' && el.dataset.index==='1' && el.dataset.field==='title')
assert.equal(moved.value,'切开草莓')
tap('preview')
assert.ok(currentPage().data.review.mains.includes('蜂蜜'))
tap('save')
assert.equal(currentPage().data.shelf,'own')
const illustrated=local.load().custom[0]
assert.equal(illustrated.cover,'/assets/journal/0.jpg')
assert.equal(illustrated.stepPhotos[1],'/assets/journal/1.jpg')
tap('open',{id:illustrated.id})
tap('start',{step:'0'})
tap('next')
assert.equal(currentPage().data.steps[1].title,'切开草莓')
first(n=>n.localName==='img' && n.wxAttrs?.src==='/assets/journal/1.jpg')
tap('back')
tap('editOwn')
assert.equal(currentPage().data.editId,illustrated.id)
tap('back')
tap('back')
const reopened={...context,out:{}}
vm.runInNewContext(testScript,reopened)
drain()
const restarted=reopened.out.load('utils/local.js').load()
assert.equal(JSON.stringify(restarted),JSON.stringify(local.load()))
assert.equal(restarted.custom.length,2)
assert.equal(reopened.out.load('utils/book.js').byId(restarted.cooked[0]).name,'香葱拌豆腐')
assert.equal(restarted.custom[0].name,'草莓酸奶吐司')
assert.equal(restarted.cooked.includes(illustrated.id),false)
assert.equal(reopened.out.load('utils/book.js').byId(illustrated.id).stepPhotos[1],'/assets/journal/1.jpg')
const fullBook=reopened.out.load('utils/book.js')
const extra=require('../miniprogram/data/extra.js').concat(require('../miniprogram/data/edition.js'))
assert.equal(fullBook.library.length,fullBook.builtin.length+extra.length)
assert.equal(JSON.stringify(fullBook.library.slice(fullBook.builtin.length)),JSON.stringify(extra))
for (const recipe of extra) assert.ok(fullBook.byId(recipe.id))
console.log('通过，离线构建、输入法与回车、四页导航、食材增删与匹配、菜谱导入、打卡和重开恢复。')
