import Link from "next/link";
import { ArrowIcon, BrandMark, FeatureIcon } from "./landing-brand";
import { DashboardPreview } from "./dashboard-preview";
import { accessRequestUrl } from "@/lib/contact";

/** During the pilot, "start" buttons open a WhatsApp chat with AgroPilot instead of open registration. */
const ACCESS_URL = accessRequestUrl();
const CONTACT_URL = accessRequestUrl("Salam! AgroPilot haqqında sualım var: ");

const modules = [
  { id: "inventory", icon: "inventory" as const, title: "Ehtiyatların idarə edilməsi", text: "Nəyə sahib olduğunuzu, harada saxlandığını və ehtiyatın zamanla necə dəyişdiyini izləyin." },
  { id: "warehouses", icon: "warehouse" as const, title: "Anbarların idarə edilməsi", text: "Saxlama yerlərini və gündəlik anbar əməliyyatlarını qaydasında saxlayın." },
  { id: "finance", icon: "finance" as const, title: "Maliyyənin idarə edilməsi", text: "Biznesinizin vəziyyətini anlamaq üçün gəlir və xərcləri bir araya gətirin." },
  { id: "analytics", icon: "analytics" as const, title: "Hesabatlar və təhlil", text: "Əməliyyat qeydlərini biznesinizin aydın mənzərəsinə çevirin." },
];

const faqs = [
  { q: "AgroPilot kimlər üçün nəzərdə tutulub?", a: "AgroPilot ehtiyatları, anbarları, əməliyyatları və maliyyəni daha aydın idarə etmək istəyən aqrar bizneslər üçün hazırlanıb." },
  { q: "AgroPilot-da nələri idarə edə bilərəm?", a: "Platforma biznes icmalını, ehtiyatları, anbarları, əməliyyatları, maliyyə qeydlərini və hesabatları bir araya gətirir." },
  { q: "Birdən çox anbarı idarə etmək mümkündürmü?", a: "Anbar əməliyyatları AgroPilot-un imkanlarına daxildir. İstifadə edə biləcəyiniz alətlər iş məkanınızın quruluşundan və giriş icazələrinizdən asılıdır." },
  { q: "Qiymətlər necə müəyyən edilir?", a: "Qiymət məlumatları hələ dərc edilməyib. Biznesinizin ehtiyaclarını müzakirə etmək və aktual məlumat almaq üçün komandamızla əlaqə saxlayın." },
];

/** Where a signed-in visitor's "my account" links go (resolves their workspace on the server). */
const ACCOUNT_URL = "/hesabim";

function LandingHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="landing-header">
      <div className="site-wrap header-inner">
        <BrandMark />
        <nav className="desktop-nav" aria-label="Əsas naviqasiya">
          <a href="#platform">Platforma</a>
          <a href="#operations">İş prinsipi</a>
          <a href="#pricing">Qiymətlər</a>
          <a href="#faq">Tez-tez verilən suallar</a>
        </nav>
        <div className="header-actions">
          {signedIn ? (
            <Link className="button button-primary button-nav" href={ACCOUNT_URL} prefetch={false}>Hesabıma keç <ArrowIcon /></Link>
          ) : (
            <>
              <Link className="nav-sign-in" href="/sign-in">Daxil ol</Link>
              <a className="button button-primary button-nav" href={ACCESS_URL} target="_blank" rel="noopener noreferrer">Başlayın <ArrowIcon /></a>
            </>
          )}
        </div>
        <details className="mobile-menu">
          <summary aria-label="Naviqasiya menyusunu aç"><span /><span /></summary>
          <nav aria-label="Mobil naviqasiya">
            <a href="#platform">Platforma</a>
            <a href="#operations">İş prinsipi</a>
            <a href="#pricing">Qiymətlər</a>
            <a href="#faq">Tez-tez verilən suallar</a>
            {signedIn ? <Link href={ACCOUNT_URL} prefetch={false}>Hesabıma keç</Link> : <Link href="/sign-in">Daxil ol</Link>}
          </nav>
        </details>
      </div>
    </header>
  );
}

export default function LandingPage({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <main className="landing-page">
      <LandingHeader signedIn={signedIn} />
      <div className="hero-band">
      <section className="hero-section site-wrap" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> AQRA BİZNES, AĞILLI İDARƏETMƏ</span>
          <h1 id="hero-title">Hər mövsümün <em>aydın mənzərəsi.</em></h1>
          <p className="hero-description">Ehtiyatlar, anbarlar, əməliyyatlar və maliyyə göstəriciləri üçün vahid iş məkanı ilə aqrar biznesinizi idarə edin.</p>
          <div className="hero-actions">
            <a className="button button-primary" href={ACCESS_URL} target="_blank" rel="noopener noreferrer">İş məkanınızı yaradın <ArrowIcon /></a>
            <a className="button button-secondary" href="#platform">Platforma ilə tanış olun <span aria-hidden="true">↓</span></a>
          </div>
          <div className="hero-assurance"><span className="assurance-mark" aria-hidden="true">✓</span><span>Aqrar biznesin gündəlik reallıqları üçün hazırlanıb</span></div>
        </div>
        <div className="hero-preview-wrap">
          <div className="preview-caption"><span>AGROPILOT İŞ MƏKANI</span><span><i /> MƏHSULUN İCMALI</span></div>
          <DashboardPreview />
        </div>
      </section>
      </div>

      <section className="module-section" id="platform" aria-labelledby="modules-title">
        <div className="site-wrap">
          <div className="section-heading">
            <div><span className="eyebrow">BİR BİZNES. VAHİD MƏNZƏRƏ.</span><h2 id="modules-title">Əsas imkanlar bir arada.</h2></div>
            <p>Pərakəndə qeydlərdən aqrar fəaliyyətinizi daha səmərəli idarə etməyə keçin.</p>
          </div>
          <div className="module-grid">
            {modules.map((module, index) => (
              <article className="module-card" key={module.id}>
                <div className="module-card-top"><span className="module-icon"><FeatureIcon name={module.icon} /></span><span className="module-index">0{index + 1}</span></div>
                <h3>{module.title}</h3><p>{module.text}</p><a href="#operations" aria-label={`${module.title} haqqında ətraflı məlumat`}><ArrowIcon /></a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="operations-section site-wrap" id="operations" aria-labelledby="operations-title">
        <div className="operations-copy">
          <span className="eyebrow">GÜNDƏLİK İŞLƏRDƏN BÖYÜK MƏNZƏRƏYƏ</span>
          <h2>Detallara nəzarət edin, biznesinizin istiqamətini görün.</h2>
          <p>Ehtiyat və anbar əməliyyatlarını maliyyə göstəriciləri ilə əlaqələndirin ki, qərarlarınızı biznesiniz barədə daha dolğun məlumata əsasən verəsiniz.</p>
          <ul className="operations-list">
            <li><span aria-hidden="true">✓</span> Ehtiyat səviyyələrini və hərəkətini izləyin</li>
            <li><span aria-hidden="true">✓</span> Anbarları və əməliyyatları qaydaya salın</li>
            <li><span aria-hidden="true">✓</span> Gəlir, xərc və nəticələri nəzərdən keçirin</li>
          </ul>
          <a className="button button-primary operations-cta" href={ACCESS_URL} target="_blank" rel="noopener noreferrer">AgroPilot ilə tanış olun <ArrowIcon /></a>
        </div>
        <div className="operations-preview" aria-label="Ehtiyat və maliyyə görünüşlərinin nümunəsi">
          <div className="inventory-window">
            <div className="window-top"><span className="window-dots"><i /><i /><i /></span><span>Ehtiyatlara ümumi baxış</span><span className="window-date">İş məkanının nümunəsi</span></div>
            <div className="inventory-window-body">
              <div className="window-heading"><div><small>EHTİYATLAR</small><strong>Ehtiyatlara qısa baxış</strong></div><span className="window-action">Bütün mövqelər <b>⌄</b></span></div>
              <div className="inventory-table">
                <div className="inventory-table-head"><span>Məhsul</span><span>Yerləşmə</span><span>Status</span></div>
                <div className="inventory-table-empty">İş məkanınıza real məhsul qeydləri əlavə etdikdə burada görünəcək.</div>
              </div>
              <p className="preview-note">Nümunə məhsul və ehtiyat rəqəmləri göstərilmir.</p>
            </div>
          </div>
          <div className="finance-note"><span className="finance-note-icon"><FeatureIcon name="finance" /></span><span><small>MALİYYƏ İCMALI</small><strong>Gəlir və xərclər</strong><em>Biznes göstəricilərini bir yerdə nəzərdən keçirin</em></span><span className="finance-note-arrow" aria-hidden="true">↗</span></div>
        </div>
      </section>

      <section className="insight-band" aria-labelledby="insights-title">
        <div className="site-wrap insight-inner">
          <div className="insight-copy"><span className="eyebrow eyebrow-light">BİZNES İCMALI</span><h2>Qeydlərinizi daha faydalı biznes mənzərəsinə çevirin.</h2><p>Fəaliyyəti zaman üzrə izləyin, vacib göstəriciləri bir araya gətirin və qərarlarınızı təxminə deyil, real məlumata əsaslandırın.</p><a className="button button-light" href={ACCESS_URL} target="_blank" rel="noopener noreferrer">Biznesinizi aydın görün <ArrowIcon /></a></div>
          <div className="insight-visual" aria-label="Hesabat görünüşünün nümunəsi">
            <div className="insight-report-head"><span><b>Fəaliyyət göstəriciləri</b><small>Hesabatlar və təhlil</small></span><span className="report-period">Aylıq <b>⌄</b></span></div>
            <div className="insight-chart-empty">Burada yalnız iş məkanınızda qeydə alınmış gəlir və xərclər göstərilir. Məlumat yoxdursa, qrafik də boş qalır.</div>
            <p className="insight-chart-note">Göstəricilər real əməliyyatlardan hesablanır.</p>
          </div>
        </div>
      </section>

      <section className="benefits-section site-wrap" aria-label="AgroPilot-un üstünlükləri">
        <div><span className="benefit-number">01</span><span><strong>Daha az pərakəndəlik</strong><small>Əsas iş proseslərini birləşdirin.</small></span></div>
        <div><span className="benefit-number">02</span><span><strong>Daha aydın mənzərə</strong><small>Biznesinizdə baş verənləri anlayın.</small></span></div>
        <div><span className="benefit-number">03</span><span><strong>Daha əsaslı qərarlar</strong><small>Biznesə bütöv şəkildə baxın.</small></span></div>
      </section>

      <section className="pricing-section" id="pricing" aria-labelledby="pricing-title">
        <div className="site-wrap pricing-inner">
          <div className="pricing-copy"><span className="eyebrow">QİYMƏTLƏR</span><h2>İşinizin miqyasına uyğun seçim.</h2><p>Aqrar bizneslərin ehtiyaclarına uyğun planlar hazırlayırıq. Qiymət və plan məlumatları hələ dərc edilməyib.</p></div>
          <div className="pricing-card"><div><span className="pricing-card-label">AGROPILOT PLANLARI</span><h3>Sizə uyğun həlli birlikdə tapaq.</h3><p>Fəaliyyətiniz, iş prosesləriniz və ehtiyac duyduğunuz alətlər barədə komandamızla danışın.</p></div><a className="button button-primary" href={CONTACT_URL} target="_blank" rel="noopener noreferrer">Qiymətlər barədə soruşun <ArrowIcon /></a></div>
        </div>
      </section>

      <section className="faq-section site-wrap" id="faq" aria-labelledby="faq-title">
        <div className="faq-heading"><span className="eyebrow">TEZ-TEZ VERİLƏN SUALLAR</span><h2>Suallarınıza aydın cavablar.</h2><p>Əlavə məlumat lazımdır? <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">Komandamızla əlaqə saxlayın.</a></p></div>
        <div className="faq-list">{faqs.map((faq) => <details key={faq.q}><summary>{faq.q}<span aria-hidden="true">+</span></summary><p>{faq.a}</p></details>)}</div>
      </section>

      <section className="closing-section site-wrap"><div><span className="eyebrow eyebrow-light">BİZNESİNİZƏ AYDIN BAXIŞ</span><h2>İrəliyə daha aydın baxış üçün imkan yaradın.</h2><p>Aqrar biznesinizi praktik və vahid iş məkanında idarə edin.</p></div><a className="button button-light" href={ACCESS_URL} target="_blank" rel="noopener noreferrer">AgroPilot-a başlayın <ArrowIcon /></a></section>

      <footer className="landing-footer">
        <div className="site-wrap footer-main"><div className="footer-brand"><BrandMark /><p>Aqrar biznesin idarə edilməsində aydın və sadə yanaşma.</p></div><nav aria-label="Altbilgi naviqasiyası"><a href="#platform">Platforma</a><a href="#operations">Əməliyyatlar</a><a href="#pricing">Qiymətlər</a><a href="#faq">Suallar</a><a href={CONTACT_URL} target="_blank" rel="noopener noreferrer">Əlaqə</a></nav><div className="footer-auth">{signedIn ? <Link href={ACCOUNT_URL} prefetch={false}>Hesabıma keç</Link> : <Link href="/sign-in">Daxil ol</Link>}<a href={ACCESS_URL} target="_blank" rel="noopener noreferrer">Qoşulmaq istəyirəm</a></div></div>
        <div className="site-wrap footer-bottom"><span>© {new Date().getFullYear()} AgroPilot</span><span className="footer-legal"><Link href="/mexfilik">Məxfilik siyasəti</Link><Link href="/sertler">İstifadə şərtləri</Link></span></div>
      </footer>
    </main>
  );
}
