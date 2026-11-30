// Classic worker entry, built into the self-hosted OCR directory.
// Terminating this owner also stops its child worker during initialization.
import type * as Tesseract from 'tesseract.js';

export type ReceiptMessage =
	{ kind: 'progress'; progress: number } | { kind: 'error' } | { kind: 'result'; lines: string[] };

const scope = self as unknown as {
	location: Location;
	importScripts(url: string): void;
	Tesseract: typeof Tesseract;
	onmessage: ((event: MessageEvent<File>) => void) | null;
	postMessage(value: ReceiptMessage): void;
};

scope.onmessage = ({ data }) => {
	void recognize(data);
};

async function recognize(data: File) {
	const base = new URL('./', scope.location.href).href;
	let worker: Tesseract.Worker | undefined;
	try {
		scope.importScripts(base + 'tesseract.min.js');
		worker = await scope.Tesseract.createWorker(['jpn', 'eng'], 1, {
			workerPath: base + 'worker.min.js',
			corePath: base,
			langPath: base,
			workerBlobURL: false,
			cacheMethod: 'none',
			errorHandler: () => scope.postMessage({ kind: 'error' }),
			logger: ({ status, progress }) => {
				if (status === 'recognizing text') scope.postMessage({ kind: 'progress', progress });
			}
		});
		const { data: result } = await worker.recognize(
			data,
			{ rotateAuto: true },
			{ blocks: true, text: false }
		);
		const lines = (result.blocks ?? []).flatMap((block) =>
			block.paragraphs.flatMap((paragraph) => paragraph.lines.map((line) => line.text.trim()))
		);
		scope.postMessage({ kind: 'result', lines: lines.filter(Boolean) });
	} catch {
		scope.postMessage({ kind: 'error' });
	} finally {
		await worker?.terminate();
	}
}
