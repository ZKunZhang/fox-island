// Decode the small local WAVs once. Each playback gets its own one-shot source.
const cues = [
  'tap',
  'pick',
  'drop',
  'deny',
  'start',
  'summon',
  'hit',
  'kill',
  'merge',
  'hatch',
  'hurt',
  'win',
  'lose',
]

module.exports = function createAudio() {
  let context,
    closed = false
  const buffers = new Map()
  const active = new Set()
  const fallback = new Map()

  function useSample(name) {
    if (closed || fallback.has(name)) return
    try {
      const player = wx.createInnerAudioContext()
      player.onError((error) => console.warn('音效播放失败', name, error))
      player.src = '/sfx/' + name + '.wav'
      fallback.set(name, player)
    } catch (error) {
      console.warn('音效不可用', name, error)
    }
  }
  function decode(name) {
    const failed = (error) => {
      if (closed) return
      console.warn('音效改用独立播放器', name, error)
      useSample(name)
    }
    wx.getFileSystemManager().readFile({
      filePath: 'sfx/' + name + '.wav',
      success({ data }) {
        if (closed) return
        try {
          context.decodeAudioData(
            data,
            (buffer) => {
              if (!closed) buffers.set(name, buffer)
            },
            failed,
          )
        } catch (error) {
          failed(error)
        }
      },
      fail: failed,
    })
  }
  try {
    context = wx.createWebAudioContext()
    for (const name of cues) decode(name)
  } catch (error) {
    console.warn('WebAudio 初始化失败', error)
    for (const name of cues) useSample(name)
  }
  function resume() {
    if (!closed && context && context.state === 'suspended') {
      Promise.resolve(context.resume()).catch((error) =>
        console.warn('音效恢复失败', error),
      )
    }
  }
  function stop() {
    for (const source of active) {
      source.onended = null
      source.stop(0)
      source.disconnect()
    }
    active.clear()
    for (const player of fallback.values()) if (!player.paused) player.stop()
  }
  return {
    play(name) {
      if (closed) return
      try {
        const buffer = buffers.get(name)
        if (!buffer) {
          // An early tap can arrive before decoding finishes. Never queue stale cues.
          if (!fallback.has(name)) useSample(name)
          const player = fallback.get(name)
          if (player && player.paused) player.play()
          return
        }
        resume()
        if (active.size >= 10 || (name === 'hit' && active.size >= 5)) return
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(context.destination)
        source.onended = () => {
          if (active.delete(source)) source.disconnect()
        }
        active.add(source)
        try {
          source.start()
        } catch (error) {
          active.delete(source)
          source.disconnect()
          throw error
        }
      } catch (error) {
        console.warn('音效播放失败', name, error)
      }
    },
    stop,
    resume,
    destroy() {
      closed = true
      stop()
      for (const player of fallback.values()) player.destroy()
      fallback.clear()
      buffers.clear()
      if (context)
        Promise.resolve(context.close()).catch((error) =>
          console.warn('关闭音效失败', error),
        )
    },
  }
}
