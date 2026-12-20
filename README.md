# Admin Service Yönetici Paneli

React, TypeScript ve Vite ile hazırlanmış şirket yönetimi frontend’i. Şirket kaydı ve oturum açma akışları Admin Backend’e bağlanır.

## Çalıştırma

Node.js 22 ve npm ile proje klasöründe:

```sh
npm ci
npm run dev
```

`.env.example` dosyasını `.env` olarak kopyalayın ve `VITE_API_BASE_URL` değerinin çalışan Admin Backend adresini gösterdiğini doğrulayın. Varsayılan yerel adres `http://localhost:8001`'dir.

Vite’ın terminalde yazdığı yerel adresi açın. Üretim çıktısı için `npm run build`, üretilen çıktıyı yerelde açmak için `npm run preview` kullanın.

## Oturumlar ve yönlendirme

`#/register` şirketi ve ilk Company Admin hesabını `POST /companies/register` üzerinden oluşturur, ardından hesabı otomatik olarak oturum açtırır. `#/login`, `POST /auth/login` üzerinden Super Admin, Company Admin, HR ve Operator hesaplarını doğrular. Bearer token ve kullanıcı oturumu sekme ömrü boyunca `sessionStorage` içinde tutulur.

| Rol | Varsayılan ekran | Erişim |
| --- | --- | --- |
| Super Admin | `#/super-admin/companies` | Kayıtlı şirket listesi, arama, şirket detayları ve şirket yöneticisi bilgileri |
| Company Admin | `#/admin` | Şirket özeti, kullanıcılar, takımlar, HR ve Operator hesap yönetimi, çağrı yükleme |
| HR | `#/hr` | Şirketin takım ve üye sayısı özeti, çağrı yükleme |
| Operator | `#/operator` | Kendi profil ve takım bilgileri |

Oturum açan kullanıcı doğrudan rolüne ait panele yönlendirilir. `src/auth.ts` kayıt, giriş ve oturum saklamayı; `src/companies.ts` Super Admin şirket listesi ve detay API çağrılarını; `src/calls.ts` çağrı yükleme ve durum API çağrılarını yönetir. Rol ve şirket yetkileri frontend yönlendirmesine ek olarak Admin Backend tarafından da uygulanır.

## Çağrı yükleme ve işlem durumu (SCRUM-81)

Company Admin ve HR kullanıcıları menüdeki **Çağrı yükle** (`#/calls/new`) ekranından MP3 veya WAV kaydı yükler. Tarayıcı dosya uzantısını, medya türünü ve `VITE_MAX_UPLOAD_MB` boyut sınırını kontrol eder. Geçersiz dosyada istek gönderilmez ve hata alanın altında gösterilir. Harici çağrı numarası, arayan ve aranan numara isteğe bağlıdır.

Yükleme `POST /calls` ile Admin Backend'e gider. Backend çağrıyı STT Service'e iletir ve bir `correlation_id` üretir. Başarılı yüklemede çağrı ID'si ve correlation ID ekranda gösterilir; aynı oturumdaki yüklemeler sayfanın altında listelenir.

**Çağrı durumu** ekranı (`#/calls/<çağrı-id>`) `GET /calls/{id}` uç noktasını `VITE_STATUS_POLL_MS` aralığıyla sorgular ve aşamaları gösterir: Yüklendi → Transkript işleniyor → Transkript hazır (ya da Başarısız). Transkript hazır olduğunda `GET /calls/{id}/transcript` ile metin gösterilir. Transkript henüz hazır değilken gelen `409` yanıtı hata olarak değil "işleniyor" durumu olarak gösterilir. Son duruma ulaşıldığında sorgulama durur. Ağ hatalarında sorgulama artan aralıklarla (en fazla 15 sn) sürer; bilinmeyen çağrı veya yetki hatasında durur. Operator ve Super Admin hesapları bu ekranlara erişemez.

## Konuşmacı rolü düzeltme (SCRUM-82)

Segmentli bir transkript hazır olduğunda çağrı durum ekranında her bölümün
zaman aralığı ve konuşmacı rolü görünür. HR rolü temsilci ve müşteri
etiketlerini değiştirebilir. **Rolleri kaydet** düğmesi yalnızca değişen
etiketleri gönderir. Aynı çağrıyı yenileyerek kaydı doğrulayın. Company Admin
hesabında aynı ekran salt okunur. Düz metin transkriptler eskisi gibi gösterilir.

## AI taslak skor kartı (SCRUM-83)

HR ve Company Admin kullanıcıları çağrı durum ekranından veya doğrudan `#/dev/scorecard`
adresinden **salt okunur** AI skor kartını açabilir. Ekran SCRUM-27 kanıt modeline uygun
şekilde kriter puanı, gerekçe ve transkript segmenti bağlantılarını gösterir; kanıt
tıklanınca transkriptte ilgili bölüm vurgulanır. Üst bantta **AI taslağı — onaylanmadı**
etiketi bulunur; puan düzenleme veya kabul akışı yoktur.

Varsayılan veri kaynağı kontrol deposundaki mock JSON dosyasıdır:

`src/fixtures/scrum-83-draft-evaluation.json`

Canlı API için `.env` içinde `VITE_SCORECARD_SOURCE=api` ayarlayın; Admin Backend aynı
JSON şeklinde `GET /calls/{id}/evaluation/draft` döndürmelidir (AIP `AgentResult` /
SCRUM-60 ile uyumlu).

Çağrıya özel rota: `#/calls/<çağrı-id>/scorecard`

## Testler

```sh
npm test
```

Bileşen testleri Vitest, jsdom ve Testing Library ile çalışır; `fetch` sahte yanıtlarla değiştirilir, backend gerekmez.

## Görsel tema

Giriş, şirket kaydı ve yönetim ekranları koyu cam görünümü ve duyarlı yerleşim kullanır. Arka plan fotoğrafı [Pexels'teki çağrı merkezi görselidir](https://www.pexels.com/photo/call-center-agent-working-8867267/) ve [Pexels License](https://www.pexels.com/license/) kapsamında kullanılır. Görsel yüklenemezse koyu renk katmanı arka planı okunaklı tutar.
