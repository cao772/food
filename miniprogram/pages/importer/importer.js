const local=require('../../utils/local.js')
const post=require('../../utils/post.js')
const ai=require('../../utils/ai.js')
const photos=require('../../utils/photos.js')
const journal=require('../../utils/journal.js')
const fields=['source','name','country','minutes','ingredients','steps','tip','intro','flavor','tagText','occasion','benefit','pair']
const goTop=()=>wx.pageScrollTo({scrollTop:0,duration:0})
const shotList=data=>({cover:data.cover,stepPhotos:data.sections.map(s=>s.photo)})
const numbered=(s,key)=>({key,title:s.title||'',text:s.text||'',photo:s.photo||''})
const dataset=e=>e.currentTarget.dataset

Page({
  data:{
    top:0,nav:46,stage:'source',online:false,usb:false,busy:false,error:'',editId:'',isSample:false,
    source:'',name:'',country:'',minutes:'',ingredients:'',steps:'',tip:'',intro:'',flavor:'',
    tagText:'',occasion:'',benefit:'',pair:'',level:'家常',levels:['入门','家常','进阶'],more:false,
    cover:'',sections:[numbered({},1)],mains:[],review:null,portions:[],directions:[],
    hasDraft:false,fromText:false,fromSource:false,dirty:false
  },
  onLoad(query={}) {
    this.count=1
    const manual=query.mode==='manual' || query.mode==='sample' || !!query.id
    this.setData(Object.assign({},local.navbar(),{online:ai.enabled(),usb:!!wx.usbConnected,stage:manual?'edit':'source',fromSource:!manual}))
    if(query.id){
      const item=local.load().custom.find(r=>r.id===query.id)
      if(!item){local.toast('没有找到这份私房菜谱');wx.navigateBack();return}
      if(!local.canEdit(item)){local.toast('本机相册尚未就绪，请稍后再试');wx.navigateBack();return}
      this.fill(Object.assign(journal.fromRecipe(local.withPhotos(item)),{editId:item.id,hasDraft:true}))
    }else if(query.mode==='sample'){
      this.fill(Object.assign({},journal.sample,{isSample:true,hasDraft:true}))
      this.preview()
    }
  },
  onUnload(){this.left=true;if(!this.saving)photos.release(shotList(this.data))},
  fill(values){
    const rows=values.sections && values.sections.length?values.sections:[{}]
    this.setData(Object.assign({},values,{sections:rows.map(s=>numbered(s,++this.count)),error:'',review:null,directions:[]}))
  },
  changed(patch){
    this.setData(Object.assign({dirty:true,hasDraft:true,error:''},patch))
  },
  input(e){
    const field=dataset(e).field
    if(!fields.includes(field)||this.data.busy)return
    const value=e.detail.value
    if(field==='source'){this.setData({source:value,error:''});return}
    this.changed({[field]:value})
  },
  example(){if(!this.data.busy)this.setData({source:post.example,error:''})},
  stage(name){this.setData({stage:name,error:''});goTop()},
  manual(){if(!this.data.busy)this.stage('edit')},
  back(){
    if(this.data.busy)return
    if(this.data.stage==='review')return this.stage('edit')
    if(this.data.stage==='edit' && this.data.fromSource)return this.stage('source')
    if(!this.data.dirty){wx.navigateBack();return}
    wx.showModal({title:'离开这份菜谱？',content:'还没有保存的图文修改会丢失。',confirmText:'离开',cancelText:'继续写',
      success:r=>{if(r.confirm)wx.navigateBack()}})
  },
  warn(msg){this.setData({error:msg});goTop()},
  toggleMore(){this.setData({more:!this.data.more})},
  setLevel(e){this.changed({level:dataset(e).value})},
  stepInput(e){
    const {index,field}=dataset(e)
    if(this.data.busy || !['title','text'].includes(field) || !this.data.sections[index])return
    const sections=this.data.sections.slice()
    sections[index]=Object.assign({},sections[index],{[field]:e.detail.value})
    this.changed({sections})
  },
  addStep(){
    if(this.data.busy)return
    if(this.data.sections.length>=50){local.toast('最多写 50 步');return}
    this.changed({sections:this.data.sections.concat(numbered({},++this.count))})
  },
  moveStep(e){
    if(this.data.busy)return
    const from=Number(dataset(e).index),to=from+Number(dataset(e).delta)
    const sections=this.data.sections.slice()
    if(!sections[to]||!sections[from])return
    const row=sections.splice(from,1)[0]
    sections.splice(to,0,row)
    this.changed({sections})
  },
  deleteStep(e){
    if(this.data.busy)return
    const i=Number(dataset(e).index),s=this.data.sections[i]
    if(!s)return
    const remove=()=>{
      const sections=this.data.sections.filter(row=>row.key!==s.key)
      photos.release({cover:s.photo})
      this.changed({sections:sections.length?sections:[numbered({},++this.count)]})
    }
    if(!s.text&&!s.photo&&!s.title)return remove()
    wx.showModal({title:'移除第 '+(i+1)+' 步？',content:'这一步的文字和配图将一并移除。',confirmText:'移除',success:r=>{if(r.confirm)remove()}})
  },
  setPhoto(index,path){
    if(index===-1){
      photos.release({cover:this.data.cover})
      this.changed({cover:path})
    }else{
      const sections=this.data.sections.slice()
      if(!sections[index])return
      photos.release({cover:sections[index].photo})
      sections[index]=Object.assign({},sections[index],{photo:path})
      this.changed({sections})
    }
  },
  async choose(e){
    if(this.data.busy)return
    const index=Number(dataset(e).index)
    this.setData({busy:true,error:''})
    try{
      const path=await photos.pick()
      if(!this.left)this.setPhoto(index,path)
      else photos.release({cover:path})
    }catch(err){if(!this.left && err.message!=='已取消')this.warn(err.message||'请重新选一张照片。')}
    finally{if(!this.left)this.setData({busy:false})}
  },
  clearPhoto(e){if(!this.data.busy)this.setPhoto(Number(dataset(e).index),'')},
  zoom(e){
    const index=Number(dataset(e).index)
    const shots=shotList(this.data)
    photos.preview(index===-1?shots.cover:shots.stepPhotos[index],photos.files(shots))
  },
  async extract(e){
    if(this.data.busy)return
    const kind=dataset(e).kind
    if(kind!=='local'&&!this.data.online)return
    if(this.data.hasDraft && this.data.dirty){
      const ok=await new Promise(resolve=>wx.showModal({title:'替换未保存的菜谱？',content:'重新提取会替换当前草稿和配图。',confirmText:'重新提取',success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
      if(!ok||this.left)return
    }
    const text=this.data.source
    this.setData({busy:true,error:''})
    try{
      const v=kind==='photo'?await ai.photo('post'):kind==='online'?await ai.parsePost(post.sourceText(text)):post.parsePost(text)
      if(this.left)return
      photos.release(shotList(this.data))
      this.fill({
        name:v.name||'',country:v.country||'',minutes:String(v.minutes||''),ingredients:v.ingredients||'',
        steps:v.steps||'',tip:v.tip||'',sections:journal.splitSteps(v.steps||''),mains:[],
        cover:'',tagText:'',intro:'',flavor:'',level:'家常',occasion:'',benefit:'',pair:'',
        hasDraft:true,fromText:true,dirty:true
      })
      this.stage('edit')
    }catch(err){if(!this.left&&err.message!=='已取消')this.warn(err.message||'提取失败，可改用手动填写。')}
    finally{if(!this.left)this.setData({busy:false})}
  },
  preview(){
    if(this.data.busy)return
    try{
      const r=journal.recipe(this.data)
      this.setData({review:r,portions:journal.portions(r),
        directions:r.steps.map(([title,text],index)=>({title,text,index,photo:r.stepPhotos[index]}))})
      this.stage('review')
    }catch(err){this.warn(err.message||'请核对内容后再试。')}
  },
  toggleMain(e){
    if(this.data.busy)return
    const r=this.data.review, item=this.data.portions[dataset(e).index]
    if(!r||!item)return
    const mains=item.main?r.mains.filter(n=>n!==item.name):r.mains.concat(item.name)
    if(!mains.length){local.toast('至少保留一种主料');return}
    const review=Object.assign({},r,{mains})
    this.changed({mains,review,portions:journal.portions(review)})
  },
  async save(){
    const {stage,review,editId}=this.data
    if(stage!=='review'||this.data.busy||this.saving||!review)return
    this.saving=true
    this.setData({busy:true,error:''})
    try{
      const saved=photos.valid(review)?local.saveRecipe(review,editId):await local.saveWithPhotos(review,editId)
      if(saved){
        if(this.left)return
        if(editId){wx.navigateBack();return}
        local.showTab(this.data.fromText?'recipes':'own')
        return
      }
      if(!this.left)this.warn('暂时没能保存，草稿还在。请检查可用空间或尝试更小的照片。')
    }catch(err){if(!this.left)this.warn('未能保存，草稿还在。请核对内容后再试。')}
    this.saving=false
    if(!this.left)this.setData({busy:false})
  }
})
