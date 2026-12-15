'use strict'
// 只用模拟路径和内存文件，涵盖私房菜的封面与步骤配图生命周期。
const assert=require('node:assert/strict')
const book=require('../miniprogram/utils/book')
const photos=require('../miniprogram/utils/photos')
const {makeRecipe}=require('../miniprogram/utils/post')
let local=require('../miniprogram/utils/local')
const clone=r=>JSON.parse(JSON.stringify(r))
const data={},disk=new Set(),unlinks=[],previews=[],compressions=[]
let failWrite=false,choose='wxfile://tmp/cover.jpg',size=1200,broken='',saves=0
const fs={
  saveFile({tempFilePath,filePath,success,fail}){
    if(tempFilePath===broken)return fail({errMsg:'模拟文件保存失败'})
    assert.ok(!disk.has(filePath))
    assert.match(filePath,/^wxfile:\/\/usr\/onebite-[a-z0-9]+\.jpg$/)
    saves++
    disk.add(filePath)
    success({savedFilePath:filePath})
  },
  unlink({filePath,success}){
    unlinks.push(filePath)
    disk.delete(filePath)
    success({})
  }
}
global.wx={
  env:{USER_DATA_PATH:'wxfile://usr'},showToast(){},
  getStorageSync:key=>data[key] && clone(data[key]),
  setStorageSync(key,state){if(failWrite)throw Error('空间不足');data[key]=clone(state)},
  getFileSystemManager:()=>fs,
  chooseMedia(opts){
    assert.deepEqual(opts.mediaType,['image'])
    assert.deepEqual(opts.sourceType,['album','camera'])
    assert.deepEqual(opts.sizeType,['compressed'])
    if(!choose)return opts.fail({errMsg:'chooseMedia:fail cancel'})
    opts.success({tempFiles:[{tempFilePath:choose,size}]})
  },
  getImageInfo({success}){success({width:1800,height:3200})},
  compressImage(opts){
    compressions.push(opts)
    opts.success({tempFilePath:opts.src+'-copy'})
  },
  previewImage(opts){previews.push(opts)}
}
const recipe=makeRecipe({name:'蓝莓吐司',ingredients:'吐司2片\n蓝莓20克',steps:'烤吐司\n摆上蓝莓',minutes:'10'})
const id=recipe.id
function reload(){
  delete require.cache[require.resolve('../miniprogram/utils/local')]
  local=require('../miniprogram/utils/local')
  return local.load()
}
async function test(){
  const cover=await photos.pick()
  choose='wxfile://tmp/step.jpg'
  const step=await photos.pick()
  choose=''
  await assert.rejects(photos.pick(),/已取消/)
  choose='wxfile://tmp/huge.jpg'
  size=4*1024*1024
  await assert.rejects(photos.pick(),/3 MB/)
  assert.equal(saves,0)
  assert.ok(photos.preview(cover,[step,'',cover,cover,'https://example.org/photo.jpg']))
  assert.deepEqual(previews[0],{current:cover,urls:[step,cover]})
  assert.ok(!photos.preview('https://example.org/photo.jpg'))
  const draft={...recipe,cover,stepPhotos:[step,cover]}
  assert.equal(local.saveRecipe(draft),false)
  assert.equal(await local.saveWithPhotos({...draft,stepPhotos:[step]}),false)
  assert.equal(await local.saveWithPhotos({...draft,cover:'https://example.org/photo.jpg'}),false)
  assert.equal(saves,0)
  assert.equal(await local.saveWithPhotos(draft),true)
  assert.equal(draft.cover,cover)
  assert.equal(saves,2)
  assert.ok(compressions.every(o=>o.compressedHeight===1440 && !o.compressedWidth))
  const saved=reload().custom[0]
  assert.ok(disk.has(saved.cover))
  assert.equal(local.cover(id),saved.cover)
  assert.equal(local.thumb(id),saved.cover)
  assert.equal(saved.stepPhotos[1],saved.cover)
  assert.ok(disk.has(saved.stepPhotos[0]))
  assert.ok(!JSON.stringify(data).includes('wxfile://tmp'))
  assert.equal(local.stamp(id),true)
  assert.equal(local.stamp(id),true)
  assert.equal(local.favorite(id),true)
  const s=local.load()
  s.cart[id]=4
  s.checked=book.basket(s).map(r=>r.key)
  assert.ok(local.save(s))

  // 整批失败，刚生成的文件回收，旧封面、步骤图、记录和目录保持不变。
  const different={...draft,name:'核桃吐司',id:'mine888',cover:'wxfile://tmp/new.jpg',stepPhotos:['wxfile://tmp/broken.jpg','']}
  broken=different.stepPhotos[0]+'-copy'
  assert.equal(await local.saveWithPhotos(different,id),false)
  assert.deepEqual(book.byId(id),saved)
  assert.deepEqual([...disk],[saved.cover,saved.stepPhotos[0]])
  assert.equal(unlinks.length,1)
  broken=''
  failWrite=true
  assert.equal(await local.saveWithPhotos(different,id),false)
  assert.equal(local.removeRecipe(id),false)
  assert.deepEqual(book.byId(id),saved)
  assert.deepEqual([...disk],[saved.cover,saved.stepPhotos[0]])
  assert.equal(unlinks.length,3)
  failWrite=false

  // 调整步骤和用量，不重新复制原图。旧步骤图现作封面，旧封面不再引用。
  const edited={...saved,id:'mine889',name:'我的蓝莓吐司',cover:saved.stepPhotos[0],
    stepPhotos:['',saved.stepPhotos[0]],ingredients:[['吐司',4,'片'],['蓝莓',20,'克']]}
  const count=saves
  assert.equal(await local.saveWithPhotos(edited,id),true)
  assert.equal(saves,count)
  assert.deepEqual([...disk],[saved.stepPhotos[0]])
  const after=reload()
  assert.equal(after.custom.length,1)
  assert.equal(after.custom[0].id,id)
  assert.equal(book.byId(id).name,edited.name)
  assert.equal(after.cookLog[id],2)
  assert.deepEqual(after.cooked,[id])
  assert.deepEqual(after.favorites,[id])
  assert.equal(after.cart[id],4)
  assert.deepEqual(book.basket(after).map(row=>row.done),[false,true])
  assert.equal(local.saveRecipe(edited,'greek'),false)
  assert.equal(local.saveRecipe(edited,'mine99999'),false)

  // 两道菜共用同一路径时，删除最后一个引用才回收文件。
  assert.ok(local.saveRecipe(edited))
  assert.ok(local.removeRecipe(id))
  assert.ok(disk.has(edited.cover))
  assert.ok(local.removeRecipe(edited.id))
  assert.equal(disk.size,0)
  assert.ok(unlinks.every(f=>/^wxfile:\/\/usr\/onebite-[a-z0-9]+\.jpg$/.test(f)))

  const sample={...recipe,cover:'/assets/journal/0.jpg',stepPhotos:['/assets/journal/1.jpg','/assets/journal/2.jpg']}
  assert.equal(await local.saveWithPhotos(sample),true)
  assert.equal(local.thumb(id),sample.cover)
  assert.ok(photos.preview(sample.cover,sample.stepPhotos))
  assert.equal(reload().custom[0].cover,sample.cover)
  assert.equal(local.removeRecipe(id),true)
  assert.equal(saves,count)

  // 已损坏的照片路径不能导致文字菜谱丢失，也不能触发越界删除。
  const prior=unlinks.length
  data['onebite.world.v2'].custom=[{...recipe,cover:'wxfile://usr/user.jpg',stepPhotos:['https://example.org/x.jpg','wxfile://usr/onebite-../x.jpg']}]
  assert.equal(reload().custom[0].name,recipe.name)
  assert.equal(local.thumb(id),'/assets/icons/own.png')
  assert.deepEqual(book.byId(id).stepPhotos,['',''])
  assert.equal(local.removeRecipe(id),true)
  assert.equal(unlinks.length,prior)

  // Android 旧照片按原槽位保存，地址末尾的会话编号会在重开时变化。
  const old={...recipe,id:'mine33'}
  assert.ok(local.saveRecipe(old))
  let loaded=false,version=9
  const slots=new Set(['cover','1','2'])
  const removed=[]
  Object.assign(wx,{
    personalPhotosReady:()=>loaded,
    personalPhoto:(key,slot)=>loaded && key===old.id && slots.has(slot)
      ? '/private/'+key+'/'+slot+'/'+version : '',
    async removePersonalPhoto(key,slot){
      assert.equal(key,old.id)
      removed.push(slot)
      slots.delete(slot)
    },
    chooseJournalPhoto:({success})=>success({tempFiles:[{tempFilePath:'wxfile://tmp/android.jpg',size:1500}]}),
    chooseMedia:()=>{throw Error('手账不应使用 Android 的模型图片选择器')}
  })
  assert.equal(local.canEdit(old),false)
  assert.equal(local.saveRecipe({...old,cover:'',stepPhotos:['','']},old.id),false)
  loaded=true
  assert.equal(local.canEdit(old),true)
  const legacy=local.withPhotos(old)
  assert.equal(legacy.cover,'/private/mine33/cover/9')
  assert.deepEqual(legacy.stepPhotos,['/private/mine33/1/9','/private/mine33/2/9'])
  assert.equal(photos.preview(legacy.cover,photos.files(legacy)),true)
  const reordered={...legacy,steps:legacy.steps.slice().reverse(),stepPhotos:legacy.stepPhotos.slice().reverse()}
  assert.equal(local.saveRecipe(reordered,old.id),true)
  assert.deepEqual(reload().custom[0].stepPhotos,['/private/mine33/2','/private/mine33/1'])
  version=14
  assert.equal(local.thumb(old.id),'/private/mine33/cover/14')
  assert.equal(local.imageFor(old.id,1),'/private/mine33/2/14')
  assert.equal(local.imageFor(old.id,2),'/private/mine33/1/14')
  assert.equal(local.saveRecipe(reordered,old.id),false,'拒绝过期版本')
  const updated=local.withPhotos(book.byId(old.id))
  updated.cover=await photos.pick()
  updated.stepPhotos[1]=''
  failWrite=true
  assert.equal(await local.saveWithPhotos(updated,old.id),false)
  assert.deepEqual(removed,[])
  failWrite=false
  assert.equal(await local.saveWithPhotos(updated,old.id),true)
  await Promise.resolve()
  assert.deepEqual(removed.sort(),['1','cover'])
  assert.deepEqual([...slots],['2'])
  assert.equal(compressions.at(-1).src,'wxfile://tmp/android.jpg')
  assert.ok(disk.has(local.thumb(old.id)))
  assert.equal(local.imageFor(old.id,1),'/private/mine33/2/14')
  assert.equal(local.imageFor(old.id,2),'','清空步骤不得找回同序号的旧图')
  const changed=local.withPhotos(reload().custom[0])
  assert.deepEqual(changed.stepPhotos,['/private/mine33/2/14',''])
  assert.equal(local.saveRecipe({...changed,stepPhotos:['/private/mine34/2/14','']},old.id),false)
  assert.equal(local.saveRecipe({...changed,cover:'blob:old-cover'},old.id),false)
  assert.equal(local.saveRecipe({...changed,stepPhotos:['','']},old.id),true)
  await Promise.resolve()
  assert.equal(slots.size,0)
  assert.equal(local.removeRecipe(old.id),true)
  assert.equal(disk.size,0)
  console.log('通过，私房菜图片已验证选图、预览、持久化、修改保留历史、失败回滚、文件回收及 Android 旧照片重排。')
}
test().catch(error=>{console.error(error);process.exitCode=1})
