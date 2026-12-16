import { hydrate } from 'preact'
import App from './App'
import './index.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error('Missing #root element')
}

hydrate(<App />, container)
