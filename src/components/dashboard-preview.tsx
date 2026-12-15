import { BrandMark } from "./landing-brand";

const metrics = ["Revenue", "Expenses", "Net profit", "Inventory value"];
const navigation = ["Overview", "Inventory", "Warehouses", "Operations", "Reports"];

export function DashboardPreview() {
  return (
    <div className="dashboard-preview" aria-label="Illustrative AgroPilot dashboard preview">
      <aside className="preview-sidebar" aria-label="Product preview navigation">
        <BrandMark compact />
        <div className="preview-nav">
          {navigation.map((item, index) => (
            <div className={index === 0 ? "preview-nav-item is-active" : "preview-nav-item"} key={item}>
              <span className={`preview-nav-mark mark-${index}`} aria-hidden="true" />
              {item}
            </div>
          ))}
        </div>
        <div className="preview-org"><span className="org-avatar">F</span><span>Farm workspace<small>Owner</small></span></div>
      </aside>
      <div className="preview-content">
        <div className="preview-topbar"><span className="preview-crumb">Workspace <b>/</b> Overview</span><span className="preview-status"><i /> Preview</span></div>
        <div className="preview-heading"><div><p className="preview-kicker">BUSINESS WORKSPACE</p><h2>Business overview</h2><p>Keep the moving parts of your operation in view.</p></div><span className="preview-period">Last 30 days <b>⌄</b></span></div>
        <div className="preview-metrics">
          {metrics.map((metric) => <article className="preview-metric" key={metric}><span>{metric}</span><strong>—</strong><small>Appears when you add records</small></article>)}
        </div>
        <div className="preview-panels">
          <section className="preview-chart-panel" aria-label="Illustrative business performance chart">
            <div className="preview-panel-title"><div><strong>Business performance</strong><span>Income and expenses over time</span></div><span className="chart-key"><i /> Activity</span></div>
            <div className="preview-chart"><i /><i /><i /><i /><svg viewBox="0 0 560 160" preserveAspectRatio="none" aria-hidden="true"><path className="chart-area" d="M0 132C46 125 56 115 94 120s57-29 95-24 49 8 91-24 58 8 95-8 55 14 90-16 62 4 95-24V160H0Z"/><path className="chart-line" d="M0 132C46 125 56 115 94 120s57-29 95-24 49 8 91-24 58 8 95-8 55 14 90-16 62 4 95-24"/></svg></div>
            <div className="preview-months"><span>Jan</span><span>Feb</span><span>Mar</span><span>Apr</span><span>May</span><span>Jun</span></div>
          </section>
          <section className="preview-activity"><strong>Recent activity</strong><p className="empty-activity"><span className="activity-dot" /> Activity will appear here once your workspace is in use.</p><a href="/sign-up">Set up your workspace <span aria-hidden="true">→</span></a></section>
        </div>
        <div className="preview-footnote"><span>Illustrative preview · no sample business data</span><span><i /> Workspace modules</span></div>
      </div>
    </div>
  );
}
