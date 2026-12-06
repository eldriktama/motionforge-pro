# MotionForge Pro 4.0 — Research-first production pipeline

## Pipeline baru
1. Topic input + Deep Research menggunakan Gemini Google Search grounding.
2. Research dossier ditampilkan bersama tautan sumber yang tersedia dari grounding metadata.
3. Storyboard dibuat terpisah berdasarkan dossier, tema, dan durasi.
4. Script dapat diedit, ditempel, atau diunggah sebagai TXT/MD sebelum visual dibuat.
5. Music Director menyarankan mood dan menyediakan pintasan pencarian ke katalog musik; pengguna wajib memeriksa lisensi dan mengunggah track yang dipilih.
6. Freesound SFX search menampilkan preview dan tautan sumber/lisensi. API key digunakan khusus untuk SFX, bukan musik.
7. Preview visual dibuat setelah script diterapkan.

## Perbaikan
- Header, title, dan deskripsi aplikasi diperbarui ke 4.0.
- Nama tema tidak lagi otomatis disisipkan sebagai kicker di scene hook.
- SFX Director membaca aksi dan cue storyboard untuk memilih keluarga efek yang lebih relevan (impact, boom, footsteps/tick, digital, riser, coin, bounce, pop).
- Fitur timeline, editor scene, VO, musik upload lokal, export, tema, skill, dan caption lama tetap tersedia.

## Batasan yang harus diketahui
- Free Music Archive tidak memiliki API publik yang dapat diandalkan untuk pemilihan track otomatis. 4.0 memberikan rekomendasi mood dan tautan pencarian ke katalog musik; pengguna memilih, memeriksa lisensi, lalu upload track.
- Freesound API key diperlukan untuk pencarian SFX. Hasil ditampilkan untuk preview dan membuka halaman sumber. Aset Freesound yang dipilih belum otomatis ditempel sebagai audio clip ke timeline; SFX procedural bawaan tetap dipakai oleh preview/render.
- Deep Research memerlukan Gemini API key dan akses model Google Search grounding. Jika grounding tidak tersedia, aplikasi menampilkan hasil/error; jangan menganggap teks tanpa sumber sebagai riset terverifikasi.
- Browser visual QA dan live API tests memerlukan deployment dengan API keys pengguna; pemeriksaan paket ini hanya dapat mencakup syntax, struktur, dan smoke tests lokal.
