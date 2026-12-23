import { useState } from "react";
import type { Recipe } from "../lib/types";

const STUDIO_PHOTOS = new Set([
  "kanda-poha",
  "dal-tadka",
  "jeera-rice",
  "paneer-bhurji",
  "masala-omelette",
  "chicken-curry",
]);

export function DishArt({
  recipe,
  className = "",
  priority = false,
}: {
  recipe: Recipe;
  className?: string;
  priority?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const src =
    recipe.photoDataUrl ||
    (!imgFailed && STUDIO_PHOTOS.has(recipe.slug) ? `/dishes/${recipe.slug}.jpg` : null);

  if (src) {
    return (
      <img
        src={src}
        alt={recipe.title.en}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${className} object-cover bg-cream-deep`}
      />
    );
  }

  const { kind, color, accent } = recipe.art ?? { kind: "bowl", color: "#d69316", accent: "#b53b27" };
  const seed = [...(recipe.slug || recipe.title.en || "dish")].reduce((a, c) => a + c.charCodeAt(0), 0);
  const specks = Array.from({ length: 11 }, (_, i) => {
    const a = ((seed * (i + 3)) % 360) * (Math.PI / 180);
    const r = 8 + ((seed * (i + 7)) % 24);
    return { x: 100 + Math.cos(a) * r * 1.6, y: 78 + Math.sin(a) * r * 0.55, k: i % 3 };
  });
  const speckColor = [accent, "#2f6e39", "#1f1712"];

  return (
    <svg viewBox="0 0 200 130" className={`dish-svg ${className}`} role="img" aria-label={recipe.title.en}>
      <rect width="200" height="130" fill="#f2ebe1" />
      <g opacity="0.28" fill="#d69316">
        {Array.from({ length: 14 }, (_, i) => (
          <circle key={i} cx={(i * 37 + seed) % 200} cy={(i * 53 + seed * 3) % 130} r={1.4} />
        ))}
      </g>
      {kind === "bowl" && (
        <g>
          <ellipse cx="100" cy="112" rx="58" ry="7" fill="#1f1712" opacity="0.08" />
          <path d="M40 72h120a60 40 0 0 1-120 0Z" fill="#fff" stroke="#e0d3c3" strokeWidth="2" />
          <ellipse cx="100" cy="72" rx="60" ry="15" fill="#fff" stroke="#e0d3c3" strokeWidth="2" />
          <ellipse cx="100" cy="74" rx="52" ry="11" fill={color} />
        </g>
      )}
      {kind === "plate" && (
        <g>
          <ellipse cx="100" cy="86" rx="78" ry="26" fill="#1f1712" opacity="0.07" />
          <ellipse cx="100" cy="80" rx="76" ry="25" fill="#fff" stroke="#e0d3c3" strokeWidth="2" />
          <ellipse cx="100" cy="78" rx="52" ry="16" fill={color} />
          <ellipse cx="94" cy="72" rx="34" ry="9" fill="#fff" opacity="0.22" />
        </g>
      )}
      {kind === "pan" && (
        <g>
          <rect x="146" y="72" width="44" height="8" rx="4" fill="#32251d" />
          <ellipse cx="96" cy="82" rx="60" ry="22" fill="#32251d" />
          <ellipse cx="96" cy="79" rx="54" ry="18" fill="#433227" />
          <ellipse cx="96" cy="79" rx="46" ry="14" fill={color} />
        </g>
      )}
      {kind === "cup" && (
        <g>
          <path d="M70 50h56l-6 52a8 8 0 0 1-8 7H84a8 8 0 0 1-8-7Z" fill="#fff" stroke="#e0d3c3" strokeWidth="2" />
          <ellipse cx="98" cy="54" rx="26" ry="5" fill={color} />
          <path d="M126 62c14 0 14 22 0 22" fill="none" stroke="#e0d3c3" strokeWidth="5" />
          <path d="M88 40c0-6 6-6 6-12M102 40c0-6 6-6 6-12" stroke="#c9b9a5" strokeWidth="2" fill="none" />
        </g>
      )}
      {kind !== "cup" &&
        specks.map((s, i) => (
          <ellipse
            key={i}
            cx={s.x - (kind === "pan" ? 4 : 0)}
            cy={s.y}
            rx={s.k === 1 ? 3.2 : 1.8}
            ry={s.k === 1 ? 1.4 : 1.8}
            fill={speckColor[s.k]}
            opacity={0.9}
          />
        ))}
    </svg>
  );
}
