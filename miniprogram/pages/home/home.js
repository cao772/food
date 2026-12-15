const book=require('../../utils/book.js')
const local=require('../../utils/local.js')
const kitchen=require('../../utils/kitchen.js')
const ai=require('../../utils/ai.js')
const regions=['亚洲','欧洲','美洲','非洲','大洋洲']
const collections=[
  {id:'all',name:'全部'},{id:'china',name:'中式家常'},
  {id:'fast',name:'30 分快手'},{id:'world',name:'环球风味'}
]
const tabs=[
  {key:'explore',label:'发现',icon:'Compass'},
  {key:'pantry',label:'食材库',icon:'Refrigerator'},
  {key:'chat',label:'厨房助手',icon:'MessageCircleMore'},
  {key:'recipes',label:'我的菜',icon:'BookHeart'},
  {key:'list',label:'采购单',icon:'ShoppingBasket'}
]
const shelves=[{id:'cooked',name:'我会的菜'},{id:'waiting',name:'想尝试'},{id:'saved',name:'收藏'},{id:'own',name:'我录的'},{id:'passport',name:'护照'}]
function card(r,s,m){
  const score=m||kitchen.match(r,s.pantry)
  const meta=kitchen.meta(r)
  return {id:r.id,name:r.name,country:r.country,code:r.code,level:r.level,minutes:r.minutes,liked:s.favorites.includes(r.id),
    stamped:s.cooked.includes(r.id),count:s.cookLog[r.id]||0,pic:local.thumb(r.id),percent:score.percent,
    missing:score.missing.length,short:score.missing.slice(0,2).map(kitchen.canon).join('、')+(score.missing.length>2?'等':''),
    withPhoto:!!local.imageFor(r.id),occasion:meta.occasion,own:r.region==='私房',stepCount:r.steps.length,plate:local.plate(r,meta.mains)}
}
function homeTop(){wx.pageScrollTo({scrollTop:0,duration:0})}
function summary(m){return m.missing.length?'还缺 '+m.missing.length+' 样主料':'主料齐全'}
const common=['鸡蛋','番茄','鸡腿肉','米饭','西兰花','土豆','牛奶','黄瓜','洋葱','鲜虾','牛肉末','胡萝卜']

Page({
  data:{
    top:0,nav:46,tabs,tab:'explore',heading:'一口世界',q:'',region:'',level:'',max:0,
    collections,collection:'all',filterText:'',
    chips:['全部'].concat(regions),levels:['不限','入门','家常','进阶'],times:[0,20,30,45],
    filtersOpen:false,isFiltered:false,showHero:true,current:0,heroes:[],cards:[],
    total:book.builtin.length,stamps:[],stamped:0,percent:0,cartCount:0,
    dishes:[],items:[],checked:0,remaining:0,
    shelves,shelf:'cooked',earned:0,waiting:0,owned:0,likes:0,
    pantry:[],common:[],inventorySize:0,matched:0,ideas:[],smart:false,feed:'推荐',usb:false,
    feeds:['推荐','主料齐全','只差一样','没做过'],draft:'',review:[],online:false,scanning:false,scanNote:'',
    editIndex:-1,editName:'',editNote:'',reviewSource:''
  },
  onLoad(){
    const filters=wx.gallery ? collections.concat({id:'photos',name:'有图'}) : collections
    this.setData(Object.assign(local.navbar(),{online:ai.enabled(),usb:!!wx.usbConnected,collections:filters}))
  },
  reading(){if(wx.showReading)wx.showReading(this.data.q.trim())},
  onShow(){
    const tab=local.takeTab()
    if(tab) this.switchTo(tab)
    else this.refresh()
  },
  refresh(){
    const s=local.load()
    const d=this.data
    const have=s.pantry.length
    const stock=new Set(s.pantry.map(p=>kitchen.canon(p.name)))
    const patch={cartCount:Object.keys(s.cart).length,inventorySize:have,earned:s.cooked.length,
      owned:s.custom.length,likes:s.favorites.length}
    if(d.tab==='explore'){
      const quick=d.collection==='fast'
      const isFiltered=!!(d.region||d.level||(d.max&&!quick))
      patch.isFiltered=isFiltered
      patch.filterText=[d.region,d.level,d.max&&!quick?d.max+' 分钟内':''].filter(Boolean).join(' · ')
      const feed=have?d.feed:'推荐'
      patch.feed=feed
      patch.showHero=!(d.q.trim()||d.collection!=='all'||isFiltered||d.filtersOpen||feed!=='推荐')
      const found=book.search({q:d.q,region:d.region,level:d.level,max:d.max}).filter(r=>{
        if(d.collection==='photos')return !!local.imageFor(r.id)
        if(d.collection==='china')return r.country==='中国'
        if(d.collection==='world')return r.country!=='中国' && r.region!=='私房'
        return true
      })
      if(d.collection==='photos' && !have){
        const count=r=>r.steps.filter((_,i)=>local.imageFor(r.id,i+1)).length
        found.sort((a,b)=>count(b)-count(a))
      }
      const base=have?kitchen.rank(found,s.pantry,s.cooked,{favorites:s.favorites}):found.map(recipe=>({recipe,match:kitchen.match(recipe,[])}))
      patch.matched=base.filter(v=>!v.match.missing.length).length
      patch.cards=base.filter(({recipe,match})=>{
        if(feed==='主料齐全')return !match.missing.length
        if(feed==='只差一样')return match.missing.length===1
        if(feed==='没做过')return !s.cooked.includes(recipe.id)
        return true
      }).map(v=>card(v.recipe,s,v.match))
      if(patch.showHero){
        const smart=!!(have && base.length && base[0].match.percent>0)
        const suggestions=smart?base.filter(v=>v.match.percent>0).slice(0,4):local.features.map(id=>({recipe:book.byId(id)}))
        patch.smart=smart
        patch.heroes=suggestions.map(v=>Object.assign(card(v.recipe,s,v.match),{pic:local.cover(v.recipe.id),headline:smart?summary(v.match):'环球精选'}))
        if(d.current>=patch.heroes.length)patch.current=0
      }
    }
    if(d.tab==='pantry'){
      const ranked=kitchen.rank(book.recipes,s.pantry,s.cooked,{favorites:s.favorites})
      patch.matched=ranked.filter(v=>!v.match.missing.length).length
      patch.ideas=ranked.filter(v=>v.match.percent>0).slice(0,3).map(v=>card(v.recipe,s,v.match))
      patch.pantry=s.pantry
      patch.common=common.filter(n=>!stock.has(kitchen.canon(n)))
    }
    if(d.tab==='recipes'){
      const own=s.custom.map(r=>r.id)
      const pending=Array.from(new Set(own.concat(s.favorites))).filter(id=>!s.cooked.includes(id))
      patch.waiting=pending.length
      const ids={cooked:s.cooked,waiting:pending,saved:s.favorites,own}
      if(d.shelf==='passport'){
        patch.stamped=book.builtin.filter(r=>s.cooked.includes(r.id)).length
        patch.percent=Math.round(patch.stamped*100/book.builtin.length)
        patch.stamps=regions.map(region=>{
          const list=book.builtin.filter(r=>r.region===region).map(r=>card(r,s))
          return {region,list,count:list.filter(item=>item.stamped).length}
        })
        patch.cards=[]
      }else patch.cards=(ids[d.shelf]||[]).map(id=>card(book.byId(id),s))
    }
    if(d.tab==='list'){
      patch.dishes=Object.keys(s.cart).map(id=>{
        const r=book.byId(id)
        return {id,name:r.name,people:s.cart[id],pic:local.thumb(id),plate:local.plate(r,kitchen.meta(r).mains)}
      })
      patch.items=book.basket(s).map(v=>Object.assign({},v,{stocked:stock.has(kitchen.canon(v.name))}))
      patch.checked=patch.items.filter(item=>item.done).length
      patch.remaining=patch.items.length-patch.checked
    }
    this.setData(patch)
  },
  switchTo(tab){
    if(tab==='chat'){wx.navigateTo({url:'/pages/chat/chat'});return}
    const sub={passport:'passport',recipes:'waiting',learned:'cooked',own:'own',likes:'saved'}
    if(sub[tab]){this.setData({shelf:sub[tab]});tab='recipes'}
    const info=tabs.find(t=>t.key===tab)
    if(!info)return
    this.setData({tab,heading:tab==='explore'?'一口世界':info.label,editIndex:-1,current:0})
    this.refresh()
    homeTop()
  },
  go(e){
    let tab=e.currentTarget.dataset.tab
    if(tab==='recipes')tab='learned'
    this.switchTo(tab)
  },
  shelfPick(e){this.setData({shelf:e.currentTarget.dataset.value});this.refresh();homeTop()},
  importPost(e){
    const mode=e.currentTarget.dataset.mode
    wx.navigateTo({url:'/pages/importer/importer?mode='+(['manual','sample'].includes(mode)?mode:'post')})
  },
  open(e){this.detail(e.currentTarget.dataset.id)},
  detail(id){if(book.byId(id))wx.navigateTo({url:'/pages/detail/detail?id='+id})},
  surprise(){
    const choices=this.data.cards.filter(r=>r.id!==this.last)
    const pool=choices.length?choices:this.data.cards
    if(!pool.length){local.toast('当前条件下没有菜谱');return}
    this.last=pool[Math.floor(Math.random()*pool.length)].id
    this.detail(this.last)
  },
  like(e){local.favorite(e.currentTarget.dataset.id);this.refresh()},
  type(e){this.setData({q:e.detail.value,current:0});this.refresh()},
  clearQ(){this.setData({q:''});this.refresh()},
  reset(){
    this.setData({q:'',collection:'all',region:'',level:'',max:0,filtersOpen:false,current:0,feed:'推荐'})
    this.refresh();homeTop()
  },
  feedPick(e){this.setData({feed:e.currentTarget.dataset.value,current:0});this.refresh();homeTop()},
  seeMatches(){this.reset();this.switchTo('explore')},
  selectCollection(e){
    const collection=e.currentTarget.dataset.value
    const max=collection==='fast'?30:this.data.collection==='fast'?0:this.data.max
    this.setData({collection,max,current:0})
    this.refresh();homeTop()
  },
  selectRegion(e){
    const name=e.currentTarget.dataset.value
    this.setData({region:name==='全部'?'':name});this.refresh();homeTop()
  },
  toggleFilters(){this.setData({filtersOpen:!this.data.filtersOpen});this.refresh()},
  setLevel(e){
    const name=e.currentTarget.dataset.value
    this.setData({level:name==='不限'?'':name});this.refresh()
  },
  setTime(e){
    const max=Number(e.currentTarget.dataset.value)
    const collection=this.data.collection==='fast' && max!==30?'all':this.data.collection
    this.setData({max,collection});this.refresh()
  },
  swipe(e){this.setData({current:e.detail.current})},
  jump(e){this.setData({current:Number(e.currentTarget.dataset.index)})},
  draftInput(e){this.setData({draft:e.detail.value})},
  quickAdd(e){
    const name=e.currentTarget.dataset.name
    if(this.data.pantry.some(v=>kitchen.canon(v.name)===kitchen.canon(name))) return
    if(local.updateStock([{name,note:''}],'upsert'))this.refresh()
  },
  stage(items,source){
    if(!items.length){local.toast('请填写食材名称和数量');return}
    const stock=new Map(local.load().pantry.map(p=>[kitchen.canon(p.name),p]))
    const preview=items.map((v,i)=>{
      const old=stock.get(kitchen.canon(v.name))
      return {rowId:i,name:v.name,note:v.note||(old?old.note:''),old:old?'当前 '+(old.note||'已登记'):'新增'}
    })
    this.setData({review:preview,reviewSource:source,editIndex:-1,scanNote:''})
    homeTop()
  },
  parseDraft(){this.stage(kitchen.parseItems(this.data.draft),'手工录入')},
  example(){this.setData({draft:'西红柿2个，鸡蛋6个，鸡腿肉350克，米饭2碗'});this.parseDraft()},
  async photo(e){
    if(this.data.scanning)return
    const kind=e.currentTarget.dataset.kind
    if(!ai.enabled()){
      this.setData({scanNote:kind==='receipt'?'拍照识别尚未连接。可用手机相册提取小票文字，粘贴到下方核对。':'照片识别需连接模型服务。当前可以输入名称，或点下方常用食材。'})
      return
    }
    this.setData({scanning:true,scanNote:''})
    try{
      const result=await ai.photo(kind)
      if(!result.items.length)this.setData({scanNote:'没有识别到食材，请换一张清晰照片。'})
      else this.stage(result.items,kind==='receipt'?'小票识别':'食材照片')
    }catch(e){if(e.message!=='已取消')this.setData({scanNote:e.message||'图片识别失败，请重试。'})}
    finally{this.setData({scanning:false})}
  },
  reviewEdit(e){
    const {index,field}=e.currentTarget.dataset
    if(!['name','note'].includes(field))return
    const review=this.data.review.slice()
    review[index]=Object.assign({},review[index],{[field]:e.detail.value})
    this.setData({review})
  },
  dropRow(e){this.setData({review:this.data.review.filter((_,i)=>i!==Number(e.currentTarget.dataset.index))})},
  cancelReview(){this.setData({review:[],reviewSource:''})},
  confirmReview(){
    const rows=this.data.review
    const keys=rows.map(item=>kitchen.canon(item.name))
    if(!rows.length||keys.some(k=>!k)||new Set(keys).size!==rows.length){local.toast('请补全名称并合并重复食材');return}
    if(!local.updateStock(rows,'upsert'))return
    this.setData({review:[],draft:'',reviewSource:''})
    this.refresh();homeTop();local.toast('已更新 '+rows.length+' 种食材')
  },
  editStock(e){
    const index=Number(e.currentTarget.dataset.index)
    const item=this.data.pantry[index]
    this.setData({editIndex:index,editName:item.name,editNote:item.note})
  },
  editNameInput(e){this.setData({editName:e.detail.value})},
  editNoteInput(e){this.setData({editNote:e.detail.value})},
  cancelStock(){this.setData({editIndex:-1})},
  saveStock(){
    const s=local.load(), i=this.data.editIndex
    const name=this.data.editName.trim(),note=this.data.editNote.trim()
    if(!name||!s.pantry[i]){local.toast('请填写食材名');return}
    if(s.pantry.some((r,n)=>i!==n&&kitchen.canon(r.name)===kitchen.canon(name))){local.toast('食材已存在，请直接修改原记录');return}
    s.pantry[i]={name,note}
    if(local.save(s,'已更新食材')){this.cancelStock();this.refresh()}
  },
  usedUp(e){
    const name=e.currentTarget.dataset.name
    wx.showModal({title:'用完'+name+'了？',content:'从食材库移除后，菜谱匹配度会随之更新。',confirmText:'移除',confirmColor:'#d94821',
      success:res=>{if(res.confirm&&local.updateStock([{name}],'remove')){this.cancelStock();this.refresh()}}})
  },
  adjust(e){
    const {id,delta}=e.currentTarget.dataset,s=local.load()
    const n=s.cart[id]+Number(delta)
    if(!n||n<1||n>8)return
    s.cart[id]=n;local.save(s);this.refresh()
  },
  remove(e){
    const s=local.load()
    delete s.cart[e.currentTarget.dataset.id]
    local.save(s,'已移出采购单');this.refresh()
  },
  check(e){
    const key=e.currentTarget.dataset.key,s=local.load()
    s.checked=s.checked.includes(key)?s.checked.filter(v=>v!==key):s.checked.concat(key)
    local.save(s);this.refresh()
  },
  storeBought(){
    if(this.data.review.length || this.data.draft.trim()){local.toast('食材库还有待核对内容，请先处理');return}
    const rows=this.data.items.filter(v=>v.done&&!v.stocked)
    if(!rows.length){local.toast('已勾选食材均已登记');return}
    const prior=new Set()
    const list=[]
    rows.forEach(r=>{
      const key=kitchen.canon(r.name)
      if(prior.has(key))return
      prior.add(key);list.push({name:r.name,note:''})
    })
    this.setData({draft:'',review:[]})
    this.switchTo('pantry')
    this.stage(list,'采购单 · 仅登记名称，可补实际数量')
  },
  clearList(){
    wx.showModal({title:'清空采购单？',content:'将移除采购单的菜品和勾选记录。食材库和我的菜会保留。',confirmText:'清空',confirmColor:'#df4d25',
      success:res=>{if(!res.confirm)return;const s=local.load();s.cart={};s.checked=[];local.save(s);this.refresh();homeTop()}})
  },
  onShareAppMessage(){return {title:'一口世界 · 用家里的食材，做世界各地的菜',path:'/pages/home/home',imageUrl:'/assets/food/paella-wide.jpg'}}
})
