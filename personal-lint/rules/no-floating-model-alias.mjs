const modelFamily = /\b(?:gemini|claude|sonnet|opus|haiku|gpt|o\d|mistral|llama)/i

function isFloatingAlias(value) {
  return /-latest$/i.test(value) && modelFamily.test(value)
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'pin model ids instead of using moving -latest aliases' },
    schema: [],
    messages: {
      floatingAlias:
        'Model id "{{value}}" is a moving alias; providers retarget or drop it without notice. Pin a versioned model id.',
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (isFloatingAlias(node.value)) {
          context.report({ node, messageId: 'floatingAlias', data: { value: node.value } })
        }
      },
      TemplateElement(node) {
        if (node.parent.type === 'TemplateLiteral' && node.parent.expressions.length === 0 && isFloatingAlias(node.value.cooked)) {
          context.report({ node, messageId: 'floatingAlias', data: { value: node.value.cooked } })
        }
      },
    }
  },
}
