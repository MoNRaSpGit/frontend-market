import { useState } from "react";

// Logo del comercio (public/tenants/<slug>.jpg). Si el comercio todavia no pasó su logo, se
// muestra su nombre como texto.
export function TenantLogo({ slug, name, className }: { slug: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!slug || failed) return <span className="market-tenant-name">{name}</span>;
  return <img className={className ?? "market-tenant-logo"} src={`${import.meta.env.BASE_URL}tenants/${slug}.jpg`} alt={name} onError={() => setFailed(true)} />;
}
