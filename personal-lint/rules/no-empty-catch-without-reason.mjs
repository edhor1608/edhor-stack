const directiveComment = /^(?:todo\b|fixme\b|eslint\b|oxlint\b|@ts-|istanbul\b|c8\b|prettier\b)/i

export default {
  meta: {
    type: 'suggestion',
    docs: {description: 'require an explicit reason when a caught error is intentionally ignored'},
    schema: [],
    messages: {
      emptyCatch:
        'This catch silently ignores an error. Handle it, or explain inside the empty catch why ignoring it is correct.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()
    return {
      CatchClause(node) {
        const hasReason = sourceCode.getCommentsInside(node.body).some((comment) => {
          const text = comment.value.replace(/^\s*\*?\s*/gm, '').trim()
          return text.length > 0 && !directiveComment.test(text)
        })
        if (node.body.body.length > 0 || hasReason) return
        context.report({node, messageId: 'emptyCatch'})
      },
    }
  },
}
