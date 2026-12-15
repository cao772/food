// 这些测试精确断言首发 24 道菜的搜索结果和推荐名次。
// run.js 为每组测试单独启动进程，这里仅清空本进程缓存里的增量数组。
// 完整合并库由 catalog.test.js、recommend.test.js 和预览重开测试验证。
require('../miniprogram/data/extra.js').length = 0
require('../miniprogram/data/edition.js').length = 0
