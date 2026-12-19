import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section, List, LEGAL_EMAIL, LEGAL_PHONE } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "İstifadə şərtləri · AgroPilot",
  description: "AgroPilot platformasından istifadə qaydaları: sınaq müddəti, ödəniş, geri qaytarma, məlumatların sahibliyi və məsuliyyət.",
  alternates: { canonical: "/sertler" },
};

export default function TermsPage() {
  return (
    <LegalPage
      title="İstifadə şərtləri"
      intro="Bu şərtlər AgroPilot platformasından istifadə qaydalarını müəyyən edir. Hesab yaratmaqla və ya platformadan istifadə etməklə siz bu şərtləri və Məxfilik siyasətini qəbul edirsiniz. Biznes adından qeydiyyatdan keçirsinizsə, həmin biznesi təmsil etmək səlahiyyətiniz olduğunu təsdiq edirsiniz.">
      <Section n={1} title="Xidmət">
        <p>
          AgroPilot aqrar bizneslər üçün onlayn idarəetmə və uçot platformasıdır: anbar qalıqları, alış-satış, müştəri və təchizatçı borcları,
          ödənişlər, xərc və gəlirlər, məhsul yığımı, dərmanlama jurnalı və hesabatlar. Platforma hazırda pilot mərhələsindədir: funksiyalar
          təkmilləşdirilə, dəyişdirilə və ya yenilərinə əvəz edilə bilər. Platforma “olduğu kimi” təqdim olunur: onun xətasız, fasiləsiz
          və ya sizin konkret ehtiyaclarınıza tam uyğun olacağına zəmanət vermirik.
        </p>
      </Section>

      <Section n={2} title="Hesab və qeydiyyat">
        <List items={[
          "Qeydiyyat zamanı doğru məlumat verməli və onu aktual saxlamalısınız.",
          "Şifrənizi heç kimlə paylaşmayın. Hesabınızdan edilən bütün əməliyyatlara görə siz məsuliyyət daşıyırsınız.",
          "Pilot mərhələsində yeni biznes yalnız AgroPilot-un verdiyi dəvət kodu ilə yaradıla bilər. Hər dəvət kodu bir biznes üçündür.",
          "Biznesinizə dəvət etdiyiniz işçilərin hərəkətlərinə və onlara verdiyiniz rollara görə siz məsuliyyət daşıyırsınız.",
          "Hesabınızdan icazəsiz istifadə edildiyini düşünürsünüzsə, dərhal bizə bildirin.",
        ]} />
      </Section>

      <Section n={3} title="Sınaq müddəti və ödəniş">
        <List items={[
          "Hər yeni biznes ödənişsiz sınaq müddəti ilə başlayır. Müddət qeydiyyat zamanı və ya tənzimləmələrin “Abunə” bölməsində göstərilir; ayrıca razılaşma olduqda dəyişə bilər.",
          "Sınaq müddəti bitdikdən sonra platformadan istifadəni davam etdirmək üçün razılaşdırılmış tarif üzrə ödəniş tələb olunur. Qiymət sizinlə birbaşa razılaşdırılır.",
          "Ödəniş bank köçürməsi və ya nağd qaydada qəbul edilir. Avtomatik ödəniş yoxdur: kartınızdan heç vaxt sizin xəbəriniz olmadan pul tutulmur.",
          "Hər ödəniş abunənizi ödənilən ay sayı qədər uzadır. Abunənin bitmə tarixi tənzimləmələrdə görünür.",
          "Ödəniş edilmədikdə biznesə giriş məhdudlaşdırıla bilər. Məlumatlarınız bu zaman silinmir (bax: bənd 7).",
          "Qiymətlər dəyişərsə, bu barədə ən azı 30 gün əvvəl xəbərdarlıq edirik. Artıq ödənilmiş müddətin qiyməti dəyişmir.",
        ]} />
      </Section>

      <Section n={4} title="Geri qaytarma">
        <List items={[
          "İstənilən vaxt abunəni yeniləməməklə istifadəni dayandıra bilərsiniz. Ödənilmiş müddət sonuna qədər platformadan istifadə etməyə davam edirsiniz.",
          "Artıq başlamış ödənişli ay üçün pul geri qaytarılmır.",
          "Bir neçə ay üçün öncədən ödəniş etmisinizsə və hələ başlamamış tam aylar qalıbsa, müraciətiniz əsasında həmin ayların haqqı geri qaytarılır.",
          "Platforma bizim günahımızdan ardıcıl 7 gündən çox işləməzsə, həmin müddətə uyğun məbləği geri qaytarırıq və ya abunənizi pulsuz uzadırıq — seçim sizindir.",
          "Geri qaytarma ödənişin edildiyi üsulla, müraciətdən sonra 14 gün ərzində həyata keçirilir.",
        ]} />
      </Section>

      <Section n={5} title="Məlumatlarınız sizə məxsusdur">
        <p>
          Platformaya daxil etdiyiniz bütün qeydlər sizin biznesinizə məxsusdur. AgroPilot onlardan yalnız sizə xidmət göstərmək üçün istifadə edir
          (ətraflı: <Link className="text-green-700 hover:underline" href="/mexfilik">Məxfilik siyasəti</Link>). Hesabat və siyahıları istənilən vaxt
          Excel və PDF formatında yükləyə bilərsiniz. Müştəri, təchizatçı və işçilərinizin məlumatlarını qanuni əsasla daxil etmək sizin məsuliyyətinizdir.
        </p>
      </Section>

      <Section n={6} title="Qadağan olunan istifadə">
        <List items={[
          "Platformadan qanunsuz fəaliyyət üçün istifadə etmək.",
          "Başqasının hesabına və ya başqa biznesin məlumatlarına icazəsiz daxil olmağa cəhd etmək.",
          "Platformanın işinə mane olmaq, onu həddindən artıq yükləmək, zərərli proqram yükləmək və ya təhlükəsizlik tədbirlərini keçməyə çalışmaq.",
          "Platformanı və ya onun hissələrini köçürmək, yenidən satmaq və ya icazəsiz başqalarına təqdim etmək.",
        ]} />
      </Section>

      <Section n={7} title="Dayandırma və hesabın bağlanması">
        <List items={[
          "Hesabınızı istənilən vaxt bağlamaq üçün bizə yaza bilərsiniz.",
          "Bu şərtlər ciddi şəkildə pozularsa, hesabı əvvəlcədən xəbərdarlıq edərək, təcili təhlükəsizlik hallarında isə dərhal dayandıra bilərik.",
          "Abunə bitdikdən və ya hesab bağlandıqdan sonra məlumatlarınız ən azı 30 gün saxlanılır ki, onları ixrac edə biləsiniz. Daha sonra silinə bilər.",
        ]} />
      </Section>

      <Section n={8} title="Rəsmi mühasibat və peşəkar məsləhət deyil">
        <List items={[
          "AgroPilot idarəetmə alətidir. O, rəsmi mühasibat, vergi hesabatı, kassa aparatı və ya hüquqi sənəd sistemini əvəz etmir.",
          "Hesabatlardakı, borclardakı, maya dəyəri və anbar qalıqlarındakı rəqəmlər sizin daxil etdiyiniz qeydlərdən avtomatik hesablanır. Onların doğruluğunu yoxlamaq, vergi və mühasibat öhdəliklərinizi yerinə yetirmək sizin məsuliyyətinizdir.",
          "Dərmanlama jurnalındakı gözləmə (yığıma qədər) müddətləri, dozalar, suvarma və gübrələmə qeydləri sizin daxil etdiyiniz məlumata əsaslanan xatırlatmalardır, aqronomik və ya qida təhlükəsizliyi məsləhəti deyil. Preparatların istifadəsində və məhsulun yığımında preparatın etiketinə, qüvvədə olan qaydalara və aqronomun tövsiyəsinə əməl etmək sizin məsuliyyətinizdir.",
          "Platformanın xəbərdarlığına baxmayaraq qəbul etdiyiniz qərarlara (məsələn, gözləmə müddəti bitmədən yığım, satış və ya istifadə) görə məsuliyyət sizin üzərinizdədir.",
        ]} />
      </Section>

      <Section n={9} title="Xidmətin əlçatanlığı">
        <p>
          Platformanın fasiləsiz işləməsi üçün səy göstəririk, lakin texniki işlər, təminatçıların nasazlıqları və ya bizdən asılı olmayan
          səbəblərdən fasilələr ola bilər. Planlaşdırılmış böyük texniki işlər barədə əvvəlcədən xəbər verməyə çalışırıq. Məlumatların
          ehtiyat nüsxəsini çıxarmaq üçün ağlabatan tədbirlər görürük, lakin məlumat itkisinin heç vaxt baş verməyəcəyinə zəmanət verə bilmərik.
          Vacib hesabat və siyahıları vaxtaşırı Excel və ya PDF formatında yükləyib saxlamağınızı tövsiyə edirik.
        </p>
      </Section>

      <Section n={10} title="Məsuliyyətin məhdudlaşdırılması">
        <p>
          Qanunun icazə verdiyi həddə AgroPilot dolayı zərərlərə, əldən çıxmış mənfəətə və ya sizin daxil etdiyiniz səhv məlumatlar
          nəticəsində yaranan itkilərə görə məsuliyyət daşımır. İstənilən halda AgroPilot-un ümumi məsuliyyəti iddiadan əvvəlki son
          3 ayda platforma üçün ödədiyiniz məbləğlə məhdudlaşır. Bu məhdudiyyət qəsdən və ya kobud ehtiyatsızlıqdan dəyən zərərə şamil edilmir.
        </p>
      </Section>

      <Section n={11} title="Üçüncü şəxslərin iddiaları">
        <p>
          Siz platformaya qanunsuz daxil etdiyiniz məlumatlara (məsələn, razılığı olmadan müştəri və ya işçi məlumatları), platformadan qanunsuz
          istifadəyə və ya bu şərtləri pozmağınıza görə üçüncü şəxslərin (o cümlədən müştəri, işçi və dövlət orqanlarının) AgroPilot-a qarşı
          irəli sürdüyü iddialardan yaranan ağlabatan xərcləri ödəməyi öhdənizə götürürsünüz.
        </p>
      </Section>

      <Section n={12} title="Fors-major">
        <p>
          Təbii fəlakət, müharibə, elektrik və ya internet şəbəkələrində geniş miqyaslı nasazlıq, dövlət orqanlarının qərarları, xidmət
          təminatçılarının (hostinq, verilənlər bazası) bizdən asılı olmayan dayanmaları kimi qarşısıalınmaz hallarda öhdəliklərin yerinə
          yetirilməməsinə görə tərəflər məsuliyyət daşımır.
        </p>
      </Section>

      <Section n={13} title="Şərtlərin dəyişdirilməsi">
        <p>
          Bu şərtləri yeniləyə bilərik. Mühüm dəyişikliklər barədə qüvvəyə minmədən ən azı 14 gün əvvəl e-poçt və ya platforma daxilində
          xəbərdarlıq edəcəyik. Dəyişikliklərdən sonra istifadəni davam etdirməyiniz yeni şərtləri qəbul etdiyiniz deməkdir. Yeni şərtlərlə
          razı deyilsinizsə, qüvvəyə minmə tarixinədək hesabınızı bağlaya və 4-cü bəndə uyğun olaraq istifadə edilməmiş tam aylar üçün geri ödəniş tələb edə bilərsiniz.
        </p>
      </Section>

      <Section n={14} title="Tətbiq olunan qanun və mübahisələr">
        <p>
          Bu şərtlər Azərbaycan Respublikasının qanunvericiliyi ilə tənzimlənir. Mübahisələri ilk növbədə danışıqlar yolu ilə həll etməyə
          çalışırıq; razılığa gəlinmədikdə mübahisə Azərbaycan Respublikasının məhkəmələrində həll olunur.
        </p>
      </Section>

      <Section n={15} title="Əlaqə">
        <p>
          Suallar, ödəniş, geri qaytarma və hesabın bağlanması üçün: <a className="text-green-700 hover:underline" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>,
          WhatsApp {LEGAL_PHONE}.
        </p>
      </Section>
    </LegalPage>
  );
}
