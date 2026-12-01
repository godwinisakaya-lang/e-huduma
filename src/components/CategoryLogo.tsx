import { logoFor } from "../lib/agencies";

export default function CategoryLogo({ categoryId, height = 48 }: { categoryId: string; height?: number }) {
  const l = logoFor(categoryId);
  return (
    <span className="cat-logo" style={{ height }}>
      <img src={l.src} alt={l.alt} style={{ height }} loading="lazy" />
    </span>
  );
}
