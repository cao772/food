const {rank}=require('./kitchen.js')
const groups={
  light:['greek','ratatouille','hummus'],
  starch:['rosti','fritters'],
  breakfast:['pancakes','kanelbullar','lamington'],
  soup:['tomyum','moqueca'],
  entree:['kungpao','butterchicken','tagine','shakshuka','chimichurri'],
  main:['teriyaki','bibimbap','banhmi','tacos','pomodoro','lomo','paella','nasigoreng','koshari']
}
function group(r){
  const known=Object.keys(groups).find(k=>groups[k].includes(r.id))
  if (known) return known
  if (/汤|羹/.test(r.name)) return 'soup'
  if (/沙拉|凉拌|拌黄瓜|青菜|生菜|菜心/.test(r.name)) return 'light'
  if (/蛋糕|甜品|布丁|曲奇|奶茶|甜点|饼干/.test(r.name)) return 'breakfast'
  if (/饭|面|粉|粥|包子|馒头|饺/.test(r.name)) return 'main'
  return 'entree'
}
const partners={
  entree:['light','starch','soup'],main:['light','soup'],soup:['starch','main','light'],
  light:['main','entree','starch'],starch:['entree','light','soup'],breakfast:['starch']
}
function pair(recipe,known,pantry){
  const accept=partners[group(recipe)]
  const candidates=known.filter(r=>r && r.id!==recipe.id && accept.includes(group(r)))
  if(!candidates.length) return null
  const ranked=rank(candidates,pantry,[])
  ranked.sort((a,b)=>b.match.percent-a.match.percent || accept.indexOf(group(a.recipe))-accept.indexOf(group(b.recipe)))
  const r=ranked[0]
  return {id:r.recipe.id,name:r.recipe.name,minutes:r.recipe.minutes,percent:r.match.percent}
}
module.exports={pair}
