# Güvenlik Politikası (Security Policy)

## Desteklenen Sürümler

Bu proje (`9-hadis-kitab`) statik bir web uygulamasıdır. Güvenlik güncellemeleri yalnızca en son yayınlanan sürüm ve `main` dalı için sağlanmaktadır.

| Sürüm | Destek Durumu |
| :--- | :--- |
| `main` (Güncel Sürüm) | :white_check_mark: Destekleniyor |
| Eski Sürümler | :x: Desteklenmiyor |

## Güvenlik Açığı Bildirimi

Bu projede bir güvenlik açığı, hatalı yapılandırma veya hassas veri sızıntısı fark ederseniz lütfen herkese açık bir **Issue** açmak yerine doğrudan proje sahibiyle iletişime geçin:

- **GitHub:** [@yamanmehmet74-tech](https://github.com/yamanmehmet74-tech) / [@97kpmtr7s8-dev](https://github.com/97kpmtr7s8-dev)
- **Bildirim Süreci:** Lütfen tespit ettiğiniz durumun kısa bir açıklamasını ve mümkünse yeniden oluşturma adımlarını iletin. Bildiriminiz incelenerek en kısa sürede düzeltme yayınlanacaktır.

## API Anahtarları ve Veri Güvenliği

- Bu depo içerisinde sunucu taraflı herhangi bir gizli anahtar (`GEMINI_API_KEY` vb.) barındırılmaz.
- Kullanıcı tarafından girilen API anahtarları, okuma geçmişi ve kişisel notlar yalnızca kullanıcının kendi cihazındaki tarayıcı depolama alanında (`localStorage` / `IndexedDB`) tutulur; harici bir sunucuya gönderilmez.
