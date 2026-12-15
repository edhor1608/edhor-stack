function propertyName(node) {
  if (!node || node.type !== 'Property' || node.computed) return undefined
  if (node.key.type === 'Identifier') return node.key.name
  if (node.key.type === 'Literal') return node.key.value
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'keep AI SDK call options out of providerOptions' },
    schema: [],
    messages: {
      misplaced:
        'maxOutputTokens is an AI SDK call option; move it out of providerOptions.',
    },
  },
  create(context) {
    return {
      Property(node) {
        if (propertyName(node) !== 'maxOutputTokens') return

        for (let current = node.parent; current; current = current.parent) {
          if (current.type === 'Property' && propertyName(current) === 'providerOptions') {
            context.report({ node, messageId: 'misplaced' })
            return
          }
          if (current.type === 'Program' || current.type === 'CallExpression') return
        }
      },
    }
  },
}
