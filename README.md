# Stay-Awake

Ücretsiz katmandaki sunucuların (**Azure App Service Free F1**, **Render** vb.) uykuya geçmesini ve veritabanlarının (**Supabase Free 7 gün kuralı**) duraklamasını önleyen, aynı zamanda servislerin yanıt sürelerini 7/24 takip eden kişisel (self-hosted) Keep-Alive & Uptime uygulaması.

- **Sıfır kurulum yükü:** `.exe`, `.zip` veya 3. parti cron servisi gerekmez.
- **Sıfır dış kütüphane:** Arayüz düz HTML/CSS/JS; backend düz JavaScript + Cloudflare Workers & D1.
- **Tam izolasyon:** Her kullanıcı projeyi kendi GitHub hesabına **Fork**'layıp kendi ücretsiz Cloudflare hesabında çalıştırır.

---

## Özellikler

- **7/24 Otomatik Kontrol (Cloudflare Cron):** Her 5 dakikada bir uyanıp yalnızca zamanı gelmiş hedeflere `GET`, `HEAD` veya `POST` isteği gönderir; eski logları otomatik temizler.
- **Özel Header ve Zaman Aşımı:** Supabase `apikey`, `x-health-key` gibi özel başlıklar ve hedef başına 3–60 sn zaman aşımı desteği.
- **Canlı Panel ve Grafik:** Son 24 kontrol çubuğu, yanıt süresi (ms) SVG çizgi grafiği, log tablosu, arama, durum filtresi ve hatalıları üstte sıralama.
- **Karanlık / Aydınlık Tema & TR / EN Dil Seçimi:** Tek tıkla tema ve bayraklı dil geçişi, mobil ve küçük ekran uyumlu tasarım.
- **Katmanlı Güvenlik:**
  - `ACCESS_KEY` giriş kilidi (sabit-zamanlı doğrulama + `HMAC-SHA256` imzalı `HttpOnly` çerez)
  - D1 tabanlı giriş denemesi hız sınırı (15 dk içinde 5 hatalı denemede engelleme)
  - Varsayılan **Tam Gizli Mod** (`PUBLIC_STATUS=false`), isteğe bağlı salt-okunur vitrin modu (`PUBLIC_STATUS=true` — özel header ve URL sorguları otomatik gizlenir)
  - Yerel / özel IP ve yönlendirme (SSRF) koruması

---

## 3 Adımda Kendi Hesabına Kurulum *(Terminal Gerekmez)*

1. **Repoyu Fork'la:** Bu deponun sağ üstündeki **Fork** butonuna basarak kendi GitHub hesabına kopyala.
2. **Cloudflare'e Bağla ve Yayınla:**
   - [dash.cloudflare.com](https://dash.cloudflare.com/) → **Workers & Pages** → **Import a repository** bölümünden kendi fork'ladığın `Stay-Awake` reposunu seçip **Deploy** de.
   - `stay-awake-db` D1 veritabanı ve tablolar ilk çalışmada otomatik hazırlanır.
3. **Erişim Anahtarını (`ACCESS_KEY`) Tanımla:**
   - Oluşan Worker'ın **Settings → Variables & Secrets** bölümünden **Secret** türünde `ACCESS_KEY` ekle ve güçlü bir parola belirle.
   - Artık kendi `workers.dev` adresinden paneline giriş yapabilirsin.

*(İsteğe bağlı olarak **Settings → Variables & Secrets** altında `PUBLIC_STATUS` değerini `true` yaparsan, giriş yapmayan ziyaretçiler hedeflerin durumunu salt-okunur vitrin modunda görebilir.)*

---

## Yerel Geliştirme ve CLI Kurulumu

Bilgisayarında çalıştırmak veya CLI üzerinden yayınlamak istersen:

```bash
git clone https://github.com/kadakalozgur/Stay-Awake.git
cd Stay-Awake
npm install
```

Yerel gizli anahtar dosyasını oluştur:

```bash
cp .dev.vars.example .dev.vars
```

`.dev.vars` içindeki `ACCESS_KEY` değerini düzenledikten sonra yerel geliştirme sunucusunu başlat:

```bash
npm run dev
```

Kendi Cloudflare hesabına CLI ile yayınlamak için:

```bash
npx wrangler login
npx wrangler secret put ACCESS_KEY
npm run deploy
```

---

## Testler

Yerleşik Node.js test çalıştırıcısı ile tüm güvenlik ve API testlerini çalıştırabilirsin:

```bash
npm test
```

---

## Proje Yapısı

```text
Stay-Awake/
├── ui/
│   ├── index.html
│   ├── css/             (base, layout, dashboard, modals, about)
│   └── js/              (api, i18n, utils, render, app)
├── src/
│   ├── index.js         (Cloudflare Worker giriş noktası)
│   ├── api.js           (REST API yönlendiricisi)
│   ├── auth.js          (ACCESS_KEY & imzalı HttpOnly oturum)
│   ├── rateLimit.js     (D1 tabanlı hız sınırı)
│   ├── validation.js    (Girdi doğrulama & vitrin temizliği)
│   ├── urlGuard.js      (SSRF ve yerel/özel IP engeli)
│   ├── checker.js       (HTTP kontrol motoru)
│   ├── cron.js          (7/24 Cron yürütücüsü & log temizliği)
│   └── db.js            (D1 şema ve sorgu katmanı)
├── migrations/
│   └── 0001_init.sql
├── tests/
├── wrangler.jsonc
└── .dev.vars.example
```

---

## Lisans

Bu proje [MIT Lisansı](LICENSE) ile lisanslanmıştır. — [Özgür Kadakal](https://github.com/kadakalozgur)
