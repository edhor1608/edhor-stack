const workMarker = /\b(?:TODO|FIXME)\b/i
const issueReference = /https?:\/\/\S+|\b[A-Z][A-Z0-9]{1,9}-\d+\b|(?:^|\s)#\d+\b/
const typeScriptDirective = /@ts-(?:expect-error|ignore|nocheck)/

export default {
  meta: {
    type: 'problem',
    docs: {description: 'require an issue reference for TODO and FIXME comments'},
    schema: [],
    messages: {
      missingReference:
        'TODO and FIXME comments need an issue URL, issue key such as PROJ-123, or issue number such as #123.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          const text = comment.value
          if (
            workMarker.test(text) &&
            !typeScriptDirective.test(text) &&
            !issueReference.test(text)
          ) {
            context.report({node: comment, messageId: 'missingReference'})
          }
        }
      },
    }
  },
}
