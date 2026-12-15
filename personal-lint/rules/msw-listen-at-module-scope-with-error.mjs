// oxlint-disable-next-line personal/no-one-off-helper -- separates the option lookup from the listen visitor
function unhandledRequestFails(options, sourceCode) {
  const property =
    options?.type === 'ObjectExpression' &&
    options.properties.find(
      (candidate) =>
        candidate.type === 'Property' &&
        !candidate.computed &&
        candidate.key.name === 'onUnhandledRequest',
    )
  if (!property) return false
  if (property.value.type === 'Literal') return property.value.value === 'error'
  return /\bthrow\b/.test(sourceCode.getText(property.value))
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'msw servers fail on unhandled requests and start before agent modules load' },
    schema: [],
    messages: {
      unhandledRequest:
        'msw lets unhandled requests through unless onUnhandledRequest is "error" or a handler that throws; print.error() only logs.',
      moduleScope:
        'Call server.listen() at module scope; in {{hook}} it runs after agent modules captured fetch, so msw never sees their requests.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()
    const filename = context.filename ?? context.getFilename()
    const inAgents = /[/\\](?:agents?|evals?)[/\\]/i.test(filename)
    const setupServerNames = new Set()
    const serverNames = new Set()

    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'msw/node') return
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier' && specifier.imported.name === 'setupServer') {
            setupServerNames.add(specifier.local.name)
          }
        }
      },
      VariableDeclarator(node) {
        if (
          node.id.type === 'Identifier' &&
          node.init?.type === 'CallExpression' &&
          node.init.callee.type === 'Identifier' &&
          setupServerNames.has(node.init.callee.name)
        ) {
          serverNames.add(node.id.name)
        }
      },
      CallExpression(node) {
        const callee = node.callee
        if (
          callee.type !== 'MemberExpression' ||
          callee.property.name !== 'listen' ||
          callee.object.type !== 'Identifier' ||
          !serverNames.has(callee.object.name)
        ) {
          return
        }
        if (!unhandledRequestFails(node.arguments[0], sourceCode)) {
          context.report({ node: callee, messageId: 'unhandledRequest' })
        }
        if (!inAgents) return
        for (let current = node.parent; current; current = current.parent) {
          const hook = current.type === 'CallExpression' && current.callee.name
          if (hook === 'beforeAll' || hook === 'beforeEach') {
            context.report({ node: callee, messageId: 'moduleScope', data: { hook } })
            return
          }
        }
      },
    }
  },
}
