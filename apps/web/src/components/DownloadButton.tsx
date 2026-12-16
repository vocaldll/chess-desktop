import { Download } from 'lucide-preact'
import { useEffect, useRef } from 'preact/hooks'
import { downloadLinuxArm64, downloadLinuxX64, downloadWindows } from '../site'
import LinuxMark from './LinuxMark'
import WindowsMark from './WindowsMark'

function ChevronDown() {
  return (
    <svg
      aria-hidden="true"
      className="transition-transform group-open:rotate-180"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
    >
      <path
        d="m4 6 4 4 4-4"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  )
}

export default function DownloadButton() {
  const menu = useRef<HTMLDetailsElement>(null)

  const close = () => {
    if (menu.current) menu.current.open = false
  }

  useEffect(() => {
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) {
        close()
      }
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menu.current?.open) {
        close()
        menu.current.querySelector('summary')?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePress)
    document.addEventListener('keydown', closeOnEscape)

    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  return (
    <details className="group relative w-full max-w-[280px]" ref={menu}>
      <summary className="download-trigger grid w-full grid-cols-[20px_1fr_20px] items-center border px-5 py-3 font-semibold text-[15px] transition-colors">
        <Download
          className="justify-self-start text-brand"
          aria-hidden="true"
          size={17}
          strokeWidth={2}
        />
        <span className="min-w-0 text-center">Download Chess Desktop</span>
        <span className="justify-self-end">
          <ChevronDown />
        </span>
      </summary>

      <nav
        className="download-menu absolute inset-x-0 top-[calc(100%+6px)] z-20 overflow-hidden p-2 text-left"
        aria-label="Download options"
      >
        <a
          className="download-option"
          href={downloadWindows}
          aria-label="Download for Windows"
          onClick={close}
        >
          <span className="download-option-icon text-windows">
            <WindowsMark />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-[14px]">Windows</span>
            <span className="download-option-detail">x64 + ARM64</span>
          </span>
          <span className="download-format">Installer</span>
        </a>
        <a
          className="download-option"
          href={downloadLinuxX64}
          aria-label="Download for Linux x64"
          onClick={close}
        >
          <span className="download-option-icon text-linux">
            <LinuxMark size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-[14px]">Linux</span>
            <span className="download-option-detail">x64</span>
          </span>
          <span className="download-format">AppImage</span>
        </a>
        <a
          className="download-option"
          href={downloadLinuxArm64}
          aria-label="Download for Linux ARM64"
          onClick={close}
        >
          <span className="download-option-icon text-linux">
            <LinuxMark size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-[14px]">Linux</span>
            <span className="download-option-detail">ARM64</span>
          </span>
          <span className="download-format">AppImage</span>
        </a>
      </nav>
    </details>
  )
}
