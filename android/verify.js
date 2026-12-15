'use strict'
const {execFileSync} = require('node:child_process')
const assert = require('node:assert/strict')
const {library} = require('../miniprogram/utils/book')
const apk = process.argv[2]
const extract = (...args) => execFileSync('unzip',args,{maxBuffer:16*1024*1024})
const entries = extract('-Z1',apk).toString().trim().split('\n')
for (const file of entries) {
  assert.match(file,/^(AndroidManifest\.xml|classes\.dex|resources\.arsc|res\/[^/]+\/(mark|launcher|brand)\.(xml|png)|assets\/index\.html|META-INF\/[A-Za-z0-9_.-]+)$/, '未知打包文件 '+file)
}
const icon = entries.find(v=>v.endsWith('/brand.png'))
assert(icon)
assert(extract('-p',apk,icon).equals(require('node:fs').readFileSync('android/res/drawable-nodpi/brand.png')))
const html = extract('-p',apk,'assets/index.html').toString()
assert(!/sk-[A-Za-z0-9_-]{20,}|DEEPSEEK_API_KEY|BEGIN .*PRIVATE KEY/.test(extract('-p',apk).toString()))
assert(html.includes('/brand.png'))
const images = {}
const {stats} = require('./gallery')(images)
for (const [key,src] of Object.entries(images)) assert(html.includes(JSON.stringify(key)+':'+JSON.stringify(src)),key)
assert(html.includes('window.onKitchenBack') && html.includes("connect-src 'none'"))
assert(library.length >= 100)
for (const r of library) assert(html.includes(r.name) && html.includes(r.id),r.name)
console.log('安装包已核对 '+library.length+' 道菜谱、'+stats.covers+' 张成品照、'+stats.steps+' 张步骤照。')
