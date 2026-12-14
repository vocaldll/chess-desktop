import { ChartNoAxesColumn, Expand, X } from 'lucide-react'
import { type ComponentType, useRef, useState } from 'react'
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

type ShowcaseProps = {
  shots?: readonly [Screenshot, ...Screenshot[]]
  loading?: 'eager' | 'lazy'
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

const heroShots: readonly [Screenshot, ...Screenshot[]] = [
  windowShot(
    'chesscom-home',
    'Chess.com',
    'Chess Desktop showing the Chess.com home page',
    ChessComMark,
  ),
  windowShot('lichess-home', 'Lichess', 'Lichess quick pairing in Chess Desktop', LichessMark),
  windowShot(
    'lichess-analysis',
    'Analysis',
    'Greco’s Gambit on the Lichess analysis board in Chess Desktop',
    ChartNoAxesColumn,
  ),
]

export default function Showcase({ shots = heroShots, loading = 'eager' }: ShowcaseProps) {
  const lightbox = useRef<HTMLDialogElement>(null)
  const [active, setActive] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const shot = shots[active]
  const selector = shots.length > 1 && (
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
      <figure>
        {selector}
        <button
          type="button"
          className="showcase-trigger"
          onClick={() => {
            lightbox.current?.showModal()
            setExpanded(true)
          }}
        >
          <img
            className="showcase-image"
            src={shot.src}
            srcSet={shot.srcSet}
            sizes={
              shots.length > 1 ? 'min(92vw, 1000px)' : '(max-width: 800px) 92vw, min(49vw, 570px)'
            }
            width={shot.width}
            height={shot.height}
            alt={shot.alt}
            loading={loading}
            fetchPriority={loading === 'eager' ? 'high' : 'auto'}
          />
          <span>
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
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            setActive((active + (event.key === 'ArrowLeft' ? -1 : 1) + shots.length) % shots.length)
          }
        }}
      >
        {expanded && (
          <img
            src={shot.src}
            srcSet={shot.srcSet}
            sizes={`min(96vw, ${shot.width}px)`}
            width={shot.width}
            height={shot.height}
            alt={shot.alt}
          />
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
