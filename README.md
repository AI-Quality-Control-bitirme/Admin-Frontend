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
| Company Admin | `#/admin` | Şirket özeti, kullanıcılar, takımlar, HR ve Operator hesap yönetimi |
| HR | `#/hr` | Şirketin takım ve üye sayısı özeti |
| Operator | `#/operator` | Kendi profil ve takım bilgileri |

Oturum açan kullanıcı doğrudan rolüne ait panele yönlendirilir. `src/auth.ts` kayıt, giriş ve oturum saklamayı; `src/companies.ts` Super Admin şirket listesi ve detay API çağrılarını yönetir. Rol ve şirket yetkileri frontend yönlendirmesine ek olarak Admin Backend tarafından da uygulanır.

## Görsel tema

Giriş, şirket kaydı ve yönetim ekranları koyu cam görünümü ve duyarlı yerleşim kullanır. Arka plan fotoğrafı [Pexels'teki çağrı merkezi görselidir](https://www.pexels.com/photo/call-center-agent-working-8867267/) ve [Pexels License](https://www.pexels.com/license/) kapsamında kullanılır. Görsel yüklenemezse koyu renk katmanı arka planı okunaklı tutar.
