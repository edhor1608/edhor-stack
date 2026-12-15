import {lintDisableDirective} from './lint-disable-directive.mjs'

export default {
  meta: {
    type: 'problem',
    docs: {description: 'require a reason for lint disable directives'},
    schema: [],
    messages: {
      missingReason:
        'Explain the exception after `--`, for example `oxlint-disable-next-line rule -- external API requires this shape`.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          const directive = lintDisableDirective(comment)
          if (directive && !directive.reason) {
            context.report({node: comment, messageId: 'missingReason'})
          }
        }
      },
    }
  },
}
