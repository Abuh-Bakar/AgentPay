import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Bot, Shield, Zap, Globe, Lock, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LandingPage() {
  const { isAuthenticated, loading } = useAuth();
  if (!loading && isAuthenticated) return <Navigate to="/app" replace />;

  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <div className="brand">
            <div className="brand-mark"><Zap size={20} /></div>
            <span className="brand-name">AgentPay</span>
          </div>
          <div className="landing-nav-actions">
            <Link to="/login" className="btn btn-ghost">Sign in</Link>
            <Link to="/register" className="btn btn-primary">Get started <ArrowRight size={16} /></Link>
          </div>
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-bg" aria-hidden="true">
          <div className="hero-glow hero-glow-a" />
          <div className="hero-glow hero-glow-b" />
          <div className="hero-grid" />
        </div>
        <div className="landing-container landing-hero-inner">
          <p className="landing-eyebrow">
            <span className="eyebrow-dot" />
            Built on Stellar &bull; x402 payments
          </p>
          <h1 className="landing-h1">
            Let your AI agents
            <span className="landing-h1-accent"> pay for what they need.</span>
          </h1>
          <p className="landing-lead">
            AgentPay gives AI agents a secure way to discover digital services, check spending limits, and settle real payments on the Stellar blockchain &mdash; autonomously, with your rules.
          </p>
          <div className="landing-cta">
            <Link to="/register" className="btn btn-primary btn-lg">
              Create your first agent <ArrowRight size={18} />
            </Link>
            <Link to="/login" className="btn btn-secondary btn-lg">
              View demo
            </Link>
          </div>
          <div className="landing-trust">
            <span><CheckCircle2 size={15} /> Real Stellar testnet settlement</span>
            <span><CheckCircle2 size={15} /> Per-agent spending limits</span>
            <span><CheckCircle2 size={15} /> Human approval controls</span>
          </div>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-container">
          <div className="section-heading">
            <p className="section-eyebrow">How it works</p>
            <h2>From instruction to on-chain payment.</h2>
            <p>Give an agent a task and a budget. AgentPay handles discovery, policy checks, and settlement.</p>
          </div>
          <div className="steps-grid">
            {[
              { num: '01', title: 'Create an agent', desc: 'Name your agent, define its task, and set spending limits and approval thresholds.' },
              { num: '02', title: 'Agent finds a service', desc: 'The agent interprets your instruction, searches the marketplace, and selects the right paid service.' },
              { num: '03', title: 'Policy check, then pay', desc: 'AgentPay verifies the amount against your rules, gets approval if needed, and executes an x402 Stellar payment.' },
              { num: '04', title: 'Verified delivery', desc: 'The payment is confirmed on-chain, the service delivers the result, and the transaction is recorded.' }
            ].map((s) => (
              <div className="step-card" key={s.num}>
                <div className="step-num">{s.num}</div>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-section landing-section-alt">
        <div className="landing-container">
          <div className="section-heading">
            <p className="section-eyebrow">Built for real payments</p>
            <h2>Autonomy, with guardrails.</h2>
            <p>Agents move fast. Your money shouldn't move without rules.</p>
          </div>
          <div className="features-grid">
            <FeatureCard icon={Bot} title="AI-driven service selection" desc="Agents interpret natural-language tasks, compare marketplace options, and pick the service that fits — not just the first result." />
            <FeatureCard icon={Zap} title="Real x402 on Stellar" desc="Services return HTTP 402 challenges. AgentPay settles the payment on Stellar testnet and retries with proof — the actual x402 flow." />
            <FeatureCard icon={Shield} title="Spending controls that hold" desc="Per-agent budgets, per-transaction caps, and approval thresholds are enforced server-side with atomic reservations. No overspend." />
            <FeatureCard icon={Lock} title="Human approval when it matters" desc="Set a threshold. When a purchase exceeds it, the agent pauses and waits for your explicit approval before a single stroop moves." />
            <FeatureCard icon={Globe} title="Verifiable on-chain record" desc="Every settled payment stores a Stellar transaction hash you can verify independently on the explorer. No fake success states." />
            <FeatureCard icon={CheckCircle2} title="Built for developers" desc="Clean REST API, transparent execution logs, and a marketplace you can extend with your own x402-protected services." />
          </div>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-container">
          <div className="cta-banner">
            <div>
              <p className="section-eyebrow">Ready to try it?</p>
              <h2>Put an agent on a budget.</h2>
              <p className="cta-banner-text">Create an agent, fund the demo wallet, and watch it purchase a real service on Stellar testnet.</p>
            </div>
            <Link to="/register" className="btn btn-primary btn-lg">
              Start building <ChevronRight size={18} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div className="brand">
            <div className="brand-mark"><Zap size={18} /></div>
            <span className="brand-name">AgentPay</span>
          </div>
          <p className="landing-footer-text">
            Autonomous AI Payments Powered by Stellar. Built for the Stellar x DoraHacks hackathon.
          </p>
          <p className="landing-footer-meta">Testnet demo &bull; No real funds</p>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({ icon: Icon, title, desc }) {
  return (
    <div className="feature-card">
      <div className="feature-icon"><Icon size={22} /></div>
      <h3>{title}</h3>
      <p>{desc}</p>
    </div>
  );
}
