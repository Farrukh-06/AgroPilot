import Link from "next/link";
import { ArrowIcon, BrandMark, FeatureIcon } from "./landing-brand";
import { DashboardPreview } from "./dashboard-preview";

const modules = [
  { id: "inventory", icon: "inventory" as const, title: "Inventory management", text: "Know what you have, where it is, and how stock changes over time." },
  { id: "warehouses", icon: "warehouse" as const, title: "Warehouse management", text: "Keep storage locations and day-to-day warehouse activity organized." },
  { id: "finance", icon: "finance" as const, title: "Financial management", text: "Bring income and expenses together to understand business performance." },
  { id: "analytics", icon: "analytics" as const, title: "Reports & analytics", text: "Turn operational records into a clearer view of your business." },
];

const faqs = [
  { q: "Who is AgroPilot for?", a: "AgroPilot is built for agricultural businesses that want a clearer way to manage inventory, storage, operations, and finances." },
  { q: "What can I manage in AgroPilot?", a: "The platform brings together business overview, inventory, warehouses, operations, financial records, and reporting." },
  { q: "Can I manage more than one warehouse?", a: "Warehouse workflows are part of AgroPilot. Available tools depend on your workspace setup and access." },
  { q: "How is pricing structured?", a: "Pricing details are not published yet. Contact our team to discuss your operation and get current information." },
];

function LandingHeader() {
  return (
    <header className="landing-header">
      <div className="site-wrap header-inner">
        <BrandMark />
        <nav className="desktop-nav" aria-label="Main navigation">
          <a href="#platform">Platform</a>
          <a href="#operations">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="header-actions">
          <Link className="nav-sign-in" href="/sign-in">Sign in</Link>
          <Link className="button button-primary button-nav" href="/sign-up">Get started <ArrowIcon /></Link>
        </div>
        <details className="mobile-menu">
          <summary aria-label="Open navigation menu"><span /><span /></summary>
          <nav aria-label="Mobile navigation">
            <a href="#platform">Platform</a>
            <a href="#operations">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
            <Link href="/sign-in">Sign in</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}

export default function LandingPage() {
  return (
    <main className="landing-page">
      <LandingHeader />
      <section className="hero-section site-wrap" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> AGRICULTURAL BUSINESS, IN FOCUS</span>
          <h1 id="hero-title">A clearer view of <em>every season.</em></h1>
          <p className="hero-description">Run your agricultural business with one connected workspace for inventory, warehouses, operations, and financial performance.</p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/sign-up">Create your workspace <ArrowIcon /></Link>
            <a className="button button-secondary" href="#platform">Explore the platform <span aria-hidden="true">↓</span></a>
          </div>
          <div className="hero-assurance"><span className="assurance-mark" aria-hidden="true">✓</span><span>Built for the realities of agricultural business</span></div>
        </div>
        <div className="hero-preview-wrap">
          <div className="preview-caption"><span>AGROPILOT WORKSPACE</span><span><i /> PRODUCT PREVIEW</span></div>
          <DashboardPreview />
        </div>
      </section>

      <section className="module-section" id="platform" aria-labelledby="modules-title">
        <div className="site-wrap">
          <div className="section-heading">
            <div><span className="eyebrow">ONE BUSINESS. ONE VIEW.</span><h2 id="modules-title">The essentials, working together.</h2></div>
            <p>Move from scattered records to a more organized way of running your agricultural operation.</p>
          </div>
          <div className="module-grid">
            {modules.map((module, index) => (
              <article className="module-card" key={module.id}>
                <div className="module-card-top"><span className="module-icon"><FeatureIcon name={module.icon} /></span><span className="module-index">0{index + 1}</span></div>
                <h3>{module.title}</h3><p>{module.text}</p><a href="#operations" aria-label={`Learn how ${module.title.toLowerCase()} works`}><ArrowIcon /></a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="operations-section site-wrap" id="operations" aria-labelledby="operations-title">
        <div className="operations-copy">
          <span className="eyebrow">FROM DAILY TASKS TO BIG PICTURE</span>
          <h2 id="operations-title">Stay close to the details. See where the business is going.</h2>
          <p>Keep inventory and warehouse activity connected to the financial picture, so decisions start with a fuller understanding of your operation.</p>
          <ul className="operations-list">
            <li><span aria-hidden="true">✓</span> Follow stock levels and movements</li>
            <li><span aria-hidden="true">✓</span> Organize warehouses and activity</li>
            <li><span aria-hidden="true">✓</span> Review income, expenses, and results</li>
          </ul>
          <Link className="text-link" href="/sign-up">Explore AgroPilot <ArrowIcon /></Link>
        </div>
        <div className="operations-preview" aria-label="Illustrative inventory and finance views">
          <div className="inventory-window">
            <div className="window-top"><span className="window-dots"><i /><i /><i /></span><span>Inventory overview</span><span className="window-date">Workspace preview</span></div>
            <div className="inventory-window-body">
              <div className="window-heading"><div><small>INVENTORY</small><strong>Stock at a glance</strong></div><span className="window-action">All items <b>⌄</b></span></div>
              <div className="inventory-table">
                <div className="inventory-table-head"><span>Item</span><span>Location</span><span>Status</span></div>
                {[["Crop inputs", "Warehouse A"], ["Growing supplies", "Warehouse B"], ["Equipment", "Main store"]].map((row) => <div className="inventory-row" key={row[0]}><span className="inventory-item"><i />{row[0]}</span><span>{row[1]}</span><span className="stock-status"><i />Tracked</span></div>)}
              </div>
              <p className="preview-note">Illustrative layout · your workspace shows your records</p>
            </div>
          </div>
          <div className="finance-note"><span className="finance-note-icon"><FeatureIcon name="finance" /></span><span><small>FINANCIAL OVERVIEW</small><strong>Income and expenses</strong><em>Review business performance in one place</em></span><span className="finance-note-arrow" aria-hidden="true">↗</span></div>
        </div>
      </section>

      <section className="insight-band" aria-labelledby="insights-title">
        <div className="site-wrap insight-inner">
          <div className="insight-copy"><span className="eyebrow eyebrow-light">BUSINESS OVERVIEW</span><h2 id="insights-title">Turn records into a more useful view of the business.</h2><p>Review activity over time, bring key numbers together, and make decisions with context—not guesswork.</p><Link className="button button-light" href="/sign-up">See your business clearly <ArrowIcon /></Link></div>
          <div className="insight-visual" aria-label="Illustrative report preview">
            <div className="insight-report-head"><span><b>Performance overview</b><small>Reports & analytics</small></span><span className="report-period">Monthly <b>⌄</b></span></div>
            <div className="insight-chart"><div className="chart-y-axis"><span>—</span><span>—</span><span>—</span><span>—</span></div><div className="chart-plot"><i /><i /><i /><i /><div className="bar-pair"><span /><span /></div><div className="bar-pair"><span /><span /></div><div className="bar-pair"><span /><span /></div><div className="bar-pair"><span /><span /></div><div className="bar-pair"><span /><span /></div><div className="bar-pair"><span /><span /></div></div></div>
            <div className="insight-chart-legend"><span><i />Income</span><span><i />Expenses</span><small>Illustrative preview</small></div>
          </div>
        </div>
      </section>

      <section className="benefits-section site-wrap" aria-label="AgroPilot benefits">
        <div><span className="benefit-number">01</span><span><strong>Less fragmentation</strong><small>Bring core workflows together.</small></span></div>
        <div><span className="benefit-number">02</span><span><strong>More visibility</strong><small>Understand what is happening.</small></span></div>
        <div><span className="benefit-number">03</span><span><strong>Better-informed decisions</strong><small>Use the whole business picture.</small></span></div>
      </section>

      <section className="pricing-section" id="pricing" aria-labelledby="pricing-title">
        <div className="site-wrap pricing-inner">
          <div className="pricing-copy"><span className="eyebrow">PRICING</span><h2 id="pricing-title">A fit for the way you grow.</h2><p>We’re shaping plans around the needs of agricultural businesses. Pricing and plan details are not published yet.</p></div>
          <div className="pricing-card"><div><span className="pricing-card-label">AGROPILOT PLANS</span><h3>Let’s find the right setup.</h3><p>Talk with our team about your operation, your workflows, and the tools you need.</p></div><a className="button button-primary" href="mailto:hello@agropilot.app">Ask about pricing <ArrowIcon /></a></div>
        </div>
      </section>

      <section className="faq-section site-wrap" id="faq" aria-labelledby="faq-title">
        <div className="faq-heading"><span className="eyebrow">FAQ</span><h2 id="faq-title">Good questions, straight answers.</h2><p>Need to know more? <a href="mailto:hello@agropilot.app">Talk to our team.</a></p></div>
        <div className="faq-list">{faqs.map((faq) => <details key={faq.q}><summary>{faq.q}<span aria-hidden="true">+</span></summary><p>{faq.a}</p></details>)}</div>
      </section>

      <section className="closing-section site-wrap"><div><span className="eyebrow eyebrow-light">YOUR BUSINESS, IN FOCUS</span><h2>Make room for a clearer way forward.</h2><p>Bring your agricultural business into one practical workspace.</p></div><Link className="button button-light" href="/sign-up">Get started with AgroPilot <ArrowIcon /></Link></section>

      <footer className="landing-footer">
        <div className="site-wrap footer-main"><div className="footer-brand"><BrandMark /><p>Agricultural business management, made clearer.</p></div><nav aria-label="Footer navigation"><a href="#platform">Platform</a><a href="#operations">Operations</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><a href="mailto:hello@agropilot.app">Contact</a></nav><div className="footer-auth"><Link href="/sign-in">Sign in</Link><Link href="/sign-up">Create account</Link></div></div>
        <div className="site-wrap footer-bottom"><span>© {new Date().getFullYear()} AgroPilot</span><span>Agricultural Business Management Platform</span></div>
      </footer>
    </main>
  );
}
