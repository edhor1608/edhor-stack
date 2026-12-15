/* oxlint-disable personal/no-one-off-helper -- Named AST predicates keep the visitor condition readable. */

function propertyName(node) {
  if (!node || node.type !== 'Property' || node.computed) return undefined
  if (node.key.type === 'Identifier') return node.key.name
  if (node.key.type === 'Literal') return node.key.value
}

function isCoerceDate(node) {
  return (
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.property.type === 'Identifier' &&
    node.callee.property.name === 'date' &&
    node.callee.object.type === 'MemberExpression' &&
    !node.callee.object.computed &&
    node.callee.object.object.type === 'Identifier' &&
    node.callee.object.object.name === 'z' &&
    node.callee.object.property.type === 'Identifier' &&
    node.callee.object.property.name === 'coerce'
  )
}

function enclosingBinding(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'VariableDeclarator' && current.id.type === 'Identifier') {
      return current.id.name
    }
    if (current.type === 'Program') return undefined
  }
}

function isDirectRequestField(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (
      current.type === 'Property' &&
      ['payload', 'query', 'params', 'headers'].includes(propertyName(current))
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
    docs: { description: 'validate request dates as ISO strings before persistence' },
    schema: [],
    messages: {
      coerceDate:
        'Request schemas must use z.iso.datetime(); z.coerce.date() accepts non-ISO values and null.',
    },
  },
  create(context) {
    const calls = []
    const requestBindings = new Set()

    return {
      Property(node) {
        if (
          ['payload', 'query', 'params', 'headers'].includes(propertyName(node)) &&
          node.value.type === 'Identifier'
        ) {
          requestBindings.add(node.value.name)
        }
      },
      CallExpression(node) {
        if (isCoerceDate(node)) calls.push(node)
      },
      'Program:exit'() {
        for (const call of calls) {
          const binding = enclosingBinding(call)
          const requestNamed =
            binding && /(?:Request|Payload|Query|Params|Headers)(?:Schema)?$/i.test(binding)
          if (
            isDirectRequestField(call) ||
            requestNamed ||
            (binding && requestBindings.has(binding))
          ) {
            context.report({ node: call, messageId: 'coerceDate' })
          }
        }
      },
    }
  },
}
