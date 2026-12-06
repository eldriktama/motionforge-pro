# MotionForge Pro 3.3


## MotionForge Pro 3.3 — perubahan produksi

| Modul | Fondasi lama | **Pro 3.3** |
|---|---|---|
| Jenis scene | semua scene sama | **7 jenis**: hook, poin, angka/statistik (menghitung naik), daftar (butir muncul mengikuti narasi), kutipan, foto penuh, penutup/ajakan |
| Animasi teks | muncul saja | teks muncul dari balik garis (*mask reveal*), pop, slam, blur, typewriter, dan **semua elemen keluar sebelum transisi** |
| Kata penting | tidak ada | `*kata*` di judul diberi kotak warna atau sorotan |
| Transisi | 5 | **8**: fade, slide, zoom, wipe berwarna, glitch RGB, whip-pan, iris, cut |
| Editor | daftar kartu | **timeline** (lebar sesuai durasi) + **panel edit per scene**: jenis, judul, angka, butir daftar, durasi, galeri gambar kandidat |
| Voice Over | unggah + offset manual | **rekam langsung dari mikrofon** dengan teleprompter, potong hening otomatis, **scene dan caption diselaraskan ke jeda bicara**, musik mengecil **hanya saat ada suara** |
| Audio | musik + transisi | ditambah suara *pop* saat butir muncul dan *ding* saat angka selesai menghitung; bisa diselaraskan ke ketukan musik |
| Brand | tidak ada | @handle, logo, watermark, scene penutup dengan tombol IKUTI dan ikon suka/simpan/bagikan |
| Ekspor | MP4, SRT/VTT | ditambah **thumbnail PNG 1080p** dan **file proyek .json** (buka lagi di perangkat lain) |

Skill dari GitHub dan API key yang sudah tersimpan di V3 tetap terbaca, asalkan dibuka dari domain yang sama, misalnya `username.github.io`.

## Cara pakai singkat

1. Di tab **✨ Buat**, tulis topik, lalu pilih tema, skill, dan format (9:16, 16:9, 1:1, 4:5). Klik **Buat Video dari Topik**.
2. Klik scene di **timeline** untuk mengedit di panel kanan:
   - ganti jenis scene;
   - ubah judul (gunakan `*kata*` untuk sorotan);
   - pilih gambar lain dari galeri, atau unggah gambar sendiri.
3. Opsional, di tab **🎙 Audio**: rekam atau unggah Voice Over. Durasi video otomatis mengikuti suara.
4. Opsional, di tab **🏷 Brand**: isi @handle dan logo.
5. Klik **⬇ Render MP4**. Durasi file sama persis dengan timeline.

Tekan **Spasi** untuk memutar atau menjeda.

## Upload ke GitHub dan GitHub Pages

1. Ekstrak zip, lalu unggah **seluruh isi** folder `motionforge-pro` ke repo baru, misalnya `motionforge-pro`:
   ```
   index.html  styles.css  motionforge-skills.json  README.md
   js/      app, data, engine, content, audio, vo, skills, export
   vendor/  mp4-muxer.js + lisensi
   ```
   Di web GitHub: **Add file → Upload files**, lalu seret semua file dan folder sekaligus.
2. Buka **Settings → Pages**, pilih *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. Buka `https://<username>.github.io/<nama-repo>/`. Kalau versi lama masih tampil, tekan Ctrl+Shift+R.

> Aplikasi harus dibuka lewat `https://`, bukan dengan klik dua kali `index.html`. Ekspor MP4 cepat dan rekam mikrofon butuh *secure context*. Untuk uji lokal: `python3 -m http.server`, lalu buka `http://localhost:8000`.

## API key dan layanan AI

| Layanan | Kegunaan | Daftar |
|---|---|---|
| **Gemini** (paling disarankan) | Script akurat untuk topik apa pun. AI juga memilih jenis scene, angka, butir daftar, dan kata sorotan. | https://aistudio.google.com/apikey |
| Pexels | Foto dan klip video stok | https://www.pexels.com/api/ |
| Pixabay | Foto stok tambahan | https://pixabay.com/api/docs/ |
| Freesound | Musik latar asli (menggantikan musik sintetis) | https://freesound.org/apiv2/apply |

Mode produksi AI mewajibkan Gemini API key untuk naskah dan prompt, serta URL Cloudflare Worker untuk gambar. Jika layanan gambar gagal, error ditampilkan dan aplikasi tidak mengganti hasil dengan Wikipedia atau stok secara diam-diam. Mode klip video Pexels hanya digunakan bila opsi klip video dipilih secara eksplisit.

## Membuat skill sendiri

Skill adalah file JSON yang hanya berisi data, tanpa kode, jadi aman diambil dari repo mana pun.

1. Buat repo publik dan taruh `motionforge-skills.json` di root branch `main` atau `master`.
2. Tambahkan **topic** `motionforge-skill` ke repo (ikon ⚙ di bagian *About*). Skill Anda akan muncul di tab 🧩 Skill bagi semua pengguna.

```json
{
  "name": "Paket Skill Saya",
  "skills": [
    {
      "id": "judul-menghentak",
      "name": "Judul Menghentak",
      "description": "Kata menghentak di atas foto gelap",
      "layout": "kinetic",
      "transition": "whip",
      "transitionDuration": 0.3,
      "textAnimation": "slam",
      "mediaMotion": "parallax",
      "overlay": 0.55,
      "wordsPerPhrase": 2,
      "showSubtitles": true,
      "captionStyle": "slam",
      "decor": "rings",
      "energy": 0.9,
      "accent": "#ff3366",
      "sfx": "whoosh"
    }
  ]
}
```

| Field | Nilai yang valid |
|---|---|
| `layout` (tampilan scene poin) | `kinetic`, `explainer`, `showcase`, `story`, `hud`, `editorial`, `quote` |
| `transition` | `fade`, `slide`, `zoom`, `wipe`, `glitch`, `whip`, `iris`, `none` |
| `textAnimation` | `rise`, `pop`, `slide`, `fade`, `typewriter`, `slam`, `blur` |
| `mediaMotion` | `kenburns`, `pan`, `static`, `float`, `parallax` |
| `captionStyle` | `theme`, `box`, `underline`, `outline`, `glow`, `comic`, `slam`, `typewriter`, `cyber`, `retro` |
| `decor` | `theme`, `none`, `grid`, `dots`, `rings`, `lines`, `blobs` |
| `energy` | 0–1 (guncangan kamera dan punch-zoom) |
| `sfx` | `whoosh`, `click`, `boom`, `none` |
| lainnya | `overlay` 0–0.9, `wordsPerPhrase` 1–8, `letterbox`, `grain`, `accent`/`background` (hex), `textCase` (`upper`/`normal`) |

## Batasan

- Mode AI memerlukan Gemini API key dan akses model yang sesuai. Tanpa key, generate AI akan dihentikan dengan pesan yang jelas.
- Gambar yang memblokir akses lintas situs (CORS) otomatis dilewati.
- Audio MP4 memakai AAC bila browser mendukung. Di sebagian browser (mis. Chromium di Linux), audio memakai Opus. File tetap bisa diputar di browser dan VLC.
- Penyelarasan VO bekerja paling baik bila ada jeda singkat di antara kalimat saat membaca.

## Lisensi pihak ketiga

- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) v5.2.2, MIT (`vendor/mp4-muxer.LICENSE.txt`).


## MotionForge Pro 2.0 — penambahan produksi

- **Social Caption Studio**: naskah voice-over lengkap dengan Copy Full Script / TXT, serta caption YouTube Shorts, Instagram Reels, dan TikTok. Caption memakai Gemini jika API key aktif; tersedia fallback lokal jika API tidak tersedia.
- **SFX Director**: preset Cinematic, Playful 2D, Digital, dan Minimal; intensitas SFX dapat diatur. Efek scene memakai layered impact, riser, whoosh, digital blip, bounce, pop, tick, dan ding.
- **AI diagnostics**: tombol Test Gemini Text dan Test FLUX Image menguji layanan teks dan gambar secara terpisah.
- **Image generation**: memakai Cloudflare Workers AI dengan FLUX.1 Schnell melalui Worker proxy. Model ini tidak menerima character-reference image; konsistensi visual dibantu oleh prompt per scene.
- **Story density**: target scene sekitar satu scene setiap 2,8 detik (dibatasi 5–30 scene) agar video pendek memiliki lebih banyak perubahan visual.

### Batasan produksi yang harus dipahami

- Karakter yang ditambahkan engine adalah rig vektor prosedural 2D (walk cycle, gerak tangan, ekspresi, blink), bukan hasil AI video/frame-by-frame. Karakter ini generik dan belum otomatis menjadi tokoh spesifik yang sama persis dengan karakter pada gambar latar.
- FLUX Schnell tidak menerima character-reference image; konsistensi visual antar-shot dibantu lewat prompt dan tidak dijamin.
- Aset tersimpan di IndexedDB browser yang sama; ekspor JSON lintas perangkat belum membundel binary image/audio.

## Generator gambar gratis: Cloudflare Workers AI + FLUX.1 Schnell

Pada konfigurasi ini **Gemini tetap membuat storyboard, narasi, caption, dan prompt**, sedangkan gambar scene dibuat oleh Cloudflare Workers AI menggunakan `@cf/black-forest-labs/flux-1-schnell`. Kuota gambar Gemini tidak dipakai.

### 1. Deploy backend Worker

1. Buat akun Cloudflare dan aktifkan Workers AI pada dashboard.
2. Install Wrangler pada komputer, lalu login: `npx wrangler login`.
3. Dari folder `cloudflare-worker`, deploy: `npx wrangler deploy`.
4. Pastikan Worker memiliki AI binding bernama `AI` (sudah didefinisikan di `wrangler.toml`).
5. Setelah deploy, salin URL Worker yang berakhiran `.workers.dev`.
6. Buka tab **API** di MotionForge, tempel URL pada **Cloudflare Worker URL**, lalu klik **Test FLUX Image**.

Contoh:

```bash
cd cloudflare-worker
npx wrangler deploy
```

### 2. Batasi origin website

Sebelum deploy untuk penggunaan publik, ubah `ALLOWED_ORIGIN` di `wrangler.toml` dari `*` menjadi origin GitHub Pages yang tepat. Contoh jika halaman berada di `https://eldriktama.github.io/motionforge-pro/`, origin-nya adalah `https://eldriktama.github.io` (tanpa nama repo dan tanpa slash akhir). Deploy ulang setelah mengubahnya.

CORS membatasi pemanggilan dari browser, tetapi bukan sistem autentikasi dan tidak menghentikan pemanggilan langsung di luar browser. Untuk publik, aktifkan juga rate limiting/WAF pada Worker dan pantau penggunaan Neurons. Jangan pernah memasukkan Cloudflare API token ke HTML, JavaScript, atau repository.

### 3. Batasan yang perlu diketahui

- FLUX Schnell tidak menerima character-reference image seperti Gemini Image. Arah visual dan deskripsi karakter tetap disisipkan ke prompt, tetapi konsistensi wajah/karakter antar-scene tidak dijamin.
- Prompt diberi arahan portrait/landscape/square sesuai proyek. Model FLUX.1 Schnell pada Workers AI saat ini menerima prompt dan jumlah langkah; ukuran/aspect ratio output tidak dapat dipaksa melalui parameter model ini, sehingga gambar dapat perlu di-crop oleh komposisi editor.
- Kuota Workers AI mengikuti akun dan batas harian Cloudflare; saat kuota habis, request akan gagal sampai kuota reset atau limit berubah.
- Gemini API key tetap diperlukan untuk fitur teks AI. URL Worker bukan API token.

## 3.2
Upload musik lokal, timeline adaptif per tema/skill, dan skill motion baru dengan efek Gen Z.


## MotionForge Pro 3.3 — Dynamic Visual FX Engine

Pro 3.3 memperluas mesin render 2D tanpa mengganti fondasi editor 3.2.

- Setiap tema memiliki **FX profile perilaku** yang berbeda: chaos, chrome, sticker, glitch, hyperpop, manga, dream, meme, liquid, dan toy.
- Skill bawaan dapat memilih `effectProfile` sendiri, sehingga satu tema dapat dipadukan dengan gaya gerak skill yang berbeda.
- Efek bukan hanya pergantian warna: termasuk scanline/digital tear, manga speed lines dan impact burst, pulse rings/laser, sticker pop, floating bubbles, reaction marks, metallic sheen/ribbons, dan toy bounce.
- **Topic-aware accents** membaca teks, headline, keywords, image prompt, dan arahan animasi scene untuk menambahkan metafora visual sesuai topik: uang, psikologi, sejarah, sains, teknologi, olahraga, dan hubungan.
- Efek dirender deterministik terhadap waktu agar preview dan hasil ekspor memakai frame yang sama.

### `effectProfile` untuk skill GitHub

Field opsional yang aman digunakan pada manifest skill:

`effectProfile`: `auto`, `chaos`, `chrome`, `sticker`, `glitch`, `hyperpop`, `manga`, `dream`, `meme`, `liquid`, `toy`, atau `cinematic`.

`effectIntensity`: angka `0` sampai `1` untuk mengatur kepadatan efek. Jika tidak diisi, aplikasi memakai nilai default yang moderat.

Contoh:

```json
{
  "id": "comic-impact",
  "name": "Comic Impact",
  "layout": "kinetic",
  "transition": "flash",
  "transitionDuration": 0.22,
  "textAnimation": "slam",
  "mediaMotion": "parallax",
  "energy": 0.95,
  "effectProfile": "manga",
  "effectIntensity": 0.85,
  "sfx": "boom"
}
```

## MotionForge Pro 3.4 — Full 2D Adaptive Animation

Versi 3.4 menambahkan **Full 2D Animation** sebagai perilaku visual default. Pada mode ini, gambar media statis pada scene digantikan oleh adegan vektor animasi Canvas 2D: karakter ber-artikulasi, gesture yang mengikuti jenis scene, prop bergerak yang dipilih dari konteks topik, partikel, dan impact burst. Gaya efek tetap mengikuti tema/skill aktif, sementara objek dan aksi menyesuaikan isi scene.

Project yang perlu mempertahankan tampilan media statis dapat menetapkan `animationMode: "static"` pada data project. Fitur musik, voice-over, caption, timeline, editor, tema, skill, dan ekspor tetap menggunakan pipeline yang sama.
