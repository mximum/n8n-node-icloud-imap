const { test } = require('node:test');
const assert = require('node:assert/strict');
const { realpathSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// TypeScript may silently fall back to the main package if a path alias breaks.
// Check the actual declaration file used by the same resolver as tsc.
for (const [config, dependency] of [['tsconfig.n8n2.json', 'n8n-workflow-v2'], ['tsconfig.json', 'n8n-workflow']]) {
  test(config + ' resolves the intended n8n-workflow declarations', () => {
    const root = path.resolve(__dirname, '..');
    const project = ts.getParsedCommandLineOfConfigFile(path.join(root, config), {}, {
      ...ts.sys, onUnRecoverableConfigFileDiagnostic: error => assert.fail(String(error.messageText)),
    });
    const source = path.join(root, 'nodes/ICloudMail/ICloudMail.node.ts');
    const resolved = ts.resolveModuleName('n8n-workflow', source, project.options, ts.sys).resolvedModule;
    const folder = path.join(root, 'node_modules', dependency);
    const manifest = require(path.join(folder, 'package.json'));
    assert.equal(realpathSync(resolved.resolvedFileName), realpathSync(path.join(folder, manifest.types)));
    assert.equal(manifest.version, require('../package.json').devDependencies[dependency].replace('npm:n8n-workflow@', ''));
  });
}
