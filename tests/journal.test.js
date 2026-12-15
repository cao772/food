'use strict'
// 走真实的页面事件与存储接口；相册、文件系统、导航在内存中模拟。
const assert=require('node:assert/strict')
const kitchen=require('../miniprogram/utils/kitchen.js')
const journal=require('../miniprogram/utils/journal.js')
const book=require('../miniprogram/utils/book.js')
const copy=x=>JSON.parse(JSON.stringify(x))
const event=(dataset,value)=>({currentTarget:{dataset},detail:{value}})
const state={},disk=new Map(),gallery=[],dialogs=[],notices=[]
let config,local,choose,confirm=true,writes=0,backs=0,full=false,requests=0
global.Page=page=>{config=page}
global.getCurrentPages=()=>[{route:'pages/home/home'},{}]
global.wx={
  env:{USER_DATA_PATH:'wxfile://usr'},
  getStorageSync(key){return state[key] && copy(state[key])},
  setStorageSync(key,data){
    if(full)throw Error('模拟存储空间不足')
    writes++
    state[key]=copy(data)
  },
  pageScrollTo(){},showToast({title}){notices.push(title)},
  showModal({title,success}){dialogs.push(title);success({confirm})},
  navigateBack(){backs++},
  request(){requests++;throw Error('手写菜谱不应调用在线服务')},
  chooseMedia(opts){
    assert.ok(opts.sourceType.includes('album'))
    assert.deepEqual(opts.mediaType,['image'])
    assert.equal(opts.count,1)
    choose=opts
  },
  getFileSystemManager(){
    return {
      saveFile({tempFilePath,filePath,success}){
        assert.ok(!disk.has(filePath))
        disk.set(filePath,tempFilePath)
        success({savedFilePath:filePath})
      },
      unlink({filePath,success}){disk.delete(filePath);success()}
    }
  },
  previewImage({current,urls}){gallery.push({current,urls})}
}
function restart(){
  for(const name of ['../miniprogram/utils/local.js','../miniprogram/pages/importer/importer.js']){
    delete require.cache[require.resolve(name)]
  }
  book.register([])
  local=require('../miniprogram/utils/local.js')
  require('../miniprogram/pages/importer/importer.js')
}
function page(query={mode:'manual'}){
  const p={...config,data:copy(config.data),setData(patch){Object.assign(this.data,copy(patch))}}
  p.onLoad(query)
  return p
}
const fill=(p,data)=>Object.entries(data).forEach(([field,value])=>p.input(event({field},value)))
const step=(p,index,field,value)=>p.stepInput(event({index,field},value))
const temp=name=>'wxfile://tmp/'+name+'.jpg'
async function photo(p,index,name){
  choose=null
  const task=p.choose(event({index:String(index)}))
  assert.ok(choose && p.data.busy)
  if(name)choose.success({tempFiles:[{tempFilePath:temp(name),size:5000}]})
  else choose.fail({errMsg:'chooseMedia:fail cancel'})
  await task
  assert.equal(p.data.busy,false)
}
async function run(){
  restart()
  const p=page()
  assert.equal(p.data.stage,'edit')
  assert.equal(p.data.sections.length,1)
  fill(p,{name:'雨天的小番茄',country:'中国',minutes:'12',
    ingredients:'小番茄 10个；黄瓜 1根\n盐 少许',tip:'最后再撒盐。',intro:'窗边的午饭。',
    flavor:'酸甜',tagText:'午餐、清爽 #午餐',occasion:'周末',benefit:'不用开火',pair:'配一碗面。'})
  p.setLevel(event({value:'入门'}))
  await photo(p,-1,'cover')
  await photo(p,-1,null)
  assert.equal(p.data.cover,temp('cover'))
  assert.equal(p.data.error,'')
  const mix='轻轻拌匀；静置 1.5 分钟。\n再撒少许盐;立即装盘。'
  step(p,0,'title','调味')
  step(p,0,'text',mix)
  await photo(p,0,'mix')
  p.addStep()
  step(p,1,'text','洗净，切成小块。')
  await photo(p,1,'cut')
  const keys=p.data.sections.map(row=>row.key)
  p.moveStep(event({index:'1',delta:'-1'}))
  p.moveStep(event({index:'0',delta:'-1'}))
  assert.deepEqual(p.data.sections.map(row=>row.key),keys.reverse())
  assert.deepEqual(p.data.sections.map(row=>row.photo),[temp('cut'),temp('mix')])
  p.addStep()
  p.preview()
  assert.equal(p.data.stage,'edit')
  assert.match(p.data.error,/第 3 步/)
  p.deleteStep(event({index:2}))
  assert.equal(dialogs.length,0)
  confirm=false
  p.deleteStep(event({index:1}))
  assert.equal(dialogs.length,1)
  assert.equal(p.data.sections.length,2)
  p.back()
  assert.equal(backs,0)
  p.preview()
  assert.equal(p.data.stage,'review')
  assert.deepEqual(p.data.review.steps,[['第 1 步','洗净，切成小块。'],['调味',mix]])
  assert.deepEqual(p.data.directions.map(r=>[r.text,r.photo]),[
    ['洗净，切成小块。',temp('cut')],[mix,temp('mix')]])
  assert.equal(p.data.review.level,'入门')
  assert.deepEqual(p.data.review.tags,['午餐','清爽','私房菜'])
  assert.deepEqual(p.data.review.mains,['小番茄','黄瓜'])
  assert.equal(kitchen.match(p.data.review,['圣女果']).percent,50)
  p.toggleMain(event({index:1}))
  assert.equal(kitchen.match(p.data.review,['圣女果']).percent,100)
  p.toggleMain(event({index:0}))
  assert.match(notices.at(-1),/至少/)
  assert.deepEqual(p.data.review.mains,['小番茄'])
  p.toggleMain(event({index:1}))
  assert.deepEqual(p.data.review.mains,['小番茄','黄瓜'])
  p.toggleMain(event({index:1}))
  p.back()
  p.preview()
  assert.deepEqual(p.data.portions.map(r=>r.main),[true,false,false])
  p.zoom(event({index:0}))
  assert.deepEqual(gallery[0],{current:temp('cut'),urls:['cover','cut','mix'].map(temp)})
  assert.equal(disk.size+writes,0)

  // 存储不足后可在原预览上重试，连点保存只写入一份。
  full=true
  await p.save()
  assert.ok(p.data.error && !p.data.busy)
  assert.equal(p.data.stage,'review')
  assert.equal(disk.size+writes+backs,0)
  full=false
  await Promise.all([p.save(),p.save()])
  assert.equal(writes,1)
  assert.equal(backs,1)
  assert.equal(local.takeTab(),'own')
  assert.equal(disk.size,3)
  p.onUnload()
  restart()
  const saved=local.load().custom[0]
  assert.match(saved.id,/^mine\d+$/)
  assert.equal(local.cover(saved.id),saved.cover)
  assert.equal(disk.get(saved.cover),temp('cover'))
  assert.deepEqual(saved.stepPhotos.map(path=>disk.get(path)),['cut','mix'].map(temp))
  assert.equal(saved.steps[1][1],mix)
  assert.deepEqual(saved.mains,['小番茄'])
  assert.deepEqual(local.load().cooked,[])
  assert.ok(local.stamp(saved.id) && local.stamp(saved.id) && local.favorite(saved.id))

  const edit=page({mode:'manual',id:saved.id})
  assert.equal(edit.data.sections[0].title,'')
  assert.equal(edit.data.sections[1].text,mix)
  assert.equal(edit.data.cover,saved.cover)
  assert.deepEqual(edit.data.sections.map(row=>row.photo),saved.stepPhotos)
  assert.deepEqual(edit.data.mains,saved.mains)
  for(const k of ['name','level','intro','country','tip','occasion','benefit','flavor','pair']){
    assert.equal(edit.data[k],saved[k])
  }
  edit.moveStep(event({index:0,delta:1}))
  confirm=true
  edit.deleteStep(event({index:1}))
  assert.equal(edit.data.sections.length,1)
  assert.equal(disk.size,3)
  edit.clearPhoto(event({index:-1}))
  await photo(edit,-1,'new')
  fill(edit,{name:'我的午餐'})
  edit.preview()
  assert.equal(edit.data.review.id,saved.id)
  assert.equal(edit.data.review.steps[0][1],mix)
  assert.deepEqual(edit.data.review.stepPhotos,[saved.stepPhotos[1]])
  assert.deepEqual(book.byId(saved.id),saved)
  await edit.save()
  assert.equal(backs,2)
  edit.onUnload()
  restart()
  const next=local.load()
  assert.equal(next.custom.length,1)
  assert.equal(next.custom[0].id,saved.id)
  assert.equal(next.custom[0].name,'我的午餐')
  assert.deepEqual(next.cooked,[saved.id])
  assert.equal(next.cookLog[saved.id],2)
  assert.deepEqual(next.favorites,[saved.id])
  assert.equal(disk.size,2)
  assert.equal(disk.get(next.custom[0].cover),temp('new'))
  assert.equal(disk.get(next.custom[0].stepPhotos[0]),temp('mix'))

  const before=writes
  const sample=page({mode:'sample'})
  assert.equal(sample.data.stage,'review')
  assert.equal(sample.data.review.name,journal.sample.name)
  assert.equal(sample.data.review.stepPhotos.length,journal.sample.sections.length)
  sample.back()
  sample.deleteStep(event({index:0}))
  assert.equal(journal.sample.sections.length,3)
  // 关闭时尚未选择完的图片不能覆盖现有封面或写入存储。
  const picker=sample.choose(event({index:-1}))
  sample.onUnload()
  choose.success({tempFiles:[{tempFilePath:temp('late'),size:1024}]})
  await picker
  assert.equal(sample.data.cover,journal.sample.cover)
  assert.equal(writes,before)
  assert.equal(requests,0)
  console.log('通过，已验证手写图文菜谱、换行和分号、配图排序、主辅料、重试与重开编辑、打卡和收藏保持。')
}
run().catch(err=>{console.error(err);process.exitCode=1})
