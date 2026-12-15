<script lang="ts">
  import Volume1 from '@lucide/svelte/icons/volume-1'
  import Volume2 from '@lucide/svelte/icons/volume-2'
  import VolumeX from '@lucide/svelte/icons/volume-x'
  import { MAX_VOLUME, MIN_VOLUME } from '$shared/volume'
  import { settings } from './settings.svelte'

  let level = $state(settings.current.volume)
  const muted = $derived(settings.current.soundMuted)
  const silent = $derived(muted || level === MIN_VOLUME)
  const Icon = $derived(silent ? VolumeX : level < 50 ? Volume1 : Volume2)

  $effect(() => {
    level = settings.current.volume
  })

  function commit(percent: number): void {
    void settings.set('volume', percent)
    if (muted && percent > MIN_VOLUME) {
      void settings.set('soundMuted', false)
    }
  }
</script>

<div class="volume">
  <span>Volume</span>
  <button
    type="button"
    class="mute"
    title={muted ? 'Unmute' : 'Mute'}
    aria-label={muted ? 'Unmute' : 'Mute'}
    onclick={() => settings.set('soundMuted', !muted)}
  >
    <Icon size={16} strokeWidth={1.8} />
  </button>
  <input
    class="slider"
    class:silent
    style:--fill="{level}%"
    type="range"
    min={MIN_VOLUME}
    max={MAX_VOLUME}
    step="1"
    bind:value={level}
    aria-label="Volume level"
    oninput={(event) => window.api.audio.setVolume(event.currentTarget.valueAsNumber)}
    onchange={(event) => commit(event.currentTarget.valueAsNumber)}
  />
  <span class="value">{level}%</span>
</div>

<style>
  .volume {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 46px;
  }

  .mute {
    display: grid;
    place-items: center;
    flex: none;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--cd-radius-sm);
    background: transparent;
    color: var(--cd-text-muted);
    cursor: pointer;
    transition:
      background var(--cd-transition),
      color var(--cd-transition);
  }

  .mute:hover {
    background: var(--cd-surface-hover);
    color: var(--cd-text);
  }

  .mute:focus-visible {
    outline: 2px solid var(--cd-accent);
    outline-offset: -2px;
  }

  .slider {
    flex: 1;
    min-width: 0;
    height: 6px;
    margin: 0;
    border-radius: 999px;
    background: linear-gradient(
      to right,
      var(--cd-accent) 0 var(--fill),
      var(--cd-border) var(--fill) 100%
    );
    appearance: none;
    cursor: pointer;
    transition: opacity var(--cd-transition);
  }

  .slider.silent {
    opacity: 0.4;
  }

  .slider::-webkit-slider-thumb {
    width: 14px;
    height: 14px;
    border: 0;
    border-radius: 999px;
    background: var(--cd-accent);
    appearance: none;
    cursor: pointer;
  }

  .slider:focus-visible {
    outline: 2px solid var(--cd-accent);
    outline-offset: 4px;
  }

  .value {
    flex: none;
    width: 34px;
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

</style>
