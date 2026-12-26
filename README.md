<div align="center">

# Stay-Awake

**Self-hosted 24/7 Keep-Alive & Uptime Monitor on Cloudflare Workers + D1**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Runtime: Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-198754.svg)](#tech-stack)

[English](#english) · [Türkçe](#turkce)

</div>

---

<a id="english"></a>

## English

### Overview

Free-tier hosting platforms such as **Azure App Service (Free F1)** and **Render** automatically put applications to sleep after a short period of inactivity, causing 20–40 second cold starts for the next visitor. Free-tier databases such as **Supabase** automatically pause projects after 7 days with no activity.

**Stay-Awake** solves both problems from a single, lightweight **Cloudflare Workers + D1 (SQLite)** application that runs 24/7 in the background:

- **Zero desktop apps or downloads:** No `.exe`, no `.zip`, no need to leave your computer running.
- **Zero third-party cron services:** Uses Cloudflare's built-in Cron Triggers directly.
- **Zero runtime dependencies:** Plain HTML, CSS, and vanilla JavaScript on the frontend; standard Web APIs on the backend.
- **Complete isolation:** Everyone forks the repository and deploys their own copy on their own free Cloudflare account. No shared server, no shared database, no shared credentials.

---

### Key Features

- **24/7 Scheduled Monitoring:** Cloudflare Cron wakes up every 5 minutes, checks only due active targets with bounded concurrency (`5` parallel requests), records latency in D1, and automatically prunes old logs.
- **Flexible Targets & Quick Templates:** Supports `GET`, `HEAD`, and `POST` requests, preset intervals (`5m` to `24h`) plus custom minute intervals, per-target timeouts (`3–60s`), and ready-to-use templates for Azure Free API, Render, Supabase DB, and static sites.
- **Custom HTTP Headers:** Attach custom headers such as `x-health-key` or Supabase `apikey` per target.
- **Live Dashboard & SVG Charts:** 4 summary metrics, interactive 24-check status strips with detailed hover/tap tooltips, dependency-free SVG response-time line charts, recent check logs table, search, status filters, sorting (*Failing first*, *Slowest first*, *A–Z*), manual single/batch testing, and silent 60-second background refresh.
- **Theme & Bilingual UI:** Dark / Light theme switch and instant English / Turkish language switcher, responsive across desktop, small laptops, and mobile screens.
- **Zero-SQL Setup:** D1 database tables and indexes initialize automatically on first boot, backed by an in-app **Setup Check** screen if `DB` or `ACCESS_KEY` has not been configured yet.

---

### Architecture & Tech Stack

```text
  Browser (ui/) ──► Cloudflare Worker (src/) ──► Cloudflare D1 (SQLite)
                            ▲
                            │  Every 5 minutes
                   Cloudflare Cron Trigger
                            │
                            ▼
                SSRF-Guarded HTTP Checker ──► Your Servers & Databases
```

<a id="tech-stack"></a>

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | Vanilla HTML, CSS, JS (`ui/`) | Modular dark/light & TR/EN dashboard with zero build tools |
| **Compute & Hosting** | Cloudflare Workers + Static Assets | Serves both `ui/` assets and `/api/*` from a single Worker |
| **Database** | Cloudflare D1 (SQLite) | Stores targets, check logs, and hashed rate-limit records |
| **Scheduler** | Cloudflare Cron Triggers (`*/5 * * * *`) | Runs scheduled keep-alive checks and automatic log pruning |
| **Security & Crypto** | Built-in Web Crypto API (`crypto.subtle`) | Timing-safe key verification and `HMAC-SHA256` session cookies |
| **CLI / Dev Tool** | Wrangler (`devDependency` only) | Local development and optional CLI deployment |

---

### Security & Privacy

#### Zero Data Collection & Zero Account Access

- **No credentials or permissions requested:** Stay-Awake never asks for your Cloudflare API token, OAuth permissions, email address, or credit card.
- **Your data never leaves your account:** Every target URL, custom header, API key, `ACCESS_KEY`, and check log stays strictly inside your own Cloudflare account and D1 database — nothing is ever sent to the author or any third-party server.
- **Zero telemetry:** No analytics, no tracking scripts, no hidden callbacks. Because you fork and deploy the repository yourself, you can inspect 100% of the code running on your account.

#### How `ACCESS_KEY` Is Stored & Managed

- **Encrypted in Cloudflare Secrets:** Your `ACCESS_KEY` lives exclusively in Cloudflare's encrypted **Worker Secrets** store — never in GitHub, `wrangler.jsonc`, frontend files, D1, or browser `localStorage`. Once saved, not even you can view it back in plain text from the Cloudflare dashboard.
- **Never exposed to the browser:** After login, your browser only receives a session-only `HMAC-SHA256` signed `HttpOnly; Secure; SameSite=Lax` cookie that JavaScript cannot access. Reloading the page (`F5`) keeps your active tab unlocked, while closing the tab or returning later asks for `ACCESS_KEY` again.
- **Best practices:** Always set a strong, unique password (16+ random characters), use **Sign Out** (which clears all cookies, `sessionStorage`, and `localStorage`) on shared devices, and enable **2FA** on your Cloudflare account.
- **Changing or rotating `ACCESS_KEY`:** Whenever you want to update your password or revoke access, open **Cloudflare Dashboard → Workers & Pages → `stay-awake` → Settings → Variables & Secrets**, replace `ACCESS_KEY` with a new secret, and save. Every existing session signed with the old key is immediately invalidated.

#### Built-In Application Protections

Stay-Awake is designed to stay safe even if your `workers.dev` URL is discovered or guessed:

- **Default Full Private Mode (`PUBLIC_STATUS=false`):** Unauthenticated visitors see only the lock screen; every `/api/targets*` endpoint returns `401 Unauthorized`.
- **Optional Read-Only Showcase Mode (`PUBLIC_STATUS=true`):** Lets visitors view uptime status and charts while automatically stripping all custom headers and URL query strings (`?token=...`) server-side and blocking all write/test endpoints.
- **Timing-Safe `ACCESS_KEY` & Signed Sessions:** Access keys are verified via `SHA-256` constant-time byte comparison. Sessions use `HMAC-SHA256` signed session-only `HttpOnly; SameSite=Lax` cookies (`Secure` on HTTPS). Clicking **Sign Out** sends `Clear-Site-Data` and clears all cookies, `sessionStorage`, and `localStorage`. Rotating `ACCESS_KEY` immediately invalidates all existing sessions.
- **Brute-Force Rate Limiting:** Client IPs are hashed with `SHA-256` (no plain IP addresses stored) and tracked in D1. `5` failed login attempts within 15 minutes trigger a 15-minute lockout (`429 Too Many Requests` + `Retry-After`).
- **CSRF & HTTP Hardening:** State-changing API requests validate same-origin `Origin` headers, and every response includes `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- **SSRF & Redirect Protection:** Blocks `localhost`, `.local`/`.internal`, cloud metadata (`169.254.169.254`), private/reserved IPv4, IPv6, and IPv4-mapped IPv6 ranges, embedded URL credentials, and non-HTTP protocols. Redirects are followed manually (up to `3` hops), re-validated on every hop, and stripped of custom headers whenever redirected to a different origin.

---

### Deploy to Your Own Cloudflare Account (3 Steps, No Terminal)

Works completely on **Cloudflare's free plan** — no credit card and no local tools required:

1. **Fork the repository:**
   - Click **Fork** at the top-right of [kadakalozgur/Stay-Awake](https://github.com/kadakalozgur/Stay-Awake) to copy it into your own GitHub account.
   - Whenever new updates are released, click **Sync fork** on GitHub and Cloudflare automatically redeploys your instance.
2. **Import and deploy on Cloudflare:**
   - Sign in to [dash.cloudflare.com](https://dash.cloudflare.com/) (or create a free account).
   - Go to **Compute (Workers) → Workers & Pages → Create → Continue with GitHub** *(or **Import a repository**)*.
   - Connect your GitHub account and select your forked `Stay-Awake` repository.
   - Leave **Build command** empty *(plain HTML/CSS/JS — no build step required)* and keep **Deploy command** as `npx wrangler deploy`.
   - Click **Deploy**. Cloudflare deploys the dashboard, API, Cron trigger, and automatically provisions `stay-awake-db` (D1). Database tables are created automatically on first boot — no SQL commands needed.
3. **Set your `ACCESS_KEY` secret and unlock:**
   - Open your newly deployed Worker → **Settings → Variables & Secrets** → **Add** → choose **Secret**.
   - **Variable name:** `ACCESS_KEY` · **Value:** a strong, unique password → save.
   - Open your `stay-awake.<subdomain>.workers.dev` URL, unlock the panel with your key, and add your first target.

> **Built-in Setup Check:** If `DB` or `ACCESS_KEY` is still missing on first visit, Stay-Awake displays a **Setup Check** screen showing exactly which setting to add. If your Cloudflare plan requires manual D1 creation, simply create a D1 database named `stay-awake-db` under **Storage & Databases → D1** and bind it as `DB` under Worker **Settings → Bindings**.

---

### Configuration

| Variable / Binding | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `ACCESS_KEY` | Secret *(required)* | — | Master password required to unlock and manage the dashboard |
| `DB` | D1 Binding *(required)* | `stay-awake-db` | SQLite database storing targets, check logs, and rate limits |
| `PUBLIC_STATUS` | Env Var *(optional)* | `"false"` | Set to `"true"` to enable read-only public status showcase mode |
| `LOG_RETENTION_DAYS` | Env Var *(optional)* | `"30"` | Number of days check logs are retained before automatic pruning |

---

### API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Worker health and binding setup flags (`db`, `accessKey`) |
| `GET` | `/api/auth/session` | Public | Current setup, authentication, and `publicStatus` state |
| `POST` | `/api/auth/login` | Public *(rate-limited)* | Verifies `ACCESS_KEY` and sets signed `HttpOnly` session cookie |
| `POST` | `/api/auth/logout` | Public | Clears the session cookie |
| `GET` | `/api/targets` | Auth *(or `PUBLIC_STATUS=true`)* | Lists all targets with recent logs (sanitized when unauthenticated) |
| `POST` | `/api/targets` | Auth required | Creates a new monitored target |
| `PUT` | `/api/targets/:id` | Auth required | Updates an existing target |
| `DELETE` | `/api/targets/:id` | Auth required | Deletes a target and all of its logs |
| `PATCH` | `/api/targets/:id/toggle` | Auth required | Pauses or resumes scheduled checks for a target |
| `POST` | `/api/targets/:id/test` | Auth required | Runs an immediate live HTTP check and records the result |
| `GET` | `/api/targets/:id/logs` | Auth *(or `PUBLIC_STATUS=true`)* | Returns recent check logs for a single target |
| `DELETE` | `/api/targets/:id/logs` | Auth required | Clears check history for a single target |
| `DELETE` | `/api/logs` | Auth required | Clears check history for all targets |

---

### Local Development & CLI Deployment

Requires **Node.js 18+**:

```bash
git clone https://github.com/kadakalozgur/Stay-Awake.git
cd Stay-Awake
npm install
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` to set your local `ACCESS_KEY`, then start the local Worker + local D1 server:

```bash
npm run dev
```

Run the automated test suite (built-in `node:test`, no extra test packages):

```bash
npm test
```

Optional CLI deployment to your own Cloudflare account:

```bash
npx wrangler login
npx wrangler secret put ACCESS_KEY
npm run deploy
```

---

### Project Structure

```text
Stay-Awake/
├── ui/
│   ├── index.html             Dashboard, lock/setup screens, modals, How It Works
│   ├── css/
│   │   ├── base.css           Theme tokens (dark/light), buttons, badges, tooltips, toasts
│   │   ├── layout.css         Lock/setup screens, navbar, footer, containers
│   │   ├── dashboard.css      Summary cards, filters, sorting, target cards, 24-bar strip
│   │   ├── modals.css         Forms, detail stats, SVG chart, check logs table
│   │   └── about.css          How It Works page and flow diagram
│   └── js/
│       ├── api.js             Backend /api/* client + file:// preview adapter
│       ├── i18n.js            TR / EN localization dictionary and applier
│       ├── utils.js           SVG icons, formatters, tooltips, toasts
│       ├── render.js          DOM rendering and SVG latency chart builder
│       └── app.js             App state, session lifecycle, auto-refresh, event handlers
├── src/
│   ├── index.js               Cloudflare Worker entry (fetch + scheduled + security headers)
│   ├── api.js                 REST API router and endpoint handlers
│   ├── auth.js                Timing-safe key check and HMAC-SHA256 HttpOnly sessions
│   ├── rateLimit.js           D1-backed hashed-IP login rate limiter
│   ├── validation.js          Request payload validation and public-mode sanitization
│   ├── urlGuard.js            SSRF, localhost, private IPv4/IPv6, and protocol guard
│   ├── checker.js             HTTP probe engine with timeout and safe redirect handling
│   ├── cron.js                24/7 bounded-concurrency scheduler and log pruning
│   └── db.js                  D1 repository and automatic per-isolate schema setup
├── migrations/
│   └── 0001_init.sql          SQLite schema for targets, check_logs, and rate_limits
├── tests/                     Automated unit and API integration tests (node --test)
├── wrangler.jsonc             Cloudflare Workers, Static Assets, D1, and Cron config
├── package.json
├── .dev.vars.example
└── LICENSE
```

---

### License

Released under the [MIT License](LICENSE) — Created by [Özgür Kadakal](https://github.com/kadakalozgur).

---

<a id="turkce"></a>

## Türkçe

[↑ English](#english)

### Genel Bakış

**Azure App Service (Free F1)** ve **Render** gibi ücretsiz barındırma planları, kısa süre ziyaretçi gelmediğinde uygulamaları otomatik olarak uykuya geçirir; sonraki ziyaretçide 20–40 saniyelik soğuk başlangıç gecikmesi yaşanır. **Supabase** gibi ücretsiz veritabanları ise 7 gün hiç işlem görmediğinde projeyi otomatik olarak duraklatır.

**Stay-Awake**, her iki sorunu da 7/24 arka planda çalışan tek ve hafif bir **Cloudflare Workers + D1 (SQLite)** uygulamasıyla çözer:

- **Sıfır masaüstü program veya indirme:** `.exe` yok, `.zip` yok, bilgisayarını açık bırakman gerekmez.
- **Sıfır 3. parti cron bağımlılığı:** Cloudflare'in kendi yerleşik Cron Triggers özelliğini kullanır.
- **Sıfır dış kütüphane bağımlılığı:** Arayüzde düz HTML, CSS ve vanilla JavaScript; backend'de yerleşik Web standartları.
- **Tam izolasyon:** Her kullanıcı repoyu kendi GitHub hesabına **Fork**'layıp kendi ücretsiz Cloudflare hesabında çalıştırır. Ortak sunucu, ortak veritabanı veya paylaşılan anahtar yoktur.

---

### Temel Özellikler

- **7/24 Zamanlı İzleme:** Cloudflare Cron her 5 dakikada bir uyanır, yalnızca zamanı gelmiş aktif hedefleri sınırlı eşzamanlılıkla (`5` paralel istek) kontrol eder, yanıt sürelerini D1'e kaydeder ve eski logları otomatik temizler.
- **Esnek Hedefler ve Hızlı Şablonlar:** `GET`, `HEAD` ve `POST` istekleri, hazır sıklık seçenekleri (`5 dk` – `24 sa`) ile özel dakika ayarı, hedef başına zaman aşımı (`3–60 sn`) ve Azure Free API, Render, Supabase DB ve statik siteler için hazır şablonlar.
- **Özel HTTP Header Desteği:** Her hedef için `x-health-key` veya Supabase `apikey` gibi özel başlıklar eklenebilir.
- **Canlı Panel ve SVG Grafikler:** 4 özet metrik kartı, üzerine gelince/dokununca detay gösteren 24'lü durum çubukları, dış kütüphanesiz SVG yanıt süresi çizgi grafiği, son kontroller tablosu, arama, durum filtreleri, sıralama (*Hatalılar üstte*, *En yavaş üstte*, *A–Z*), tekli/toplu anlık test ve 60 saniyede bir sessiz arka plan yenilemesi.
- **Tema ve Çift Dilli Arayüz:** Karanlık / Aydınlık tema geçişi, anlık Türkçe / İngilizce bayraklı dil seçici ve masaüstü, küçük laptop ile mobil uyumlu düzen.
- **SQL Komutsuz Kurulum:** D1 tabloları ve indeksleri ilk çalışmada otomatik oluşturulur; `DB` veya `ACCESS_KEY` henüz tanımlanmamışsa uygulama içi **Kurulum Kontrolü** ekranı doğrudan eksik ayarı gösterir.

---

### Mimari ve Teknoloji Yığını

```text
  Tarayıcı (ui/) ──► Cloudflare Worker (src/) ──► Cloudflare D1 (SQLite)
                            ▲
                            │  Her 5 dakikada bir
                   Cloudflare Cron Trigger
                            │
                            ▼
                SSRF Korumalı Kontrol Motoru ──► Sunucuların ve Veritabanların
```

| Katman | Teknoloji | Görevi |
| :--- | :--- | :--- |
| **Arayüz** | Düz HTML, CSS, JS (`ui/`) | Build aracı olmadan modüler karanlık/aydınlık ve TR/EN panel |
| **Sunucu & Barındırma** | Cloudflare Workers + Static Assets | Tek Worker içinden hem `ui/` dosyalarını hem `/api/*` uçlarını sunar |
| **Veritabanı** | Cloudflare D1 (SQLite) | Hedefleri, kontrol loglarını ve özetlenmiş hız sınırı kayıtlarını tutar |
| **Zamanlayıcı** | Cloudflare Cron Triggers (`*/5 * * * *`) | 7/24 periyodik kontrolleri ve eski log temizliğini yürütür |
| **Güvenlik & Kripto** | Yerleşik Web Crypto API (`crypto.subtle`) | Sabit-zamanlı anahtar doğrulama ve `HMAC-SHA256` oturum çerezleri |
| **CLI / Geliştirme** | Wrangler *(yalnızca `devDependency`)* | Yerel geliştirme ve isteğe bağlı CLI yayını |

---

### Güvenlik ve Gizlilik

#### Sıfır Veri Toplama ve Sıfır Hesap Yetkisi

- **Hiçbir yetki veya bilgi talep edilmez:** Stay-Awake senden hiçbir Cloudflare API token'ı, OAuth yetkisi, e-posta adresi veya kredi kartı istemez.
- **Verilerin hesabından dışarı çıkmaz:** Eklediğin tüm hedef URL'ler, özel header'lar, API anahtarları, `ACCESS_KEY` şifren ve kontrol logları yalnızca senin kendi Cloudflare hesabında ve D1 veritabanında kalır — geliştiriciye veya herhangi bir 3. parti sunucuya asla gönderilmez.
- **Sıfır telemetri:** Analitik yok, takip betiği yok, gizli istek yok. Repoyu kendin fork'layıp yayınladığın için hesabında çalışan kodun %100'ünü doğrudan görebilirsin.

#### `ACCESS_KEY` Nerede Tutulur ve Nasıl Değiştirilir?

- **Cloudflare Secret kasasında şifreli tutulur:** `ACCESS_KEY` değerin yalnızca Cloudflare'in şifreli **Worker Secrets** kasasında saklanır — GitHub'da, `wrangler.jsonc` içinde, arayüz dosyalarında, D1 veritabanında veya tarayıcı `localStorage` alanında asla bulunmaz. Kaydettikten sonra Cloudflare panelinde sen kendin bile düz metin olarak geri göremezsin.
- **Tarayıcıya gönderilmez:** Giriş yaptıktan sonra tarayıcıda anahtarın kendisi değil, yalnızca JavaScript'in okuyamadığı oturum-süreli `HMAC-SHA256` imzalı `HttpOnly; Secure; SameSite=Lax` çerezi tutulur. Sayfa yenilemede (`F5`) oturum açık kalır; siteden çıkıp tekrar girildiğinde `ACCESS_KEY` yeniden istenir.
- **Güvenlik önerileri:** Mutlaka güçlü ve benzersiz bir şifre (en az 16+ karakter) belirle, ortak bilgisayarlarda tüm çerezleri, `sessionStorage` ve `localStorage` verilerini temizleyen **Çıkış Yap** butonunu kullan ve Cloudflare hesabında **2FA (İki Adımlı Doğrulama)** aç.
- **`ACCESS_KEY` nasıl değiştirilir?** Şifreni yenilemek veya mevcut erişimi kesmek istediğinde **Cloudflare Dashboard → Workers & Pages → `stay-awake` → Settings → Variables & Secrets** altından `ACCESS_KEY` değerini yeni bir şifreyle güncelleyip kaydetmen yeterlidir. Eski anahtarla açılmış tüm oturumlar aynı anda geçersiz olur.

#### Yerleşik Uygulama Korumaları

Stay-Awake, `workers.dev` adresin bilinse veya tahmin edilse bile tam koruma sağlayacak şekilde tasarlandı:

- **Varsayılan Tam Gizli Mod (`PUBLIC_STATUS=false`):** Oturum açmayan ziyaretçiler yalnızca kilit ekranını görür; tüm `/api/targets*` uçları `401 Unauthorized` döner.
- **İsteğe Bağlı Salt-Okunur Vitrin Modu (`PUBLIC_STATUS=true`):** Ziyaretçilerin yalnızca durum ve grafikleri görmesine izin verir; tüm özel header'lar ve URL sorgu parametreleri (`?token=...`) sunucu tarafında temizlenir, tüm yazma ve test uçları kapalı kalır.
- **Sabit-Zamanlı `ACCESS_KEY` ve İmzalı Oturum:** Erişim anahtarı `SHA-256` sabit-zamanlı byte karşılaştırmasıyla doğrulanır. Oturumlar `HMAC-SHA256` imzalı oturum-süreli `HttpOnly; SameSite=Lax` çerezleriyle (HTTPS'te `Secure`) yönetilir. **Çıkış Yap** tıklandığında `Clear-Site-Data` ile birlikte tüm çerezler, `sessionStorage` ve `localStorage` silinir. `ACCESS_KEY` değiştirildiğinde önceki tüm oturumlar anında geçersiz olur.
- **Brute-Force Hız Sınırı:** İstemci IP'leri D1'e açık metin yazılmadan `SHA-256` özetiyle saklanır. 15 dakika içinde `5` hatalı giriş denemesinde 15 dakikalık engelleme (`429 Too Many Requests` + `Retry-After`) uygulanır.
- **CSRF ve HTTP Güvenlik Başlıkları:** Değişiklik yapan API isteklerinde aynı-kaynak `Origin` doğrulaması yapılır; her yanıtta `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` ve `Referrer-Policy: no-referrer` başlıkları gönderilir.
- **SSRF ve Yönlendirme Koruması:** `localhost`, `.local`/`.internal`, bulut metadata (`169.254.169.254`), özel/ayrılmış IPv4, IPv6 ve IPv4-eşlemeli IPv6 aralıkları, URL içi kimlik bilgileri ve HTTP dışı protokoller engellenir. Yönlendirmeler manuel olarak (en fazla `3` adım) izlenir, her adımda yeniden doğrulanır ve farklı domain'e geçildiğinde özel header'lar otomatik temizlenir.

---

### 3 Adımda Kendi Cloudflare Hesabına Kurulum *(Terminal Gerekmez)*

Tamamen **Cloudflare'in ücretsiz planında** çalışır — kredi kartı veya bilgisayarına araç kurulumu gerekmez:

1. **Repoyu Fork'la:**
   - [kadakalozgur/Stay-Awake](https://github.com/kadakalozgur/Stay-Awake) sayfasının sağ üstündeki **Fork** butonuna basarak kendi GitHub hesabına ekle.
   - İleride yeni güncellemeler yayınlandığında GitHub'da **Sync fork**'a basman yeterli; Cloudflare kendi kopyanı otomatik olarak yeniden yayınlar.
2. **Cloudflare'den Bağla ve Yayınla:**
   - [dash.cloudflare.com](https://dash.cloudflare.com/) hesabına giriş yap *(yoksa ücretsiz hesap aç)*.
   - **Compute (Workers) → Workers & Pages → Create → Continue with GitHub** *(veya **Import a repository**)* bölümüne gir.
   - GitHub hesabını bağla ve kendi fork'ladığın `Stay-Awake` reposunu seç.
   - **Build command** alanını boş bırak *(düz HTML/CSS/JS olduğu için derleme gerekmez)*, **Deploy command** alanını varsayılan `npx wrangler deploy` olarak bırak.
   - **Deploy** butonuna bas. Cloudflare paneli, API'yi ve Cron zamanlayıcıyı yayınlar, `stay-awake-db` (D1) veritabanını otomatik hazırlar. Tablolar ilk çalışmada otomatik kurulur — SQL komutu yazman gerekmez.
3. **`ACCESS_KEY` Gizli Anahtarını Tanımla ve Giriş Yap:**
   - Yayınlanan Worker'ın içinde **Settings → Variables & Secrets** → **Add** → **Secret** seçeneğini seç.
   - **Variable name:** `ACCESS_KEY` · **Value:** güçlü ve tahmin edilmesi zor bir şifre yazıp kaydet.
   - `stay-awake.<subdomain>.workers.dev` adresini aç, belirlediğin anahtarla kilidi aç ve ilk hedefini ekle.

> **Yerleşik Kurulum Kontrolü:** Adresi ilk açtığında `DB` veya `ACCESS_KEY` hâlâ eksikse, Stay-Awake içindeki **Kurulum Kontrolü** ekranı hangi ayarın eksik olduğunu doğrudan gösterir. Cloudflare hesabın D1'i manuel oluşturmanı isterse **Storage & Databases → D1** altından `stay-awake-db` adında bir veritabanı oluşturup Worker **Settings → Bindings** kısmından `DB` adıyla bağlaman yeterlidir.

---

### Yapılandırma Değişkenleri

| Değişken / Bağlantı | Tür | Varsayılan | Açıklama |
| :--- | :--- | :--- | :--- |
| `ACCESS_KEY` | Secret *(zorunlu)* | — | Panele giriş ve yönetim için gizli erişim anahtarı |
| `DB` | D1 Binding *(zorunlu)* | `stay-awake-db` | Hedefleri, kontrol loglarını ve hız sınırı kayıtlarını tutan SQLite veritabanı |
| `PUBLIC_STATUS` | Ortam Değişkeni *(isteğe bağlı)* | `"false"` | `"true"` yapılırsa salt-okunur vitrin modu açılır |
| `LOG_RETENTION_DAYS` | Ortam Değişkeni *(isteğe bağlı)* | `"30"` | Kontrol loglarının otomatik temizlenmeden önce saklanacağı gün sayısı |

---

### API Referansı

| Metot | Uç Nokta | Erişim | Açıklama |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Herkese açık | Worker sağlığı ve kurulum durumu (`db`, `accessKey`) |
| `GET` | `/api/auth/session` | Herkese açık | Güncel kurulum, oturum ve `publicStatus` bilgisi |
| `POST` | `/api/auth/login` | Herkese açık *(hız sınırlı)* | `ACCESS_KEY` doğrular ve imzalı `HttpOnly` oturum çerezi verir |
| `POST` | `/api/auth/logout` | Herkese açık | Oturum çerezini temizler |
| `GET` | `/api/targets` | Oturum *(veya `PUBLIC_STATUS=true`)* | Hedefleri son loglarla listeler *(oturumsuzda gizli bilgiler temizlenir)* |
| `POST` | `/api/targets` | Oturum zorunlu | Yeni izlenecek hedef oluşturur |
| `PUT` | `/api/targets/:id` | Oturum zorunlu | Mevcut hedefi günceller |
| `DELETE` | `/api/targets/:id` | Oturum zorunlu | Hedefi ve tüm loglarını siler |
| `PATCH` | `/api/targets/:id/toggle` | Oturum zorunlu | Hedefin zamanlı kontrolünü duraklatır veya başlatır |
| `POST` | `/api/targets/:id/test` | Oturum zorunlu | Anlık canlı HTTP testi çalıştırır ve sonucu kaydeder |
| `GET` | `/api/targets/:id/logs` | Oturum *(veya `PUBLIC_STATUS=true`)* | Tek hedefin son kontrol kayıtlarını döner |
| `DELETE` | `/api/targets/:id/logs` | Oturum zorunlu | Tek hedefin kontrol geçmişini temizler |
| `DELETE` | `/api/logs` | Oturum zorunlu | Tüm hedeflerin kontrol geçmişini temizler |

---

### Yerel Geliştirme ve CLI Kurulumu

**Node.js 18+** gerektirir:

```bash
git clone https://github.com/kadakalozgur/Stay-Awake.git
cd Stay-Awake
npm install
cp .dev.vars.example .dev.vars
```

`.dev.vars` içindeki `ACCESS_KEY` değerini düzenledikten sonra yerel Worker ve yerel D1 sunucusunu başlat:

```bash
npm run dev
```

Otomatik test paketini çalıştır *(yerleşik `node:test`, ek test paketi yok)*:

```bash
npm test
```

Kendi Cloudflare hesabına CLI üzerinden yayınlamak için:

```bash
npx wrangler login
npx wrangler secret put ACCESS_KEY
npm run deploy
```

---

### Proje Yapısı

```text
Stay-Awake/
├── ui/
│   ├── index.html             Panel, kilit/kurulum ekranları, modallar, Nasıl Çalışır?
│   ├── css/
│   │   ├── base.css           Tema değişkenleri (karanlık/aydınlık), butonlar, rozetler, tooltip, toast
│   │   ├── layout.css         Kilit/kurulum ekranı, üst menü, alt bilgi, kapsayıcılar
│   │   ├── dashboard.css      Özet kartları, filtreler, sıralama, hedef kartları, 24'lü durum çubuğu
│   │   ├── modals.css         Formlar, detay istatistikleri, SVG grafik, log tablosu
│   │   └── about.css          Nasıl Çalışır? sayfası ve akış şeması
│   └── js/
│       ├── api.js             Backend /api/* istemcisi + file:// önizleme uyarlayıcısı
│       ├── i18n.js            TR / EN dil sözlüğü ve uygulayıcısı
│       ├── utils.js           SVG ikonlar, formatlayıcılar, tooltip ve toast
│       ├── render.js          DOM çizimi ve SVG yanıt süresi grafiği
│       └── app.js             Uygulama durumu, oturum akışı, otomatik yenileme, olaylar
├── src/
│   ├── index.js               Cloudflare Worker girişi (fetch + scheduled + güvenlik başlıkları)
│   ├── api.js                 REST API yönlendiricisi ve uç işleyicileri
│   ├── auth.js                Sabit-zamanlı anahtar doğrulama ve HMAC-SHA256 HttpOnly oturumlar
│   ├── rateLimit.js           D1 tabanlı IP özeti hız sınırı
│   ├── validation.js          İstek gövdesi doğrulama ve vitrin modu temizliği
│   ├── urlGuard.js            SSRF, localhost, özel IPv4/IPv6 ve protokol engeli
│   ├── checker.js             Zaman aşımı ve güvenli yönlendirme takipli HTTP kontrol motoru
│   ├── cron.js                7/24 eşzamanlılık sınırlı zamanlayıcı ve log temizliği
│   └── db.js                  D1 veritabanı katmanı ve otomatik şema kurulumu
├── migrations/
│   └── 0001_init.sql          targets, check_logs ve rate_limits SQLite şeması
├── tests/                     Otomatik birim ve API entegrasyon testleri (node --test)
├── wrangler.jsonc             Cloudflare Workers, Static Assets, D1 ve Cron yapılandırması
├── package.json
├── .dev.vars.example
└── LICENSE
```

---

### Lisans

[MIT Lisansı](LICENSE) altında yayınlanmıştır — Geliştirici: [Özgür Kadakal](https://github.com/kadakalozgur).
