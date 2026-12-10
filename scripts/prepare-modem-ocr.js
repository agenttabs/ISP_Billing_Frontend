const { mkdirSync, copyFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

const output = join(__dirname, "..", "public", "modem-ocr");
const workerPackage = dirname(require.resolve("tesseract.js/package.json"));
const corePackage = dirname(require.resolve("tesseract.js-core/package.json"));
const englishPackage = dirname(require.resolve("@tesseract.js-data/eng/package.json"));

mkdirSync(output, { recursive: true });
const assets = [
  [join(workerPackage, "dist", "worker.min.js"), "worker.min.js"],
  [join(corePackage, "tesseract-core-lstm.wasm.js"), "tesseract-core-lstm.wasm.js"],
  [join(corePackage, "tesseract-core-simd-lstm.wasm.js"), "tesseract-core-simd-lstm.wasm.js"],
  [join(englishPackage, "4.0.0_best_int", "eng.traineddata.gz"), "eng.traineddata.gz"]
];
for (const [source, filename] of assets) copyFileSync(source, join(output, filename));
