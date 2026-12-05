# MotionForge Pro 3.1

- Gemini tetap digunakan untuk storyboard, narasi, caption, dan prompt teks.
- Generator gambar AI dialihkan ke Cloudflare Workers AI dengan model FLUX.1 Schnell.
- Ditambahkan field URL Cloudflare Worker dan tombol Test FLUX Image.
- Ditambahkan backend Worker template dengan AI binding, CORS origin allowlist, validasi prompt, rasio output, dan pesan error.
- Cloudflare API token tidak dimasukkan ke frontend atau repository.
- Dokumentasi deploy Worker dan catatan batasan/keamanan ditambahkan.
- FLUX Schnell tidak mendukung image-reference conditioning; character consistency bergantung pada prompt.
- Disesuaikan dengan parameter resmi FLUX.1 Schnell: prompt + steps; hasil base64 dikonversi ke JPEG.
