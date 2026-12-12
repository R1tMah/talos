import { qrSvgPath } from "@/lib/qrSvgPath";

/** A QR code for `text`, drawn as SVG with the quiet zone scanners need around it. */
export function QrCode({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const { size: n, d } = qrSvgPath(text);
  const quiet = 4;
  return (
    <svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${n + quiet * 2} ${n + quiet * 2}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x={-quiet} y={-quiet} width={n + quiet * 2} height={n + quiet * 2} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
