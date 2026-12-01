// Decorative, slow-moving Kenyan-colour shapes behind the page. Purely visual (aria-hidden).
const WAVE = "M0 100 C 200 40, 400 160, 600 100 S 1000 40, 1200 100 S 1600 160, 1800 100 S 2200 40, 2400 100 V200 H0Z";
export default function BackgroundArt() {
  return (
    <div className="bg-art" aria-hidden="true">
      <span className="strip s1" /><span className="strip s2" /><span className="strip s3" />
      <span className="blob b1" /><span className="blob b2" /><span className="blob b3" />
      <svg className="wave w1" viewBox="0 0 2400 200" preserveAspectRatio="none"><defs><linearGradient id="wg1" x1="0" x2="1"><stop offset="0" stopColor="#006600" /><stop offset=".5" stopColor="#ffffff" /><stop offset="1" stopColor="#BB0000" /></linearGradient></defs><path d={WAVE} fill="url(#wg1)" /></svg>
      <svg className="wave w2" viewBox="0 0 2400 200" preserveAspectRatio="none"><defs><linearGradient id="wg2" x1="0" x2="1"><stop offset="0" stopColor="#BB0000" /><stop offset=".5" stopColor="#ffffff" /><stop offset="1" stopColor="#006600" /></linearGradient></defs><path d={WAVE} fill="url(#wg2)" /></svg>
    </div>
  );
}
