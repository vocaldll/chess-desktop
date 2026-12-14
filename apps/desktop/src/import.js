function _submitImport(pgn) {
  const fail = () => window.ipc.postMessage('')
  if (location.href !== 'https://lichess.org/paste') return fail()
  const form = document.querySelector('form.import[action="/import"]')
  const field = form?.querySelector('textarea[name="pgn"]')
  if (!field || form.action !== 'https://lichess.org/import' || form.method !== 'post')
    return fail()
  field.value = pgn
  field.dispatchEvent(new Event('input', { bubbles: true }))
  const analysis = form.querySelector('input[name="analyse"]')
  if (analysis && !analysis.disabled) {
    analysis.checked = true
    analysis.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const data = new FormData(form)
  return fetch(form.action, {
    method: 'POST',
    mode: 'same-origin',
    headers: { Accept: 'text/html' },
    body: form.enctype === 'multipart/form-data' ? data : new URLSearchParams(data),
  })
    .then((response) => window.ipc.postMessage(response.ok ? response.url : ''))
    .catch(fail)
}
