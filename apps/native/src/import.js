function _submitImport(pgn) {
  if (location.href !== 'https://lichess.org/paste') return false
  const form = document.querySelector('form.import[action="/import"]')
  const field = form?.querySelector('textarea[name="pgn"]')
  if (!field || form.action !== 'https://lichess.org/import' || form.method !== 'post') return false
  field.value = pgn
  field.dispatchEvent(new Event('input', { bubbles: true }))
  const analysis = form.querySelector('input[name="analyse"]')
  if (analysis && !analysis.disabled) {
    analysis.checked = true
    analysis.dispatchEvent(new Event('change', { bubbles: true }))
  }
  form.requestSubmit()
  return true
}
