# Ev Kütüphanem

## Windows'ta yerel çalıştırma

1. Node.js 20.19 veya üzerini kurun.
2. Proje klasöründe `baslat.bat` dosyasına çift tıklayın. Betik bağımlılıklar eksikse `npm install` çalıştırır ve geliştirme sunucusunu başlatır. Alternatif olarak terminalden:

   ```powershell
   npm run dev
   ```

3. Bilgisayarda `http://localhost:3000` adresini açın. Vite sunucusu `0.0.0.0` üzerinde dinlediği için aynı yerel ağdaki cihazlardan da erişilebilir.
4. Telefonda ve bilgisayarda aynı Wi-Fi ağına bağlanın. Bilgisayarda `ipconfig` komutunu çalıştırıp Wi-Fi bağdaştırıcısının IPv4 adresini bulun; telefonda `http://<IPv4-adresi>:3000` adresini açın. Windows Güvenlik Duvarı izin isterse Node.js için **Özel ağlar** erişimine izin verin. Misafir Wi-Fi ağları cihazlar arası erişimi engelleyebilir.

## Firebase projesi

Uygulama Firebase Authentication ile Google girişini, Cloud Firestore ile kitap ve konum kayıtlarını kullanır.

Uygulama `firebase-applet-config.json` içindeki `libary-app-2c1e0` Firebase projesini ve `(default)` Cloud Firestore veritabanını kullanır. `firebase.json` içindeki kurallar da `(default)` veritabanını hedefler.

Kitap kataloğu, fiziksel konumlar, kitap dili ve kategori listeleri ortaktır. Normal kullanıcılar katalogu görüntüleyip yalnızca kendi okuma durumlarını değiştirebilir. Kitap, konum, dil ve kategori yönetimi, giriş ekranındaki ayrı **Admin Paneline Giriş** akışından erişilen ve doğrulanmış `bora1n@hotmail.com` hesabıyla sınırlı admin panelindedir. Her kullanıcının okuma durumları `/profiles/{uid}/reading/{bookId}` altında özel tutulur ve diğer hesaplara açılmaz.

Kitap ekleme/düzenleme formunda kitap kategorisi listeden seçilir veya kitap adı ve yazarı girildikten sonra **AI ile öner** düğmesiyle Gemini'den kategori önerisi alınır. Gemini hazır kategorilerden uygun bulamazsa özel kategori önerip ortak listeye ekler. **Listeye ekle** ile kategori elle de eklenebilir. Katalogda kategori filtresi kullanılabilir.

1. Firebase Console'da `libary-app-2c1e0` projesini açın. **Authentication > Sign-in method** altında Google sağlayıcısını etkinleştirin. **Authentication > Settings > Authorized domains** bölümünde `localhost` ve telefonla açtığınız yerel adresin host adının yetkili olduğundan emin olun.
2. **Firestore Database** bölümünde `(default)` veritabanı oluşturun. Henüz olmayan veritabanı için bölge seçerken kullanıcılarınıza yakın bir bölge belirleyin; veritabanı kimliği `(default)` olmalıdır.
3. Firebase CLI ile giriş yapın. Bu depodaki `.firebaserc` yerel varsayılan projeyi `libary-app-2c1e0` olarak ayarlar:

   ```powershell
   npm install --global firebase-tools
   firebase login
   ```

4. Mevcut Firestore kurallarını kontrol ettikten sonra kuralları dağıtın:

   ```powershell
   firebase deploy --only firestore:rules --project libary-app-2c1e0
   ```

   **Bu komut seçili projedeki mevcut kuralları `firestore.rules` ile değiştirir.** Önce mevcut kuralları kontrol edin. Yeni kurallar kitap, konum ve dil listesini admin hesabıyla sınırlar, kişisel okuma ilerlemesini kullanıcıya özel tutar. Bu kurallar Firebase'e dağıtılana kadar canlı veritabanındaki izinler değişmez.

Farklı bir Firebase projesi kullanacaksanız web uygulaması ayarlarını `.env.local` dosyasına koyun; `.env.local` Git tarafından yok sayılır. AI API'lerinin Firebase ID token'larını doğrulayabilmesi için `FIREBASE_PROJECT_ID` değerini de aynı proje kimliğine ayarlayın (belirtilmezse sunucu `VITE_FIREBASE_PROJECT_ID` değerini, o da yoksa `libary-app-2c1e0` projesini kullanır). `VITE_FIREBASE_DATABASE_ID` seçtiğiniz projedeki veritabanının kimliği olmalıdır. Önce bilgisayarda giriş ve kayıt işlemlerini doğrulayın, sonra telefonla yerel ağ adresinden deneyin. Telefonda Google girişi alan adı veya güvenli bağlantı hatası verirse Firebase'in yetkili alan adı ve tarayıcı HTTPS koşullarını ayrıca çözmek gerekir; düz HTTP yerel ağ adresi her cihazda OAuth için kabul edilmeyebilir.

## Kitap fotoğrafları ve barkodla AI araması

Fotoğraflar ayrı `bookCovers` Firestore belgelerinde saklanır; JPEG'e küçültülür ve görsel başına yaklaşık 580 KB ile sınırlandırılır. Kitap listesi görselleri yalnızca ekranda görünürken yükler. Bu yaklaşım yeni bir Storage bucket'ı veya billing/Blaze hesabı gerektirmez; ancak mevcut Firestore ücretsiz kotasını kullanır. Kota dolarsa Firebase ücret başlatmak yerine Spark planında istekleri durdurur. Görsel alanlarını içeren güncel Firestore kurallarını dağıtmak için yukarıdaki `firestore:rules` komutunu çalıştırın.

Barkod ISBN'si önce Google Books ve Open Library'de aranır. Bu kaynaklarda eşleşme bulunmazsa Vercel sunucu fonksiyonu Gemini'nin Google Search aracını kullanarak kitap künyesini bulmayı dener. Kitap ekleme penceresindeki **Kapağı Tara** seçeneği ön kapak fotoğrafını Gemini'ye göndererek kitabı tanımayı ve bilgileri doldurmayı dener; bu tarama fotoğrafı kitap görseli olarak saklamaz. API anahtarını Vercel projesinin **Settings > Environment Variables** bölümünde `GEMINI_API_KEY` adıyla tanımlayın; `VITE_` öneki kullanmayın. Yerel denemede `.env.local` içine aynı sunucu değişkenini ekleyin ve API fonksiyonunu da çalıştırmak için Vite yerine `vercel dev` kullanın. Anahtar tarayıcıya gönderilmez; arama API'leri yalnızca doğrulanmış admin hesabına açıktır.
