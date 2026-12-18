# Çöpçüler Kralı

**Atölye360 için akıllı depo temizleme ve dosya yönetimi uygulaması.**

- Dikey (portrait) Android arayüzü
- Depolama toplamı, kullanılan ve boş alan göstergeleri
- Seçilen klasörleri tarama ve büyük dosyaları bulma
- Proje bazında en yeni APK ve güncelleme paketini koruma
- Eski APK, yedek/güncelleme paketleri ve ekran görüntülerini listeleme
- Kalıcı silme öncesi aday listesi ve açık onay
- Temizlik geçmişi, tarih/saat ve kazanılan alan kaydı

## Güvenlik ilkeleri

Uygulama kendiliğinden tüm telefonu taramaz. Kullanıcı Android klasör seçicisiyle erişim izni verir. Kaynak kod, node_modules, Gradle önbelleği ve bilinmeyen dosyalar otomatik silme kapsamına alınmaz. En yeni APK ve güncelleme paketi proje başına korunur. Silme kalıcıdır; çöp kutusu yoktur. Bu nedenle uygulama silinecek dosyaları önce ayrı bir listede gösterir ve kullanıcıdan son onay ister.

## Kurulum

```bash
npm install
npx expo start
```

Android APK üretimi için proje Expo SDK 54 / React Native 0.81 tabanlıdır.

## İlk sürüm notu

İlk sürümde SAF ile kullanıcının seçtiği klasörler taranır. Temizlik geçmişi cihazda yerel olarak tutulur. Herhangi bir dosyayı silmeden önce tarama sonucu gözden geçirilmelidir.
