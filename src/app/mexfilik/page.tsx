import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section, List, LEGAL_EMAIL, LEGAL_PHONE } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Məxfilik siyasəti · AgroPilot",
  description: "AgroPilot hansı məlumatları toplayır, necə istifadə edir, harada saxlayır və kimlərlə paylaşır.",
  alternates: { canonical: "/mexfilik" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Məxfilik siyasəti"
      intro="Bu sənəd AgroPilot platformasının (agropilot-blond.vercel.app) hansı məlumatları topladığını, onlardan necə istifadə etdiyini, harada saxladığını və sizin hansı hüquqlarınız olduğunu izah edir. Sənəd Azərbaycan Respublikasının “Fərdi məlumatlar haqqında” Qanununa uyğun hazırlanıb.">
      <Section n={1} title="Biz kimik">
        <p>
          AgroPilot aqrar bizneslər üçün anbar, alış-satış, borc, xərc və istehsal uçotu platformasıdır. Məlumatlarınızla bağlı bütün
          suallar üçün bizimlə əlaqə: <a className="text-green-700 hover:underline" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>, WhatsApp {LEGAL_PHONE}.
        </p>
      </Section>

      <Section n={2} title="Hansı məlumatları toplayırıq">
        <List items={[
          <><b>Hesab məlumatları:</b> ad və soyad, e-poçt ünvanı, şifrə (şifrə açıq şəkildə saxlanılmır, yalnız şifrələnmiş formada).</>,
          <><b>Biznes məlumatları:</b> biznesin adı, fəaliyyət növü, ölkə, rayon və şəhər, əlaqə telefonu, sahə və istixana ölçüləri kimi quraşdırma məlumatları.</>,
          <><b>Sizin daxil etdiyiniz qeydlər:</b> məhsullar, anbar qalıqları, alış və satışlar, müştəri və təchizatçılar (adları, telefon, e-poçt, ünvanları), borclar və ödənişlər, xərc və gəlirlər, məhsul yığımı və dərmanlama qeydləri.</>,
          <><b>Komanda:</b> biznesinizə dəvət etdiyiniz işçilərin adı, e-poçtu və rolu.</>,
          <><b>Abunə məlumatları:</b> tarifiniz, sınaq və ödəniş tarixləri, ödənilən məbləğlər. Bank kartı məlumatlarını toplamırıq və saxlamırıq.</>,
          <><b>Texniki məlumatlar:</b> giriş tarixi, IP ünvanı və brauzer məlumatı kimi server qeydləri, həmçinin aşağıda göstərilən zəruri kukilər.</>,
        ]} />
      </Section>

      <Section n={3} title="Məlumatlardan nə üçün istifadə edirik">
        <List items={[
          "Platformanı işlətmək: hesabınızı yaratmaq, qeydlərinizi saxlamaq, hesabat və ixrac faylları hazırlamaq.",
          "Sizə dəstək göstərmək və müraciətlərinizə cavab vermək.",
          "Abunə və ödənişləri idarə etmək.",
          "Təhlükəsizliyi qorumaq: icazəsiz girişin və sui-istifadənin qarşısını almaq.",
          "Platformanı yaxşılaşdırmaq: hansı bölmələrin nə qədər istifadə olunduğunu ümumi saylar səviyyəsində izləmək.",
        ]} />
        <p>Məlumatlarınızı satmırıq, reklam üçün istifadə etmirik və reklam şəbəkələrinə ötürmürük.</p>
      </Section>

      <Section n={4} title="Məlumatları emal etməyin əsası">
        <p>
          Məlumatları sizinlə bağlanan xidmət razılaşmasını (<Link className="text-green-700 hover:underline" href="/sertler">İstifadə şərtləri</Link>)
          icra etmək üçün və qeydiyyat zamanı verdiyiniz razılıq əsasında emal edirik. Razılığınızı istənilən vaxt geri götürə bilərsiniz,
          lakin bu halda xidmətdən istifadəni davam etdirmək mümkün olmaya bilər.
        </p>
      </Section>

      <Section n={5} title="Müştəri və təchizatçılarınızın məlumatları">
        <p>
          AgroPilot-a daxil etdiyiniz müştəri, təchizatçı və işçi məlumatlarına görə məsuliyyət sizin biznesinizin üzərindədir. Bu məlumatları
          daxil etməklə onları qanuni əsasla topladığınızı və AgroPilot-da saxlamaq hüququnuz olduğunu təsdiq edirsiniz. Biz bu məlumatları
          yalnız sizə xidmət göstərmək üçün emal edirik.
        </p>
      </Section>

      <Section n={6} title="Məlumatlarınızı kim görür">
        <List items={[
          <><b>Biznesinizin üzvləri:</b> yalnız sizin dəvət etdiyiniz şəxslər, verdiyiniz rola uyğun olaraq. Bir biznesin məlumatları başqa bizneslərə görünmür.</>,
          <><b>AgroPilot komandası:</b> dəstək göstərmək, abunəni idarə etmək, xətaları aradan qaldırmaq və təhlükəsizliyi qorumaq üçün qeydlərinizə baxa bilər. Komanda bu məlumatları başqa məqsədlə istifadə etmir və üçüncü şəxslərə açıqlamır.</>,
          <><b>Dövlət orqanları:</b> yalnız qanunla nəzərdə tutulmuş hallarda və qanuni tələb əsasında.</>,
        ]} />
      </Section>

      <Section n={7} title="Xidmət təminatçıları və məlumatların harada saxlanması">
        <p>Platformanı işlətmək üçün aşağıdakı etibarlı təminatçılardan istifadə edirik. Onlar məlumatlarınızı yalnız bizim adımıza emal edirlər:</p>
        <List items={[
          <><b>Supabase</b> — verilənlər bazası və hesablara giriş. Məlumatlar Avropa İttifaqında, Frankfurt (Almaniya) serverlərində saxlanılır.</>,
          <><b>Vercel</b> — veb-saytın yerləşdirilməsi. Səhifələr ABŞ-dakı serverlərdə hazırlanır, yəni sorğularınız oradan keçir.</>,
          <><b>Google (Gmail)</b> — sizinlə e-poçt yazışmaları üçün.</>,
          <><b>GitHub</b> — şifrələnmiş ehtiyat nüsxələrin saxlanması.</>,
        ]} />
        <p>
          Bu o deməkdir ki, məlumatlarınız Azərbaycandan kənarda (AB və ABŞ) emal olunur. AgroPilot-dan istifadə etməklə buna razılıq
          verirsiniz. Təminatçıların hamısı məlumatları ötürülmə zamanı və saxlanılarkən şifrələyir.
        </p>
      </Section>

      <Section n={8} title="Məlumatlar nə qədər saxlanılır">
        <List items={[
          "Hesabınız aktiv olduğu müddətdə qeydləriniz saxlanılır.",
          "Abunə müddəti bitdikdə məlumatlarınız dərhal silinmir: ən azı 30 gün saxlanılır ki, abunəni bərpa edə və ya məlumatlarınızı ixrac edə biləsiniz.",
          "Hesabın silinməsini tələb etsəniz, məlumatlarınız 30 gün ərzində silinir. Ehtiyat nüsxələrdə qalan köhnə məlumatlar ən geci 30 gün sonra avtomatik silinir.",
          "Qanunvericiliyin saxlanmasını tələb etdiyi məlumatlar (məsələn, ödənişlər) qanunla müəyyən edilmiş müddət ərzində saxlanıla bilər.",
        ]} />
      </Section>

      <Section n={9} title="Təhlükəsizlik">
        <List items={[
          "Bütün əlaqə HTTPS ilə şifrələnir.",
          "Hər biznesin məlumatları verilənlər bazası səviyyəsində ayrılır: bir biznesin üzvü digərinin qeydlərini görə bilməz.",
          "İşçilərin imkanları rollarla məhdudlaşdırılır (sahibkar, administrator, menecer, işçi, müşahidəçi).",
          "Şifrələr açıq şəkildə saxlanılmır. Ehtiyat nüsxələr şifrələnmiş formada saxlanılır.",
        ]} />
        <p>Heç bir sistem tam risksiz deyil. Məlumatlarınıza təsir edən təhlükəsizlik hadisəsi baş verərsə, sizə məlumat verəcəyik.</p>
      </Section>

      <Section n={10} title="Kukilər (cookies)">
        <p>
          AgroPilot yalnız işləməsi üçün zəruri olan kukilərdən istifadə edir: hesaba daxil olduğunuzu yadda saxlayan sessiya kukiləri və dil
          seçimi. Analitika, izləmə və ya reklam kukilərindən istifadə etmirik. Zəruri kukiləri brauzerdə söndürsəniz, hesaba daxil olmaq mümkün olmayacaq.
        </p>
      </Section>

      <Section n={11} title="Sizin hüquqlarınız">
        <p>Qanuna uyğun olaraq aşağıdakı hüquqlarınız var:</p>
        <List items={[
          "Haqqınızda hansı məlumatların saxlanıldığını öyrənmək və onların surətini almaq.",
          "Səhv və ya köhnəlmiş məlumatların düzəldilməsini tələb etmək (çoxunu tənzimləmələrdə özünüz dəyişə bilərsiniz).",
          "Məlumatlarınızı ixrac etmək: hesabat və siyahıları Excel və PDF formatında yükləyə bilərsiniz.",
          "Hesabınızın və məlumatlarınızın silinməsini tələb etmək.",
          "Razılığınızı geri götürmək.",
        ]} />
        <p>
          Bu hüquqlardan istifadə etmək üçün <a className="text-green-700 hover:underline" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a> ünvanına
          yazın. Müraciətinizə 30 gün ərzində cavab veririk.
        </p>
      </Section>

      <Section n={12} title="Yaş həddi">
        <p>AgroPilot biznes istifadəsi üçündür və 18 yaşından kiçik şəxslər üçün nəzərdə tutulmayıb.</p>
      </Section>

      <Section n={13} title="Dəyişikliklər">
        <p>
          Bu siyasəti yeniləyə bilərik. Mühüm dəyişikliklər barədə qüvvəyə minmədən əvvəl e-poçt və ya platforma daxilində xəbərdarlıq edəcəyik.
          Səhifənin yuxarısındakı tarix sonuncu yenilənmə tarixini göstərir.
        </p>
      </Section>
    </LegalPage>
  );
}
