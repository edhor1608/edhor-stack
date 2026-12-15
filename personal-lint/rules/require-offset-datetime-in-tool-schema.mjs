export default {
  meta: {
    type: 'problem',
    docs: { description: 'agent tool datetimes must carry a UTC offset' },
    schema: [],
    messages: {
      missingOffset:
        'Agent tool schemas need z.iso.datetime({offset: true}); without an offset the model sends local time and every occurrence shifts.',
    },
  },
  create(context) {
    const filename = context.filename ?? context.getFilename()
    if (!/[/\\](?:agents?|tools?)[/\\]/i.test(filename)) return {}

    return {
      CallExpression(node) {
        const callee = node.callee
        const options = node.arguments[0]
        const flags = new Map(
          options?.type === 'ObjectExpression'
            ? options.properties.map((property) => [property.key?.name, property.value?.value])
            : [],
        )
        const hasOffset = flags.get('offset') === true && flags.get('local') !== true
        if (
          callee.type === 'MemberExpression' &&
          callee.property.name === 'datetime' &&
          callee.object.type === 'MemberExpression' &&
          callee.object.object.type === 'Identifier' &&
          callee.object.object.name === 'z' &&
          callee.object.property.name === 'iso' &&
          !hasOffset
        ) {
          context.report({ node: callee.property, messageId: 'missingOffset' })
        }
      },
    }
  },
}
