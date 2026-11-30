// Classic worker entry, built into the self-hosted OCR directory.
// Terminating this owner also stops its child worker during initialization.
import type * as Tesseract from 'tesseract.js';

import type { ReceiptLine, ReceiptMessage, ReceiptRequest } from '../types/receipt.ts';

const scope = self as unknown as {
	location: Location;
	importScripts(url: string): void;
	Tesseract: typeof Tesseract;
	onmessage: ((event: MessageEvent<ReceiptRequest>) => void) | null;
	postMessage(value: ReceiptMessage): void;
};

scope.onmessage = ({ data }) => {
	void recognize(data);
};

async function recognize({ image, psm }: ReceiptRequest) {
	const base = new URL('./', scope.location.href).href;
	let worker: Tesseract.Worker | undefined;
	let stage: 'initialization' | 'recognition' = 'initialization';
	try {
		scope.importScripts(base + 'tesseract.min.js');
		worker = await scope.Tesseract.createWorker(['jpn', 'eng'], 1, {
			workerPath: base + 'worker.min.js',
			corePath: base,
			langPath: base,
			workerBlobURL: false,
			cacheMethod: 'none',
			errorHandler: () => scope.postMessage({ kind: 'error', stage }),
			logger: ({ status, progress }) => {
				if (status === 'recognizing text') scope.postMessage({ kind: 'progress', progress });
			}
		});
		stage = 'recognition';
		await worker.setParameters({ tessedit_pageseg_mode: psm as Tesseract.PSM });
		const { data: result } = await worker.recognize(
			image,
			{ rotateAuto: true },
			{ blocks: true, text: false }
		);
		const lines: ReceiptLine[] = (result.blocks ?? []).flatMap((block) =>
			block.paragraphs.flatMap((paragraph) =>
				paragraph.lines.map((line) => ({
					text: line.text.trim(),
					bounds: line.bbox,
					symbols: line.words.flatMap((word) =>
						word.symbols.map((symbol) => ({ text: symbol.text, bounds: symbol.bbox }))
					)
				}))
			)
		);
		scope.postMessage({ kind: 'result', lines: lines.filter((line) => line.text) });
	} catch {
		scope.postMessage({ kind: 'error', stage });
	} finally {
		await worker?.terminate();
	}
}
