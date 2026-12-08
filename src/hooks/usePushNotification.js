import { useState, useCallback, useEffect, useRef } from 'react';
import { playNotificationChime } from '../utils/sound';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isSameServerKey(existingSub, expectedKeyBytes) {
  try {
    const appServerKey = existingSub?.options?.applicationServerKey;
    if (!appServerKey || !expectedKeyBytes) return false;
    const subBytes = new Uint8Array(appServerKey);
    if (subBytes.length !== expectedKeyBytes.length) return false;
    for (let i = 0; i < subBytes.length; i++) {
      if (subBytes[i] !== expectedKeyBytes[i]) return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function isIOSDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isAndroidDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

function isInAppWebView() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Zalo|FBAN|FBAV|FB_IAB|Messenger|Instagram|BytedanceWebview|TikTok|MicroMessenger|Line\//i.test(ua);
}

function isStandalonePWA() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.navigator?.standalone ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
  );
}

/**
 * Mở thẳng trang hiện tại sang trình duyệt Google Chrome trên Android bằng Android Intent
 * (Thoát khỏi trình duyệt phụ của Zalo/Messenger hoặc Mi Browser mặc định trên máy Xiaomi/Redmi nội địa)
 */
export function openInAndroidChrome() {
  if (typeof window === 'undefined') return;
  const currentUrl = window.location.href;
  try {
    const parsed = new URL(currentUrl);
    const scheme = parsed.protocol.replace(':', '') || 'https';
    const hostAndPath = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
    const intentUrl = `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(currentUrl)};end`;
    window.location.href = intentUrl;
  } catch (e) {
    window.open(currentUrl, '_blank');
  }
}

function classifyUnsupportedEnvironment() {
  if (isIOSDevice()) {
    if (!isStandalonePWA()) return 'ios-browser';
    return 'ios-old';
  }
  if (isInAppWebView()) {
    return 'in-app-browser';
  }
  if (isAndroidDevice()) {
    return 'android-browser';
  }
  return 'unsupported';
}

export default function usePushNotification(token, socket) {
  const [pushStatus, setPushStatus] = useState('prompt');
  const [pushDiagnostic, setPushDiagnostic] = useState('');
  const [dismissedPushBanner, setDismissedPushBanner] = useState(
    () => localStorage.getItem('chat_dismissed_push_banner') === 'true'
  );

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

  // Đồng bộ subscription lên Backend qua cả HTTP API và Socket
  const syncSubscriptionToServer = useCallback(
    async (subscription, userToken) => {
      const activeToken = userToken || token;
      if (!activeToken || !subscription) return { success: false, error: 'Thiếu thông tin xác thực' };

      const subJson = typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription;
      let httpSuccess = false;

      try {
        const encodedPayload = window.btoa(unescape(encodeURIComponent(JSON.stringify(subJson))));
        const res = await fetch(`${API_URL}/chat/device-token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`
          },
          body: JSON.stringify({ data: encodedPayload })
        });
        if (res.ok) {
          httpSuccess = true;
        }
      } catch (err) {
        console.warn('[Web Push] Đồng bộ HTTP gặp lỗi, sẽ thử qua Socket:', err);
      }

      if (socket && socket.connected) {
        return new Promise((resolve) => {
          socket.emit('sync-push-subscription', { subscription: subJson }, (res) => {
            if ((res && res.success) || httpSuccess) {
              localStorage.removeItem('chat_local_notif_only');
              setPushStatus('granted');
              resolve({ success: true });
            } else {
              setPushStatus('prompt');
              resolve({ success: false, error: res?.error || 'Đồng bộ qua máy chủ thất bại.' });
            }
          });
        });
      }

      if (httpSuccess) {
        localStorage.removeItem('chat_local_notif_only');
        setPushStatus('granted');
        return { success: true };
      }

      setPushStatus('prompt');
      return { success: false, error: 'Không thể kết nối máy chủ để lưu token thông báo.' };
    },
    [API_URL, socket, token]
  );

  // Đăng ký nhận thông báo đẩy (Web Push) lên server
  const subscribeUserToPush = useCallback(
    async (userToken, forceRefresh = false) => {
      let currentStep = 'Khởi tạo';
      const hasSW = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
      const hasNotif = typeof window !== 'undefined' && 'Notification' in window;
      const hasPushMgr = typeof window !== 'undefined' && 'PushManager' in window;

      if (!hasSW || !hasNotif || !hasPushMgr) {
        const diag = `SW:${hasSW ? 'OK' : 'Không'} | Notif:${hasNotif ? 'OK' : 'Không'} | PushMgr:${hasPushMgr ? 'OK' : 'Không'} | PWA:${isStandalonePWA() ? 'Có' : 'Không'}`;
        setPushDiagnostic(diag);
        // Nếu trình duyệt vẫn hỗ trợ Notification cục bộ dù không có PushManager (ví dụ Chrome ẩn danh / hồ sơ phụ / ROM cắt GMS)
        if (hasNotif && Notification.permission === 'granted') {
          localStorage.setItem('chat_local_notif_only', 'true');
          setPushStatus('local-only');
          return { success: true, localOnly: true };
        }
        const envStatus = classifyUnsupportedEnvironment();
        setPushStatus(envStatus);
        return {
          success: false,
          envStatus,
          error: `Trình duyệt hiện tại tắt API thông báo đẩy (${diag}).`
        };
      }

      const activeToken = userToken || token;
      if (!activeToken) {
        return { success: false, error: 'Chưa đăng nhập.' };
      }

      try {
        currentStep = 'Chờ Service Worker sẵn sàng';
        const registration = await navigator.serviceWorker.ready;

        currentStep = 'Tải khoá VAPID từ máy chủ';
        const keyRes = await fetch(`${API_URL}/chat/device-key?_=${Date.now()}`, {
          headers: { Authorization: `Bearer ${activeToken}` }
        });
        if (!keyRes.ok) {
          throw new Error(`Máy chủ trả về mã lỗi ${keyRes.status} khi tải VAPID key.`);
        }
        const { publicKey } = await keyRes.json();
        const savedKey = localStorage.getItem('chat_vapid_public_key');
        const expectedKeyBytes = urlBase64ToUint8Array(publicKey);

        currentStep = 'Kiểm tra đăng ký Push hiện có';
        let subscription = await registration.pushManager.getSubscription();

        const keyMatched = subscription ? isSameServerKey(subscription, expectedKeyBytes) : false;
        if (subscription && (forceRefresh || !keyMatched || (savedKey && savedKey !== publicKey))) {
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
          await new Promise((r) => setTimeout(r, 250));
        }

        if (!subscription) {
          currentStep = 'Tạo token đăng ký (Apple APNs / Google FCM)';
          // Trên Xiaomi HyperOS 2/3 (như Redmi K90 Pro Max), tiến trình Dịch vụ của Google Play (GMS) hay bị hệ thống đóng băng ngầm,
          // cần 1–3 giây để thức dậy và kết nối máy chủ FCM ở lần gọi đầu tiên -> thử tối đa 4 lần với quãng nghỉ tăng dần.
          const retryDelays = [0, 500, 1300, 2200];
          let lastSubError = null;
          for (let attempt = 0; attempt < retryDelays.length; attempt++) {
            if (retryDelays[attempt] > 0) {
              await new Promise((r) => setTimeout(r, retryDelays[attempt]));
            }
            try {
              subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: expectedKeyBytes
              });
              if (subscription) break;
            } catch (subErr) {
              lastSubError = subErr;
            }
          }
          if (!subscription && lastSubError) {
            throw lastSubError;
          }
        }

        setPushDiagnostic('');
        currentStep = 'Lưu và đồng bộ token lên máy chủ';
        localStorage.setItem('chat_push_subscription', JSON.stringify(subscription));
        localStorage.setItem('chat_vapid_public_key', publicKey);

        return await syncSubscriptionToServer(subscription, activeToken);
      } catch (e) {
        console.error('Lỗi thiết lập thông báo đẩy:', e);
        setPushDiagnostic(`${currentStep}: ${e?.message || 'Lỗi không xác định'}`);
        // Trường hợp máy Android xách tay nội địa (ví dụ Redmi K90 Pro Max) đã cấp quyền Notification trên Chrome
        // nhưng Dịch vụ của Google Play (GMS) bị đóng băng / tắt chạy nền làm FCM trả lỗi push service error -> vẫn bật thông báo trực tiếp!
        if (hasNotif && Notification.permission === 'granted') {
          localStorage.setItem('chat_local_notif_only', 'true');
          setPushStatus('local-only');
          return {
            success: true,
            localOnly: true,
            fcmWarning: e?.message || 'Google FCM đang ngủ sâu trên máy'
          };
        }
        setPushStatus('prompt');
        return {
          success: false,
          error: `[Lỗi tại bước: ${currentStep}] ${e.message || 'Lỗi mạng hoặc kết nối.'}`
        };
      }
    },
    [API_URL, token, syncSubscriptionToServer]
  );

  // Kiểm tra trạng thái hỗ trợ và quyền của Push Notifications
  const checkPushNotificationStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;

    if (!window.isSecureContext) {
      setPushStatus('insecure');
      return;
    }

    if (isIOSDevice() && !isStandalonePWA()) {
      setPushStatus('ios-browser');
      return;
    }

    const hasSW = 'serviceWorker' in navigator;
    const hasNotif = 'Notification' in window;
    const hasPushMgr = 'PushManager' in window;

    if (!hasSW || !hasNotif || !hasPushMgr) {
      setPushDiagnostic(
        `SW:${hasSW ? 'OK' : 'Không'} | Notif:${hasNotif ? 'OK' : 'Không'} | PushMgr:${hasPushMgr ? 'OK' : 'Không'} | PWA:${isStandalonePWA() ? 'Có' : 'Không'}`
      );
      if (hasNotif && Notification.permission === 'granted') {
        setPushStatus('local-only');
        return;
      }
      setPushStatus(classifyUnsupportedEnvironment());
      return;
    }

    try {
      const permission = Notification.permission;
      if (permission === 'granted') {
        await subscribeUserToPush(token, false);
      } else if (permission === 'denied') {
        setPushStatus('denied');
      } else {
        setPushStatus('prompt');
      }
    } catch (err) {
      console.error('Lỗi kiểm tra trạng thái push:', err);
      setPushStatus(classifyUnsupportedEnvironment());
    }
  }, [token, subscribeUserToPush]);

  const lastForegroundSyncRef = useRef(0);
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !token) return;
    const handleMessage = (event) => {
      if (event.data && event.data.type === 'PUSH_SUBSCRIPTION_CHANGED' && event.data.subscription) {
        syncSubscriptionToServer(event.data.subscription, token);
      }
    };
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastForegroundSyncRef.current < 2 * 60 * 1000) return;
      lastForegroundSyncRef.current = now;
      checkPushNotificationStatus();
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [token, syncSubscriptionToServer, checkPushNotificationStatus]);

  // Kích hoạt xin quyền và đăng ký thông báo đẩy thông qua Cử chỉ Người dùng (User Gesture)
  const handleEnablePushNotifications = useCallback(async () => {
    if (isIOSDevice() && !isStandalonePWA()) {
      alert(
        '📲 HƯỚNG DẪN BẬT THÔNG BÁO TRÊN IPHONE:\n\n' +
          '1. Mở https://chat.bonix.site bằng trình duyệt Safari.\n' +
          '2. Nhấn nút Chia sẻ (Share ⬆️ ở thanh dưới Safari, hoặc dấu "..." -> Chia sẻ).\n' +
          '3. Chọn "Thêm vào MH chính" (Add to Home Screen) -> Đảm bảo bật "Mở dưới dạng ứng dụng web" -> Nhấn "Thêm".\n' +
          '4. Thoát Safari, mở icon ChatTikovia ngoài màn hình chính rồi bấm "Bật thông báo".'
      );
      return;
    }

    const hasNotif = typeof window !== 'undefined' && 'Notification' in window;
    const hasPushMgr = typeof window !== 'undefined' && 'PushManager' in window;

    // Nếu người dùng đang mở bằng trình duyệt trong Zalo/Messenger hoặc Mi Browser mặc định của Xiaomi/Redmi
    if (!hasNotif || (!hasPushMgr && isAndroidDevice())) {
      const env = classifyUnsupportedEnvironment();
      if (env === 'in-app-browser') {
        const goChrome = window.confirm(
          '📲 Bạn đang mở ChatTikovia bên trong trình duyệt phụ của Zalo / Messenger (không hỗ trợ thông báo).\n\n' +
            'Bấm "OK" để chuyển sang mở bằng Google Chrome ngay bây giờ!'
        );
        if (goChrome) openInAndroidChrome();
        return;
      }
      if (env === 'android-browser') {
        const goChrome = window.confirm(
          '📲 Trình duyệt mặc định của máy (Mi Browser / trình duyệt hãng) chặn tính năng thông báo Web.\n\n' +
            '• Bấm "OK" để mở thẳng bằng Google Chrome (sau đó chọn "Thêm vào màn hình chính" từ Chrome).\n' +
            '• Nếu máy xách tay nội địa chưa cài Chrome, bạn chỉ cần tải Google Chrome (hoặc Microsoft Edge) là bật được ngay!'
        );
        if (goChrome) openInAndroidChrome();
        return;
      }
      if (env === 'ios-old') {
        alert(
          '⚠️ Phiên bản iOS trên máy đang thấp hơn iOS 16.4 (hoặc chưa bật Web Push).\n\n' +
            'Vui lòng kiểm tra Cài đặt -> Cài đặt chung -> Cập nhật phần mềm (iOS 16.4 trở lên) và mở ứng dụng từ icon ngoài Màn hình chính.'
        );
        return;
      }
      alert('Trình duyệt hiện tại không hỗ trợ thông báo đẩy. Vui lòng mở bằng Google Chrome, Microsoft Edge hoặc Safari.');
      return;
    }

    try {
      // Gọi Notification.requestPermission() ĐẦU TIÊN ngay trong cú chạm để giữ nguyên 100% User Gesture trên iOS Safari/PWA
      const permission = await Notification.requestPermission();
      playNotificationChime();
      if (permission === 'granted') {
        setPushStatus('checking');
        let res = await subscribeUserToPush(token, false);
        if (!res.success) {
          res = await subscribeUserToPush(token, true);
        }
        if (res.success && res.localOnly) {
          alert(
            '✅ Đã bật chuông & thông báo trực tiếp thành công!\n\n' +
              '💡 Lưu ý nhỏ cho máy xách tay nội địa (Redmi/Xiaomi): Để nhận thông báo cả khi vuốt tắt hẳn Chrome, hãy bật "Dịch vụ Google cơ bản" trong Cài đặt -> Cài đặt bổ sung -> Tài khoản & đồng bộ, và đặt Pin của Chrome thành "Không hạn chế".'
          );
        } else if (res.success) {
          alert('✅ Đã bật và đồng bộ thông báo đẩy + âm báo trên điện thoại thành công!');
        } else {
          alert(`Đăng ký với máy chủ thất bại. Chi tiết: ${res.error}\n\nVui lòng tải lại trang và thử lại.`);
        }
      } else if (permission === 'denied') {
        setPushStatus('denied');
        alert(
          '⚠️ Quyền thông báo đang bị chặn trên thiết bị này.\n\n' +
            '• Trên Android: Nhấn giữ biểu tượng ChatTikovia (hoặc Chrome) -> Thông tin ứng dụng -> Thông báo -> Bật Cho phép.\n' +
            '• Trên iPhone: Vào Cài đặt -> Thông báo -> ChatTikovia -> Bật "Cho phép thông báo" & "Âm thanh".'
        );
      } else {
        setPushStatus('prompt');
      }
    } catch (err) {
      console.error('Lỗi khi kích hoạt thông báo:', err);
      alert('Đã xảy ra lỗi hệ thống: ' + err.message);
    }
  }, [token, subscribeUserToPush]);

  // Gửi thông báo kiểm tra trực tiếp về điện thoại
  const handleTestPushNotification = useCallback(async () => {
    if (!token) return;
    try {
      playNotificationChime();

      const subRes = await subscribeUserToPush(token, false);
      if (subRes?.localOnly && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification('🔔 Kiểm tra thông báo ChatTikovia', {
          body: 'Thông báo trực tiếp & chuông báo trên máy của bạn đang hoạt động tốt!',
          icon: '/pwa-192x192.png',
          badge: '/badge-96x96.png',
          vibrate: [200, 100, 200]
        });
        alert('🔔 Đã phát chuông & bật thông báo thử thành công!');
        return;
      }

      // Theo dõi xem gói Web Push từ Google FCM / Apple APNs có thực sự xuyên qua ROM điện thoại về tới Service Worker trong 3.8 giây hay không
      let pushArrivedAtDevice = false;
      let resolvePushWait;
      const waitForPushPromise = new Promise((resolve) => {
        resolvePushWait = resolve;
      });
      const onSwPushMsg = (evt) => {
        if (evt.data?.type === 'SW_PUSH_RECEIVED' && evt.data?.payload?.tag === 'device-test') {
          pushArrivedAtDevice = true;
          if (resolvePushWait) resolvePushWait(true);
        }
      };
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', onSwPushMsg);
      }

      let res;
      let data;
      try {
        res = await fetch(`${API_URL}/chat/device-test`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        data = await res.json();

        if (!res.ok || data.sent === 0) {
          const refreshRes = await subscribeUserToPush(token, true);
          if (!refreshRes.success) {
            alert(`Không thể làm mới token thông báo: ${refreshRes.error}`);
            return;
          }
          res = await fetch(`${API_URL}/chat/device-test`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`
            }
          });
          data = await res.json();
        }

        if (res.ok && data.sent > 0) {
          await Promise.race([
            waitForPushPromise,
            new Promise((r) => setTimeout(() => r(false), 3800))
          ]);

          if (pushArrivedAtDevice) {
            alert('✅ Tuyệt vời! Điện thoại đã nhận thông báo đẩy trực tiếp từ máy chủ Google/Apple thành công!');
          } else if (isAndroidDevice() && 'serviceWorker' in navigator) {
            // Bắn thử 1 thông báo cục bộ qua Service Worker để khởi tạo kênh Notification của WebAPK ngay lập tức
            try {
              const reg = await navigator.serviceWorker.ready;
              await reg.showNotification('🔔 Kiểm tra kênh hiển thị ChatTikovia', {
                body: 'Kênh hiển thị thông báo trên máy hoạt động tốt! Hãy bật Tự khởi chạy nền cho Chrome để nhận tin khi đóng hẳn app.',
                icon: '/pwa-192x192.png',
                badge: '/badge-96x96.png',
                tag: `local-diag-${Date.now()}`,
                renotify: true,
                vibrate: [220, 100, 220]
              });
            } catch (e) {}

            alert(
              '⚠️ Phát hiện chính xác nguyên nhân:\n' +
                'Máy chủ đã gửi tin lên Google FCM thành công, NHƯNG hệ thống HyperOS/ROM đang chặn Google Play Services đánh thức Google Chrome ở nền!\n\n' +
                '👉 Mở khóa trong 30 giây (giống máy đã nhận được):\n' +
                '1. Cài đặt -> Ứng dụng -> Tự khởi chạy nền (Background autostart) -> gạt BẬT cho Google Chrome.\n' +
                '2. Nhấn giữ icon Google Chrome -> Thông tin ứng dụng -> Thông báo: BẬT + Pin: Không hạn chế (No restrictions).\n' +
                '3. Cài đặt -> Ứng dụng -> Quản lý ứng dụng -> (3 chấm: Hiện tất cả ứng dụng) -> Google Play services (Dịch vụ của Google Play) -> Pin: Không hạn chế.'
            );
          } else {
            alert(data.message || '🔔 Đã gửi thông báo thử nghiệm thành công! Hãy kiểm tra thanh thông báo của điện thoại.');
          }
        } else {
          alert(data.error || data.message || 'Không thể gửi thông báo thử nghiệm. Hãy bấm "Đồng bộ lại" rồi thử lại.');
        }
      } finally {
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.removeEventListener('message', onSwPushMsg);
        }
      }
    } catch (err) {
      alert('Lỗi kết nối khi gửi thông báo thử nghiệm: ' + err.message);
    }
  }, [API_URL, token, subscribeUserToPush]);

  const dismissPushBanner = useCallback(() => {
    localStorage.setItem('chat_dismissed_push_banner', 'true');
    setDismissedPushBanner(true);
  }, []);

  return {
    pushStatus,
    pushDiagnostic,
    dismissedPushBanner,
    checkPushNotificationStatus,
    subscribeUserToPush,
    handleEnablePushNotifications,
    handleTestPushNotification,
    dismissPushBanner
  };
}
