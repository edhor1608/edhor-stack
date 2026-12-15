export default {
  meta: {
    type: 'problem',
    docs: { description: 'z.custom needs a check function' },
    schema: [],
    messages: {
      missingCheck:
        'z.custom<T>() without a check accepts any value, including undefined. Pass a check function or use a real schema.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee
        if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'z' &&
          callee.property.name === 'custom' &&
          node.arguments.length === 0
        ) {
          context.report({ node: callee.property, messageId: 'missingCheck' })
        }
      },
    }
  },
}
