import qrcode from "qrcode-generator";
import { useMemo } from "react";

const QUIET = 4;

function squares(text: string): { path: string; size: number } {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const dark: string[] = [];
  for (let row = 0; row < count; row++)
    for (let column = 0; column < count; column++)
      if (code.isDark(row, column)) dark.push(`M${column + QUIET} ${row + QUIET}h1v1h-1z`);
  return { path: dark.join(""), size: count + 2 * QUIET };
}

export function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => squares(text), [text]);
  return (
    <svg className="cm-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
