<script lang="ts">
  import {
    normalizeShortcutKey,
    resolveShortcutChord,
    SHORTCUTS,
    type Shortcut,
    type ShortcutAction,
    type ShortcutBinding,
    SINGLE_SITE_SHORTCUTS,
    shortcutBindings,
    shortcutChordMatchesBinding
  } from '$shared/shortcuts'
  import Key from './Key.svelte'
  import { overlays } from './overlays.svelte'
  import { settings } from './settings.svelte'

  interface EditingShortcut {
    command: ShortcutAction
    index: number
  }

  interface Props {
    matches: (...fields: string[]) => boolean
    searching: boolean
  }

  let { matches, searching }: Props = $props()

  const category = 'Keyboard shortcuts'
  const shortcuts = $derived(
    (settings.current.singleSite ? SINGLE_SITE_SHORTCUTS : SHORTCUTS).filter((shortcut) => {
      if (!searching) return true
      const keys = shortcut.chords.map((_, index) => chordFor(shortcut, index)?.label ?? '')
      return matches(category, shortcut.description, ...keys)
    })
  )
  const hasShortcutOverrides = $derived(
    Object.keys(settings.current.shortcutOverrides).length > 0
  )

  const showReset = $derived(
    hasShortcutOverrides && matches(category, 'Reset all shortcuts to their defaults')
  )

  let editingShortcut = $state<EditingShortcut | null>(null)
  let recordingError = $state('')

  $effect(() => {
    if (!editingShortcut) return
    window.api.shortcuts.setRecording(true)
    return () => window.api.shortcuts.setRecording(overlays.dialogs.length > 0)
  })

  function chordFor(shortcut: Shortcut, index: number) {
    return resolveShortcutChord(shortcut, index, settings.current.shortcutOverrides)
  }

  function isEditing(command: ShortcutAction, index: number): boolean {
    return editingShortcut?.command === command && editingShortcut.index === index
  }

  function beginEditing(command: ShortcutAction, index: number): void {
    editingShortcut = { command, index }
    recordingError = ''
  }

  function stopEditing(): void {
    editingShortcut = null
    recordingError = ''
  }

  async function setShortcutOverride(
    command: ShortcutAction,
    index: number,
    binding: ShortcutBinding | null
  ): Promise<void> {
    const shortcutOverrides = $state.snapshot(settings.current.shortcutOverrides)
    await settings.set('shortcutOverrides', {
      ...shortcutOverrides,
      [command]: {
        ...shortcutOverrides[command],
        [index]: binding
      }
    })
  }

  async function removeShortcut(command: ShortcutAction, index: number): Promise<void> {
    stopEditing()
    await setShortcutOverride(command, index, null)
  }

  async function resetAllShortcuts(): Promise<void> {
    stopEditing()
    await settings.set('shortcutOverrides', {})
  }

  function findConflict(
    command: ShortcutAction,
    index: number,
    binding: ShortcutBinding
  ): Shortcut | undefined {
    return SHORTCUTS.find((shortcut) =>
      shortcut.chords.some((_, candidateIndex) => {
        if (shortcut.command === command && candidateIndex === index) {
          return false
        }

        const chord = chordFor(shortcut, candidateIndex)
        return chord !== null && shortcutChordMatchesBinding(chord, binding)
      })
    )
  }

  async function recordShortcut(event: KeyboardEvent): Promise<void> {
    const editing = editingShortcut
    if (!editing || event.repeat) {
      return
    }

    if (event.key === 'Escape') {
      stopEditing()
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      await removeShortcut(editing.command, editing.index)
      return
    }

    if (['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'].includes(event.key)) {
      return
    }

    if (event.metaKey) {
      recordingError = 'System key unsupported'
      return
    }

    const binding: ShortcutBinding = {
      key: normalizeShortcutKey(event.key),
      control: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey
    }
    const hasModifier = binding.control || binding.alt || binding.shift
    const isFunctionKey = /^F(?:[1-9]|1[0-2])$/.test(binding.key)

    if (!hasModifier && !isFunctionKey) {
      recordingError = 'Modifier required'
      return
    }

    const bindings = shortcutBindings(binding, event.code)
    if (bindings.some((candidate) => findConflict(editing.command, editing.index, candidate))) {
      recordingError = 'Not available'
      return
    }

    stopEditing()
    await setShortcutOverride(editing.command, editing.index, bindings.at(-1) ?? binding)
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!editingShortcut || overlays.dialogs.length) return
    event.preventDefault()
    event.stopPropagation()
    void recordShortcut(event)
  }
</script>

<svelte:window onkeydowncapture={onKeydown} />

{#if showReset || shortcuts.length}
  <section>
    <div class="heading">
      <h3>{searching ? category : 'Shortcuts'}</h3>
      {#if showReset}
        <button
          type="button"
          class="button quiet"
          title="Reset all shortcuts to their defaults"
          onclick={resetAllShortcuts}
        >Reset all</button>
      {/if}
    </div>

    <div class="shortcuts">
      {#each shortcuts as shortcut (shortcut.command)}
        <div class="shortcut-row">
          <div>
            {shortcut.description}
            {#if editingShortcut?.command === shortcut.command}
              <div class="recording-hint">Esc cancel · Del remove</div>
            {/if}
          </div>
          <div class="keys">
            {#each shortcut.chords as _, index}
              {const chord = $derived(chordFor(shortcut, index))}
              {#if index > 0}<span class="or">or</span>{/if}

              {#if shortcut.customizable === false}
                <span title="This shortcut is fixed">
                  <Key label={chord?.label ?? 'None'} />
                </span>
              {:else}
                <button
                  type="button"
                  class={['shortcut-key', { 'editing-slot': isEditing(shortcut.command, index) }]}
                  title={`Edit ${shortcut.description.toLowerCase()} shortcut`}
                  aria-label={`Edit ${shortcut.description.toLowerCase()} shortcut ${index + 1}`}
                  onblur={stopEditing}
                  onclick={() => beginEditing(shortcut.command, index)}
                >
                  {#if isEditing(shortcut.command, index)}
                    <span class="recorder" aria-live="polite">
                      {#if recordingError}
                        <span class="error">{recordingError}</span>
                      {:else}
                        <span>
                          Press keys<span class="waiting-dots" aria-hidden="true">
                            <span>.</span><span>.</span><span>.</span>
                          </span>
                        </span>
                      {/if}
                    </span>
                  {:else}
                    <Key label={chord?.label ?? 'None'} />
                  {/if}
                </button>
              {/if}
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  .heading,
  .shortcut-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  .heading .button {
    min-height: 0;
    margin: -7px 0 5px;
    padding: 6px 12px;
  }

  .shortcuts {
    padding: 0 18px;
    background: var(--cd-surface-raised);
    border-radius: var(--cd-radius-lg);
  }

  .shortcut-row {
    min-height: 46px;
    padding: var(--cd-space-2) 0;
  }

  .shortcut-row + .shortcut-row {
    border-top: 1px solid var(--cd-border);
  }

  .keys {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    min-width: 0;
    gap: var(--cd-space-1);
  }

  .shortcut-key {
    display: flex;
    padding: 2px;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .shortcut-key:hover,
  .shortcut-key:focus-visible {
    background: var(--cd-accent-soft);
  }

  .shortcut-key:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 1px;
  }

  .shortcut-key.editing-slot {
    padding: 0;
  }

  .recorder {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: 26px;
    max-width: 112px;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid var(--cd-accent);
    border-radius: var(--cd-radius-sm);
    background: var(--cd-surface-raised);
    box-shadow: 0 0 0 2px var(--cd-accent-soft);
    color: var(--cd-accent);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-semibold);
    overflow-wrap: anywhere;
    text-align: center;
  }

  .recorder > span {
    display: block;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    white-space: normal;
    word-break: break-word;
  }

  .recorder .error {
    color: var(--cd-danger);
  }

  .waiting-dots {
    display: inline-flex;
  }

  .waiting-dots span {
    opacity: 0.25;
    animation: waiting-dot 1.2s ease-in-out infinite;
  }

  .waiting-dots span:nth-child(2) {
    animation-delay: 150ms;
  }

  .waiting-dots span:nth-child(3) {
    animation-delay: 300ms;
  }

  .recording-hint {
    margin-top: 2px;
    color: var(--cd-text-subtle);
    font-size: var(--cd-font-size-xs);
    font-weight: var(--cd-font-weight-regular);
    line-height: 16px;
  }

  .or {
    font-size: var(--cd-font-size-sm);
    color: var(--cd-text-subtle);
  }

  @keyframes waiting-dot {
    40% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .waiting-dots span {
      opacity: 1;
      animation: none;
    }
  }
</style>
