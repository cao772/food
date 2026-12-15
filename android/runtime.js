// App-only adapter. The desktop preview keeps its offline-only wx shim.
const usb = window.OneBite
const pending = new Map()
let sequence = 0
wx.usbConnected = () => usb.connected()
wx.setKeepScreenOn = ({keepScreenOn}) => usb.awake(!!keepScreenOn)
wx.request = ({data, timeout, success, fail}) => {
  if (!usb.connected()) return fail()
  const id = ++sequence
  const timer = setTimeout(() => {
    pending.delete(id)
    fail()
  }, timeout)
  pending.set(id, {timer, success, fail})
  usb.send(JSON.stringify({id, data}))
}
// Confirm that the bundled web app (not just the Android process) has started.
// Only the public catalogue size and the packaged icon dimensions are reported.
function ready() {
  if (!usb.connected()) return
  const icon = new Image()
  icon.onload = icon.onerror = () => {
    if (usb.connected()) usb.send(JSON.stringify({ready:load('utils/book.js').library.length,icon:icon.naturalWidth}))
  }
  icon.src = assets['/assets/icons/brand.png']
}
window.addEventListener('load',ready)
window.onKitchen = raw => {
  const result = JSON.parse(raw)
  if (typeof result.online === 'boolean') {
    for (const p of pages) p.setData({online:result.online})
    if (result.online) ready()
    if (!result.online) {
      for (const job of pending.values()) { clearTimeout(job.timer); job.fail() }
      pending.clear()
    }
    return
  }
  const job = pending.get(result.id)
  if (!job) return
  pending.delete(result.id)
  clearTimeout(job.timer)
  job.success(result)
}
window.onKitchenBack = () => {
  if (typeof viewer!=='undefined' && viewer?.open) { viewer.close(); return true }
  if (wx.closeOverlay?.()) return true
  const page = currentPage()
  if (dialog.open) { dialog.close('no'); return true }
  if (page.back) { page.back(); return true }
  if (page.data.filtersOpen) { page.toggleFilters(); return true }
  if (page.data.tab !== 'explore') { page.switchTo('explore'); return true }
  if (page.data.q || page.data.region || page.data.isFiltered || page.data.collection !== 'all' || page.data.feed !== '推荐') { page.reset(); return true }
  return false
}

// The journal picker supplies local wxfile paths and never sends the file to USB.
// Keep the AI and legacy gallery picker below unchanged: they need a File object.
wx.chooseJournalPhoto=wx.chooseMedia
const journalFiles=wx.getFileSystemManager?.()

// System picker only. Keep the File in memory until the user gives upload consent.
// Re-encode locally to remove EXIF, limit pixel dimensions and fit the 3 MiB cap.
wx.chooseMedia = ({success,fail}) => {
  const field = document.createElement('input')
  field.type = 'file'
  field.accept = 'image/*'
  field.oncancel = () => fail({errMsg:'cancel'})
  field.onchange = () => {
    const file = field.files?.[0]
    if (!file) return fail({errMsg:'cancel'})
    if (!file.type.startsWith('image/') || file.size > 32*1024*1024) return fail({errMsg:'size'})
    success({tempFiles:[{tempFilePath:file}]})
  }
  field.click()
}
wx.getFileSystemManager = () => ({
  ...journalFiles,
  async readFile({filePath,success,fail}) {
    try {
      const bitmap = await createImageBitmap(filePath)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 1920 / Math.max(bitmap.width,bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width*scale))
      canvas.height = Math.max(1, Math.round(bitmap.height*scale))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
      bitmap.close()
      const data = canvas.toDataURL('image/jpeg',0.87).split(',')[1]
      canvas.width = canvas.height = 0
      success({data})
    } catch (_) { fail() }
  }
})
