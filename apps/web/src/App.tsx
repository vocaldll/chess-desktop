import {
  ArrowDown,
  ArrowUpRight,
  Bell,
  ChartNoAxesColumn,
  ChevronDown,
  EyeOff,
  Keyboard,
  ListOrdered,
  PanelTop,
} from 'lucide-react'
import Footer from './components/Footer'
import Hero from './components/Hero'
import Showcase from './components/Showcase'
import { issues, repository, site } from './site'

const features = [
  {
    icon: ChartNoAxesColumn,
    title: 'Review on Lichess',
    description:
      'Request computer analysis of a finished Chess.com game. The app asks before posting the game publicly on Lichess with both players’ names and ratings.',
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
    title: 'Title bar controls',
    description: 'Switch between Chess.com and Lichess or adjust the volume from the title bar.',
  },
  {
    icon: Keyboard,
    title: 'Custom keyboard shortcuts',
    description: 'Choose keys to mute sound, go full screen or keep the window on top.',
  },
  {
    icon: Bell,
    title: 'Notifications and Discord',
    description:
      'Get desktop notifications from both sites and optionally share your activity with Discord Rich Presence.',
  },
]

const questions = [
  {
    question: 'Can I use my existing accounts?',
    answer:
      'Yes. Stay signed in to Chess.com and Lichess at the same time and switch between them from the title bar.',
  },
  {
    question: 'Is Chess Desktop free?',
    answer:
      'Yes. Chess Desktop is free and open source under the MIT license. Chess.com Premium is a separate subscription.',
  },
  {
    question: 'How do I install it?',
    answer:
      'On Windows, run the installer. It works on both x64 and ARM64. On Linux, download the AppImage for your processor, allow it to run as a program and open it. Linux requires WebKitGTK 4.1 and X11 or XWayland.',
  },
  {
    question: 'What does the app share?',
    answer: (
      <>
        You play directly on each site. Discord Rich Presence is optional and off by default. You
        can turn off anonymous crash reports during setup or in Settings under Privacy.{' '}
        <a href={`${repository}/blob/master/PRIVACY.md`}>Read the privacy details</a>.
      </>
    ),
  },
  {
    question: 'How do updates work?',
    answer:
      'Chess Desktop checks for updates automatically. You can turn off automatic updates or check manually in Settings.',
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
                <Icon className="feature-icon" size={20} strokeWidth={1.7} aria-hidden="true" />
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
                height: 600,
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
