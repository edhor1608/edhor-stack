export function lintDisableDirective(comment) {
  const match = /^(eslint|oxlint)-disable(?:-(next-line|line))?(?:\s+([\s\S]*))?$/.exec(
    comment.value.trim(),
  )
  if (!match) return undefined

  const rest = (match[3] ?? '').trim()
  const separator = rest.indexOf('--')
  return {
    tool: match[1],
    scope: match[2] ?? 'file',
    rules: (separator === -1 ? rest : rest.slice(0, separator)).trim(),
    reason: separator === -1 ? '' : rest.slice(separator + 2).trim(),
  }
}
