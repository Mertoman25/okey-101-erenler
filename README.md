# Okey 101 Erenler — Aile Skor & Ceza Takibi

Hafta sonu ailece oynanan Okey 101 oyunlarında kağıt kalemi ortadan kaldırmak için hazırlanmış, kurulum gerektirmeyen **mobil uyumlu PWA web uygulaması**.

## Özellikler
- **Tekli (2–4 Kişi)** ve **Eşli (2v2 Takım)** oyun modları
- **Kayıtlı Aile Kadrosu:** Aile üyelerini bir kez kaydedip yeni oyunda tek dokunuşla masaya dizme
- **El İçi "Açtı" İşaretleme:** El oynanırken açanları tek tıkla işaretleyin; el sonunda açmayanlar otomatik `+202` sayılsın
- **Ekranı Açık Tut (Wake Lock):** Masa ortasında telefon/tablet ekranının kapanmasını önler
- **WhatsApp Paylaşım Kartı:** Maç sonunda WhatsApp özeti kopyalama veya PNG sonuç görseli indirme/paylaşma
- **Tek Dokunuşlu Hızlı Cezalar:** Kart üzerinden tek tıkla `+101`, ya da `Ceza Seç` ile *İşlek Taş Attı*, *Okey Attı*, *Yanlış/Eksik Açtı*, *Kural İhlali* ve özel `±` puan girişi
- **El Bitirme Sihirbazı:** Düz bitiş, Okeyle, Elden, Çiftle veya *Taş Bitti (Biten Yok)* desteği; Eşli modda ortağı bitirene otomatik `0` puan seçeneği
- **Taş Hesaplayıcı (🧮):** Elde kalan taşları kafadan toplamak yerine `1–13` taşlara dokunarak otomatik toplama
- **Ayarlanabilir Kural Seti:** *Klasik Aile 101*, *101 Okey Plus Tarzı*, *Sade / Katlamasız* şablonları + el sayısı, ceza tutarı ve çarpan ayarları
- **Yazboz Tablosu & Geri Al:** Geçmiş elleri gör, hata olursa düzenle/sil, tek tıkla `Geri Al`
- **Otomatik Kayıt & Gece Masası Teması:** Tarayıcı kapansa bile aktif oyun ve eski maç geçmişi `localStorage` içinde saklanır

## Nasıl Açılır?
1. **En Hızlı Yol:** `index.html` dosyasına çift tıklayarak doğrudan tarayıcıda açabilirsiniz.
2. **Yerel Sunucu ile Açmak İçin:** `baslat.bat` dosyasına çift tıklayın (`http://localhost:8101` açılır).
3. **Telefona Uygulama Gibi Kurmak İçin (PWA):** Klasörü [Netlify Drop](https://app.netlify.com/drop), GitHub Pages veya Vercel'e yükleyip açılan `https://` linkini telefondan ziyaret edin; **Ana Ekrana Ekle** dediğinizde internet olmadan bile gerçek bir mobil uygulama gibi çalışır.
