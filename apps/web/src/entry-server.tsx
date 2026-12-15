import { renderToString } from 'react-dom/server'
import App from './App'
import NotFound from './NotFound'

export function renderPages(): Record<string, string> {
  return {
    'index.html': renderToString(<App />),
    '404.html': renderToString(<NotFound />),
  }
}
