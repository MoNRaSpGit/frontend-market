import { useState } from "react";

// Logo del comercio (public/tenants/<slug>.jpg). Si el comercio todavia no pasó su logo, se
// muestra el de Logic Lab (generico) hasta que lo tenga (27/12/2026, Leticia).
export function TenantLogo({ slug, name, className }: { slug: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!slug) return <span className="market-tenant-name">{name}</span>;
  const src = failed ? `${import.meta.env.BASE_URL}logo-logiclab.png` : `${import.meta.env.BASE_URL}tenants/${slug}.jpg`;
  return <img className={className ?? "market-tenant-logo"} src={src} alt={name} onError={() => setFailed(true)} />;
}
