import { repository } from '../site'
import { formatStars, useGitHubStars } from '../useGitHubStars'
import DownloadButton from './DownloadButton'
import GitHubMark from './GitHubMark'
import Showcase from './Showcase'
import StarMark from './StarMark'

export default function Hero() {
  const stars = useGitHubStars()
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy shell" id="download" tabIndex={-1}>
        <h1 id="hero-title">
          Chess <em>Desktop</em>
        </h1>
        <p className="intro">
          Play on Chess.com and Lichess in one free, open-source app for Windows and Linux.{' '}
          <span className="whitespace-nowrap">Written in Rust with GPUI.</span>
        </p>
        <div className="hero-actions" data-nosnippet="">
          <DownloadButton />
          <a className="source-link" href={repository} target="_blank" rel="noreferrer">
            <GitHubMark size={18} /> View on GitHub
            <span
              className={`star-count ${stars === null ? 'invisible' : ''}`}
              aria-hidden={stars === null}
            >
              <StarMark />
              {stars === null ? '0' : formatStars(stars)}
            </span>
          </a>
        </div>
      </div>
      <div className="stage shell">
        <Showcase />
      </div>
    </section>
  )
}
