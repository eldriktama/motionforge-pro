# MotionForge Pro 2.0 — perubahan

## Ditambahkan
- Social Caption Studio: YouTube Shorts, Instagram Reels, TikTok.
- Full voice-over script editor, copy, dan download TXT.
- SFX Director dengan empat profil, intensitas, dan layered generated SFX.
- Lyria 3.5 music generation melalui Gemini API Interactions API, preview dan MP3 download.
- Test Gemini API key dengan request model sungguhan.
- Nano Banana image generation dengan arahan ilustrasi 2D.
- Scene density ditingkatkan untuk perubahan visual lebih sering.

## Perbaikan
- Pesan error Gemini dari server ditampilkan lebih jelas.
- Model text Gemini diperbarui dengan model yang lebih baru dan fallback.
- Prompt script diarahkan ke storytelling lisan yang natural, tidak sekadar daftar poin.
- Prompt gambar diarahkan ke 2D illustration, bukan photorealism.

## Batasan yang diketahui
- Aset ilustrasi yang dihasilkan masih berupa gambar tunggal. Gerakan saat ini berasal dari motion-graphic/camera animation di canvas, belum animasi karakter 2D rigged atau frame-by-frame.
- Musik Lyria berada di memori sesi browser; unduh MP3 untuk menyimpannya.
- API key di aplikasi statis tersimpan pada browser dan dapat dibaca oleh pengguna perangkat. Jangan membagikan key pada perangkat bersama.
- Uji browser end-to-end belum dapat dijalankan pada lingkungan build ini; validasi JavaScript syntax dan referensi ID statis berhasil.
