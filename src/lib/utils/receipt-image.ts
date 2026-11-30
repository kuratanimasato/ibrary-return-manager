export async function isReceiptImage(image: Blob) {
	const bytes = new Uint8Array(await image.slice(0, 8).arrayBuffer());
	const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
	const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
	return png || jpeg;
}
