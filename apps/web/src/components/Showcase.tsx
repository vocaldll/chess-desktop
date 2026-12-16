import { Expand, X } from 'lucide-preact'
import type { ComponentType } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { useSwipe } from '../useSwipe'
import ChessComMark from './ChessComMark'
import LichessMark from './LichessMark'

type Screenshot = {
  src: string
  srcSet: string
  label: string
  alt: string
  width: number
  height: number
  mark?: ComponentType<{ size?: number }>
}

function windowShot(
  name: string,
  label: string,
  alt: string,
  mark: Screenshot['mark'],
): Screenshot {
  return {
    src: `/${name}-1440.webp`,
    srcSet: [672, 960, 1440].map((width) => `/${name}-${width}.webp ${width}w`).join(', '),
    label,
    alt,
    mark,
    width: 1440,
    height: 910,
  }
}

const shots: readonly Screenshot[] = [
  windowShot(
    'chesscom-home',
    'Chess.com',
    'Chess Desktop showing the Chess.com home page',
    ChessComMark,
  ),
  windowShot('lichess-home', 'Lichess', 'Lichess quick pairing in Chess Desktop', LichessMark),
]

type SlidesProps = {
  active: number
  sizes: string
}

function Slides({ active, sizes }: SlidesProps) {
  return (
    <span className="slides" style={{ '--active': active }}>
      {shots.map((shot, index) => (
        <span key={shot.src} className="slide">
          <img
            src={shot.src}
            srcSet={shot.srcSet}
            sizes={sizes}
            width={shot.width}
            height={shot.height}
            alt={index === active ? shot.alt : ''}
            fetchPriority={index === active ? 'high' : 'low'}
            draggable={false}
          />
        </span>
      ))}
    </span>
  )
}

export default function Showcase() {
  const lightbox = useRef<HTMLDialogElement>(null)
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const swipe = useSwipe(active, shots.length, setActive)
  const selector = (
    <fieldset className="shot-selector" aria-label="Choose screenshot">
      {shots.map(({ label, mark: Mark }, index) => (
        <button
          key={label}
          type="button"
          aria-pressed={index === active}
          onClick={() => setActive(index)}
        >
          {Mark && <Mark size={17} aria-hidden="true" />}
          {label}
        </button>
      ))}
    </fieldset>
  )
  return (
    <>
      <figure data-active-shot={shots[active].label}>
        {selector}
        <button
          type="button"
          className="showcase-trigger"
          {...swipe}
          onClick={() => {
            lightbox.current?.showModal()
            setExpanded(true)
          }}
        >
          <Slides active={active} sizes="min(92vw, 1000px)" />
          <span className="view-full">
            <Expand size={14} aria-hidden="true" />
            View full size
          </span>
        </button>
      </figure>
      <dialog
        ref={lightbox}
        aria-label="Screenshot preview"
        onClose={() => setExpanded(false)}
        onClick={(event) => {
          if (event.target instanceof Element && !event.target.closest('img, fieldset, form')) {
            event.currentTarget.close()
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            setActive((active + (event.key === 'ArrowLeft' ? -1 : 1) + shots.length) % shots.length)
          }
        }}
      >
        {expanded && (
          <div className="full-size" {...swipe}>
            <Slides active={active} sizes={`min(96vw, ${shots[active].width}px)`} />
          </div>
        )}
        {selector}
        <form method="dialog">
          <button className="close-preview" type="submit" aria-label="Close">
            <X size={20} aria-hidden="true" />
          </button>
        </form>
      </dialog>
    </>
  )
}
