// 两端仍固定依赖已发布的 agent。将同一份协议生成到可独立构建的宿主中。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const check = process.argv.includes('--check');
const desktop = process.env.KIRARI_DESKTOP || (fs.existsSync(path.resolve(root, '../kirari-desktop/electron/extensions'))
    ? '../kirari-desktop' : '../akisaki-kirari');
for (const [source, dest] of [
    ['src/extensionProtocol.ts', '../akisaki-kirari/electron/extensions/protocol.ts'],
    ['dist/extensionProtocol.js', '../kirari-core/src/extensions/protocol.js'],
]) {
    const target = path.resolve(root, dest.replace('../akisaki-kirari', desktop));
    const normalize = text => text.replace(/\r\n/g, '\n');
    const content = '// Generated from kirari-agent/src/extensionProtocol.ts. Do not edit.\n' +
        normalize(fs.readFileSync(path.join(root, source), 'utf8')).replace(/^\/\/# sourceMappingURL=.*$/m, '').trimEnd() + '\n';
    if (!check) fs.writeFileSync(target, content);
    else if (normalize(fs.readFileSync(target, 'utf8')) !== content) throw new Error('Outdated protocol: ' + dest);
}

// 文件操作留在宿主，Agent 纯逻辑模块不引入 fs。
const ts = require('typescript');
const library = fs.readFileSync(path.resolve(root, desktop, 'electron/extensions/resourceLibrary.ts'), 'utf8');
const js = ts.transpileModule(library, {compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
}}).outputText;
const dest = path.resolve(root, '../kirari-core/src/extensions/resourceLibrary.js');
const output = '// Generated from desktop electron/extensions/resourceLibrary.ts\n' + js;
if (!check) fs.writeFileSync(dest, output);
else if (fs.readFileSync(dest, 'utf8').replace(/\r\n/g, '\n') !== output) throw new Error('Outdated resource library');

const settingsSchema = fs.readFileSync(path.resolve(root, desktop, 'electron/extensions/settingsSchema.ts'), 'utf8');
const settingsJs = ts.transpileModule(settingsSchema, {compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
}}).outputText;
const settingsDest = path.resolve(root, '../kirari-core/src/extensions/settingsSchema.js');
const settingsOutput = '// Generated from desktop electron/extensions/settingsSchema.ts\n' + settingsJs;
if (!check) fs.writeFileSync(settingsDest, settingsOutput);
else if (fs.readFileSync(settingsDest, 'utf8').replace(/\r\n/g, '\n') !== settingsOutput) throw new Error('Outdated settings schema');
