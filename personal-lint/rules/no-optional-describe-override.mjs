import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const fileCache = new Map()

function setsDescription(node) {
  const { property } = node.callee
  if (property.name === 'describe') return true
  const [options] = node.arguments
  return (
    property.name === 'meta' &&
    options?.type === 'ObjectExpression' &&
    options.properties.some((entry) => !entry.computed && (entry.key?.name ?? entry.key?.value) === 'description')
  )
}

function textChainDescribes(text) {
  const start = text.indexOf('=')
  if (start === -1) return false
  let depth = 0
  for (let index = start + 1; index < text.length; index++) {
    const char = text[index]
    if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
    else if (depth === 0 && text.startsWith('.describe(', index)) return true
    else if (depth === 0 && text.startsWith('.meta(', index)) {
      const close = text.indexOf(')', index)
      if (/\bdescription\s*:/.test(text.slice(index, close))) return true
    }
  }
  return false
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'do not replace a shared schema description through .optional().describe()' },
    schema: [],
    messages: {
      override:
        '{{name}} carries its own description; .optional().describe() replaces it in the JSON Schema the model sees. Extend the shared text instead of replacing it.',
    },
  },
  create(context) {
    const filename = context.filename ?? context.getFilename()
    const relativeImports = new Map()
    const localDeclarations = new Map()
    const candidates = []

    return {
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && node.init) localDeclarations.set(node.id.name, node.init)
      },
      ImportDeclaration(node) {
        if (!node.source.value.startsWith('.')) return
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier') continue
          const name = specifier.imported.name ?? specifier.imported.value
          relativeImports.set(specifier.local.name, { specifier: node.source.value, name })
        }
      },
      CallExpression(node) {
        if (node.callee.type !== 'MemberExpression' || node.callee.computed || !setsDescription(node)) return
        let optional = false
        let current = node.callee.object
        for (; current?.type === 'CallExpression'; current = current.callee.object) {
          if (current.callee.type !== 'MemberExpression') break
          const method = current.callee.property.name
          if (method === 'nullable' || method === 'nullish') return
          if (method === 'optional') optional = true
        }
        while (current?.type === 'CallExpression' || current?.type === 'MemberExpression') {
          current = current.type === 'CallExpression' ? current.callee : current.object
        }
        if (optional && current?.type === 'Identifier' && current.name !== 'z') {
          candidates.push({ node: node.callee.property, name: current.name })
        }
      },
      'Program:exit'() {
        for (const { node, name } of candidates) {
          let described = false
          const local = localDeclarations.get(name)
          const imported = relativeImports.get(name)
          if (local !== undefined) {
            for (let call = local; call?.type === 'CallExpression' && call.callee.type === 'MemberExpression'; ) {
              described ||= setsDescription(call)
              call = call.callee.object
            }
          } else if (imported !== undefined) {
            const source = ['.ts', '.tsx', '.mts', '.js', '/index.ts']
              .map((suffix) => resolve(dirname(filename), imported.specifier.replace(/\.js$/, '') + suffix))
              .map((path) => {
                if (!fileCache.has(path)) fileCache.set(path, existsSync(path) ? readFileSync(path, 'utf8') : undefined)
                return fileCache.get(path)
              })
              .find((text) => text !== undefined)
            const lines = source?.split('\n') ?? []
            const declaration = new RegExp(`^(?:export\\s+)?(?:const|let)\\s+${imported.name}\\b`)
            const start = lines.findIndex((line) => declaration.test(line))
            const end = lines.findIndex((line, index) => index > start && /^\S/.test(line) && !/^[)}\]]/.test(line))
            described = start !== -1 && textChainDescribes(lines.slice(start, end === -1 ? undefined : end).join('\n'))
          }
          if (described) context.report({ node, messageId: 'override', data: { name } })
        }
      },
    }
  },
}
