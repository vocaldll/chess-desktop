<script lang="ts">
  import Gamepad2 from '@lucide/svelte/icons/gamepad-2'
  import UserRound from '@lucide/svelte/icons/user-round'
  import { describePresence, PRESENCE_BUTTON, type PresenceLocation } from '$shared/presence'
  import type { SiteId } from '$shared/sites'
  import ChessComMark from './marks/ChessComMark.svelte'
  import LichessMark from './marks/LichessMark.svelte'
  import Segmented from './Segmented.svelte'
  import { settings } from './settings.svelte'

  type Scene = 'playing' | 'puzzles' | 'browsing'

  const scenes: { value: Scene; label: string }[] = [
    { value: 'playing', label: 'Playing' },
    { value: 'puzzles', label: 'Puzzles' },
    { value: 'browsing', label: 'Browsing' }
  ]

  const urls: Record<SiteId, Record<Scene, string>> = {
    chesscom: {
      playing: 'https://www.chess.com/game/live/1',
      puzzles: 'https://www.chess.com/puzzles',
      browsing: 'https://www.chess.com/'
    },
    lichess: {
      playing: 'https://lichess.org/Ab12Cd34',
      puzzles: 'https://lichess.org/training',
      browsing: 'https://lichess.org/'
    }
  }

  const marks = { chesscom: ChessComMark, lichess: LichessMark }

  const now = Date.now()
  const appStartedAt = now - 3_852_000
  const exampleGame = {
    mode: 'Rapid 10+5',
    correspondence: false,
    untimed: false,
    ownRating: '1520',
    opponent: 'SomePlayer',
    opponentRating: '1480',
    startedAt: now - 252_000
  }

  let scene = $state<Scene>('playing')

  const location = $derived.by((): PresenceLocation => {
    const siteId = settings.current.activeSite
    const url = urls[siteId][scene]
    return scene === 'playing'
      ? { siteId, url, role: 'playing', game: exampleGame }
      : { siteId, url, role: 'unknown', game: null, puzzleRating: scene === 'puzzles' ? '2100' : null }
  })
  const presence = $derived(describePresence(location, settings.current, appStartedAt))
  const Mark = $derived(marks[location.siteId])

  function formatElapsed(startedAt: number): string {
    const seconds = Math.floor((now - startedAt) / 1000)
    const pad = (value: number) => String(value).padStart(2, '0')
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor(seconds / 60) % 60
    return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(seconds % 60)}`
  }
</script>

<div class="preview">
  <Segmented
    label="Preview activity"
    options={scenes}
    value={scene}
    onchange={(value) => (scene = value)}
  />

  <section class="profile" aria-label="Discord profile preview">
    <div class="banner"></div>
    <div class="avatar"><UserRound size={34} strokeWidth={1.8} /><span class="online"></span></div>
    <div class="content">
      <div class="display-name">Your name</div>
      <div class="username">username</div>

      <div class="activity">
        <div class="heading">Playing</div>
        <div class="summary">
          <div class="artwork" title={presence.assetText}><Mark size={40} /></div>
          <div class="lines">
            <div class="app">Chess</div>
            {#if presence.details}
              <div class="line" title={presence.details}>{presence.details}</div>
            {/if}
            {#if presence.state}
              <div class="line" title={presence.state}>{presence.state}</div>
            {/if}
            {#if presence.startedAt !== null}
              <div class="elapsed">
                <Gamepad2 size={14} aria-hidden="true" />
                {formatElapsed(presence.startedAt)}
              </div>
            {/if}
          </div>
        </div>
        <div class="link">{PRESENCE_BUTTON.label}</div>
      </div>
    </div>
  </section>
  <p>Example profile and game. Discord may look slightly different.</p>
</div>

<style>
  .preview {
    --discord-profile: #242429;
    --discord-card: #2f3035;
    --discord-control: #44454c;
    --discord-text: #f2f3f5;
    --discord-muted: #b5bac1;
    --discord-brand: #5865f2;
    --discord-online: #43a25a;

    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--cd-space-3);
  }

  .profile {
    position: relative;
    width: 100%;
    overflow: hidden;
    border-radius: var(--cd-radius-lg);
    background: var(--discord-profile);
    color: var(--discord-text);
    font-size: var(--cd-font-size-md);
    line-height: 1.35;
  }

  .banner {
    height: 64px;
    background: var(--discord-brand);
  }

  .avatar {
    position: absolute;
    top: 30px;
    left: 14px;
    display: grid;
    place-items: center;
    width: 70px;
    height: 70px;
    border: 5px solid var(--discord-profile);
    border-radius: 50%;
    background: var(--discord-control);
    color: var(--discord-muted);
  }

  .online {
    position: absolute;
    right: -3px;
    bottom: -3px;
    width: 20px;
    height: 20px;
    border: 4px solid var(--discord-profile);
    border-radius: 50%;
    background: var(--discord-online);
  }

  .content {
    padding: 44px 14px 14px;
  }

  .display-name {
    font-size: var(--cd-font-size-xl);
    font-weight: var(--cd-font-weight-bold);
  }

  .username,
  .heading {
    color: var(--discord-muted);
  }

  .activity {
    margin-top: var(--cd-space-3);
    padding: var(--cd-space-3);
    border-radius: var(--cd-radius-lg);
    background: var(--discord-card);
  }

  .heading {
    margin-bottom: var(--cd-space-2);
    font-size: var(--cd-font-size-sm);
    font-weight: var(--cd-font-weight-medium);
  }

  .summary {
    display: flex;
    gap: 10px;
  }

  .artwork {
    display: grid;
    flex: none;
    place-items: center;
    width: 60px;
    height: 60px;
    border-radius: var(--cd-radius-lg);
    background: var(--discord-profile);
  }

  .lines {
    min-width: 0;
  }

  .app {
    font-size: var(--cd-font-size-base);
    font-weight: var(--cd-font-weight-semibold);
  }

  .line {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .elapsed {
    display: flex;
    align-items: center;
    gap: var(--cd-space-1);
    color: var(--discord-online);
    font-variant-numeric: tabular-nums;
  }

  .link {
    margin-top: var(--cd-space-3);
    padding: 6px;
    border-radius: var(--cd-radius-md);
    background: var(--discord-control);
    font-weight: var(--cd-font-weight-medium);
    text-align: center;
  }

  p {
    margin: 0;
    color: var(--cd-text-muted);
    font-size: var(--cd-font-size-sm);
    text-align: center;
  }
</style>
