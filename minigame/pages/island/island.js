const createGame = require('../../core.js')
const createAudio = require('../../audio.js')

Page({
  data: { failure: '', guard: false },
  onReady() {
    this.audio = createAudio()
    this.visible = true
    this.measure()
  },
  onResize() {
    if (this.audio) this.measure()
  },
  measure() {
    const version = (this.layoutVersion = (this.layoutVersion || 0) + 1)
    this.stopLoop()
    this.createSelectorQuery()
      .select('#island')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!this.audio || version !== this.layoutVersion) return
        try {
          const view = res[0]
          if (!view || !view.node || !view.width || !view.height)
            throw new Error('无法获取 2D 画布')
          const canvas = (this.canvas = view.node)
          const { pixelRatio, safeArea } = wx.getWindowInfo()
          const menu = wx.getMenuButtonBoundingClientRect()
          const top = Math.max(menu.bottom + 6, safeArea ? safeArea.top : 0)
          const bottom = Math.min(
            view.height,
            safeArea ? safeArea.bottom : view.height,
          )
          if (!(bottom > top)) throw new Error('画布安全区域无效')
          const scale = Math.min(view.width / 396, (bottom - top) / 704)
          const height = Math.min(832, (bottom - top) / scale)
          const left = (view.width - 396 * scale) / 2
          const offset = top + (bottom - top - height * scale) / 2
          const ratio = Math.min(pixelRatio, 3)
          canvas.width = Math.round(view.width * ratio)
          canvas.height = Math.round(view.height * ratio)
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#183445'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.scale(ratio, ratio)
          ctx.translate(left, offset)
          ctx.scale(scale, scale)
          ctx.beginPath()
          ctx.rect(0, 0, 396, height)
          ctx.clip()
          this.viewport = { left, offset, scale }
          const storage = {
            read: (key) => wx.getStorageSync(key),
            write: (key, value) => wx.setStorageSync(key, value),
          }
          if (this.game) this.game.resize(ctx, height)
          else
            this.game = createGame(
              ctx,
              () =>
                wx.createOffscreenCanvas({
                  type: '2d',
                  width: 1188,
                  height: 1848,
                }),
              storage,
              this.audio,
              height,
            )
          this.startLoop()
        } catch (error) {
          this.fail(error)
        }
      })
  },
  fail(error) {
    console.error('[狐岛守卫战] 启动或绘制失败', error)
    this.stopLoop()
    this.setData({ failure: '画面加载失败，请重新进入。' + error.message })
  },
  startLoop() {
    if (!this.visible || !this.game || this.running) return
    this.running = true
    const tick = () => {
      if (!this.running) return
      try {
        this.game.frame()
        // Update WXML only at screen transitions, never for individual animation frames.
        const guard = this.game.guardBack()
        if (guard !== this.data.guard) this.setData({ guard })
        this.frameId = this.canvas.requestAnimationFrame(tick)
      } catch (error) {
        this.fail(error)
      }
    }
    tick()
  },
  stopLoop() {
    this.running = false
    if (this.frameId != null) this.canvas.cancelAnimationFrame(this.frameId)
    this.frameId = null
  },
  onBackGesture() {
    // Programmatic dismissal (pause button, map, result) also fires beforeleave.
    if (!this.data.guard || !this.game || !this.game.guardBack()) return
    this.game.pause()
    this.setData({ guard: false })
  },
  onShow() {
    if (this.audio) this.audio.resume()
    this.visible = true
    this.startLoop()
  },
  onHide() {
    this.visible = false
    this.stopLoop()
    if (this.game) this.game.hide()
  },
  onUnload() {
    this.stopLoop()
    if (this.audio) this.audio.destroy()
    this.game = this.audio = this.canvas = null
  },
  touch(method, event) {
    if (!this.running) return
    const { left, offset, scale } = this.viewport
    for (const p of event.changedTouches) {
      this.game[method](
        p.identifier,
        (p.clientX - left) / scale,
        (p.clientY - offset) / scale,
      )
      if (method === 'down') break
    }
  },
  onDown(e) {
    if (this.audio) this.audio.resume()
    this.touch('down', e)
  },
  onMove(e) {
    this.touch('move', e)
  },
  onUp(e) {
    this.touch('up', e)
  },
  onCancel(e) {
    this.touch('cancel', e)
  },
})
