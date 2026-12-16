<script lang="ts">
  interface Props {
    checked: boolean
    disabled?: boolean
    label: string
    onchange: (value: boolean) => void
  }

  let { checked, disabled = false, label, onchange }: Props = $props()
</script>

<label class="toggle">
  <input
    type="checkbox"
    aria-label={label}
    {checked}
    {disabled}
    onchange={(event) => {
      const next = event.currentTarget.checked
      event.currentTarget.checked = checked
      onchange(next)
    }}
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

  input:disabled {
    cursor: not-allowed;
  }

  input:disabled + .track {
    opacity: 0.55;
  }

  input:checked + .track .thumb {
    transform: translateX(16px);
  }

  input:focus-visible + .track {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }

  input:checked:enabled:hover + .track {
    background: var(--cd-brand-hover);
  }
</style>
