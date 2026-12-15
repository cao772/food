'use strict'
// 实际使用私房菜存储与详情页事件，覆盖已保存菜谱再次编辑后的图文和打卡联动。
const assert=require('node:assert/strict')
const local=require('../miniprogram/utils/local.js')
const {makeRecipe}=require('../miniprogram/utils/post.js')
const clone=value=>JSON.parse(JSON.stringify(value))
const e=dataset=>({currentTarget:{dataset}})
const storage={},gallery=[],routes=[]
let config,awake=false
global.Page=p=>{config=p}
global.getCurrentPages=()=>[{},{}]
global.wx={
  env:{USER_DATA_PATH:'wxfile://usr'},
  getStorageSync:key=>storage[key] && clone(storage[key]),
  setStorageSync(key,value){storage[key]=clone(value)},
  navigateTo:({url})=>routes.push(url),
  previewImage:({current,urls})=>gallery.push({current,urls}),
  setKeepScreenOn({keepScreenOn}){awake=keepScreenOn},
  getFileSystemManager:()=>({unlink:o=>o.success()}),
  showToast(){},pageScrollTo(){}
}
require('../miniprogram/pages/detail/detail.js')
function detail(id){
  const p={...config,data:clone(config.data),setData(change){Object.assign(this.data,clone(change))}}
  p.onLoad({id});p.onShow()
  return p
}
const cover='wxfile://usr/onebite-c1.jpg',first='wxfile://usr/onebite-s1.jpg',last='wxfile://usr/onebite-s3.jpg'
const original=makeRecipe({name:'蓝莓酸奶杯',country:'自家厨房',minutes:'10',ingredients:'酸奶 200 克\n蓝莓 50 克',
  steps:'准备水果：蓝莓洗净沥水\n把酸奶分装在杯子里\n点缀：蓝莓放在上面'})
Object.assign(original,{cover,stepPhotos:[first,'',last],occasion:'早餐',tags:['私房菜','早餐','周末'],flavor:'微酸',level:'入门',
  intro:'清晨的小甜点。',tip:'吃之前再放蓝莓。'})
assert.ok(local.saveRecipe(original))
const page=detail(original.id)
assert.equal(page.data.pic,cover)
assert.deepEqual(page.data.steps.map(s=>s.photo),[first,'',last])
assert.deepEqual(page.data.labels,['早餐','周末'])
assert.equal(page.onShareAppMessage().path,'/pages/home/home')
assert.equal(page.onShareAppMessage().imageUrl,'/assets/food/paella-wide.jpg')
page.viewPhoto(e({slot:'cover'}))
page.viewPhoto(e({slot:'2'}))
page.viewPhoto(e({slot:'3'}))
assert.deepEqual(gallery,[{current:cover,urls:[cover,first,last]},{current:last,urls:[cover,first,last]}])
assert.equal(page.data.cooking,false)
page.like();page.adjust(e({delta:1}));page.add();page.adjust(e({delta:1}))
page.start(e({step:'2'}))
assert.ok(awake)
assert.equal(page.data.steps[page.data.step].photo,last)
page.prev()
assert.equal(page.data.steps[page.data.step].photo,'')
page.next();page.next()
assert.equal(awake,false)
assert.equal(page.data.count,1)
page.back();page.editOwn()
assert.equal(routes[0],'/pages/importer/importer?mode=manual&id='+original.id)
page.onHide()
// 模拟编辑后，合并步骤、修改封面、重排两张图片并调整食材用量。
const edited={...original,cover:last,stepPhotos:[first,cover],name:'周末蓝莓酸奶杯',tags:['轻食'],
  steps:[['洗蓝莓','冲洗后沥干。'],['装杯','酸奶分装后铺上蓝莓。']],ingredients:[['酸奶',240,'克'],['蓝莓',50,'克']]}
assert.ok(local.saveRecipe(edited,original.id))
page.onShow()
assert.equal(page.data.recipe.name,edited.name)
assert.deepEqual(page.data.labels,['早餐','轻食'])
assert.equal(page.data.pic,last)
assert.deepEqual(page.data.steps.map(s=>s.photo),[first,cover])
assert.equal(page.data.steps[1].title,'装杯')
assert.equal(page.data.people,4)
assert.equal(page.data.ingredients[0].amount,'480 克')
assert.equal(page.data.listed,3)
assert.ok(page.data.stamped && page.data.liked)
assert.equal(page.data.count,1)
page.viewPhoto(e({slot:'2'}))
assert.deepEqual(gallery[2],{current:cover,urls:[last,first,cover]})
page.start(e({step:0}));page.next()
assert.equal(page.data.steps[page.data.step].photo,cover)
page.next()
assert.equal(page.data.count,2)
const builtin=detail('teriyaki')
builtin.editOwn()
builtin.viewPhoto(e({slot:'cover'}))
assert.equal(routes.length,1)
assert.equal(gallery.length,3)

// Android 画廊内置图、旧版独立照片槽与新手账在同一详情页共存。
const androidPhotos=new Map(), full=[], reading=[]
const attribution={author:'示例',license:'CC0',key:'/photos/teriyaki-cover.webp'}
Object.assign(global.wx,{
  personalPhoto:(id,slot)=>androidPhotos.get(id+'/'+slot)||'',
  setPersonalPhoto:async(id,slot)=>androidPhotos.set(id+'/'+slot,'/private/'+id+'/'+slot+'/3'),
  gallery:{teriyaki:{cover:attribution,1:{...attribution,key:'/photos/teriyaki-1.webp'}}},
  viewPhoto:(key,title,credit,personal)=>full.push({key,title,credit,personal}),
  showReading:query=>reading.push(query)
})
const shared=detail('teriyaki')
assert.equal(shared.data.pic,attribution.key)
assert.equal(shared.data.photoCount,1)
assert.match(shared.data.credit,/示例/)
shared.viewPhoto(e({slot:'cover'}))
assert.deepEqual(full[0],{key:attribution.key,title:shared.data.recipe.name,credit:attribution,personal:false})
shared.reading()
assert.deepEqual(reading,[shared.data.recipe.name])
androidPhotos.set('teriyaki/1','/private/teriyaki/1/2')
shared.refreshPhotos()
assert.ok(shared.data.steps[0].privatePhoto)
shared.viewPhoto(e({slot:1}))
assert.equal(full[1].personal,true)
assert.equal(full[1].key,'/private/teriyaki/1/2')
const legacy={...original,id:'mine1'}
delete legacy.cover
delete legacy.stepPhotos
assert.ok(local.saveRecipe(legacy))
const oldPage=detail('mine1')
assert.match(oldPage.data.plate.art,/data:image\/svg/)
assert.equal(oldPage.data.photosEnabled,false)
assert.ok(oldPage.data.lead.length)
androidPhotos.set('mine1/cover','/private/mine1/cover/4')
androidPhotos.set('mine1/2','/private/mine1/2/5')
oldPage.refreshPhotos()
assert.equal(oldPage.data.pic,'/private/mine1/cover/4')
assert.equal(oldPage.data.plate,null)
assert.equal(oldPage.data.steps[1].photo,'/private/mine1/2/5')
oldPage.viewPhoto(e({slot:2}))
assert.equal(gallery.at(-1).current,'/private/mine1/2/5')
oldPage.editOwn()
assert.equal(routes.at(-1),'/pages/importer/importer?mode=manual&id=mine1')
assert.ok(local.saveRecipe({...original,id:'mine1'},'mine1'))
oldPage.onShow()
assert.equal(oldPage.data.pic,cover)
assert.deepEqual(oldPage.data.steps.map(s=>s.photo),[first,'',last])
oldPage.reading()
assert.equal(reading.length,1)
console.log('通过，已验证私房菜跟做与编辑、人数和打卡保持、画廊署名、Android 旧图及手账图优先级。')
