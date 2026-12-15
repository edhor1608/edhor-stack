// Flaggt Konstanten-Tabellen ohne `as const`:
//   const METHODS = { get: 'GET', post: 'POST' }   → Werte sind `string`
//   const METHODS = { get: 'GET' } as const        → Werte sind `'GET'`
// Ohne `as const` verliert man genau die Literal-Typen, für die man die Tabelle
// angelegt hat (keyof-Unions, Discriminated Unions, exakte Prop-Typen).
// Ergänzt das eingebaute typescript/prefer-as-const, das nur den anderen Fall
// abdeckt (`const x: 'GET' = 'GET'`), nicht Objekt-/Array-Literale.
//
// Absichtlich eng gefasst, um im Hook nicht zu rauschen — nur:
//   - `const` (let/var werden neu zugewiesen, as const wäre falsch)
//   - auf Modul-Ebene (lokale Literale sind meist Payloads, keine Tabellen)
//   - ohne Type-Annotation und ohne as/satisfies (da ist die Absicht schon erklärt)
//   - ausschließlich aus Literalen (verschachtelt erlaubt) — sonst ist es Daten, keine Tabelle
//   - exportiert ODER UPPER_SNAKE_CASE — das kennzeichnet die Konstanten-Tabelle
export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'require `as const` on module-level literal constant tables',
    },
    schema: [],
    messages: {
      missingAsConst:
        "'{{name}}' is a literal constant table without `as const` — its values widen to string/number. Add `as const` to keep the literal types.",
    },
  },
  create(context) {
    // rekursiv: nur echte Literale, keine Identifier/Calls/Spreads/Methoden
    function isLiteralOnly(node) {
      if (!node) return false
      switch (node.type) {
        case 'Literal':
          return true
        // -1 / +1 sind UnaryExpression über einem Literal
        case 'UnaryExpression':
          return (
            (node.operator === '-' || node.operator === '+') && isLiteralOnly(node.argument)
          )
        // `foo` ohne ${} ist ein Literal, mit ${} nicht
        case 'TemplateLiteral':
          return node.expressions.length === 0
        case 'ArrayExpression':
          return node.elements.length > 0 && node.elements.every(isLiteralOnly)
        case 'ObjectExpression':
          return (
            node.properties.length > 0 &&
            node.properties.every(
              (p) =>
                p.type === 'Property' &&
                !p.computed &&
                p.kind === 'init' &&
                !p.method &&
                isLiteralOnly(p.value),
            )
          )
        default:
          return false
      }
    }

    return {
      VariableDeclaration(node) {
        if (node.kind !== 'const') return
        // Modul-Ebene: direkt im Program oder als `export const ...`
        const p = node.parent
        const atModuleLevel =
          p?.type === 'Program' ||
          (p?.type === 'ExportNamedDeclaration' && p.parent?.type === 'Program')
        if (!atModuleLevel) return
        const isExported = p?.type === 'ExportNamedDeclaration'

        for (const decl of node.declarations) {
          if (decl.id?.type !== 'Identifier' || decl.id.typeAnnotation) continue
          // init ist noch ein rohes Literal → kein as/satisfies dran
          if (!isLiteralOnly(decl.init)) continue
          if (
            decl.init.type !== 'ObjectExpression' &&
            decl.init.type !== 'ArrayExpression'
          ) {
            continue
          }

          const name = decl.id.name
          if (!isExported && !/^[A-Z][A-Z0-9_]*$/.test(name)) continue

          context.report({ node: decl.id, messageId: 'missingAsConst', data: { name } })
        }
      },
    }
  },
}
