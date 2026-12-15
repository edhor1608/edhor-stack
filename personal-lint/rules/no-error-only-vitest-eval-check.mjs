function isToolCallsFilter(node, toolCallsBindings) {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === 'CallExpression' &&
      current.callee.type === 'MemberExpression' &&
      current.callee.property.type === 'Identifier' &&
      current.callee.property.name === 'filter' &&
      current.callee.object.type === 'CallExpression' &&
      current.callee.object.callee.type === 'Identifier' &&
      toolCallsBindings.has(current.callee.object.callee.name)
    ) {
      return true
    }
    if (current.type === 'Program') return false
  }
  return false
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'require eval tool calls to finish with ok status' },
    schema: [],
    messages: {
      errorOnly:
        "Checking only status === 'error' misses non-ok terminal states; require status === 'ok'.",
    },
  },
  create(context) {
    const toolCallsBindings = new Set()

    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'vitest-evals') return
        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            specifier.imported.name === 'toolCalls'
          ) {
            toolCallsBindings.add(specifier.local.name)
          }
        }
      },
      BinaryExpression(node) {
        const errorComparison =
          ['===', '==', '!==', '!='].includes(node.operator) &&
          ((node.left.type === 'MemberExpression' &&
            node.left.property.type === 'Identifier' &&
            node.left.property.name === 'status' &&
            node.right.type === 'Literal' &&
            node.right.value === 'error') ||
            (node.right.type === 'MemberExpression' &&
              node.right.property.type === 'Identifier' &&
              node.right.property.name === 'status' &&
              node.left.type === 'Literal' &&
              node.left.value === 'error'))

        if (errorComparison && isToolCallsFilter(node, toolCallsBindings)) {
          context.report({ node, messageId: 'errorOnly' })
        }
      },
    }
  },
}
