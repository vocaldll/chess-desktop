<script lang="ts">
  import knight from '../../../resources/knight.webp'
</script>

<div class="installing">
  <!-- Must match resources/splash.bmp, which replaces the card when the app closes. -->
  <div class="card" role="status">
    <img src={knight} alt="" />
    <h1>Updating Chess Desktop</h1>
    <p>It will reopen in a few seconds.</p>
    <div class="track"></div>
  </div>
</div>

<style>
  .installing {
    position: fixed;
    inset: 0;
    z-index: 6000;
    display: grid;
    place-items: center;
    background: var(--cd-scrim);
    -webkit-app-region: drag;
  }

  .card {
    position: relative;
    width: 400px;
    height: 132px;
    background: var(--cd-background);
    border: 1px solid var(--cd-border);
    border-radius: var(--cd-radius-lg);
    box-shadow: var(--cd-shadow-modal);
  }

  .card > * {
    position: absolute;
    margin: 0;
  }

  img {
    top: 26px;
    left: 24px;
    width: 52px;
    height: 52px;
  }

  h1 {
    top: 27px;
    left: 92px;
    font-size: var(--cd-font-size-xl);
    font-weight: var(--cd-font-weight-semibold);
    line-height: 24px;
    letter-spacing: -0.01em;
  }

  p {
    top: 54px;
    left: 92px;
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-md);
    line-height: 18px;
  }

  .track {
    top: 99px;
    left: 23px;
    width: 352px;
    height: 6px;
    background: var(--cd-border);
  }

  .track::after {
    display: block;
    width: 10%;
    height: 100%;
    background: var(--cd-brand);
    animation:
      fill 1s ease-out,
      pulse 1s ease-in-out 2s infinite alternate;
    content: '';
  }

  @keyframes fill {
    from {
      width: 0;
    }
  }

  @keyframes pulse {
    to {
      opacity: 0.4;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .track::after {
      animation: none;
    }
  }
</style>
