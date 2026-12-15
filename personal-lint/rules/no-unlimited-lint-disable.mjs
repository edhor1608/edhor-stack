import {lintDisableDirective} from './lint-disable-directive.mjs'

export default {
  meta: {
    type: 'problem',
    docs: {description: 'keep lint disables line-scoped and rule-specific'},
    schema: [],
    messages: {
      fileWide: 'Use a line-scoped lint disable; file-wide disables hide unrelated failures.',
      missingRules: 'Name the lint rule being disabled instead of disabling every rule.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          const directive = lintDisableDirective(comment)
          if (!directive) continue
          if (directive.scope === 'file') {
            context.report({node: comment, messageId: 'fileWide'})
          } else if (!directive.rules) {
            context.report({node: comment, messageId: 'missingRules'})
          }
        }
      },
    }
  },
}
