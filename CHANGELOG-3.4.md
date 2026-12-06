# MotionForge Pro 3.4 — Full 2D Adaptive Animation

## Perubahan utama
- Menambahkan Full 2D Animation sebagai mode visual default untuk project baru dan render yang memakai konfigurasi standar.
- Media gambar statis tidak lagi dipakai sebagai visual scene pada mode Full 2D; scene digambar ulang sebagai ilustrasi vektor animasi berbasis Canvas.
- Menambahkan karakter 2D ber-artikulasi dengan siklus gerak, squash/stretch ringan, blink, dan gesture berbeda untuk hook, statistik, daftar, quote, dan CTA.
- Menambahkan prop animasi adaptif berdasarkan kata kunci topik: uang (koin), psikologi (otak), sejarah (mahkota), teknologi (ponsel), hubungan (hati), olahraga (bola), serta fallback simbolik.
- Menambahkan layer lingkungan bergerak, partikel orbit, gerak prop, dan impact burst berbasis waktu.
- Semua animasi deterministik terhadap timestamp sehingga preview dan ekspor memakai pose yang sama pada waktu yang sama.
- Tetap mempertahankan jalur Static lama jika project secara eksplisit menetapkan `animationMode: "static"`.

## Catatan kompatibilitas
- Editor, timeline, tema, skill, media upload, musik, voice-over, caption, dan pipeline ekspor tidak dihapus.
- File media yang sudah diunggah tetap tersimpan di project; hanya tidak ditampilkan sebagai gambar statis ketika Full 2D aktif.
- Full 2D memakai Canvas 2D dan tidak membutuhkan layanan AI eksternal tambahan.
