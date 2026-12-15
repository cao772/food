// node preview/build.js [output.html] [--journal] [--android]
// 用项目里的 WXML、WXSS、业务 JS 和所有本地图片构建独立的浏览器预览。
// 仅实现本项目用到的微信组件和接口，模板在构建阶段编译，浏览器不执行输入的字符串。
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const root = path.resolve(__dirname, '../miniprogram')
const read = src => fs.readFileSync(path.resolve(root, src), 'utf8')
const journal = process.argv.slice(2).includes('--journal')
const output = path.resolve(process.argv.slice(2).find(v=>!v.startsWith('--')) || path.join(__dirname, journal?'journal.html':'demo.html'))
const pages = JSON.parse(read('app.json')).pages
const quote = JSON.stringify

function walk(subdir) {
  return fs.readdirSync(path.join(root, subdir), {withFileTypes:true}).flatMap(entry => {
    const key = path.posix.join(subdir, entry.name)
    return entry.isDirectory() ? walk(key) : [key]
  })
}

const files = walk('')
const images = {}
for (const src of files.filter(f => /\.(png|jpe?g|webp)$/i.test(f))) {
  const mime = path.extname(src).slice(1).replace(/^jpg$/, 'jpeg')
  images['/' + src] = 'data:image/' + mime + ';base64,' + fs.readFileSync(path.join(root,src)).toString('base64')
}

// 以轻量 CommonJS 模块复用原有逻辑，并将相对路径转换为包内路径。
const modules = files.filter(f => /\.js$/.test(f) && f!=='app.js').map(src => {
  // 增量文件只有数据。菜谱原文里的 require('...') 不是模块依赖。
  const body = src === 'data/extra.js' ? read(src) : read(src).replace(/\brequire\(['"]([^'"]+)['"]\)/g, (_, name) => {
    let file = path.posix.join(path.posix.dirname(src), name)
    if (!file.endsWith('.js')) file += '.js'
    if (!files.includes(file)) throw new Error('找不到模块 '+file)
    return 'require(' + quote(file) + ')'
  })
  return quote(src) + ': function(module, require, Page, wx, getCurrentPages) {\n' + body + '\n}'
}).join(',\n')

function decode(s) {
  return s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
    .replace(/&apos;/g,"'").replace(/&amp;/g,'&')
}

function parse(source) {
  const stack = [{children:[]}]
  const token = /<\/?[\w-]+(?:[^">]|"[^"]*")*>/g
  let pos = 0, match
  const addText = text => {
    const clean = text.trim()
    if (clean) stack[stack.length-1].children.push(decode(clean))
  }
  source = source.replace(/<!--[\s\S]*?-->/g,'')
  while ((match = token.exec(source))) {
    addText(source.slice(pos,match.index))
    pos = token.lastIndex
    const [raw, tag, rest] = match[0].match(/^<\/?([\w-]+)([\s\S]*?)\/?\s*>$/)
    if (raw.startsWith('</')) {
      if (stack.pop().tag !== tag) throw Error('未配对的标签 '+tag)
      continue
    }
    const props = {}
    for (const [,k,v] of rest.matchAll(/([\w:-]+)(?:\s*=\s*"([^"]*)")?/g)) {
      props[k] = decode(v===undefined ? 'true' : v)
    }
    const n = {tag,props,children:[]}
    stack[stack.length-1].children.push(n)
    if (!/\/\s*>$/.test(raw)) stack.push(n)
  }
  addText(source.slice(pos))
  if (stack.length!==1) throw Error('缺少结束标签 '+stack.pop().tag)
  return stack[0].children
}

function expression(value) {
  const pieces = value.split(/\{\{([\s\S]*?)\}\}/g)
  if (pieces.length === 3 && !pieces[0] && !pieces[2]) return '(' + pieces[1] + ')'
  return pieces.map((v,i) => i%2 ? 'String(' + v + ')' : quote(v)).join('+')
}

const tags = {'view':'div', 'text':'span', 'image':'img', 'input':'input', 'textarea':'textarea', 'swiper':'wx-swiper','swiper-item':'wx-slide', 'button':'button'}

function emit(n) {
  if (typeof n==='string') return 'String(' + expression(n) + ')'
  const p = n.props
  const kids = '[\n' + n.children.map(emit).join(',\n') + '\n]'
  let code = kids
  if (n.tag!=='block') {
    const tag = tags[n.tag]
    if (!tag) throw new Error('尚未实现的标签：'+n.tag)
    const attrs = Object.keys(p).filter(k=>!k.startsWith('wx:')).map(k=>quote(k)+':'+expression(p[k])).join(',')
    const item = p['wx:for-item']||'item'
    const key = p['wx:for'] && p['wx:key']
    const id = !key?'':key==='*this' ? item : key===(p['wx:for-index']||'index') ? key : item+'['+quote(key)+']'
    code = '{tag:'+quote(tag)+(id?',key:'+id:'')+',attrs:{'+attrs+'},children:'+kids+'}'
  }
  if (p['wx:if']) code = '('+expression(p['wx:if'])+'?'+code+':null)'
  if (p['wx:for']) {
    code = '('+expression(p['wx:for'])+'||[]).map(('+ (p['wx:for-item']||'item')+','+(p['wx:for-index']||'index')+')=>('+code+'))'
  }
  return code
}

function template(page) {
  const js = page+'.js'
  let keys
  vm.runInNewContext(read(js),{require:createRequire(path.join(root,js)),Page:p=>{keys=Object.keys(p.data)}})
  const body = parse(read(page+'.wxml')).map(emit).join(',\n')
  return quote(page)+':function({'+keys.join(',')+'}){return [\n'+body+'\n]}'
}

const templates = pages.map(template).join(',\n')
function styles(file) {
  return read(file).replace(/\/\*[\s\S]*?\*\//g,'').replace(/([^{}]+)\{([^{}]*)\}/g, (_, selectors, declarations)=>{
    const names = selectors.replace(/(^|[ ,>\t\n])(page|view|text|image|input|textarea|swiper-item|swiper)(?=$|[ ,>:.[\s])/g,
      (_, before, name) => before + (name==='page'?'#wx-page':tags[name]))
    if (/position\s*:\s*fixed/.test(declarations)) {
      declarations += ';max-width:430px;left:0;right:0;margin-left:auto;margin-right:auto;'
    }
    // 原生小程序的页面样式互相隔离。在预览页中用路由限定作用域。
    if (file==='app.wxss') return names+'{'+declarations+'}'
    const scope = '#wx-page[data-route="'+file.slice(0,-5)+'"]'
    return names.split(',').map(s=>s.trim().startsWith('#wx-page')
      ? s.trim().replace('#wx-page',scope) : scope+' '+s.trim()).join(',')+'{'+declarations+'}'
  }).replace(/(-?(?:\d*\.)?\d+)rpx/g,'calc($1 * var(--rpx))')
}

const css = ['app.wxss',...pages.map(p=>p+'.wxss')].map(styles).join('\n')
const mobile = process.argv.includes('--android')
if (mobile) images['/assets/icons/brand.png'] = '/brand.png'
const mobileFile = name => fs.readFileSync(path.join(__dirname,'../android',name),'utf8')
const {records,reading} = mobile ? require('../android/gallery')(images) : {records:{},reading:[]}
const adapter = mobile ? [
  'wx.gallery='+quote(records)+';',
  'const reading='+quote(reading)+';',
  mobileFile('runtime.js'),mobileFile('personal.js'),mobileFile('reading.js')
].join('\n') : ''
const runtime = fs.readFileSync(path.join(__dirname,'runtime.js'),'utf8')
  .replace('/* platform adapter */', () => adapter)
const notices = fs.readFileSync(path.resolve(__dirname,'../LICENSE-lucide.txt'),'utf8')
  + (mobile ? '\nArticle index · '+mobileFile('NOTICE-chengpeiquan.txt') : '')
const script = [
  '(() => { "use strict";',
  'const assets = '+quote(images)+';',
  'const modules = {'+modules+'};',
  'const templates = {'+templates+'};',
  'const routes = '+quote(pages)+';',
  'const showJournal = '+quote(journal)+';',
  runtime, '})();'
].join('\n').replace(/<\/(script)/ig, '<\\/$1')
new vm.Script(script, {filename:'preview.js'})

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:${mobile ? " 'self'" : ''}; connect-src 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#fffcf6">
<title>一口世界 · 我的料理手账</title>
<!-- Icons: Lucide
${notices.replace(/--/g,'- -')}
-->
<link rel="icon" href="${images['/assets/journal/cat.jpg'] || images['/assets/icons/brand.png'] || 'data:,'}">
<style>
:root {--rpx:min(calc(100vw / 750),calc(430px / 750))}
* {box-sizing:border-box;-webkit-tap-highlight-color:transparent}
[hidden] {display:none!important}
html {scrollbar-width:none;overflow-x:clip;-webkit-text-size-adjust:100%}
::-webkit-scrollbar {display:none}
body {margin:0;background:#f5eee3;font-family:system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
#wx-page {width:100%;max-width:430px;margin:0 auto;min-height:100vh;min-height:100dvh;overflow-x:clip;background:#fffcf6;box-shadow:0 0 0 1px #654e3020,0 0 56px #57382012;overflow-anchor:none}
img {display:inline-block;object-fit:cover;vertical-align:middle;user-select:none;-webkit-user-drag:none}
img[data-image-mode="aspectFit"] {object-fit:contain}
input,textarea {border:none;background:transparent;font:inherit;color:inherit;outline:0;padding:0;margin:0;min-width:0;appearance:none}
textarea {display:block;width:100%;resize:vertical;white-space:pre-wrap;overflow-wrap:anywhere}
input::placeholder,textarea::placeholder {color:#98938e}
[role=button] {cursor:pointer;touch-action:manipulation}
[role=button]:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible {outline:2px solid #50765b;outline-offset:-2px}
[role=button]:active {opacity:.9}
wx-swiper {display:block;position:relative;overflow:hidden;touch-action:pan-y;user-select:none}
wx-slide {display:block;position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;transition:opacity .24s}
wx-slide[data-active] {opacity:1;pointer-events:auto;z-index:1}
#toast {position:fixed;top:48%;left:50%;transform:translate(-50%,-50%);padding:12px 18px;max-width:80vw;width:max-content;font-size:14px;border-radius:12px;color:white;background:rgba(29,25,23,.87);pointer-events:none;z-index:2000}
#question {color:#272420;width:min(320px,86vw);border:0;border-radius:20px;padding:24px 22px 18px;text-align:center;background:#fffcf8}
#question::backdrop {background:#21191260}
#question strong {font-size:18px}
#question p {font-size:14px;line-height:1.65;color:#746d67;margin:12px 0 20px}
#question form {display:flex;gap:10px}
#question button {cursor:pointer;font:inherit;flex:1;background:#f0ebe6;border:none;border-radius:24px;padding:11px;color:inherit}
#question button:last-child {background:#50765b;color:#fff}
#photo-view {background:#211e18;color:#fffcf6;border:none;outline:none;width:min(100vw,1050px);height:100vh;height:100dvh;max-width:100vw;max-height:100dvh;padding:0;margin:auto}
#photo-view::backdrop {background:#211e18f5}
#photo-view img {width:100%;height:100%;object-fit:contain;cursor:zoom-out}
#photo-view button,#photo-view span {border:none;position:absolute;border-radius:30px;font:inherit;color:inherit;background:#27251ecc;padding:10px 16px}
#photo-view button {cursor:pointer;min-width:46px;min-height:46px;font-size:16px}
#photo-view button:first-of-type {right:16px;top:calc(12px + env(safe-area-inset-top))}
#photo-view button:nth-of-type(2) {left:12px;top:47%}
#photo-view button:nth-of-type(3) {right:12px;top:47%}
#photo-view span {bottom:calc(12px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);font-size:14px}
@media (prefers-reduced-motion: reduce) {wx-slide {transition:none}}
${css}
${mobile ? '.brand .mark{border-radius:25%;margin-right:11px}'+mobileFile('reading.css') : ''}
</style>
</head>
<body>
<main id="wx-page"></main>
<div id="toast" hidden role="status"></div>
<dialog id="question" aria-labelledby="question-title"><strong id="question-title"></strong><p></p>
<form method="dialog"><button value="no">取消</button><button value="yes">确定</button></form></dialog>
<dialog id="photo-view" aria-label="查看菜谱照片"><img alt="菜谱照片"><button type="button">关闭</button>
<button type="button" aria-label="上一张">‹</button><button type="button" aria-label="下一张">›</button><span aria-live="polite"></span></dialog>
<script>
${script}
</script>
</body></html>`
fs.mkdirSync(path.dirname(output),{recursive:true})
fs.writeFileSync(output,html)
console.log('已生成 '+output+' ('+Buffer.byteLength(html)+' bytes)')
