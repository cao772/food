const local = require('../../utils/local.js')
const post = require('../../utils/post.js')
const ai = require('../../utils/ai.js')
const fields = ['source','name','country','minutes','ingredients','steps','tip']
const goTop = () => wx.pageScrollTo({ scrollTop:0, duration:0 })

Page({
  data:{
    top:0, nav:46, stage:'source', online:false, usb:false, busy:false, error:'',
    source:'', name:'', country:'', minutes:'', ingredients:'', steps:'', tip:'',
    review:null, portions:[], directions:[], hasDraft:false, fromText:false
  },
  onLoad(query) {
    this.setData(Object.assign({},local.navbar(), {
      online:ai.enabled(), usb:!!wx.usbConnected, stage:query && query.mode==='manual' ? 'edit' : 'source'
    }))
  },
  onUnload() { this.left = true },
  input(e) {
    const field=e.currentTarget.dataset.field
    if (!fields.includes(field) || this.data.busy) return
    const patch={[field]:e.detail.value,error:''}
    if (field!=='source') patch.hasDraft=true
    this.setData(patch)
  },
  example() {
    if (!this.data.busy) this.setData({source:post.example,error:''})
  },
  stage(name) {
    this.setData({stage:name,error:''})
    goTop()
  },
  manual() {
    if (!this.data.busy) this.stage('edit')
  },
  back() {
    if (this.data.stage==='review') this.stage('edit')
    else if (this.data.stage==='edit') this.stage('source')
    else wx.navigateBack()
  },
  warn(msg) {
    this.setData({error:msg})
    goTop()
  },
  async extract(e) {
    if (this.data.busy) return
    const kind=e.currentTarget.dataset.kind
    if (kind!=='local' && !this.data.online) return
    const text=this.data.source
    this.setData({busy:true,error:''})
    try {
      const values=kind==='photo' ? await ai.photo('post') :
        kind==='online' ? await ai.parsePost(post.sourceText(text)) : post.parsePost(text)
      if (this.left) return
      this.setData({
        name:values.name||'',country:values.country||'',minutes:String(values.minutes||''),
        ingredients:values.ingredients||'',steps:values.steps||'',tip:values.tip||'',
        hasDraft:true, fromText:true
      })
      this.stage('edit')
    } catch (err) {
      if (!this.left && err.message!=='已取消') this.warn(err.message||'提取失败，可改用手动填写。')
    } finally {
      if (!this.left) this.setData({busy:false})
    }
  },
  preview() {
    try {
      const recipe=post.makeRecipe(this.data)
      this.setData({
        review:recipe,
        portions:recipe.ingredients.map(([name,num,unit])=>({name,amount:num ? num+' '+unit : unit})),
        directions:recipe.steps.map(([title,text],index)=>({title,text,index}))
      })
      this.stage('review')
    } catch (err) { this.warn(err.message||'请核对内容后再试。') }
  },
  save() {
    if (this.data.stage!=='review' || this.saving || !this.data.review) return
    this.saving=true
    try {
      if (local.saveRecipe(this.data.review)) { local.showTab('recipes'); return }
      this.saving=false
      this.warn('未能保存，请检查菜名是否重复和本机的可用空间。')
    } catch (err) {
      this.saving=false
      this.warn('未能保存，草稿还在。请检查内容后再试。')
    }
  }
})
