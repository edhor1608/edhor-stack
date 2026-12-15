/* oxlint-disable personal/no-one-off-helper -- Named AST predicates keep the visitor condition readable. */

function isPersistedCall(node) {
  const parent = node.parent
  return (
    parent?.type === 'CallExpression' &&
    parent.arguments.includes(node) &&
    parent.callee.type === 'MemberExpression' &&
    parent.callee.property.type === 'Identifier' &&
    ['set', 'setItem', 'setString', 'writeFile'].includes(parent.callee.property.name)
  )
}

function isSerializerResult(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === 'Property' &&
      !current.computed &&
      ((current.key.type === 'Identifier' && current.key.name === 'serialize') ||
        (current.key.type === 'Literal' && current.key.value === 'serialize'))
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
    docs: { description: 'do not persist raw lz-string UTF-16 output' },
    schema: [],
    messages: {
      rawPersistence:
        'Raw lz-string output is not safe for UTF-8 persistence; use an encoding-safe format.',
    },
  },
  create(context) {
    const compressBindings = new Set()

    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'lz-string') return
        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            specifier.imported.name === 'compress'
          ) {
            compressBindings.add(specifier.local.name)
          }
        }
      },
      CallExpression(node) {
        if (
          node.callee.type === 'Identifier' &&
          compressBindings.has(node.callee.name) &&
          (isPersistedCall(node) || isSerializerResult(node))
        ) {
          context.report({ node, messageId: 'rawPersistence' })
        }
      },
    }
  },
}
