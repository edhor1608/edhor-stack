const testFile = /\.(?:spec|test)\.[cm]?[jt]sx?$/

export default {
  meta: {
    type: 'problem',
    docs: { description: 'encode values interpolated into URL path segments' },
    schema: [],
    messages: {
      unencoded:
        'Path segment interpolates a value without encodeURIComponent; an id with "/", "?" or ".." changes the route. Wrap it in encodeURIComponent().',
    },
  },
  create(context) {
    const filename = context.filename ?? context.getFilename()
    if (testFile.test(filename)) return {}

    return {
      TemplateLiteral(node) {
        const head = node.quasis[0].value.cooked ?? ''
        if (node.parent.type === 'TaggedTemplateExpression') return
        if (!head.startsWith('/') && !/^[a-z]+:\/\//i.test(head) && !node.quasis.some((quasi) => quasi.value.cooked?.includes('/api/'))) return
        node.expressions.forEach((expression, index) => {
          const before = node.quasis[index].value.cooked ?? ''
          const callee = expression.type === 'CallExpression' ? expression.callee : undefined
          const calleeName = callee?.type === 'MemberExpression' ? callee.property.name : callee?.name
          const encoded =
            expression.type === 'Literal' ||
            (expression.type === 'Identifier' && /^[A-Z][A-Z0-9_]*$/.test(expression.name)) ||
            (calleeName !== 'encodeURI' && /encode/i.test(calleeName ?? ''))
          if (before.endsWith('/') && !before.endsWith('://') && !encoded) {
            context.report({ node: expression, messageId: 'unencoded' })
          }
        })
      },
    }
  },
}
