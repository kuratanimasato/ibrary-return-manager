import { copyFile, mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const output = 'static/ocr/v7';
await mkdir(output, { recursive: true });
async function copy(pkg: string, from: string, to: string) {
	const directory = dirname(require.resolve(pkg + '/package.json'));
	await copyFile(join(directory, from), join(output, to));
}
for (const file of ['tesseract.min.js', 'worker.min.js']) {
	await copy('tesseract.js', 'dist/' + file, file);
	await copy('tesseract.js', 'dist/' + file + '.LICENSE.txt', file + '.LICENSE.txt');
}
await copy('tesseract.js', 'LICENSE.md', 'tesseract-LICENSE.md');
await copy('tesseract.js-core', 'LICENSE', 'core-LICENSE');
for (const variant of ['', '-simd', '-relaxedsimd']) {
	const file = 'tesseract-core' + variant + '-lstm.wasm.js';
	await copy('tesseract.js-core', file, file);
}
for (const lang of ['eng', 'jpn']) {
	const file = lang + '.traineddata.gz';
	await copy('@tesseract.js-data/' + lang, '4.0.0_best_int/' + file, file);
}
const source = await readFile('src/lib/services/receipt.worker.ts', 'utf8');
await writeFile(
	join(output, 'receipt-worker.js'),
	ts
		.transpileModule(source, {
			compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
		})
		.outputText.replace(/export \{\};?\s*$/, '')
);
