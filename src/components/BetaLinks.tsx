export function BetaLinks() {
  const base = import.meta.env.BASE_URL;
  return <nav className="beta-links" aria-label="Informazioni sulla beta">
    <a href={`${base}privacy/`}>Privacy</a>
    <a href={`${base}terms/`}>Termini</a>
    <a href={`${base}support/`}>Supporto e cancellazione</a>
  </nav>;
}
