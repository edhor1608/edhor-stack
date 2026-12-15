const testFile = /(?:\.(?:spec|test)\.[cm]?[jt]sx?$|[/\\]test[/\\])/
const loggers = /^(?:logger|log|console)$/
const levels = new Set(['trace', 'debug', 'info', 'log', 'warn', 'error', 'fatal'])
const wholeObjects = /^(?:db|database|connection|conn|mongoose|req|request|headers)$/

export default {
  meta: {
    type: 'problem',
    docs: { description: 'log fields, not whole connection, database or request objects' },
    schema: [],
    messages: {
      wholeObject:
        'Logging the whole {{name}} object serializes connection strings, credentials or headers into the log. Log the fields you need.',
    },
  },
  create(context) {
    if (testFile.test(context.filename ?? context.getFilename())) return {}

    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.computed || !levels.has(callee.property.name)) return
        const owner = callee.object.type === 'MemberExpression' && !callee.object.computed ? callee.object.property : callee.object
        if (owner.type !== 'Identifier' || !loggers.test(owner.name)) return
        const values = node.arguments.flatMap((argument) =>
          argument.type === 'ObjectExpression'
            ? argument.properties.map((property) => (property.type === 'Property' ? property.value : property.argument))
            : [argument],
        )
        for (const value of values) {
          const target = value.type === 'MemberExpression' && !value.computed ? value.property : value
          const name = target.type === 'Identifier' ? target.name : ''
          if (wholeObjects.test(name)) context.report({ node: value, messageId: 'wholeObject', data: { name } })
        }
      },
    }
  },
}
