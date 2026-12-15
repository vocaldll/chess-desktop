<script lang="ts">
  interface Props {
    checked: boolean
    label: string
    disabled?: boolean
    onchange: (value: boolean) => void
  }

  let { checked, label, disabled = false, onchange }: Props = $props()
</script>

<label class="toggle" class:disabled>
  <input
    type="checkbox"
    aria-label={label}
    {checked}
    {disabled}
    onchange={(event) => onchange(event.currentTarget.checked)}
  />
  <span class="track"><span class="thumb"></span></span>
</label>

<style>
  .toggle {
    position: relative;
    display: inline-flex;
    flex: none;
    cursor: pointer;
  }

  .toggle.disabled {
    cursor: default;
    opacity: 0.4;
  }

  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }

  .track {
    pointer-events: none;
    display: block;
    width: 36px;
    height: 20px;
    padding: 2px;
    border-radius: var(--cd-radius-pill);
    background: var(--cd-track);
    transition: background var(--cd-transition);
  }

  .thumb {
    display: block;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--cd-background);
    transition: transform var(--cd-transition), background var(--cd-transition);
  }

  input:checked + .track {
    background: var(--cd-switch);
  }

  input:checked:hover:not(:disabled) + .track {
    background: var(--cd-brand-hover);
  }

  input:checked + .track .thumb {
    transform: translateX(16px);
  }

  input:focus-visible + .track {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }
</style>
