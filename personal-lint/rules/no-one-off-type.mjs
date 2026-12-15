// Flaggt type-Aliases und Interfaces, die im File genau einmal benutzt werden —
// die hätten meist auch inline an der Nutzungsstelle stehen können.
// Bewusst NICHT geflaggt:
//   - exportierte Types (Nutzung woanders unbekannt), auch export { X } / export type { X }
//   - Types über maxLines Zeilen (großes Objekt-Type inline ist schlimmer als benannt)
//   - Interface-Declaration-Merging (mehrere Deklarationen desselben Namens)
//   - Selbstreferenz (rekursive Types) zählt nicht als Nutzung
//   - Enums (haben Runtime-Repräsentation, Inlining ist nicht äquivalent)
export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'flag single-use type aliases and interfaces that could have been inlined',
    },
    schema: [
      {
        type: 'object',
        properties: {
          maxLines: { type: 'integer', minimum: 1 },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      oneOff:
        "'{{name}}' is a one-off type (defined here, used exactly once) — consider inlining it at its single usage site.",
    },
  },
  create(context) {
    const { maxLines = 15 } = context.options[0] ?? {}
    const sourceCode = context.sourceCode

    function check(node) {
      const idNode = node.id
      if (!idNode || idNode.type !== 'Identifier') return
      if (node.loc.end.line - node.loc.start.line + 1 > maxLines) return
      const p = node.parent
      if (p?.type === 'ExportNamedDeclaration' || p?.type === 'ExportDefaultDeclaration') return

      const variable = sourceCode
        .getDeclaredVariables(node)
        .find((v) => v.name === idNode.name)
      if (!variable) return
      // Interface-Merging oder Namensdopplung mit einer Runtime-Deklaration
      if (variable.defs.length > 1) return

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
        // Referenz in der eigenen Definition = rekursiver Type, zählt nicht
        return !(id.range[0] >= node.range[0] && id.range[1] <= node.range[1])
      })

      if (reads.length === 1) {
        context.report({ node: idNode, messageId: 'oneOff', data: { name: idNode.name } })
      }
    }

    return {
      TSTypeAliasDeclaration: check,
      TSInterfaceDeclaration: check,
    }
  },
}
