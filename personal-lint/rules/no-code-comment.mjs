const toolDirective = /^(?:eslint-|oxlint-|eslint\s|global\s|@ts-expect-error|@ts-nocheck|@vitest-environment|@jsx|@jest-environment|prettier-ignore|oxfmt-ignore|istanbul\s|c8\s|v8\s|webpack[A-Z]|#__PURE__|@__PURE__|\/\s*<reference\s)/

export default {
  meta: {
    type: 'suggestion',
    docs: {description: 'write self-explaining code instead of comments'},
    schema: [],
    messages: {
      comment:
        'Zero comments: make the code say it (name, type, extracted function) or move the why into the PR body. Tool directives (eslint-disable … -- reason, @ts-expect-error) stay allowed.',
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === 'Shebang' || toolDirective.test(comment.value.replace(/^\*?\s*/, ''))) continue
          context.report({loc: comment.loc, messageId: 'comment'})
        }
      },
    }
  },
}
