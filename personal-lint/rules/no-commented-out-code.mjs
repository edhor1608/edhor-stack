import ts from 'typescript'

const ignoredComment = /^(?:eslint|oxlint|@ts-|istanbul|c8|prettier|todo\b|fixme\b)/i
const singleLineCode = /^(?:import\s.+\sfrom\s|export\s+(?:default|const|let|var|function|class|type|interface|enum|\{)|(?:const|let|var)\s+[$\w]+\s*(?::[^=]+)?=|(?:async\s+)?function\s+[$\w]+\s*\(|class\s+[$\w]+(?:\s|\{)|interface\s+[$\w]+\s*\{|type\s+[$\w]+\s*=|enum\s+[$\w]+\s*\{|(?:if|for|while|switch)\s*\([^)]*\)\s*\{|try\s*\{|catch\s*(?:\([^)]*\))?\s*\{|throw\s+new\s+|await\s+[$\w.]+\s*\(|return\s+(?:null|undefined|true|false|new\b|await\b|["'`[{0-9-]|[$\w.]+\s*\())/

function cleanLines(comment) {
  return comment.value
    .split('\n')
    .map((line) => line.replace(/^\s*\*?\s?/, '').trimEnd())
    .filter((line) => line.trim())
}

function looksLikeCode(lines) {
  const code = lines.join('\n').trim()
  if (!code || ignoredComment.test(code)) return false
  const hasSyntax = /[{};=]|=>|\b(?:const|let|var|function|class|interface|type|enum|import|export|if|for|while|switch|try|catch|return|throw|await)\b/.test(
    code,
  )
  if (!hasSyntax) return false

  const direct = ts.createSourceFile('comment.tsx', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX)
  if (direct.statements.length > 0 && direct.parseDiagnostics.length === 0) return true
  const wrapped = ts.createSourceFile(
    'comment.tsx',
    `function __commented__() {\n${code}\n}`,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TSX,
  )
  return wrapped.parseDiagnostics.length === 0
}

function lineCommentGroups(comments) {
  const groups = []
  let current = []
  for (const comment of comments) {
    if (
      comment.type === 'Line' &&
      (current.length === 0 || comment.loc.start.line === current.at(-1).loc.end.line + 1)
    ) {
      current.push(comment)
      continue
    }
    if (current.length) groups.push(current)
    current = comment.type === 'Line' ? [comment] : []
  }
  if (current.length) groups.push(current)
  return groups
}

export default {
  meta: {
    type: 'suggestion',
    docs: {description: 'remove code that was left in comments'},
    schema: [],
    messages: {
      commentedOut: 'Delete commented-out code; history already preserves old implementations.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()
    return {
      Program() {
        const comments = sourceCode.getAllComments()
        const reported = new Set()

        for (const group of lineCommentGroups(comments)) {
          if (group.length < 2 || !looksLikeCode(group.flatMap(cleanLines))) continue
          context.report({node: group[0], messageId: 'commentedOut'})
          for (const comment of group) reported.add(comment)
        }

        for (const comment of comments) {
          if (reported.has(comment)) continue
          const lines = cleanLines(comment)
          const single = lines.length === 1 && singleLineCode.test(lines[0])
          const block =
            comment.type === 'Block' &&
            !comment.value.trimStart().startsWith('*') &&
            lines.length > 1 &&
            looksLikeCode(lines)
          if (single || block) context.report({node: comment, messageId: 'commentedOut'})
        }
      },
    }
  },
}
