import { BrandMark } from "./landing-brand";

const metrics = ["Gəlir", "Xərclər", "Xalis mənfəət", "Ehtiyatların dəyəri"];
const navigation = ["İcmal", "Ehtiyatlar", "Anbarlar", "Əməliyyatlar", "Hesabatlar"];

export function DashboardPreview() {
  return (
    <div className="dashboard-preview" aria-label="AgroPilot idarəetmə panelinin nümunəsi">
      <aside className="preview-sidebar" aria-label="Məhsulun nümunə naviqasiyası">
        <BrandMark compact />
        <div className="preview-nav">
          {navigation.map((item, index) => (
            <div className={index === 0 ? "preview-nav-item is-active" : "preview-nav-item"} key={item}>
              <span className={`preview-nav-mark mark-${index}`} aria-hidden="true" />
              {item}
            </div>
          ))}
        </div>
        <div className="preview-org"><span className="org-avatar">F</span><span>Fermer təsərrüfatı<small>Sahibkar</small></span></div>
      </aside>
      <div className="preview-content">
        <div className="preview-topbar"><span className="preview-crumb">İş məkanı <b>/</b> İcmal</span><span className="preview-status"><i /> Nümunə</span></div>
        <div className="preview-heading"><div><p className="preview-kicker">BİZNES İŞ MƏKANI</p><h2>Biznesin icmalı</h2><p>Fəaliyyətinizin əsas göstəricilərini izləyin.</p></div><span className="preview-period">Son 30 gün <b>⌄</b></span></div>
        <div className="preview-metrics">
          {metrics.map((metric) => <article className="preview-metric" key={metric}><span>{metric}</span><strong>—</strong><small>Məlumat əlavə etdikdə burada görünəcək</small></article>)}
        </div>
        <div className="preview-panels">
          <section className="preview-chart-panel" aria-label="Biznes göstəriciləri qrafikinin nümunəsi">
            <div className="preview-panel-title"><div><strong>Biznes göstəriciləri</strong><span>Gəlir və xərclərin zaman üzrə dəyişməsi</span></div><span className="chart-key"><i /> Fəaliyyət</span></div>
            <div className="preview-chart"><i /><i /><i /><i /><svg viewBox="0 0 560 160" preserveAspectRatio="none" aria-hidden="true"><path className="chart-area" d="M0 132C46 125 56 115 94 120s57-29 95-24 49 8 91-24 58 8 95-8 55 14 90-16 62 4 95-24V160H0Z"/><path className="chart-line" d="M0 132C46 125 56 115 94 120s57-29 95-24 49 8 91-24 58 8 95-8 55 14 90-16 62 4 95-24"/></svg></div>
            <div className="preview-months"><span>Yan</span><span>Fev</span><span>Mar</span><span>Apr</span><span>May</span><span>İyn</span></div>
          </section>
          <section className="preview-activity"><strong>Son fəaliyyət</strong><p className="empty-activity"><span className="activity-dot" /> İş məkanınızdan istifadə etdikcə fəaliyyət burada görünəcək.</p><a href="/sign-up">İş məkanınızı qurun <span aria-hidden="true">→</span></a></section>
        </div>
        <div className="preview-footnote"><span>Nümunə görünüş · real biznes məlumatları göstərilmir</span><span><i /> İş məkanı bölmələri</span></div>
      </div>
    </div>
  );
}
