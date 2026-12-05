# MotionForge Pro 3.0

Studio produksi video AI-assisted berbasis browser. Gemini menyusun storyboard dan menghasilkan ilustrasi, mesin Canvas menganimasikan komposisi serta karakter vektor 2D, Lyria dapat membuat musik, dan hasilnya diekspor ke MP4. GitHub Pages cukup untuk hosting frontend, tetapi backend proxy direkomendasikan untuk melindungi API key pada deployment publik.

## MotionForge Pro 3.0 — perubahan produksi

| Modul | Fondasi lama | **Pro 3.0** |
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

Mode produksi AI mewajibkan Gemini API key. Naskah dan gambar dibuat dengan Gemini; jika request gagal, error ditampilkan dan aplikasi tidak mengganti hasil dengan Wikipedia atau stok secara diam-diam. Mode klip video Pexels hanya digunakan bila opsi klip video dipilih secara eksplisit. API key disimpan di browser lokal; untuk aplikasi publik gunakan backend proxy agar key tidak terekspos.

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
- Gambar Gemini dan musik Lyria disimpan di IndexedDB browser untuk pemulihan pada perangkat/browser yang sama. File proyek JSON yang dipindahkan ke perangkat lain belum menyertakan binary aset; aset perlu digenerate/diunggah ulang.
- Audio MP4 memakai AAC bila browser mendukung. Di sebagian browser (mis. Chromium di Linux), audio memakai Opus. File tetap bisa diputar di browser dan VLC.
- Penyelarasan VO bekerja paling baik bila ada jeda singkat di antara kalimat saat membaca.

## Lisensi pihak ketiga

- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) v5.2.2, MIT (`vendor/mp4-muxer.LICENSE.txt`).


## MotionForge Pro 2.0 — penambahan produksi

- **Social Caption Studio**: naskah voice-over lengkap dengan Copy Full Script / TXT, serta caption YouTube Shorts, Instagram Reels, dan TikTok. Caption memakai Gemini jika API key aktif; tersedia fallback lokal jika API tidak tersedia.
- **SFX Director**: preset Cinematic, Playful 2D, Digital, dan Minimal; intensitas SFX dapat diatur. Efek scene memakai layered impact, riser, whoosh, digital blip, bounce, pop, tick, dan ding.
- **Lyria Music**: tombol generate musik instrumental melalui Gemini API Interactions API (`lyria-3.5`), preview lewat audio engine, dan download MP3. Ketersediaan model, kuota, dan biaya mengikuti akun Google AI Studio.
- **Gemini diagnostics**: tombol Test Gemini Text dan Test Gemini Image menguji kedua kemampuan secara terpisah dan menampilkan error API.
- **Gemini image generation**: memakai model Nano Banana (`gemini-3.1-flash-image`, `gemini-3-pro-image`, lalu `gemini-3.1-flash-lite-image`) dengan prompt ilustrasi 2D. Tiap proyek membuat character reference sheet yang digunakan sebagai referensi visual untuk shot-shot berikutnya.
- **Story density**: target scene sekitar satu scene setiap 2,8 detik (dibatasi 5–30 scene) agar video pendek memiliki lebih banyak perubahan visual.

### Batasan produksi yang harus dipahami

- Karakter yang ditambahkan engine adalah rig vektor prosedural 2D (walk cycle, gerak tangan, ekspresi, blink), bukan hasil AI video/frame-by-frame. Karakter ini generik dan belum otomatis menjadi tokoh spesifik yang sama persis dengan karakter pada gambar latar.
- Character reference membantu konsistensi gambar Gemini, tetapi model dapat tetap menghasilkan variasi visual antar-shot.
- Lyria 3.5 memerlukan akses model/kuota tersendiri; tidak otomatis gratis karena pengguna memiliki Gemini API key. Penggunaan langsung dari browser juga mengekspos API key, sehingga backend proxy diperlukan untuk deployment publik.
- Aset tersimpan di IndexedDB browser yang sama; ekspor JSON lintas perangkat belum membundel binary image/audio.
