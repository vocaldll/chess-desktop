import { contextBridge, ipcRenderer } from 'electron'
import { VOLUME_UPDATE_CHANNEL } from '../shared/volume'

type VolumeListener = (percent: number) => void

// Serialized into the page, so it must not reference anything outside itself.
// Proxies keep the patched functions' names and native appearance.
function installInPage(onVolume: (listener: VolumeListener) => void): void {
  let master = 1

  const gains = new Map<BaseAudioContext, GainNode>()
  const intents = new WeakMap<HTMLMediaElement, number>()
  const tracked = new Set<WeakRef<HTMLMediaElement>>()

  const volume = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    'volume',
  ) as Required<PropertyDescriptor>
  const { connect, disconnect } = AudioNode.prototype

  const track = (media: HTMLMediaElement): void => {
    if (!intents.has(media)) {
      intents.set(media, volume.get.call(media))
      tracked.add(new WeakRef(media))
    }
  }

  const rescale = (media: HTMLMediaElement): void => {
    volume.set.call(media, (intents.get(media) ?? 1) * master)
  }

  const throughGain = (node: unknown): unknown => {
    if (!(node instanceof AudioDestinationNode) || !(node.context instanceof AudioContext)) {
      return node
    }

    let gain = gains.get(node.context)

    if (!gain) {
      gain = node.context.createGain()
      gain.gain.value = master
      Reflect.apply(connect, gain, [node])
      gains.set(node.context, gain)
    }

    return gain
  }

  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    ...volume,
    get: new Proxy(volume.get, {
      apply: (target, media, args) => intents.get(media) ?? Reflect.apply(target, media, args),
    }),
    set: new Proxy(volume.set, {
      apply: (target, media, [value]) => {
        Reflect.apply(target, media, [value * master])
        track(media)
        intents.set(media, Number(value))
      },
    }),
  })

  HTMLMediaElement.prototype.play = new Proxy(HTMLMediaElement.prototype.play, {
    apply: (target, media, args) => {
      track(media)
      rescale(media)
      return Reflect.apply(target, media, args)
    },
  })

  AudioNode.prototype.connect = new Proxy(connect, {
    apply: (target, node, args) => Reflect.apply(target, node, args.map(throughGain)) && args[0],
  })

  AudioNode.prototype.disconnect = new Proxy(disconnect, {
    apply: (target, node, args) => Reflect.apply(target, node, args.map(throughGain)),
  })

  onVolume((percent) => {
    master = percent / 100

    for (const gain of gains.values()) {
      gain.gain.value = master
    }

    for (const media of document.querySelectorAll<HTMLMediaElement>('audio, video')) {
      track(media)
    }

    for (const ref of tracked) {
      const media = ref.deref()

      if (media) {
        rescale(media)
      } else {
        tracked.delete(ref)
      }
    }
  })
}

export function installMasterGain(): void {
  contextBridge.executeInMainWorld({
    func: installInPage,
    args: [
      (listener: VolumeListener) => {
        ipcRenderer.on(VOLUME_UPDATE_CHANNEL, (_event, percent: number) => listener(percent))
      },
    ],
  })
}
