import Footer from './components/Footer'
import OffTheBoard from './components/OffTheBoard'
import { site } from './site'

export default function NotFound() {
  return (
    <div className="not-found">
      <header className="site-header shell">
        <a className="wordmark" href="/" aria-label="Chess Desktop home">
          <img
            src="/logo-64.webp"
            srcSet="/logo-32.webp 32w, /logo-64.webp 64w, /logo-128.webp 128w"
            sizes="32px"
            width={32}
            height={32}
            alt=""
          />
          {site.name}
        </a>
      </header>
      <main>
        <OffTheBoard />
        <h1>
          Off the <em>board</em>
        </h1>
        <p className="intro">This page doesn’t exist. The link may be broken or mistyped.</p>
        <a className="home-link" href="/">
          Back to the home page
        </a>
      </main>
      <Footer />
    </div>
  )
}
