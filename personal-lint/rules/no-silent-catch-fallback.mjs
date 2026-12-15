function unwrap(node) {
  while (
    node &&
    (node.type === 'TSAsExpression' ||
      node.type === 'TSTypeAssertion' ||
      node.type === 'TSNonNullExpression' ||
      node.type === 'ChainExpression')
  ) {
    node = node.expression
  }
  return node
}

function isFallback(node) {
  if (!node) return true
  node = unwrap(node)
  return (
    (node?.type === 'Literal' &&
      (node.value === null || node.value === false || node.value === '')) ||
    (node?.type === 'Identifier' && node.name === 'undefined') ||
    (node?.type === 'ArrayExpression' && node.elements.length === 0) ||
    (node?.type === 'ObjectExpression' && node.properties.length === 0)
  )
}

const logLevels = new Set(['trace', 'debug', 'info', 'log', 'warn', 'error', 'fatal', 'captureException'])

export default {
  meta: {
    type: 'suggestion',
    docs: {description: 'do not silently replace caught errors with fallback values'},
    schema: [],
    messages: {
      silentFallback:
        'This catch replaces an error with a fallback value. Handle the error or disable this rule with the reason the fallback is expected.',
      logAndContinue:
        'This catch only logs, then the code after the try runs as if the call succeeded. Rethrow, return an error result, or disable this rule with the reason continuing is correct.',
    },
  },
  create(context) {
    function report(node, fallback) {
      if (unwrap(fallback)?.value === false) {
        for (let current = node.parent; current; current = current.parent) {
          if (
            current.type !== 'FunctionDeclaration' &&
            current.type !== 'FunctionExpression' &&
            current.type !== 'ArrowFunctionExpression'
          ) {
            continue
          }
          const name =
            current.id?.name ??
            (current.parent?.type === 'VariableDeclarator' ? current.parent.id?.name : undefined) ??
            (current.parent?.type === 'Property' || current.parent?.type === 'MethodDefinition'
              ? current.parent.key?.name
              : undefined)
          if (/^(?:is|has|can)[A-Z_]/.test(name ?? '')) return
          break
        }
      }
      context.report({node, messageId: 'silentFallback'})
    }

    return {
      CatchClause(node) {
        const onlyLogs = node.body.body.every((statement) => {
          const call = statement.type === 'ExpressionStatement' ? statement.expression : undefined
          const callee = call?.type === 'CallExpression' ? call.callee : undefined
          if (callee?.type !== 'MemberExpression' || callee.computed || !logLevels.has(callee.property.name)) return false
          const owner = callee.object.type === 'MemberExpression' ? callee.object.property : callee.object
          return owner.type === 'Identifier' && /^(?:logger|log|console|Sentry|request|server)$/.test(owner.name)
        })
        const block = node.parent.parent
        const tryEnd = node.parent.block.body.at(-1)?.type
        const continues =
          tryEnd !== 'ReturnStatement' &&
          tryEnd !== 'ThrowStatement' &&
          (block?.type === 'BlockStatement' || block?.type === 'Program') &&
          block.body.indexOf(node.parent) < block.body.length - 1
        if (node.body.body.length > 0 && onlyLogs && continues) {
          context.report({node, messageId: 'logAndContinue'})
          return
        }
        if (node.body.body.length !== 1 || node.body.body[0].type !== 'ReturnStatement') return
        const fallback = node.body.body[0].argument
        if (isFallback(fallback)) report(node, fallback)
      },
      CallExpression(node) {
        if (
          node.callee.type !== 'MemberExpression' ||
          node.callee.computed ||
          node.callee.property.type !== 'Identifier' ||
          node.callee.property.name !== 'catch'
        ) {
          return
        }
        const callback = node.arguments[0]
        let fallback
        if (callback?.body?.type !== 'BlockStatement') {
          if (isFallback(callback?.body)) fallback = callback.body
        } else if (
          callback.body.body.length === 1 &&
          callback.body.body[0].type === 'ReturnStatement' &&
          isFallback(callback.body.body[0].argument)
        ) {
          fallback = callback.body.body[0]
        }
        if (fallback) report(node.arguments[0], fallback.argument ?? fallback)
      },
      TryStatement(node) {
        if (
          !node.handler ||
          node.handler.body.body.length !== 0 ||
          node.finalizer ||
          node.block.body.at(-1)?.type !== 'ReturnStatement' ||
          node.parent?.type !== 'BlockStatement'
        ) {
          return
        }
        const index = node.parent.body.indexOf(node)
        const next = node.parent.body[index + 1]
        if (next?.type === 'ReturnStatement' && isFallback(next.argument)) {
          report(node.handler, next.argument)
        }
      },
    }
  },
}
