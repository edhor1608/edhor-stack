const explicitModes = new Set(['strict', 'passthrough', 'loose', 'strip'])

function rootZodObject(node) {
  let current = node
  while (
    current?.type === 'CallExpression' &&
    current.callee.type === 'MemberExpression' &&
    current.callee.object.type === 'CallExpression'
  ) {
    if (explicitModes.has(current.callee.property.name)) return
    current = current.callee.object
  }
  if (
    current?.type === 'CallExpression' &&
    current.callee.type === 'MemberExpression' &&
    current.callee.object.type === 'Identifier' &&
    current.callee.object.name === 'z' &&
    current.callee.property.name === 'object'
  ) {
    return current.callee.property
  }
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'route payload and query schemas pick strictObject or looseObject' },
    schema: [],
    messages: {
      implicitMode:
        'Route {{key}} schemas must use z.strictObject (reject unknown keys) or z.looseObject (keep them); z.object strips unknown keys silently.',
    },
  },
  create(context) {
    const objectSchemas = new Map()
    const boundaryBindings = []

    return {
      VariableDeclarator(node) {
        const schema = node.id.type === 'Identifier' && rootZodObject(node.init)
        if (schema) objectSchemas.set(node.id.name, schema)
      },
      Property(node) {
        const key = !node.computed && (node.key.name ?? node.key.value)
        if (
          (key !== 'payload' && key !== 'query') ||
          node.parent.type !== 'ObjectExpression' ||
          (node.parent.parent.type === 'CallExpression' && node.parent.parent.callee.type === 'MemberExpression')
        ) {
          return
        }
        if (node.value.type === 'Identifier') {
          boundaryBindings.push({ key, name: node.value.name })
          return
        }
        const schema = rootZodObject(node.value)
        if (schema) context.report({ node: schema, messageId: 'implicitMode', data: { key } })
      },
      'Program:exit'() {
        const reported = new Set()
        for (const { key, name } of boundaryBindings) {
          const schema = objectSchemas.get(name)
          if (!schema || reported.has(schema)) continue
          reported.add(schema)
          context.report({ node: schema, messageId: 'implicitMode', data: { key } })
        }
      },
    }
  },
}
