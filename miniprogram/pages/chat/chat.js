const local = require('../../utils/local.js')
const book = require('../../utils/book.js')
const kitchen = require('../../utils/kitchen.js')
const dialog = require('../../utils/dialog.js')
const ai = require('../../utils/ai.js')

function card({recipe:r, match:m}, state) {
  const extra = m.extra.length ? '，辅料另核对' : '，请核对用量'
  return {
    id:r.id, pic:local.thumb(r.id), name:r.name, minutes:r.minutes,
    pair:kitchen.meta(r).pair, full:m.percent===100,
    info:state.pantry.length ? '主料 '+m.percent+'%' : r.country,
    sub:m.missing.length ? (state.pantry.length ? '还缺 ' : '主料 ')+m.missing.join('、') : '主料已齐'+extra
  }
}

Page({
  data:{
    top:0, nav:46, online:false, usb:false, busy:false, draft:'', count:0, messages:[],
    prompts:['买了鸡蛋6个，西红柿2个', '今天能用家里的食材做什么？', '鸡蛋用完了'],
    shortcuts:['家里有什么', '用我会的菜搭配', '没做过的菜']
  },
  onLoad() {
    this.alive=true
    this.seq=0
    this.history=[]
    this.lastIds=[]
    this.setData(Object.assign(local.navbar(),{online:ai.enabled(),usb:!!wx.usbConnected,count:local.load().pantry.length}))
  },
  onShow() {
    this.visible=true
    this.setData({count:local.load().pantry.length})
  },
  onHide() { this.visible=false },
  onUnload() { this.alive=false },
  back() { wx.navigateBack() },
  edit(e) { this.setData({draft:e.detail.value}) },
  ask(e) { this.respond(e.currentTarget.dataset.prompt) },
  send(e) {
    const val=e && e.detail && e.detail.value
    this.respond(typeof val==='string' ? val : this.data.draft)
  },
  append(content) {
    const msg=Object.assign({key:++this.seq, user:false, text:'', cards:[], changes:[], pending:false},content)
    const messages=this.data.messages.concat(msg).slice(-32)
    this.setData({messages},()=>{
      if (this.alive && this.visible) wx.pageScrollTo({scrollTop:999999,duration:140})
    })
    return msg.key
  },
  expire() {
    if (!this.pending) return
    this.pending=null
    this.setData({messages:this.data.messages.map(m=>m.pending ?
      Object.assign({},m,{pending:false,status:'未执行'}) : m)})
  },
  cancel(e) {
    if (!this.pending || this.pending.key!==Number(e.currentTarget.dataset.key)) return
    this.expire()
    this.append({text:'已取消，食材库没有改动。'})
  },
  confirm(e) {
    const job=this.pending
    if (!job || job.key!==Number(e.currentTarget.dataset.key)) return
    if (JSON.stringify(local.load().pantry)!==job.snapshot) {
      this.expire()
      this.append({text:'食材库刚刚有变化，请重新告诉我要修改什么。'})
      return
    }
    if (!local.updateStock(job.items,job.mode)) return
    const state=local.load()
    this.pending=null
    this.setData({
      count:state.pantry.length,
      messages:this.data.messages.map(m=>m.pending ? Object.assign({},m,{pending:false,status:'已确认'}) : m)
    })
    const text=job.mode==='remove' ? '已移除'+job.items.map(v=>v.name).join('、')+'。' : '已更新'+job.items.length+' 种食材。'
    const ready=kitchen.rank(book.recipes,state.pantry,state.cooked,{favorites:state.favorites}).filter(row=>row.match.percent===100)
    this.append({
      text:text+(ready.length ? '这道菜的主料已登记齐全。' : '家里现在有 '+state.pantry.length+' 种食材。'),
      cards:ready.slice(0,1).map(row=>card(row,state))
    })
  },
  async respond(value) {
    if (this.data.busy) return
    const input=String(value||'').trim().slice(0,240)
    if (!input) return
    this.expire()
    this.setData({draft:''})
    this.append({user:true,text:input})
    const state=local.load()
    const plan=dialog.plan(input,state)
    if (plan.type==='change') {
      const key=this.append({pending:true,text:plan.text,changes:plan.changes})
      this.pending={key, items:plan.items, mode:plan.mode, snapshot:JSON.stringify(state.pantry)}
      return
    }
    if (plan.type==='reply' && !(plan.fallback && this.data.online)) {
      this.append({text:plan.text})
      return
    }
    let text=plan.text, rows=(plan.rows || []).slice(0,3)
    if (this.data.online) {
      this.setData({busy:true})
      // 指名菜和最近推荐优先进入上下文，保留本地时间和食材筛选。
      const pool=plan.rows || kitchen.rank(book.recipes,state.pantry,state.cooked,{favorites:state.favorites})
      const named=pool.filter(v=>input.includes(v.recipe.name))
      const followUp=plan.fallback || /这道|那个|刚才|前面|第一道|第二道|第三道|上一道|后面那道|上一个/.test(input)
      const last=(!named.length && followUp ? this.lastIds : []).map(id=>pool.find(v=>v.recipe.id===id)).filter(Boolean)
      const focus=Array.from(new Set(named.concat(last))).slice(0,2)
      const candidates=Array.from(new Set(focus.concat(pool))).slice(0,60)
      const choices=candidates.map(({recipe:r,match:m},i)=>{
        const c={id:r.id,name:r.name,country:r.country,minutes:r.minutes,missing:m.missing,percent:m.percent}
        if (focus.includes(candidates[i]) || (!focus.length && plan.rows && plan.rows.length<=2)) {
          const ingredients=r.ingredients.map(([n,q,u])=>n+(q||'')+u).join('、')
          c.details=('两人份 '+ingredients+'。'+r.steps.map(s=>s[1]).join(' ')+r.tip).slice(0,400)
        }
        return c
      })
      try {
        const answer=await ai.chat(input,state.pantry,choices,this.history)
        if (!this.alive) return
        const selection=answer.ids.map(id=>candidates.find(v=>v.recipe.id===id)).filter(Boolean)
        this.history=this.history.concat([{role:'user',content:input},{role:'assistant',content:answer.reply.slice(0,300)}]).slice(-8)
        if (selection.length) this.lastIds=selection.map(v=>v.recipe.id)
        else if (named.length) this.lastIds=named.map(v=>v.recipe.id)
        rows=selection
        text=answer.reply
      } catch (error) {
        if (!this.alive) return
        text=(error.message==='已取消' ? '已取消在线请求。' : '在线推荐暂不可用，已切回本地推荐。')+text
      } finally {
        if (this.alive) this.setData({busy:false})
      }
    }
    this.append({text,cards:rows.map(row=>card(row,state))})
  },
  open(e) {
    const id=e.currentTarget.dataset.id
    if (book.byId(id)) wx.navigateTo({url:'/pages/detail/detail?id='+id})
    else local.toast('这道菜已不在菜谱中')
  }
})
