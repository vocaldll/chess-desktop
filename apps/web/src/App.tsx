import {
  ArrowDown,
  ArrowUpRight,
  Bell,
  ChevronDown,
  EyeOff,
  Keyboard,
  ListOrdered,
  PanelTop,
  ShieldCheck,
  Volume2,
} from 'lucide-preact'
import DiscordMark from './components/DiscordMark'
import Footer from './components/Footer'
import Hero from './components/Hero'
import LichessMark from './components/LichessMark'
import Showcase from './components/Showcase'
import { issues, repository, site } from './site'

const features = [
  {
    icon: LichessMark,
    title: 'Review on Lichess',
    description: 'Import a finished Chess.com game into Lichess and request computer analysis.',
  },
  {
    icon: EyeOff,
    title: 'Hide distractions',
    description: 'Hide chat, both players’ ratings or your opponent’s name and avatar.',
  },
  {
    icon: ListOrdered,
    title: 'Numbered arrows',
    description: 'Number arrows in the order you draw them to follow a sequence of moves.',
  },
  {
    icon: PanelTop,
    title: 'Site switching',
    description:
      'Switch between Chess.com and Lichess from the title bar while staying signed in to both.',
  },
  {
    icon: Bell,
    title: 'Game notifications',
    description:
      'Know when a game starts while you’re in another window, and optionally when it’s your move.',
  },
  {
    icon: Volume2,
    title: 'Separate volume',
    description: 'Set a different volume for Chess.com and Lichess from the title bar.',
  },
  {
    icon: Keyboard,
    title: 'Custom keyboard shortcuts',
    description: 'Customize every keyboard shortcut in the app.',
  },
  {
    icon: ShieldCheck,
    title: 'Built-in privacy',
    description:
      'No usage tracking, separate cookies for each site, and both are asked not to sell or share your data.',
  },
  {
    icon: DiscordMark,
    title: 'Discord Rich Presence',
    description:
      'Show friends on Discord where you’re playing and whether you’re in a game, solving puzzles or reviewing a position.',
  },
]

const questions = [
  {
    question: 'Is Chess Desktop an official app?',
    answer:
      'No. Chess Desktop is a free, open-source project and isn’t affiliated with Chess.com or Lichess.',
  },
  {
    question: 'Can using it get me banned?',
    answer:
      'It shouldn’t. Chess Desktop opens the real Chess.com and Lichess websites, just like a browser. It has no chess engine, never suggests moves and never plays for you. Neither site has officially approved it, and their fair play rules still apply to you.',
  },
  {
    question: 'Can I use my existing accounts?',
    answer:
      'Yes. Your games, ratings and any Chess.com membership are all there when you sign in, and you can stay signed in to both sites at the same time.',
  },
  {
    question: 'Can I sign in to Chess.com with Google, Facebook or Apple?',
    answer: (
      <>
        Those sign-ins don’t work reliably inside the app. In your browser, add a password to your
        Chess.com account, then use it to sign in to Chess Desktop.{' '}
        <a href="https://support.chess.com/en/articles/15905869-i-signed-up-with-google-facebook-or-apple-how-do-i-log-in">
          Read the Chess.com guide
        </a>
        .
      </>
    ),
  },
  {
    question: 'How do I install it?',
    answer: (
      <>
        <strong>Windows</strong> · Run the installer. It supports both x64 and ARM64.
        <br />
        <strong>Linux</strong> · Download the x64 or ARM64 AppImage, make it executable in the
        file’s properties, then double-click it to launch.
      </>
    ),
  },
  {
    question: 'Why does Windows warn me about the installer?',
    answer: (
      <>
        Windows SmartScreen can warn you because the installer isn’t signed. If you downloaded it
        from this website or GitHub, choose <strong>More info</strong>, then{' '}
        <strong>Run anyway</strong>.
      </>
    ),
  },
  {
    question: 'Is there a Mac version?',
    answer: 'No. Chess Desktop is only available for Windows and Linux.',
  },
  {
    question: 'What data does Chess Desktop share?',
    answer: (
      <>
        There’s no usage tracking. Chess Desktop contacts GitHub to check for updates and sends
        anonymous crash reports, which you can turn off during setup or in Settings under Privacy.
        Discord Rich Presence is off by default.{' '}
        <a href={`${repository}/blob/master/PRIVACY.md`}>Read the privacy details</a>.
      </>
    ),
  },
  {
    question: 'How do updates work?',
    answer:
      'Chess Desktop downloads new versions in the background and installs them when you close or restart it. You can turn off automatic updates or check manually in Settings.',
  },
]

function scrollToSection(id: 'root' | 'main' | 'features' | 'questions' | 'download') {
  const section = document.getElementById(id)
  section?.scrollIntoView({ block: 'start' })
  section?.focus({ preventScroll: true })
  if (window.location.hash) {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    )
  }
}

export default function App() {
  return (
    <>
      <button type="button" className="skip-link" onClick={() => scrollToSection('main')}>
        Skip to content
      </button>
      <header className="site-header shell">
        <button
          type="button"
          className="wordmark"
          onClick={() => scrollToSection('root')}
          aria-label="Chess Desktop home"
        >
          <img
            src="/logo-64.webp"
            srcSet="/logo-32.webp 32w, /logo-64.webp 64w, /logo-128.webp 128w"
            sizes="32px"
            width={32}
            height={32}
            alt=""
          />
          {site.name}
        </button>
        <nav aria-label="Main navigation">
          <button type="button" onClick={() => scrollToSection('features')}>
            Features
          </button>
          <button type="button" onClick={() => scrollToSection('questions')}>
            FAQ
          </button>
          <button
            type="button"
            className="header-download"
            onClick={() => scrollToSection('download')}
          >
            Get the app <ArrowDown size={15} aria-hidden="true" />
          </button>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <Hero />
        <section
          className="features shell"
          id="features"
          tabIndex={-1}
          aria-labelledby="features-title"
        >
          <div>
            <h2 id="features-title">Features</h2>
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title}>
                <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
          <Showcase
            loading="lazy"
            shots={[
              {
                src: '/app-settings-860.webp',
                srcSet: '/app-settings-430.webp 430w, /app-settings-860.webp 860w',
                label: 'Settings',
                width: 860,
                height: 555,
                alt: 'Chess Desktop settings with Hide ratings and Number drawn arrows turned on',
              },
            ]}
          />
        </section>
        <section
          className="questions shell"
          id="questions"
          tabIndex={-1}
          aria-labelledby="questions-title"
        >
          <div>
            <h2 id="questions-title">Questions</h2>
            <a className="help" href={issues}>
              Ask on GitHub <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </div>
          <div>
            {questions.map(({ question, answer }) => (
              <details key={question} name="faq">
                <summary>
                  {question}
                  <ChevronDown className="chevron" size={18} aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
