import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'

// Exercise real page logic with deterministic PAT records, without network or Vue setup effects.
export function loadPageLogic(page, names, globals = {}) {
  const filename = `../src/pages/${page}.vue`
  const { descriptor, errors } = parse(readFileSync(new URL(filename, import.meta.url), 'utf8'))
  assert.equal(errors.length, 0)
  const script = ts.createSourceFile(
    filename,
    descriptor.scriptSetup.content,
    ts.ScriptTarget.Latest,
  )
  const selected = script.statements.filter((node) => {
    if (ts.isFunctionDeclaration(node)) return names.includes(node.name?.text)
    return (
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some((declaration) =>
        names.includes(declaration.name.getText(script)),
      )
    )
  })
  assert.equal(selected.length, names.length)
  const source =
    selected.map((node) => node.getText(script)).join('\n') + `\nexport { ${names.join(', ')} }`
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(compiled, { module, exports: module.exports, ...globals })
  return module.exports
}
