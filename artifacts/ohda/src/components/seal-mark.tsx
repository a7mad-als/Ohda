/**
 * ختم العهدة — the custody seal.
 * Two overlapping circles (seller / buyer); their lens-shaped intersection,
 * filled brass, is "العهدة": the shared space where the money is held.
 * Geometry is defined on a 560 viewBox and must stay in sync with
 * public/favicon.svg and scripts/generate-icons.mjs.
 */
type SealMarkProps = {
  size?: number;
  /** Colour of the seller/buyer circles; defaults to paper. */
  tone?: "paper" | "ink";
  /** Draw the outer ring + dashed tick ring (full seal) or only the core. */
  rings?: boolean;
  className?: string;
  title?: string;
};

export const SEAL_LENS_PATH = "M280 187.8 A110 110 0 0 1 280 372.2 A110 110 0 0 1 280 187.8 Z";

export function SealMark({ size = 40, tone = "paper", rings = true, className, title }: SealMarkProps) {
  const stroke = tone === "paper" ? "#F2ECDF" : "#0C1714";
  const labelled = Boolean(title);
  // Hairlines vanish at icon sizes: thicken strokes and drop the tick ring.
  const small = size < 96;
  const ringStroke = small ? 14 : 2;
  const circleStroke = small ? 18 : size < 320 ? 6 : 3;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 560 560"
      role={labelled ? "img" : undefined}
      aria-hidden={labelled ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      {rings && small && <circle cx="280" cy="280" r="262" fill="none" stroke="#C9A15A" strokeWidth={ringStroke} />}
      {rings && !small && (
        <g className="seal-rings">
          <circle cx="280" cy="280" r="270" fill="none" stroke="#C9A15A" strokeWidth={size < 320 ? 3 : 2} />
          <circle cx="280" cy="280" r="246" fill="none" stroke="#C9A15A" strokeWidth="12" strokeDasharray="2 13.45" opacity=".7" />
        </g>
      )}
      <path d={SEAL_LENS_PATH} fill="#C9A15A" />
      <circle cx="220" cy="280" r="110" fill="none" stroke={stroke} strokeWidth={circleStroke} />
      <circle cx="340" cy="280" r="110" fill="none" stroke={stroke} strokeWidth={circleStroke} />
    </svg>
  );
}

/** Header mark: the seal on an ink disc so it reads on the light topbar. */
export function SealBadge({ size = 38 }: { size?: number }) {
  return (
    <span className="seal-badge" style={{ width: size, height: size }} aria-hidden="true">
      <SealMark size={size} rings={false} />
    </span>
  );
}
