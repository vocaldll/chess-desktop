// @vitest-environment jsdom

import { beforeAll, describe, expect, it, vi } from 'vitest'
import { VOLUME_UPDATE_CHANNEL } from '../shared/volume'

const electron = vi.hoisted(() => ({
  on: vi.fn<(channel: string, listener: (event: unknown, percent: number) => void) => void>(),
}))

vi.mock('electron', () => ({
  ipcRenderer: { on: electron.on },
  contextBridge: {
    executeInMainWorld: ({ func, args }: { func: (...args: unknown[]) => void; args: unknown[] }) =>
      func(...args),
  },
}))

import { installMasterGain } from './audio'

class FakeAudioNode {
  readonly outputs: unknown[] = []
  constructor(readonly context: unknown) {}
  connect(node: unknown): unknown {
    this.outputs.push(node)
    return node
  }
  disconnect(node?: unknown): void {
    const kept = node ? this.outputs.filter((output) => output !== node) : []
    this.outputs.splice(0, this.outputs.length, ...kept)
  }
}

class FakeGain extends FakeAudioNode {
  readonly gain = { value: 1 }
}

class FakeDestination extends FakeAudioNode {}

class FakeAudioContext {
  readonly destination = new FakeDestination(this)
  createGain(): FakeGain {
    return new FakeGain(this)
  }
}

class FakeOfflineAudioContext extends Object {
  readonly destination = new FakeDestination(this)
}

const nativeVolume = Object.getOwnPropertyDescriptor(
  HTMLMediaElement.prototype,
  'volume',
) as PropertyDescriptor

describe('master gain preload', () => {
  let globalsBefore: string[]
  let setMaster: (percent: number) => void

  beforeAll(() => {
    vi.stubGlobal('AudioNode', FakeAudioNode)
    vi.stubGlobal('AudioDestinationNode', FakeDestination)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    globalsBefore = Object.getOwnPropertyNames(window)
    installMasterGain()

    const [channel, listener] = electron.on.mock.calls[0]
    expect(channel).toBe(VOLUME_UPDATE_CHANNEL)
    setMaster = (percent) => listener({}, percent)
  })

  it('leaves no trace in the page globals or patched function names', () => {
    expect(Object.getOwnPropertyNames(window)).toEqual(globalsBefore)
    expect(HTMLMediaElement.prototype.play.name).toBe('play')
    expect(AudioNode.prototype.connect.name).toBe('connect')
    expect(HTMLMediaElement.prototype.play.toString()).toContain('[native code]')
  })

  it('scales media elements while the page keeps reading its own volume', () => {
    const media = document.createElement('audio')
    setMaster(100)
    media.volume = 0.5
    setMaster(50)

    expect(nativeVolume.get?.call(media)).toBe(0.25)
    expect(media.volume).toBe(0.5)

    media.volume = 1
    expect(nativeVolume.get?.call(media)).toBe(0.5)
  })

  it('scales elements in the document the page never adjusted', () => {
    const media = document.body.appendChild(document.createElement('audio'))
    setMaster(30)

    expect(nativeVolume.get?.call(media)).toBe(0.3)
    expect(media.volume).toBe(1)
  })

  it('routes audio contexts through one adjustable gain', () => {
    setMaster(40)
    const context = new FakeAudioContext()
    const first = new FakeAudioNode(context)
    const second = new FakeAudioNode(context)

    expect(first.connect(context.destination)).toBe(context.destination)
    second.connect(context.destination)

    const gain = first.outputs[0] as FakeGain
    expect(gain).toBeInstanceOf(FakeGain)
    expect(second.outputs).toEqual([gain])
    expect(gain.outputs).toEqual([context.destination])
    expect(gain.gain.value).toBe(0.4)

    setMaster(80)
    expect(gain.gain.value).toBe(0.8)

    first.disconnect(context.destination)
    expect(first.outputs).toEqual([])
  })

  it('leaves offline rendering and other connections alone', () => {
    const offline = new FakeOfflineAudioContext()
    const node = new FakeAudioNode(offline)
    const other = new FakeAudioNode(offline)

    node.connect(offline.destination)
    node.connect(other)

    expect(node.outputs).toEqual([offline.destination, other])
  })
})
