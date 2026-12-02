import type { ReactNode } from "react";
import { BetaLinks } from "./BetaLinks";

export function AuthShell({ children }: { children: ReactNode }) {
  return <main className="site auth-site">
    <div className="ambient ambient--one" />
    <div className="ambient ambient--two" />
    <div className="auth-shell">{children}<BetaLinks /></div>
  </main>;
}
