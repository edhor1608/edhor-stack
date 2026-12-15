function propertyName(node) {
  if (!node || node.type !== 'Property' || node.computed) return undefined
  if (node.key.type === 'Identifier') return node.key.name
  if (node.key.type === 'Literal') return node.key.value
}

function isMessagesContainer(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'Property' && propertyName(current) === 'messages') return true
    if (
      current.type === 'CallExpression' &&
      current.callee.type === 'MemberExpression' &&
      current.callee.object.type === 'Identifier' &&
      current.callee.object.name === 'messages' &&
      current.callee.property.type === 'Identifier' &&
      ['push', 'unshift'].includes(current.callee.property.name)
    ) {
      return true
    }
    if (current.type === 'FunctionDeclaration' || current.type === 'Program') return false
  }
  return false
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'keep AI SDK system prompts out of messages' },
    schema: [],
    messages: {
      systemInMessages:
        "AI SDK messages must not contain role: 'system'; use the call's system option.",
    },
  },
  create(context) {
    return {
      Property(node) {
        if (
          propertyName(node) === 'role' &&
          node.value.type === 'Literal' &&
          node.value.value === 'system' &&
          isMessagesContainer(node)
        ) {
          context.report({ node, messageId: 'systemInMessages' })
        }
      },
    }
  },
}
