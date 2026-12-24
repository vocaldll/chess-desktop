<script lang="ts" generics="T extends string">
  interface Props {
    label: string
    options: readonly { value: T; label: string }[]
    value: T
    disabled?: boolean
    onchange: (value: T) => void
  }

  let { label, options, value, disabled = false, onchange }: Props = $props()

  const name = $props.id()
</script>

<div class="segmented" role="radiogroup" aria-label={label}>
  {#each options as option (option.value)}
    <label>
      <input
        type="radio"
        {name}
        value={option.value}
        checked={option.value === value}
        {disabled}
        onchange={() => onchange(option.value)}
      />
      <span>{option.label}</span>
    </label>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    flex: none;
    gap: 2px;
    padding: 3px;
    border-radius: var(--cd-radius-md);
    background: var(--cd-surface);
  }

  label {
    position: relative;
    cursor: pointer;
  }

  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }

  span {
    display: block;
    padding: 5px 10px;
    border-radius: var(--cd-radius-sm);
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
    white-space: nowrap;
    transition: background var(--cd-transition), color var(--cd-transition);
  }

  input:hover:where(:enabled) + span {
    color: var(--cd-text);
  }

  input:checked + span {
    background: var(--cd-control);
    color: var(--cd-text);
  }

  input:disabled {
    cursor: not-allowed;
  }

  input:disabled + span {
    opacity: 0.55;
  }

  input:focus-visible + span {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 1px;
  }
</style>
