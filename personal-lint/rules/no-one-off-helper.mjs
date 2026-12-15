// Flaggt Helper-Funktionen, die im File genau einmal benutzt werden —
// die hätten meist auch inline am Aufrufort stehen können.
// Bewusst NICHT geflaggt:
//   - exportierte Funktionen (Nutzung woanders unbekannt)
//   - PascalCase (React-Komponenten; einmal gerendert ist normal)   → Option ignorePascalCase
//   - Funktionen über maxLines Zeilen (dann ist der Name Struktur, kein Helper)
//   - reine Pass-through-Wrapper (Job der spezifischeren no-pass-through-wrapper-Rule)
//   - Rekursion zählt nicht als Nutzung
import {isDirectPassThrough} from './no-pass-through-wrapper.mjs'

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'flag single-use helper functions that could have been inlined',
    },
    schema: [
      {
        type: 'object',
        properties: {
          maxLines: { type: 'integer', minimum: 1 },
          ignorePascalCase: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      oneOff:
        "'{{name}}' is a one-off helper (defined here, used exactly once) — consider inlining it at its single call site.",
    },
  },
  create(context) {
    const { maxLines = 15, ignorePascalCase = true } = context.options[0] ?? {}
    const sourceCode = context.sourceCode

    // eslint-disable-next-line personal/no-one-off-helper
    function isExported(declNode) {
      let p = declNode.parent
      if (p?.type === 'VariableDeclaration') p = p.parent
      return p?.type === 'ExportNamedDeclaration' || p?.type === 'ExportDefaultDeclaration'
    }

    function check(declNode, idNode, fnNode) {
      if (!idNode || idNode.type !== 'Identifier') return
      const name = idNode.name
      if (ignorePascalCase && /^[A-Z]/.test(name)) return
      if (fnNode.loc.end.line - fnNode.loc.start.line + 1 > maxLines) return
      if (isExported(declNode)) return
      if (isDirectPassThrough(fnNode)) return

      const variable = sourceCode
        .getDeclaredVariables(declNode)
        .find((v) => v.name === name)
      if (!variable) return

      // export { foo } oder export default foo weiter unten → Nutzung woanders unbekannt
      const exportedLater = variable.references.some((ref) => {
        const par = ref.identifier.parent
        return (
          par?.type === 'ExportSpecifier' || par?.type === 'ExportDefaultDeclaration'
        )
      })
      if (exportedLater) return

      const reads = variable.references.filter((ref) => {
        if (ref.init || !ref.isRead()) return false
        const id = ref.identifier
        // Referenz im eigenen Body = Rekursion, zählt nicht
        return !(id.range[0] >= fnNode.range[0] && id.range[1] <= fnNode.range[1])
      })

      if (reads.length === 1) {
        context.report({ node: idNode, messageId: 'oneOff', data: { name } })
      }
    }

    return {
      FunctionDeclaration(node) {
        check(node, node.id, node)
      },
      VariableDeclarator(node) {
        if (
          node.init &&
          (node.init.type === 'ArrowFunctionExpression' ||
            node.init.type === 'FunctionExpression')
        ) {
          check(node, node.id, node.init)
        }
      },
    }
  },
}
