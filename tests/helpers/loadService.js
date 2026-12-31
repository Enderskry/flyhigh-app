// Charge un service TypeScript en remplaçant './supabase' par un faux client.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadService(file, supabase) {
  const filename = path.join(__dirname, '../../src/services', file);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  const fakeRequire = (id) => {
    if (id === './supabase') return { supabase };
    // Modules de calcul purs, sans accès à la base
    if (['./scoring', './bracket', './schedule', './referee'].includes(id)) return loadService(`${id.slice(2)}.ts`, supabase);
    throw new Error(`Import non prévu dans les tests : ${id}`);
  };
  new Function('require', 'module', 'exports', outputText)(fakeRequire, mod, mod.exports);
  return mod.exports;
}

module.exports = { loadService };
