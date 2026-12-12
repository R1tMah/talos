import qrcode from "qrcode-generator";

/**
 * A QR code for `text` as one SVG path, a 1×1 square per dark module, in a size×size box.
 * Made here in the browser (qrcode-generator, no dependencies): no QR service ever sees the
 * link. Error correction M, the usual choice for a screen.
 */
export function qrSvgPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return { size, d };
}
