// Flaggt `{ ... } as T` / `[ ... ] as T` auf Objekt- und Array-Literalen.
// `as` bei einem Literal ist die unsicherste der drei Varianten: der Cast
// UNTERDRÜCKT Fehler (fehlende oder falsch getippte Properties fallen nicht auf).
// `satisfies T` prüft gegen T und behält zusätzlich die engen Literal-Typen,
// die eine Annotation (`const x: T = { ... }`) zu string/number weiten würde.
// Bewusst NICHT geflaggt:
//   - `as const` (genau das, was wir wollen)
//   - `as any` / `as unknown` (bewusste Escapes; any fängt typescript/no-explicit-any)
//   - Casts auf allem außer Objekt-/Array-Literalen (dort gibt es nichts zu "satisfien")
const LITERAL_NODES = new Set(['ObjectExpression', 'ArrayExpression'])

// `{...} as const as Cfg` castet ebenfalls ein Literal — hier ist
// `as const satisfies Cfg` gemeint. Nur durch as-const-Wrapper schauen:
// `{...} as unknown as Y` bleibt so ein bewusster Doppel-Cast und wird nicht geflaggt.
// eslint-disable-next-line personal/no-one-off-helper -- Schleife, nicht inlinebar
function unwrapAsConst(node) {
  let n = node
  while (
    n?.type === 'TSAsExpression' &&
    n.typeAnnotation?.type === 'TSTypeReference' &&
    n.typeAnnotation.typeName?.name === 'const'
  ) {
    n = n.expression
  }
  return n
}

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'prefer `satisfies T` over `as T` on object and array literals',
    },
    schema: [],
    messages: {
      preferSatisfies:
        '`as {{type}}` on a literal suppresses type errors — prefer `satisfies {{type}}`, which checks the literal and keeps its narrow types.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode

    return {
      TSAsExpression(node) {
        const ann = node.typeAnnotation
        if (!ann) return
        // `as const` ist ebenfalls eine TSAsExpression — typeName 'const' schützt sie
        if (ann.type === 'TSTypeReference' && ann.typeName?.name === 'const') return
        if (!LITERAL_NODES.has(unwrapAsConst(node.expression)?.type)) return
        // bewusste Escape-Hatches
        if (ann.type === 'TSAnyKeyword' || ann.type === 'TSUnknownKeyword') return

        context.report({
          node: ann,
          messageId: 'preferSatisfies',
          data: { type: sourceCode.getText(ann) },
        })
      },
    }
  },
}
