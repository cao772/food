const book=require('../../utils/book.js')
const local=require('../../utils/local.js')
const kitchen=require('../../utils/kitchen.js')
const photos=require('../../utils/photos.js')
const {pair}=require('../../utils/pair.js')
function top(){wx.pageScrollTo({scrollTop:0,duration:0})}

Page({
  data:{
    photosEnabled:false,personalCover:false,hasCover:false,credit:'',photoCount:0,
    plate:null,lead:[],readingEnabled:false,top:0,nav:46,recipe:null,pic:'',people:2,listed:0,liked:false,stamped:false,
    ingredients:[],step:0,steps:[],labels:[],cooking:false,done:false,showItems:false,
    meta:{},match:{},haveText:'',missingText:'',extraText:'',inventorySize:0,own:false,count:0,partner:null
  },
  onLoad(query){
    const state=local.load()
    const r=book.byId(query.id)
    if(!r){local.showTab('explore');return}
    this.setData(Object.assign(local.navbar(),{readingEnabled:!!wx.showReading}))
    this.present(r,state.cart[r.id]||2)
    this.sync()
  },
  present(r,people){
    this.activeRecipe=r
    const own=/^mine\d+$/.test(r.id)
    const meta=kitchen.meta(r)
    const labels=own ? [r.occasion,r.benefit].concat(r.tags).filter(t=>t && t!=='私房菜') : []
    const steps=r.steps.map(([title,body],i)=>({
      num:i+1,title,body,photo:'',
      named:!!title && !/^第\s*\d+\s*步$/.test(title),
      percent:Math.round((i+1)*100/r.steps.length)
    }))
    this.setData({recipe:r,people,steps,meta,own,
      labels:Array.from(new Set(labels.length?labels:[meta.occasion,meta.benefit])),
      step:Math.min(this.data.step,steps.length-1)})
    this.refreshPhotos()
  },
  editOwn(){
    if(!this.data.own)return
    if(!local.canEdit(this.data.recipe)){local.toast('本机相册尚未就绪，请稍后再试');return}
    if(getCurrentPages().length>=10){local.toast('请先返回上一道菜');return}
    wx.navigateTo({url:'/pages/importer/importer?mode=manual&id='+this.data.recipe.id})
  },
  reading(){
    if(wx.showReading && !this.data.own)wx.showReading(this.data.recipe.name)
  },
  refreshPhotos(){
    const {recipe:r,meta,steps,own}=this.data
    if(!r)return
    // 旧版 Android 图片通过本机图库按序号读取，手账配图则由菜谱自己管理。
    const personal=slot=>!!(wx.personalPhoto && wx.personalPhoto(r.id,String(slot)))
    const next=steps.map(t=>({...t,photo:local.imageFor(r.id,t.num),privatePhoto:!own && personal(t.num)}))
    const c=wx.gallery && wx.gallery[r.id] && wx.gallery[r.id].cover
    const personalCover=!own && personal('cover')
    this.setData({
      steps:next,pic:local.cover(r.id),plate:local.plate(r,meta.mains),
      photosEnabled:!own && !!wx.setPersonalPhoto,personalCover,hasCover:!!local.imageFor(r.id),
      photoCount:next.filter(t=>t.photo).length,
      credit:personalCover?'我的照片 · 仅本机':c?'成品参考 · '+c.author+' · '+c.license:''
    })
  },
  async putPhoto(e){
    const slot=String(e.currentTarget.dataset.slot)
    if(!this.data.photosEnabled || this.picking)return
    this.picking=true
    try {
      await wx.setPersonalPhoto(this.data.recipe.id,slot)
      local.toast('照片已保存在本机')
    } catch(err) { if(err.message!=='已取消')local.toast(err.message||'未能保存照片') }
    finally { this.picking=false }
  },
  removePhoto(e){
    if(!this.data.photosEnabled || !wx.removePersonalPhoto)return
    const slot=String(e.currentTarget.dataset.slot)
    const id=this.data.recipe.id
    wx.showModal({title:'移除我的照片？',content:'这张本机配图将被删除。内置图片不受影响。',confirmText:'移除',
      success:res=>{if(res.confirm)wx.removePersonalPhoto(id,slot).catch(err=>local.toast(err.message))}})
  },
  viewPhoto(e){
    const slot=String(e.currentTarget.dataset.slot)
    const {recipe:r,own}=this.data, key=local.imageFor(r.id,slot)
    if(!key)return
    if(own){
      photos.preview(key,photos.files(local.withPhotos(book.byId(r.id))))
      return
    }
    if(!wx.viewPhoto)return
    const credit=wx.gallery && wx.gallery[r.id] && wx.gallery[r.id][slot]
    const title=slot==='cover'?r.name:'第 '+slot+' 步 · '+r.steps[Number(slot)-1][0]
    wx.viewPhoto(key,title,credit,!!(wx.personalPhoto && wx.personalPhoto(r.id,slot)))
  },
  amounts(people,s){
    const stock=new Map(s.pantry.map(p=>[kitchen.canon(p.name),p]))
    const ingredients=book.ingredients(this.data.recipe.id,people).map(v=>{
      const current=stock.get(kitchen.canon(v.name))
      return Object.assign({},v,{stocked:!!current,stockNote:current?current.note:''})
    })
    const lead=ingredients.filter(v=>this.data.meta.mains.includes(v.name)).slice(0,3)
    return {ingredients,lead}
  },
  sync(){
    const r=this.data.recipe
    if(!r)return
    const s=local.load()
    const score=kitchen.match(r,s.pantry)
    const format=values=>values.map(kitchen.canon).join('、')
    const pick=pair(r,s.cooked.map(book.byId),s.pantry)
    if(pick){
      const partner=book.byId(pick.id)
      pick.pic=local.thumb(pick.id)
      pick.plate=local.plate(partner,kitchen.meta(partner).mains)
    }
    this.setData({
      liked:s.favorites.includes(r.id),stamped:s.cooked.includes(r.id),count:s.cookLog[r.id]||0,
      listed:s.cart[r.id]||0,match:score,haveText:format(score.have),missingText:format(score.missing),
      extraText:format(score.extra),inventorySize:s.pantry.length,...this.amounts(this.data.people,s),
      partner:pick
    })
  },
  back(){
    if(this.data.cooking||this.data.done){
      this.setData({cooking:false,done:false,showItems:false});this.awake(false);top();return
    }
    if(getCurrentPages().length>1)wx.navigateBack()
    else local.showTab('explore')
  },
  like(){this.setData({liked:local.favorite(this.data.recipe.id)})},
  adjust(e){
    const people=this.data.people+Number(e.currentTarget.dataset.delta)
    if(people<1||people>8)return
    this.setData({people,...this.amounts(people,local.load())})
  },
  add(){
    const {recipe,people,listed}=this.data
    if(listed===people){local.showTab('list');return}
    const s=local.load()
    s.cart[recipe.id]=people
    if(local.save(s,listed?'已更新采购人数':'已加入采购单'))this.setData({listed:people})
  },
  pantry(){local.showTab('pantry')},
  showPair(){
    const p=this.data.partner
    if(!p)return
    if(getCurrentPages().length>7){local.toast('请先返回上一道菜');return}
    wx.navigateTo({url:'/pages/detail/detail?id='+p.id})
  },
  awake(value){if(wx.setKeepScreenOn)wx.setKeepScreenOn({keepScreenOn:value,fail(){}})},
  onHide(){if(this.data.cooking)this.awake(false)},
  onShow(){
    // 从编辑页返回时，按不变的菜谱 ID 读取新版，保留当前选定的人份。
    if(this.data.own){
      const fresh=book.byId(this.data.recipe.id)
      if(!fresh){local.showTab('own');return}
      if(fresh!==this.activeRecipe)this.present(fresh,this.data.people)
      else this.refreshPhotos()
    }else this.refreshPhotos()
    this.sync()
    if(this.data.cooking)this.awake(true)
  },
  onUnload(){this.awake(false)},
  start(e){
    const step=Number(e.currentTarget.dataset.step)||0
    this.setData({cooking:true,done:false,step,showItems:false})
    this.awake(true);top()
  },
  showIngredients(){this.setData({showItems:!this.data.showItems})},
  prev(){
    if(this.data.step>0)this.setData({step:this.data.step-1,showItems:false})
    top()
  },
  next(){
    const {step,steps}=this.data
    if(step+1<steps.length)this.setData({step:step+1,showItems:false})
    else this.finish()
    top()
  },
  finish(){
    if(!local.stamp(this.data.recipe.id))return
    this.setData({cooking:false,done:true,showItems:false})
    this.sync();this.awake(false);top()
  },
  already(){
    wx.showModal({title:'这道菜你做过了？',content:'确认后会点亮菜卡，收进“我会的菜”。不会自动扣减食材。',confirmText:'做过了',confirmColor:'#50765b',
      success:res=>{if(res.confirm)this.finish()}})
  },
  unstamp(){
    const r=this.data.recipe
    wx.showModal({title:'移出“我会的菜”？',content:'将清除这道菜的 '+this.data.count+' 次打卡记录。菜谱和收藏会保留。',confirmText:'撤销',confirmColor:'#df4d25',
      success:res=>{
        if(!res.confirm)return
        const s=local.load()
        s.cooked=s.cooked.filter(id=>id!==r.id)
        if(local.save(s))this.sync()
      }})
  },
  deleteOwn(){
    if(!this.data.own)return
    wx.showModal({title:'删除这份私房菜谱？',content:'菜谱和对应的收藏、采购项、打卡将从本机删除，无法撤销。',confirmText:'删除',confirmColor:'#df4d25',
      success:async res=>{
        const id=this.data.recipe.id
        if(!res.confirm || !local.removeRecipe(id))return
        if(wx.removeDishPhotos)try{await wx.removeDishPhotos(id)}catch(_){local.toast('本机配图清理失败')}
        local.showTab('own')
      }})
  },
  learned(){local.showTab('learned')},
  passport(){local.showTab('passport')},
  onShareAppMessage(){
    const r=this.data.recipe
    // 私房菜分享仅展示应用入口，显式给出公共封面，避免带出当前页面截图。
    if(!r||this.data.own)return {title:'一口世界 · 发现新菜',path:'/pages/home/home',imageUrl:'/assets/food/paella-wide.jpg'}
    const imageUrl=this.data.hasCover?'/assets/food/paella-wide.jpg':this.data.pic
    return {title:r.name+' · '+r.country+'家常风味',path:'/pages/detail/detail?id='+r.id,imageUrl}
  }
})
