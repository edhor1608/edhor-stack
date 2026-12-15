export function isDirectPassThrough(functionNode) {
  if (functionNode.params.length === 0) return false
  let expression
  if (functionNode.body.type !== 'BlockStatement') {
    expression = functionNode.body
  } else if (
    functionNode.body.body.length === 1 &&
    functionNode.body.body[0].type === 'ReturnStatement'
  ) {
    expression = functionNode.body.body[0].argument
  }

  if (expression?.type === 'AwaitExpression') expression = expression.argument
  if (expression?.type !== 'CallExpression') return false
  if (expression.arguments.length !== functionNode.params.length) return false

  return functionNode.params.every((parameter, index) => {
    const argument = expression.arguments[index]
    if (parameter.type === 'Identifier') {
      return argument?.type === 'Identifier' && argument.name === parameter.name
    }
    return (
      parameter.type === 'RestElement' &&
      parameter.argument.type === 'Identifier' &&
      argument?.type === 'SpreadElement' &&
      argument.argument.type === 'Identifier' &&
      argument.argument.name === parameter.argument.name
    )
  })
}

export default {
  meta: {
    type: 'suggestion',
    docs: {description: 'remove local functions that only forward their parameters'},
    schema: [],
    messages: {
      passThrough:
        'This local wrapper only forwards its parameters. Call the underlying function directly or add the missing boundary behavior.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode ?? context.getSourceCode()

    function check(declaration, functionNode, reportNode) {
      let parent = declaration.parent
      if (parent?.type === 'VariableDeclaration') parent = parent.parent
      const exportedDirectly =
        parent?.type === 'ExportNamedDeclaration' || parent?.type === 'ExportDefaultDeclaration'
      const exportedLater = sourceCode.getDeclaredVariables(declaration).some(
        (variable) =>
          variable.name === reportNode.name &&
          variable.references.some((reference) => {
            const parent = reference.identifier.parent
            return (
              parent?.type === 'ExportSpecifier' || parent?.type === 'ExportDefaultDeclaration'
            )
          }),
      )
      if (exportedDirectly || exportedLater || !isDirectPassThrough(functionNode)) return
      context.report({node: reportNode, messageId: 'passThrough'})
    }

    return {
      FunctionDeclaration(node) {
        if (node.id) check(node, node, node.id)
      },
      VariableDeclarator(node) {
        if (
          node.id.type !== 'Identifier' ||
          (node.init?.type !== 'ArrowFunctionExpression' &&
            node.init?.type !== 'FunctionExpression')
        ) {
          return
        }
        check(node, node.init, node.id)
      },
    }
  },
}
