import { mount } from 'svelte'
import { slateTheme, themeVariables } from '$shared/theme'
import App from './App.svelte'
import './app.css'

const root = document.documentElement
root.style.colorScheme = slateTheme.colorScheme
for (const [name, value] of Object.entries(themeVariables(slateTheme))) {
  root.style.setProperty(name, value)
}

const target = document.getElementById('app')

if (!target) {
  throw new Error('Renderer root element #app was not found')
}

export default mount(App, { target })
