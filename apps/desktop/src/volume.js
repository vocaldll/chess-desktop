;(() => {
  // WebView2 also runs initialization scripts in subframes.
  if (window !== window.top || window.__chessDesktopVolume) return

  // Stay silent until the host supplies the current level for this navigation.
  let master = 0
  const gains = new Set()
  const NativeContext = window.AudioContext || window.webkitAudioContext
  if (NativeContext) {
    class ManagedContext extends NativeContext {
      constructor(...args) {
        super(...args)
        const gain = this.createGain()
        gain.gain.value = master
        gain.connect(this.destination)
        gains.add(new WeakRef(gain))
        Object.defineProperty(this, 'destination', { get: () => gain })
      }
    }
    window.AudioContext = window.webkitAudioContext = ManagedContext
  }

  const media = HTMLMediaElement.prototype
  const volume = Object.getOwnPropertyDescriptor(media, 'volume')
  const levels = new WeakMap()
  const players = new Set()
  function scale(player, level = levels.get(player) ?? volume.get.call(player)) {
    volume.set.call(player, level * master)
    if (!levels.has(player)) players.add(new WeakRef(player))
    levels.set(player, level)
  }

  Object.defineProperty(media, 'volume', {
    configurable: true,
    get() {
      return levels.get(this) ?? volume.get.call(this)
    },
    set(value) {
      const level = Number(value)
      if (!(level >= 0 && level <= 1)) {
        return volume.set.call(this, level)
      }
      scale(this, level)
    },
  })

  // Chess sounds can use detached Audio objects that never reach the document.
  const play = media.play
  media.play = function (...args) {
    scale(this)
    return play.apply(this, args)
  }
  document.addEventListener(
    'play',
    (event) => {
      if (event.target instanceof HTMLMediaElement) scale(event.target)
    },
    true,
  )

  window.__chessDesktopVolume = (percent) => {
    master = percent / 100
    for (const ref of gains) {
      const gain = ref.deref()
      if (gain) gain.gain.value = master
      else gains.delete(ref)
    }
    for (const ref of players) {
      const player = ref.deref()
      if (player) scale(player)
      else players.delete(ref)
    }
  }
})()
