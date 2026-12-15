const hooks = new Set(['useMemo', 'useCallback', 'useEffect', 'useLayoutEffect'])

function unwrapTypes(node) {
  let current = node
  while (current?.type === 'TSAsExpression' || current?.type === 'TSSatisfiesExpression') {
    current = current.expression
  }
  return current
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'a fresh [] or {} fallback in hook dependencies re-runs the hook every render' },
    schema: [],
    messages: {
      freshFallback:
        'This fallback creates a new {{kind}} every render, so the hook that depends on it re-runs every render; hoist a module-level constant or wrap it in useMemo.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()

    return {
      VariableDeclarator(node) {
        const init = unwrapTypes(node.init)
        const fallback = unwrapTypes(init?.right)
        if (
          node.id.type !== 'Identifier' ||
          init?.type !== 'LogicalExpression' ||
          (init.operator !== '??' && init.operator !== '||') ||
          (fallback.type !== 'ArrayExpression' && fallback.type !== 'ObjectExpression') ||
          /^(?:Program|ExportNamedDeclaration)$/.test(node.parent.parent.type)
        ) {
          return
        }
        const variable = sourceCode.getDeclaredVariables(node).find((v) => v.name === node.id.name)
        const inHookDeps = variable?.references.some(({ identifier }) => {
          const deps = identifier.parent
          const call = deps?.parent
          return (
            deps?.type === 'ArrayExpression' &&
            call?.type === 'CallExpression' &&
            call.arguments[1] === deps &&
            hooks.has(call.callee.type === 'Identifier' ? call.callee.name : call.callee.property?.name)
          )
        })
        if (inHookDeps) {
          context.report({
            node: fallback,
            messageId: 'freshFallback',
            data: { kind: fallback.type === 'ArrayExpression' ? 'array' : 'object' },
          })
        }
      },
    }
  },
}
