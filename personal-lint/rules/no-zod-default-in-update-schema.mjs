const testFile = /(?:\.(?:spec|test)\.[cm]?[jt]sx?$|[/\\]test[/\\])/
const defaulting = new Set(['default', 'prefault', 'catch'])
const updateName = /^(?:inputSchema|(?:update|patch)\w*(?:Schema|Body)|\w*(?:Update|Patch)(?:Schema|Body))$/i
const fillsDefault = /\.(?:default|prefault)\(/

export default {
  meta: {
    type: 'problem',
    docs: { description: 'update and tool input schemas must not fill defaults' },
    schema: [],
    messages: {
      defaultInUpdate:
        '.{{method}}() in {{scope}} fills a value the caller did not send, so a partial update overwrites the stored value. Leave the field optional and let the stored value stand.',
      partialKeepsDefault:
        '{{scope}} derives from {{base}}, which has .default() values; .partial() keeps them, so a partial update fills them in for every field that survives pick/omit. Check those fields and build the update schema without defaults.',
    },
  },
  create(context) {
    if (testFile.test(context.filename ?? context.getFilename())) return {}

    const sourceCode = context.sourceCode ?? context.getSourceCode()
    const declarations = new Map()
    const partials = []

    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || !node.init) return
        declarations.set(node.id.name, node.init)
        if (!updateName.test(node.id.name)) return
        for (let call = node.init; call?.type === 'CallExpression'; call = call.callee.object) {
          if (call.callee.type !== 'MemberExpression') break
          if (call.callee.property.name === 'partial') partials.push({ node: call.callee.property, scope: node.id.name, init: node.init })
        }
      },
      CallExpression(node) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.computed || !defaulting.has(callee.property.name)) return
        for (let current = node.parent; current; current = current.parent) {
          const name =
            (current.type === 'VariableDeclarator' && current.id.type === 'Identifier' && current.id.name) ||
            (current.type === 'Property' && !current.computed && (current.key.name ?? current.key.value))
          if (name && updateName.test(name)) {
            context.report({
              node: callee.property,
              messageId: 'defaultInUpdate',
              data: { method: callee.property.name, scope: name },
            })
            return
          }
        }
      },
      'Program:exit'() {
        for (const { node, scope, init } of partials) {
          if (fillsDefault.test(sourceCode.getText(init))) continue
          const seen = new Set()
          let base = init
          while (base && !fillsDefault.test(sourceCode.getText(base))) {
            while (base.type === 'CallExpression' || base.type === 'MemberExpression') {
              base = base.type === 'CallExpression' ? base.callee : base.object
            }
            if (base.type !== 'Identifier' || seen.has(base.name)) break
            seen.add(base.name)
            base = declarations.get(base.name)
          }
          if (base && fillsDefault.test(sourceCode.getText(base))) {
            context.report({ node, messageId: 'partialKeepsDefault', data: { scope, base: [...seen].at(-1) ?? scope } })
          }
        }
      },
    }
  },
}
