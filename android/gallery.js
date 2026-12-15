'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const assert=require('node:assert/strict')
const book=require('../miniprogram/utils/book')
const credits=require('./photos.json')
const reading=require('./reading.json')
const approved=new Set(['commons.wikimedia.org','github.com','creativecommons.org'])

function gallery(images) {
  const records={},seen=new Set()
  let covers=0,steps=0,complete=0
  for(const [id,slots] of Object.entries(credits)){
    const recipe=book.byId(id)
    assert(recipe && /^[a-z0-9-]+$/.test(id),id)
    records[id]={}
    for(const [slot,entry] of Object.entries(slots)) {
      assert(/^(cover|[1-9]\d*)$/.test(slot))
      const caption=slot==='cover' ? recipe.name : recipe.steps[Number(slot)-1]?.[0]
      assert(caption && caption===entry.caption,'菜名或步骤已变更，请重新核对照片 '+id+' '+slot)
      assert(entry.author && entry.license && entry.url && entry.licenseUrl)
      for(const link of [entry.url,entry.licenseUrl]){
        const url=new URL(link)
        assert(url.protocol==='https:' && approved.has(url.hostname) && !url.username && !url.password && !url.search)
      }
      const name=id+'-'+slot+'.webp'
      const data=fs.readFileSync(path.join(__dirname,'photos',name))
      const hash=createHash('sha256').update(data).digest('hex')
      assert(hash===entry.sha256 && !seen.has(hash),'照片摘要不符或重复 '+name)
      assert.equal(data.toString('ascii',8,12),'WEBP')
      assert(!data.includes('EXIF') && !data.includes('XMP '),'请移除照片元数据')
      seen.add(hash)
      const key='/photos/'+name
      images[key]='data:image/webp;base64,'+data.toString('base64')
      records[id][slot]={...entry,key}
      if(slot==='cover')covers++
      else steps++
    }
    if(slots.cover && recipe.steps.every((_,i)=>slots[i+1]))complete++
  }
  assert.equal(new Set(reading.map(r=>r.url)).size,reading.length)
  const ids=reading.filter(r=>r.id).map(r=>r.id)
  assert.equal(new Set(ids).size,ids.length)
  for(const item of reading) {
    assert(/^https:\/\/chengpeiquan\.com\/cookbook\/[a-z0-9-]+$/.test(item.url))
    if(item.id)assert(/^[0-9a-f]{24}$/.test(item.id))
  }
  return {records,reading,stats:{covers,steps,complete,articles:reading.length,noteIds:ids.length}}
}
module.exports=gallery
if(require.main===module)console.log(gallery({}).stats)
