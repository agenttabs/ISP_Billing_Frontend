export function normalizeModemMac(input) {
  const value = input.trim().toUpperCase();
  if (!/^(?:[0-9A-F]{12}|[0-9A-F]{2}([:\- ])(?:[0-9A-F]{2}\1){4}[0-9A-F]{2})$/.test(value)) return "";
  return value.replace(/[:\- ]/g, "").match(/.{2}/g).join(":");
}

export function parseModemLabel(text) {
  const model = text.match(/\bMODEL(?:[ \t]+(?:NO\.?|NUMBER))?[ \t]*[:=][ \t]*([A-Z0-9][A-Z0-9._-]*)/i)?.[1] || "";
  const serial = text.match(/\b(?:S[ \t/.-]*N|SERIAL(?:[ \t]+(?:NO\.?|NUMBER))?)[ \t]*[:=][ \t]*([A-Z0-9][A-Z0-9._-]{3,127})/i)?.[1] || "";
  const mac = text.match(/\bMAC(?:[ \t]+ADDRESS)?[ \t]*[:=][ \t]*([0-9A-F]{12}|[0-9A-F]{2}(?:[ :-][0-9A-F]{2}){5})(?![A-Z0-9])/i)?.[1] || "";
  return { model, serial, macAddress: normalizeModemMac(mac) };
}

export async function readModemLabel(worker, pageModes, photo) {
  // Deskew the full photo, then reread the printed identifiers without the surrounding graphics.
  await worker.setParameters({ tessedit_pageseg_mode: pageModes.SINGLE_BLOCK });
  const { data } = await worker.recognize(photo, { rotateAuto: true }, { imageColor: true });
  const details = parseModemLabel(data.text);
  if (!data.imageColor) return details;

  await worker.setParameters({ tessedit_pageseg_mode: pageModes.SINGLE_LINE });
  for (const [field, label] of [["serial", /^(?:S[/.-]?N|SERIAL)(?:[:=].*|\/)?$/i], ["macAddress", /^MAC(?:[:=].*)?$/i]]) {
    const word = data.words.find(({ text }) => label.test(text));
    if (!word) continue;

    const { x0, y0, y1 } = word.bbox;
    const height = y1 - y0;
    const padding = Math.ceil(height / 5);
    const rectangle = {
      left: Math.max(0, x0 - padding),
      top: Math.max(0, y0 - padding),
      width: height * 22,
      height: height + padding * 2,
    };
    const result = await worker.recognize(data.imageColor, { rectangle });
    const value = parseModemLabel(result.data.text)[field];
    if (value) details[field] = value;
  }
  return details;
}
