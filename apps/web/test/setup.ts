import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/preact'
import { afterEach } from 'vitest'

afterEach(cleanup)

HTMLDialogElement.prototype.showModal = function showModal(): void {
  this.setAttribute('open', '')
}

HTMLDialogElement.prototype.close = function close(): void {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}

HTMLElement.prototype.setPointerCapture = () => undefined
