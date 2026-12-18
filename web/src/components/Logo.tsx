export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`logo ${light ? 'logo-light' : ''}`} aria-label="2UP">
      2UP<span className="logo-dot">.</span>
    </div>
  );
}
