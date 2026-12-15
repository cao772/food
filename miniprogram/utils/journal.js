// 手账保存为普通私房菜，图片和步骤按同一顺序存储。旧的纯文字菜谱可以直接编辑。
const post=require('./post.js')
const kitchen=require('./kitchen.js')
const path=n=>'/assets/journal/'+n+'.jpg'
const sample={
  name:'草莓酸奶吐司', country:'自家厨房', minutes:'10', level:'入门',
  cover:path(0), intro:'周末醒得早，把草莓切开，给刚烤好的吐司铺一层厚厚的酸奶。',
  ingredients:'厚吐司 2片\n草莓 8颗\n浓稠酸奶 100克\n蜂蜜 1茶匙\n薄荷叶 4片',
  flavor:'清甜微酸', tagText:'早餐、快手、甜点', occasion:'周末早餐', benefit:'平底锅就能做',
  mains:['厚吐司','草莓','浓稠酸奶'],pair:'配一杯温牛奶，或者一壶淡淡的红茶。',
  tip:'酸奶选浓稠的，吐司稍微放凉再抹，边缘就能保持酥脆。',
  sections:[
    {title:'把草莓切开',text:'草莓洗净，轻轻吸干表面的水，再去蒂、对半切开。薄荷叶洗净备用。',photo:path(1)},
    {title:'烤吐司，抹酸奶',text:'平底锅不用放油，小火把吐司两面烘到微微金黄。稍晾一会儿，用勺背铺上浓稠酸奶。',photo:path(2)},
    {title:'摆好草莓，淋上蜂蜜',text:'两片吐司上各铺一半草莓，淋一点蜂蜜，再点缀两片薄荷叶。趁吐司还脆，开吃吧。',photo:path(3)}
  ]
}
const limits={intro:180,flavor:14,occasion:20,benefit:20,pair:140}
function fromRecipe(r){
  return {
    name:r.name,country:r.country,minutes:String(r.minutes),level:r.level,cover:r.cover||'',
    intro:r.intro||'',flavor:r.flavor,tagText:r.tags.filter(n=>n!=='私房菜').join('、'),
    tip:r.tip||'',occasion:r.occasion||'',benefit:r.benefit||'',pair:r.pair||'',mains:r.mains||[],
    ingredients:r.ingredients.map(([n,q,u])=>n+' '+(q||'')+u).join('\n'),
    sections:r.steps.map(([title,text],i)=>({title:title==='第 '+(i+1)+' 步'?'':title,text,photo:(r.stepPhotos||[])[i]||''}))
  }
}
function splitSteps(value){
  return post.stepLines(value).map(body=>{
    const parts=body.match(/^([^：:]{1,12})[：:]\s*(.+)$/)
    return {title:parts?parts[1]:'',text:parts?parts[2]:body,photo:''}
  })
}
function recipe(form){
  const r=post.makeRecipe(form)
  if(form.editId)r.id=form.editId
  for (const key of Object.keys(limits)) {
    const value=String(form[key]||'').trim()
    if(value.length>limits[key])throw Error('请精简简介、场景或搭配说明')
    if(value)r[key]=value
  }
  r.level=['入门','家常','进阶'].includes(form.level)?form.level:'家常'
  const tags=Array.from(new Set(String(form.tagText||'').split(/[\s#，,、]+/).filter(v=>v && v!=='私房菜')))
  if(tags.length>6 || tags.some(v=>v.length>10))throw Error('最多写 6 个标签，每个不超过 10 字')
  r.tags=tags.concat('私房菜')
  const names=r.ingredients.map(row=>row[0])
  const chosen=(form.mains||[]).filter(n=>names.includes(n))
  if(chosen.length && chosen.length===form.mains.length)r.mains=chosen
  else r.mains=kitchen.meta(r).mains
  if(JSON.stringify(r).length>12000)throw Error('这份菜谱太长了，请精简一点再保存')
  r.cover=form.cover||''
  r.stepPhotos=form.sections.map(s=>s.photo||'')
  return r
}
function portions(r){
  return r.ingredients.map(([name,num,unit])=>({name,amount:num?num+' '+unit:unit,main:r.mains.includes(name)}))
}
module.exports={sample,fromRecipe,splitSteps,recipe,portions}
