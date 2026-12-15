// External links open only on tap. No embedded remote HTML, cookies or site login.
;(() => {
  const shelf=document.createElement('dialog')
  shelf.id='reading'
  document.body.append(shelf)
  const node=(el,tag,text,cls)=>{
    const n=document.createElement(tag)
    n.textContent=text
    if(cls)n.className=cls
    el.append(n)
    return n
  }
  function link(el,label,url) {
    const b=node(el,'button',label,'link')
    b.onclick=()=>usb.openLink(url)
  }
  function start(title){
    shelf.replaceChildren()
    const bar=node(shelf,'div','','reading-nav')
    node(bar,'strong',title)
    node(bar,'button','关闭').onclick=()=>shelf.close()
    shelf.showModal()
    shelf.scrollTop=0
  }
  wx.showReading=(query='')=>{
    start('博主图文')
    const sub=node(shelf,'div','','reading-body')
    node(sub,'p','小红书博主 @底迪 · '+reading.length+' 篇公开索引。图文在作者网站或小红书打开，部分笔记可能需要登录。')
    const search=node(sub,'input','')
    search.type='search'
    search.placeholder='搜菜名、食材'
    search.value=query
    const list=node(sub,'div','')
    search.oninput=()=>{
      list.replaceChildren()
      const filtered=reading.filter(r=>r.title.includes(search.value.trim()))
      if(!filtered.length)node(list,'p','没有匹配的文章，试试只输入一种食材。')
      for(const item of filtered){
        const row=node(list,'div','','article')
        node(row,'strong',item.title)
        link(row,'作者图文 ↗',item.url)
        if(item.id)link(row,'小红书原帖 ↗','https://www.xiaohongshu.com/explore/'+item.id)
      }
    }
    search.oninput()
  }
  wx.viewPhoto=(key,title,credit,privatePhoto)=>{
    start(title)
    const body=node(shelf,'div','','reading-body')
    const pic=node(body,'img','')
    pic.src=assets[key]
    pic.alt=title
    if(privatePhoto)node(body,'p','仅保存在本机的配图')
    else if(credit) {
      node(body,'p',credit.caption+' · '+credit.author+' · '+credit.license+' · 已缩放并转为 WebP')
      link(body,'照片原页 ↗',credit.url)
      link(body,'许可说明 ↗',credit.licenseUrl)
    } else node(body,'p','AI 生成的示意图')
  }
  wx.closeOverlay=()=>{if(!shelf.open)return false;shelf.close();return true}
  shelf.onclose=()=>shelf.replaceChildren()
})()
