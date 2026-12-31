# Admin Service Yönetici Paneli

React, TypeScript ve Vite ile hazırlanmış panel: şirket ve kullanıcı yönetimi, çağrı yükleme, skor kartları, raporlar ve değerlendirme ayarları. Bütün ekranlar Admin Backend’e bağlanır.

## Çalıştırma

Node.js 22 ve npm ile proje klasöründe:

```sh
npm ci
npm run dev
```

`.env.example` dosyasını `.env` olarak kopyalayın ve `VITE_API_BASE_URL` değerinin çalışan Admin Backend adresini gösterdiğini doğrulayın. Varsayılan yerel adres `http://localhost:8001`'dir.

Vite’ın terminalde yazdığı yerel adresi açın. Üretim çıktısı için `npm run build`, üretilen çıktıyı yerelde açmak için `npm run preview` kullanın.

## Oturumlar ve yönlendirme

`#/register` şirketi ve ilk Company Admin hesabını `POST /companies/register` üzerinden oluşturur, ardından hesabı otomatik olarak oturum açtırır. `#/login`, `POST /auth/login` üzerinden Super Admin, Company Admin, Kalite Analisti ve Temsilci hesaplarını doğrular. Bearer token sekme ömrü boyunca `sessionStorage` içinde tutulur; kullanıcı bilgisi `GET /auth/session` ile yüklenir.

| Rol | Varsayılan ekran | Erişim |
| --- | --- | --- |
| Super Admin | `#/super-admin/companies` | Kayıtlı şirket listesi, arama, şirket detayları ve şirket yöneticisi bilgileri; ortak ajan prompt’ları ve rubric; tüm şirketlerin AIP işlemleri |
| Company Admin | `#/admin` | Şirket özeti, kullanıcılar, takımlar, Kalite Analisti ve Temsilci hesap yönetimi, şirketin değerlendirme ayarları, skor kartları, performans raporu, çağrı yükleme |
| Kalite Analisti | `#/hr` | Atandığı takımın yayınlanmış çağrıları ve ortalama puanı; şirketin bütün çağrılarının skor kartları (düzenleme ve yayınlama); çağrı yükleme |
| Temsilci | `#/operator` | Kendi profili, takımı ve yayınlanmış skor kartları |

Oturum açan kullanıcı doğrudan rolüne ait panele yönlendirilir. `src/auth.ts` kayıt, giriş ve oturum saklamayı; `src/companies.ts` Super Admin şirket listesi ve detay API çağrılarını; `src/calls.ts` çağrı yükleme ve durum API çağrılarını yönetir. İstekler `src/api.ts` içindeki `apiFetch` ile yapılır; hata cevabını kullanıcıya gösterilen Türkçe metne yalnızca `src/errors.ts` çevirir. Rol ve şirket yetkileri frontend yönlendirmesine ek olarak Admin Backend tarafından da uygulanır.

## Çağrı yükleme ve işlem durumu (SCRUM-81)

Company Admin ve Kalite Analisti kullanıcıları menüdeki **Çağrı yükle** (`#/calls/new`) ekranından şirketlerindeki aktif bir temsilciyi seçer, ürün kodunu yazar (ör. `1001`) ve MP3 veya WAV kaydı yükler. Tarayıcı dosya uzantısını, medya türünü ve `VITE_MAX_UPLOAD_MB` boyut sınırını kontrol eder. Geçersiz dosyada istek gönderilmez ve hata alanın altında gösterilir. **Çağrı tarihi** kaydın yapıldığı gündür; bugün seçili gelir, bilinmiyorsa boş bırakılır. AI, müşterinin eksik söylediği tarihleri bu güne göre yorumlar.

Yükleme `POST /calls` ile Admin Backend'e gider. Backend çağrıyı STT Service'e iletir ve bir `correlation_id` üretir. Başarılı yüklemede çağrı ID'si ve correlation ID ekranda gösterilir; aynı oturumdaki yüklemeler sayfanın altında listelenir.

**Çağrı durumu** ekranı (`#/calls/<çağrı-id>`) `GET /calls/{id}` uç noktasını `VITE_STATUS_POLL_MS` aralığıyla sorgular ve aşamaları gösterir: Yüklendi → Transkript işleniyor → Transkript hazır → Değerlendiriliyor → İncelemeye hazır (ya da Başarısız). Transkript hazır olduğunda `GET /calls/{id}/transcript` ile metin gösterilir. Transkript henüz hazır değilken gelen `409` yanıtı hata olarak değil "işleniyor" durumu olarak gösterilir. Son duruma ulaşıldığında sorgulama durur. Ağ hatalarında sorgulama artan aralıklarla (en fazla 15 sn) sürer; bilinmeyen çağrı veya yetki hatasında durur. Temsilci ve Super Admin hesapları bu ekranlara erişemez.

## Konuşmacı rolü düzeltme (SCRUM-82)

Segmentli bir transkript hazır olduğunda çağrı durum ekranında her bölümün
zaman aralığı ve konuşmacı rolü görünür. Kalite Analisti ve Company Admin temsilci ve müşteri
etiketlerini değiştirebilir. **Rolleri kaydet** düğmesi yalnızca değişen
etiketleri gönderir. Aynı çağrıyı yenileyerek kaydı doğrulayın. Düz metin transkriptler eskisi gibi gösterilir.

## Takımlar ve yayınlanan kartlar

Company Admin, Takımlar ekranından takım oluşturur. Kullanıcılar ekranında yeni hesaba parola, rol ve takım tanımlar. Üyelik sonradan düzenlenebilir. Kullanıcı, takım ve şirket kayıtları Admin API üzerinden okunur.

`#/calls/<çağrı-id>/scorecard` her zaman gerçek taslağı getirir. Kalite Analisti ve Company Admin bu taslağı düzenleyebilir. İkisi de kaydedilen sürümü **Onayla ve yayınla** ile yayınlayabilir. Sonraki düzenlemeler yayınlanmış kartı değiştirmez; **Değişikliği yayınla** ile onaylanınca temsilci ve raporlar yeni kartı görür. Rapor ekranı yalnızca yayınlanan puanları sayar. Kalite Analisti raporları mevcut takım üyeliğine göre hesaplanır.

## AI taslak skor kartı (SCRUM-106)

Kalite Analisti ve şirket yöneticileri, değerlendirmesi tamamlanan çağrının kartını
`#/calls/<çağrı-id>/scorecard` adresinde açabilir. Panel yalnızca
`GET /calls/{id}/evaluation/draft` yanıtındaki ilgili çağrıya ait kartı gösterir.
Başarısız veya henüz sonucu bulunmayan çağrılarda durum ekranı kullanılabilir.

AI'ın emin olmadığı kartta **İnceleme nedenleri** listelenir, **Kapsam** puanlanan kriterlerin ağırlık
payını gösterir. Böyle bir kart **İnceledim, yayınla** ile onaylanana kadar ortalamaya girmez. Çağrı türü
bulunamadıysa puan verilmez; beş türden biri seçilip **Bu türle değerlendir** ile yeniden değerlendirilir
(SCRUM-117).

Değerlendirme tamamlanınca durum ekranında **Skor kartına git** düğmesi çıkar ve
otomatik anonslar orada da "Telesekreter · Puan dışı" olarak görünür.

AI sağlayıcısının istek sınırı dolduğunda durum ekranı ve skor kartı
"Gemini istek sınırı doldu, bekleniyor…" yazar (`waiting_for_llm_limit`).
Sonuç veremeyen ajanlar skor kartında adıyla gösterilir (`failed_agents`).

Her yeniden değerlendirme yeni bir versiyon açar. İkinci versiyondan sonra skor kartında
versiyon satırı görünür: eskisi salt okunur açılır, "Bu versiyonu kullan" onu güncel yapar.
Puan ve transkript düzeltmeleri güncel versiyona kaydedilir.

## Ajan ve rubric ayarları (SCRUM-96)

| Ekran | Kim | Ne düzenlenir |
| --- | --- | --- |
| **Ajanlar** (`#/super-admin/agents`) | Super Admin | Ajanın ortak prompt’u, kriterleri, ağırlıkları ve şirketlerin kullanımına açık olup olmadığı |
| **AIP işlemleri** (`#/super-admin/evaluations`) | Super Admin | Tüm şirketlerin yüklemeleri; bir kayda tıklanınca agent prompt’ları, tool çağrıları ve yanıtlar |
| **Değerlendirme** (`#/admin/evaluation`) | Company Admin | Şirkete ajan ekleme ve silme; kullanılan ajanın kriterleri, ağırlıkları, çağrı türleri, ek kuralları ve toolları |

Şirket ortak ajanı devralır ve yalnızca farkları saklanır. Farklı kriterlerde **Şirkete özel** etiketi görünür; **Ortak değere dön** farkı siler. Company Admin prompt’u görmez. İki ekran da `src/CriteriaEditor.tsx` bileşenini kullanır. Skor kartında elle düzeltilen puanlar kriter ağırlıklarıyla toplanır.

## Testler

```sh
npm test
```

Bileşen testleri Vitest, jsdom ve Testing Library ile çalışır; `fetch` sahte yanıtlarla değiştirilir, backend gerekmez.

## Görsel tema

Giriş, şirket kaydı ve yönetim ekranları düz koyu zemin ve duyarlı yerleşim kullanır.

## SCRUM-101 · Parola ve oturum

Giriş ekranından **Parolamı unuttum** bağlantısını açın. Yerel Compose kurulumunda
e-postayı http://localhost:8025 üzerinden kontrol edin. Bağlantı 15 dakika geçerlidir.
Anahtar adresin fragment kısmından okunur, geçmişteki adres temizlenir ve anahtar
yalnızca form gönderilirken API'ye iletilir. Sayfayı yenilerseniz e-postadaki bağlantıyı tekrar açın.

Panel oturumu geri yüklerken `GET /auth/session` doğrulamasını bekler. Korumalı
isteklerde 401, oturum süresinin dolması ve çıkış, kullanıcıyı girişe yönlendirir.
Bu sürüm SCRUM-101 Admin Backend uçlarını gerektirir.
