const optionalMethods = new Set(['optional', 'nullish', 'default', 'catch'])

function isZodMethod(node, names) {
  return (
    node?.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.object.type === 'Identifier' &&
    node.callee.object.name === 'z' &&
    names.includes(node.callee.property.name)
  )
}

// oxlint-disable-next-line personal/no-one-off-helper -- names the method-chain walk the visitor condition depends on
function isOptionalField(value) {
  for (let current = value; current.type === 'CallExpression'; current = current.callee.object) {
    if (current.callee.type !== 'MemberExpression') return false
    if (optionalMethods.has(current.callee.property.name)) return true
  }
  return false
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'a union branch with only optional fields swallows later branches' },
    schema: [],
    messages: {
      swallowingBranch:
        'This union branch has only optional fields, so it matches every object and strips the keys of later branches; use z.discriminatedUnion or strictObject branches.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isZodMethod(node, ['union']) || node.arguments[0]?.type !== 'ArrayExpression') return
        for (const branch of node.arguments[0].elements.slice(0, -1)) {
          const fields = isZodMethod(branch, ['object', 'looseObject']) && branch.arguments[0]
          if (
            fields?.type === 'ObjectExpression' &&
            fields.properties.every((property) => property.type === 'Property' && isOptionalField(property.value))
          ) {
            context.report({ node: branch.callee, messageId: 'swallowingBranch' })
          }
        }
      },
    }
  },
}
