# Güvenlik Kuralları — Ev Kütüphanem

## Yetkiler

1. Giriş yapmış kullanıcılar ortak kitap kataloğunu, konumları, dilleri ve kategorileri okuyabilir.
2. Yalnızca doğrulanmış `bora1n@hotmail.com` hesabı kitap, konum ve dil ekleyebilir, düzenleyebilir veya silebilir; kategori ekleyebilir.
3. Her kullanıcı yalnızca `/profiles/{uid}/reading/{bookId}` altındaki kendi okuma durumunu okuyabilir, değiştirebilir veya silebilir.
4. Okuma durumu yalnızca `okunacak`, `okunuyor` veya `okundu` olabilir; güncelleme zamanı sunucu `request.time` değeri olmalıdır.
5. Kitaplarda `userId` ve `createdAt` alanları oluşturulduktan sonra değiştirilemez. Konum kayıtlarında da sahip ve oluşturulma zamanı değiştirilemez.
6. Yeni kitaplarda dil alanı zorunludur ve yönetilen dil listesinden seçilir.
7. Kitap belgelerinde yalnızca şemadaki alanlar ve isteğe bağlı `hasCoverPhoto` ile `category` alanları kabul edilir; kategori eski kitap kayıtlarıyla uyumluluk için Firestore tarafında isteğe bağlıdır. Konum, dil, kategori ve okuma durumu belgelerinde ek alan kabul edilmez.
8. İzin verilmeyen tüm erişimler varsayılan olarak reddedilir.
9. Kitap kapak görselleri `bookCovers/{bookId}` altında ayrı Firestore belgelerinde tutulur. Giriş yapmış kullanıcılar görseli okuyabilir; yalnızca doğrulanmış admin görsel ekleyebilir veya silebilir. Görsel JPEG olmalı ve kodlanmış veri 800.000 karakteri aşmamalıdır.

## Doğrulama senaryoları

- Oturum açmamış kullanıcı katalog, konum veya dilleri okuyamaz; hiçbir kullanıcı kişisel okuma verisine erişemez.
- Normal kullanıcı kitap/konum/dil oluşturamaz, güncelleyemez veya silemez.
- Admin olmayan ya da e-postası doğrulanmamış hesap kitap/konum/dil yazamaz.
- Kullanıcı başka bir profilin okuma durumunu okuyamaz veya değiştiremez.
- Geçersiz okuma durumu, fazladan alan, geçersiz belge kimliği veya istemci kaynaklı zaman damgası reddedilir.
- Admin olmayan kullanıcı eski `books/{bookId}.status` alanını güncellemeye çalışsa bile Firestore bunu reddeder; kişisel durum yalnızca kendi profil yolunda tutulur.
- Kullanımda olan dil silinemez; dil listesi yalnızca yönetici tarafından değiştirilir.
- Admin olmayan kullanıcı kapak görseli ekleyemez veya silemez; JPEG olmayan veya Firestore belge boyutuna sığmayan görseller reddedilir.
- Kategori listesi giriş yapmış kullanıcılar tarafından okunabilir; yalnızca doğrulanmış admin 1–80 karakterlik kategori ekleyebilir. Kategoriler güncellenemez veya silinemez.
