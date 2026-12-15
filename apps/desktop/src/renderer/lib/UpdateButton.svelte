<script lang="ts">
  import { updates } from './updates.svelte'

  const disabled = $derived(
    updates.installing ||
    updates.checking ||
    updates.checkResult?.status === 'downloading' ||
    (!updates.downloadedVersion && updates.checkResult?.status !== 'available' &&
      (!updates.info?.canCheck || updates.checkResult?.status === 'unsupported'))
  )
  const label = $derived.by(() => {
    if (updates.installing) {
      return 'Restarting'
    }

    if (updates.downloadedVersion) {
      return 'Restart to update'
    }

    if (updates.checking) {
      return 'Checking…'
    }

    if (updates.checkResult?.status === 'current') {
      return 'Up to date'
    }

    if (updates.checkResult?.status === 'available') {
      return 'Download update'
    }

    if (updates.checkResult?.status === 'downloading') {
      return 'Downloading…'
    }

    if (updates.checkResult?.status === 'error') {
      return 'Try again'
    }

    if (updates.checkResult?.status === 'unsupported') {
      return 'Unavailable'
    }

    return 'Check for updates'
  })
  const title = $derived.by(() => {
    if (updates.downloadedVersion) {
      return `Restart to update to version ${updates.downloadedVersion}`
    }

    if (updates.checking) {
      return 'Checking for updates'
    }

    if (updates.checkResult?.status === 'available') {
      return `Download version ${updates.checkResult.version}`
    }

    if (updates.checkResult?.status === 'downloading') {
      return `Version ${updates.checkResult.version} is downloading in the background`
    }

    if (updates.infoFailed) {
      return 'Update information is unavailable'
    }

    if (
      updates.checkResult?.status === 'unsupported' ||
      (updates.info && !updates.info.canCheck)
    ) {
      return 'Update checks are unavailable for this build'
    }

    if (updates.checkResult?.status === 'error') {
      return "Couldn't check for updates"
    }

    if (updates.checkResult?.status === 'current') {
      return "You're up to date"
    }

    return 'Check for updates'
  })

  function onUpdateClick(): void {
    if (updates.downloadedVersion) {
      void updates.install()
    } else if (updates.checkResult?.status === 'available') {
      updates.download()
    } else {
      void updates.check()
    }
  }
</script>

<button
  type="button"
  class="update-check"
  class:error={updates.checkResult?.status === 'error'}
  {title}
  {disabled}
  onclick={onUpdateClick}
  aria-live="polite"
>
  {label}
</button>

<style>
  .update-check {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-sm);
    background: var(--cd-surface-raised);
    color: var(--cd-text-muted);
    font-family: inherit;
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
    white-space: nowrap;
    cursor: pointer;
    transition:
      background var(--cd-transition),
      border-color var(--cd-transition),
      color var(--cd-transition);
  }

  .update-check:hover:where(:enabled) {
    background: var(--cd-surface-hover);
    border-color: var(--cd-text-subtle);
    color: var(--cd-text);
  }

  .update-check:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .update-check.error {
    color: var(--cd-danger);
  }

  .update-check:focus-visible {
    outline: 2px solid var(--cd-focus-ring);
    outline-offset: 2px;
  }
</style>
