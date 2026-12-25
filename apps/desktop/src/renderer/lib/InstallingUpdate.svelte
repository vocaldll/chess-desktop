<script lang="ts">
  import knight from '../../../resources/knight.webp'
</script>

<div class="installing" role="status">
  <img src={knight} alt="" width="72" height="72" />
  <h1>Updating Chess Desktop</h1>
  <p>The app will close and reopen on its own.</p>
  <div class="track"></div>
</div>

<style>
  .installing {
    position: fixed;
    inset: 0;
    z-index: 6000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: var(--cd-backdrop);
    -webkit-app-region: drag;
  }

  h1 {
    margin: var(--cd-space-5) 0 var(--cd-space-2);
    font-size: var(--cd-font-size-3xl);
    font-weight: var(--cd-font-weight-semibold);
    letter-spacing: -0.02em;
  }

  p {
    margin: 0 0 var(--cd-space-6);
    color: var(--cd-text-muted);
  }

  .track {
    width: min(352px, 80%);
    height: 6px;
    overflow: hidden;
    background: var(--cd-border);
  }

  .track::after {
    display: block;
    width: 30%;
    height: 100%;
    background: var(--cd-brand);
    animation: slide 1.2s ease-in-out infinite alternate;
    content: '';
  }

  @keyframes slide {
    to {
      transform: translateX(233%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .track::after {
      animation: none;
    }
  }
</style>
