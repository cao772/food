// 私房菜只记录本机路径。编辑草稿使用临时图，确认保存时才生成本程序管理的文件。
const maxBytes=3*1024*1024
let serial=0
const selected=new Set()

function root() { return typeof wx!=='undefined' && wx.env && wx.env.USER_DATA_PATH || '' }
function managed(path) {
  const base=root()
  return !!base && typeof path==='string' && path.startsWith(base+'/') &&
    /^onebite-[a-z0-9]+\.jpg$/.test(path.slice(base.length+1))
}
function sample(path) {
  return typeof path==='string' && /^\/assets\/journal\/[0-3]\.jpg$/.test(path)
}
// 旧 Android 图库按菜谱 ID 和原槽位存图。末尾的版本号只适用于当前会话。
// 记录中只留 /private/mine123/2 这样的稳定键，步骤挪动时图片随步骤移动。
function oldSlot(path,id) {
  const m=typeof path==='string' && path.match(/^\/private\/(mine\d+)\/(cover|[1-9]\d*)(?:\/\d+)?$/)
  return m && (!id || id===m[1]) ? m[2] : ''
}
function stable(recipe) {
  const pointer=path=>{
    const slot=oldSlot(path,recipe.id)
    return slot?'/private/'+recipe.id+'/'+slot:path
  }
  const item=Object.assign({},recipe)
  if(item.cover)item.cover=pointer(item.cover)
  if(item.stepPhotos)item.stepPhotos=item.stepPhotos.map(pointer)
  return item
}
function temporary(path) {
  return typeof path==='string' && path.length<=1024 && !path.includes('..') &&
    (selected.has(path) || /^(?:wxfile:\/\/tmp[\/_]|https?:\/\/tmp\/|\/tmp\/)/.test(path))
}
function files(recipe) {
  if(!recipe)return []
  return [recipe.cover].concat(Array.isArray(recipe.stepPhotos)?recipe.stepPhotos:[]).filter(Boolean)
}
function valid(recipe,allowTemp=false) {
  const ok=path=>path==='' || sample(path) || managed(path) || !!oldSlot(path,recipe.id) || (allowTemp && temporary(path))
  return (recipe.cover==null || ok(recipe.cover)) &&
    (recipe.stepPhotos==null || (Array.isArray(recipe.stepPhotos) &&
      recipe.stepPhotos.length===recipe.steps.length && recipe.stepPhotos.every(ok)))
}
// 打开旧记录时，图片路径异常不影响文字菜谱。
function restore(recipe) {
  if(!recipe || !Array.isArray(recipe.steps) || valid(recipe))return recipe
  const steps=Array.isArray(recipe.stepPhotos)?recipe.stepPhotos:[]
  const safe=p=>sample(p) || managed(p) || oldSlot(p,recipe.id)?p:''
  return Object.assign({},recipe,{cover:safe(recipe.cover),stepPhotos:recipe.steps.map((_,i)=>safe(steps[i]))})
}

function pick() {
  return new Promise((resolve,reject)=>{
    const choose=wx.chooseJournalPhoto || wx.chooseMedia
    if(!choose)return reject(Error('此环境暂时不能选图，请在微信中重试。'))
    choose.call(wx,{
      count:1,mediaType:['image'],sourceType:['album','camera'],sizeType:['compressed'],
      success(res) {
        const file=res.tempFiles && res.tempFiles[0]
        if(!file || !file.tempFilePath)return reject(Error('未选中照片。'))
        if(file.size>maxBytes)return reject(Error('压缩后仍超过 3 MB，请裁剪后重试。'))
        const path=file.tempFilePath
        // 不同端返回的本地临时路径格式不同。记录选择器实际给出的短路径。
        if(typeof path!=='string' || path.length>1024 || path.includes('..') || (root() && path.startsWith(root()+'/')) ||
           /^(?:data:|https?:\/\/(?!tmp\/))/i.test(path))return reject(Error('请重新选择本地照片。'))
        if(!temporary(path))selected.add(path)
        resolve(path)
      },
      fail(err) {
        reject(Error(/cancel/i.test(err && err.errMsg || '')?'已取消':'无法选择照片，请检查相机和相册权限。'))
      }
    })
  })
}

function preview(path,urls) {
  const local=p=>sample(p) || managed(p) || temporary(p) || oldSlot(p) || /^\/assets\/(?:food|icons)\/[\w-]+\.(?:png|jpg)$/.test(p)
  if(!path || !local(path) || !wx.previewImage)return false
  const list=Array.from(new Set((Array.isArray(urls)?urls:[]).filter(local)))
  if(!list.includes(path))list.unshift(path)
  wx.previewImage({current:path,urls:list})
  return true
}

// 微信 saveFile 会移动临时文件。保存压缩出的副本，失败时草稿仍可用原图重试。
async function compressedCopy(src) {
  if(!wx.compressImage)return src
  const options={src,quality:82}
  if(wx.getImageInfo) {
    const info=await new Promise(resolve=>wx.getImageInfo({src,success:resolve,fail:()=>resolve(null)}))
    if(info && Math.max(info.width,info.height)>1440) {
      options[info.width>info.height?'compressedWidth':'compressedHeight']=1440
    }
  }
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('图片压缩失败，请换一张照片。'))
    wx.compressImage(Object.assign(options,{
      success:res=>res.tempFilePath?resolve(res.tempFilePath):fail(),fail
    }))
  })
}

async function persist(recipe,created) {
  const saved=new Map()
  for(const path of files(recipe)) {
    if(sample(path) || managed(path) || oldSlot(path,recipe.id) || saved.has(path))continue
    if(!temporary(path) || !root() || !wx.getFileSystemManager)throw Error('无法保存本机照片。')
    const tempFilePath=await compressedCopy(path)
    const token=Date.now().toString(36)+(++serial).toString(36)+Math.random().toString(36).slice(2,10)
    const filePath=root()+'/onebite-'+token+'.jpg'
    await new Promise((resolve,reject)=>{
      const fail=()=>reject(Error('照片保存失败，请检查剩余空间。'))
      wx.getFileSystemManager().saveFile({tempFilePath,filePath,
        success:res=>res && res.savedFilePath===filePath?resolve():fail(),fail})
    })
    saved.set(path,filePath)
    created.push(filePath)
  }
  const out=Object.assign({},recipe)
  if(recipe.cover)out.cover=saved.get(recipe.cover)||recipe.cover
  if(recipe.stepPhotos)out.stepPhotos=recipe.stepPhotos.map(p=>saved.get(p)||p)
  return out
}

// 写入完成后仅回收不再被任何私房菜引用的自管文件。清理失败不影响已保存的记录。
function discard(paths,recipes) {
  const used=new Set()
  for(const recipe of recipes)for(const path of files(recipe))used.add(path)
  const unused=Array.from(new Set(paths)).filter(p=>managed(p) && !used.has(p))
  return Promise.all(unused.map(filePath=>new Promise(resolve=>{
    try { wx.getFileSystemManager().unlink({filePath,success:resolve,fail:resolve}) }
    catch (_) { resolve() }
  })))
}

function release(recipe) {
  files(recipe).forEach(p=>selected.delete(p))
}

module.exports={pick,preview,files,valid,restore,persist,discard,release,oldSlot,stable}
