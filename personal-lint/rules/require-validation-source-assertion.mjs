/* oxlint-disable personal/no-one-off-helper -- Named AST predicates keep the visitor condition readable. */

const VALIDATION_TITLE = /payload|schema|validation/i
const STATUS_400 = /(?:statusCode|status)[\s\S]{0,80}?\b400\b/
const VALIDATION_SOURCE = /validation\s*(?:\?|\.)?\.\s*source|validation\s*\[\s*['"]source['"]\s*\]/

function testTitle(node) {
  if (
    node.callee.type !== 'Identifier' ||
    !['it', 'test'].includes(node.callee.name) ||
    node.arguments[0]?.type !== 'Literal' ||
    String(node.arguments[0].value) !== node.arguments[0].value
  ) {
    return undefined
  }
  return node.arguments[0].value
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'assert the source of HTTP 400 validation failures' },
    schema: [],
    messages: {
      missingSource:
        "A validation test that expects HTTP 400 must also assert validation.source === 'payload'.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const title = testTitle(node)
        const callback = node.arguments.find(
          (argument) =>
            argument.type === 'ArrowFunctionExpression' ||
            argument.type === 'FunctionExpression',
        )
        if (!title || !VALIDATION_TITLE.test(title) || !callback) return

        const text = context.sourceCode.getText(callback)
        if (STATUS_400.test(text) && !VALIDATION_SOURCE.test(text)) {
          context.report({ node: node.arguments[0], messageId: 'missingSource' })
        }
      },
    }
  },
}
