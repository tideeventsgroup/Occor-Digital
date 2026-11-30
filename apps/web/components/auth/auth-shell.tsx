import type { ReactNode } from "react";
import { Icon } from "@/lib/icon";
import { LiveFeed } from "./live-feed";

export function Logo({ inv, height }: { inv?: boolean; height?: number }) {
  const st = height ? { height } : undefined;
  return (
    <span className={`logo${inv ? " inv" : ""}`} role="img" aria-label="OCCUR">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="lg-l" src="/occur-logo.png" alt="" style={st} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="lg-d" src="/occur-logo-dark.png" alt="" style={st} />
    </span>
  );
}

/** The split-screen frame used by every OCCUR access screen: brand panel on the left, form on the right. */
export function AuthShell({ children, help }: { children: ReactNode; help?: ReactNode }) {
  return (
    <div className="auth-page">
      <aside className="auth-art" aria-label="About OCCUR">
        <div className="aa-grid"></div><span className="aa-glow g1"></span><span className="aa-glow g2"></span>
        <Logo inv height={30} />
        <div>
          <span className="aa-eyebrow"><Icon name="shield" size={16} /> Security Operations System</span>
          <h2>Every occurrence, <em>recorded once</em> and trusted.</h2>
          <p className="lead">Operations, workforce, incidents and compliance for UK security companies, in one system. Every record timestamped by the server, linked to the officer, and chained so nothing changes unseen.</p>
        </div>
        <LiveFeed />
        <div className="trust"><span><Icon name="lock" size={16} /> UK data hosting</span><span><Icon name="hash" size={16} /> Tamper-evident records</span><span><Icon name="users" size={16} /> Role-based access</span></div>
      </aside>
      <section className="auth-form">
        <div className="af-top"><Logo /><span className="help">{help ?? "New to OCCUR? Ask your company admin for an invitation."}</span></div>
        <div className="af-mid"><main className="auth-box stage" id="main">{children}</main></div>
        <div className="af-foot"><span>© 2026 OCCUR Security Operations System</span></div>
      </section>
    </div>
  );
}
