/* oxlint-disable personal/no-one-off-helper -- Named AST predicates keep the visitor condition readable. */

function hasOnDismiss(options) {
  if (!options || options.type !== 'ObjectExpression') return options != null
  return options.properties.some(
    (property) =>
      property.type === 'Property' &&
      !property.computed &&
      ((property.key.type === 'Identifier' && property.key.name === 'onDismiss') ||
        (property.key.type === 'Literal' && property.key.value === 'onDismiss')),
  )
}

function isInsidePromiseExecutor(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === 'NewExpression' &&
      current.callee.type === 'Identifier' &&
      current.callee.name === 'Promise' &&
      current.arguments[0] &&
      (current.arguments[0].type === 'ArrowFunctionExpression' ||
        current.arguments[0].type === 'FunctionExpression')
    ) {
      return true
    }
  }
  return false
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'settle Promises when React Native alerts are dismissed' },
    schema: [],
    messages: {
      missingOnDismiss:
        'Alert.alert inside a Promise needs an onDismiss handler that settles the Promise.',
    },
  },
  create(context) {
    const alertBindings = new Set()

    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'react-native') return
        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            specifier.imported.name === 'Alert'
          ) {
            alertBindings.add(specifier.local.name)
          }
        }
      },
      CallExpression(node) {
        if (
          node.callee.type !== 'MemberExpression' ||
          node.callee.computed ||
          node.callee.object.type !== 'Identifier' ||
          !alertBindings.has(node.callee.object.name) ||
          node.callee.property.type !== 'Identifier' ||
          node.callee.property.name !== 'alert' ||
          !isInsidePromiseExecutor(node) ||
          hasOnDismiss(node.arguments[3])
        ) {
          return
        }

        context.report({ node, messageId: 'missingOnDismiss' })
      },
    }
  },
}
