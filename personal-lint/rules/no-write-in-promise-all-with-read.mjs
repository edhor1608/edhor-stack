const writes = new Set([
  'save',
  'create',
  'insertOne',
  'insertMany',
  'updateOne',
  'updateMany',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'findByIdAndUpdate',
  'findByIdAndDelete',
  'bulkWrite',
])

const testFile = /(?:\.(?:spec|test)\.[cm]?[jt]sx?$|[/\\]test[/\\])/

const reads = /^(?:get|find|load|fetch|read|list|search|count|lookup)|^me$/

export default {
  meta: {
    type: 'problem',
    docs: { description: 'do not run a database write in Promise.all next to work that can reject' },
    schema: [],
    messages: {
      writeBesideRead:
        '{{write}}() runs in the same Promise.all as other calls; if a sibling rejects, the write still lands and the caller sees an error. Await the fallible calls first, then write.',
    },
  },
  create(context) {
    if (testFile.test(context.filename ?? context.getFilename())) return {}

    return {
      CallExpression(node) {
        const callee = node.callee
        const [list] = node.arguments
        if (
          callee.type !== 'MemberExpression' ||
          callee.object.type !== 'Identifier' ||
          callee.object.name !== 'Promise' ||
          callee.property.name !== 'all' ||
          list?.type !== 'ArrayExpression'
        ) {
          return
        }
        const methods = list.elements.map((element) => {
          let current = element?.type === 'AwaitExpression' ? element.argument : element
          if (current?.type === 'ChainExpression') current = current.expression
          while (
            current?.type === 'CallExpression' &&
            current.callee.type === 'MemberExpression' &&
            ['exec', 'lean', 'session'].includes(current.callee.property.name)
          ) {
            current = current.callee.object
          }
          if (current?.type !== 'CallExpression') return ''
          return current.callee.type === 'MemberExpression' ? current.callee.property.name : current.callee.name
        })
        const write = methods.find((method) => writes.has(method))
        if (write && methods.some((method) => !writes.has(method) && reads.test(method))) {
          context.report({ node: callee.property, messageId: 'writeBesideRead', data: { write } })
        }
      },
    }
  },
}
