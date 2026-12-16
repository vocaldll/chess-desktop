<script lang="ts">
  import type { SiteId } from '$shared/sites'
  import knight from '../../../resources/knight.webp'
  import ChessComMark from './marks/ChessComMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'

  let { siteId }: { siteId: SiteId } = $props()

  const Mark = $derived(siteId === 'chesscom' ? ChessComMark : LichessMark)
</script>

<div class="off-the-board">
  <svg viewBox="-2 -2 620 268" aria-hidden="true">
    <defs>
      <linearGradient id="board-fade-left">
        <stop stop-opacity="0" />
        <stop offset="0.62" />
      </linearGradient>
      <linearGradient id="board-fade-down" x2="0" y2="1">
        <stop offset="0.45" />
        <stop offset="1" stop-opacity="0" />
      </linearGradient>
      <mask id="board-mask-left">
        <rect width="528" height="264" fill="url(#board-fade-left)" />
      </mask>
      <mask id="board-mask-down">
        <rect width="528" height="264" fill="url(#board-fade-down)" />
      </mask>
      <pattern id="board-squares" width="176" height="176" patternUnits="userSpaceOnUse">
        <rect class="square-light" width="176" height="176" />
        <path class="square-dark" d="M88 0h88v88H88zM0 88h88v88H0z" />
      </pattern>
    </defs>
    <g mask="url(#board-mask-down)">
      <path mask="url(#board-mask-left)" fill="url(#board-squares)" d="M0 0H516a12 12 0 0 1 12 12V264H0Z" />
    </g>
    <rect class="missing-square" x="535" y="7" width="74" height="74" rx="10" />
    <g transform="translate(550 22)"><Mark size={44} /></g>
    <path class="arrow-line" d="M430 132H572V103" />
    <path class="arrow-head" d="M557 106L572 86L587 106Z" />
    <image href={knight} x="363" y="99" width="66" height="66" />
  </svg>
</div>

<style>
  .off-the-board {
    position: relative;
    width: 460px;
    max-width: 100%;
    margin: 0 auto var(--cd-space-6);
    color: var(--cd-text);
  }

  .off-the-board::before {
    position: absolute;
    inset: -45% -35%;
    z-index: -1;
    background: radial-gradient(
      ellipse,
      color-mix(in srgb, var(--cd-brand) 14%, transparent),
      transparent 68%
    );
    content: '';
  }

  svg {
    display: block;
  }

  mask {
    mask-type: alpha;
  }

  .square-light {
    fill: color-mix(in srgb, var(--cd-brand) 30%, var(--cd-background));
  }

  .square-dark {
    fill: color-mix(in srgb, var(--cd-brand) 10%, var(--cd-background));
  }

  .missing-square {
    fill: var(--cd-accent-soft);
    stroke: var(--cd-brand);
    stroke-opacity: 0.55;
    stroke-width: 2;
    stroke-dasharray: 7;
  }

  .arrow-line {
    fill: none;
    stroke: var(--cd-brand);
    stroke-width: 11;
    stroke-linejoin: round;
  }

  .arrow-head {
    fill: var(--cd-brand);
  }
</style>
