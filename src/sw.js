import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';

// Dọn dẹp cache cũ và Precache các tài nguyên tĩnh được liệt kê bởi Vite
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Kích hoạt Service Worker mới ngay lập tức
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await clients.claim();
      const windowClients = await clients.matchAll({ type: 'window' }).catch(() => []);
      for (const client of windowClients) {
        if (typeof client.navigate === 'function' && client.url) {
          await client.navigate(client.url).catch(() => {});
        }
      }
    })()
  );
});

// Huy hiệu đơn sắc (trắng trên nền trong suốt) cho thanh trạng thái Android — dùng icon màu sẽ bị hiển thị thành ô vuông trắng
const STATUS_BAR_BADGE = '/badge-96x96.png';
const APP_ICON = '/pwa-192x192.png';
const NAV_INTENT_CACHE = 'chattikovia-nav-intent-v1';
const NAV_INTENT_KEY = '/__open_conversation__';

// Theo dõi các cửa sổ ứng dụng đã mở khóa âm thanh thành công (đã có cử chỉ chạm).
// Nếu cửa sổ vừa mở lên mà người dùng chưa chạm vào màn hình (trình duyệt chặn tự phát âm trong trang),
// Service Worker sẽ chủ động hiển thị thông báo hệ thống để điện thoại/máy tính VẪN PHÁT TIẾNG CHUÔNG 100%!
const audioUnlockedClientIds = new Set();
let lastIncomingCallShownAt = 0;

// iOS / Safari / Home Screen WebClip không hỗ trợ actions/vibrate/requireInteraction và luôn bắt buộc hiển thị thông báo trên mọi gói Push
function isAppleWebKitPush() {
  const ua = (self.navigator && self.navigator.userAgent) || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return (
    /AppleWebKit/i.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR|SamsungBrowser|Android/i.test(ua)
  );
}

async function closeExistingIncomingCallNotifications() {
  const allNotifications = await self.registration.getNotifications().catch(() => []);
  allNotifications.forEach((n) => {
    if (
      n.tag === 'incoming-call' ||
      (typeof n.tag === 'string' && n.tag.startsWith('incoming-call-')) ||
      n.data?.type === 'incoming-call'
    ) {
      n.close();
    }
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveNavigationIntent(conversationId) {
  if (!conversationId || !('caches' in self)) return;
  try {
    const cache = await caches.open(NAV_INTENT_CACHE);
    const body = JSON.stringify({ conversationId, ts: Date.now() });
    await cache.put(
      NAV_INTENT_KEY,
      new Response(body, { headers: { 'Content-Type': 'application/json' } })
    );
  } catch (e) {}
}

// Lắng nghe sự kiện push từ máy chủ thông báo đẩy (Apple APNs / Google FCM)
self.addEventListener('push', (event) => {
  const fallbackShow = () => {
    const apple = isAppleWebKitPush();
    return self.registration.showNotification('ChatTikovia', {
      body: 'Bạn có tin nhắn mới',
      icon: APP_ICON,
      ...(apple ? {} : { badge: STATUS_BAR_BADGE, vibrate: [200, 100, 200], renotify: true, silent: false }),
      tag: `msg-fallback-${Date.now()}`,
      data: { url: '/' }
    });
  };

  if (!event.data) {
    event.waitUntil(fallbackShow());
    return;
  }

  let data;
  try {
    data = event.data.json();
  } catch (err) {
    // Payload không phải JSON → vẫn bắt buộc hiển thị thông báo (yêu cầu userVisibleOnly của iOS WebKit)
    event.waitUntil(fallbackShow());
    return;
  }

  event.waitUntil(handlePushPayload(data).catch(() => fallbackShow()));
});

async function handlePushPayload(data) {
  const apple = isAppleWebKitPush();
  const title = data.title || 'ChatTikovia';
  const pushConvId = data.conversationId || data.data?.conversationId || null;
  const messageId = data.data?.messageId || data.messageId || null;

  // Cập nhật hoặc xoá con số trên biểu tượng ứng dụng (iOS 16.4+ / Android) ngay cả khi ứng dụng đang đóng
  const rawBadge = Number(data.badgeCount);
  if ('setAppBadge' in self.navigator) {
    if (data.type === 'message-recalled' && Number.isFinite(rawBadge) && rawBadge <= 0) {
      if ('clearAppBadge' in self.navigator) {
        self.navigator.clearAppBadge().catch(() => {});
      } else {
        self.navigator.setAppBadge(0).catch(() => {});
      }
    } else {
      const badgeCount = rawBadge > 0 ? rawBadge : 1;
      self.navigator.setAppBadge(badgeCount).catch(() => {});
    }
  }

  // 1. Khi đối phương GỠ / THU HỒI tin nhắn -> Xoá ngay thông báo chứa nội dung cũ trên màn hình khoá điện thoại
  if (data.type === 'message-recalled') {
    const allNotifications = await self.registration.getNotifications().catch(() => []);
    let rebuiltGroupOptions = null;
    let rebuiltGroupTitle = title;

    for (const n of allNotifications) {
      const nData = n.data || {};
      const ids = Array.isArray(nData.messageIds) ? nData.messageIds : [];
      const lines = Array.isArray(nData.lines) ? nData.lines : [];
      const isDirectMatch =
        (messageId && (n.tag === `msg-${messageId}` || nData.messageId === messageId)) ||
        (messageId && ids.includes(messageId));

      if (!isDirectMatch) continue;

      // Nếu thông báo gộp trên Android còn các tin chưa đọc khác trong cùng phòng chat -> giữ lại các tin còn lại
      if (!apple && pushConvId && nData.conversationId === pushConvId && ids.length > 1 && messageId) {
        const idx = ids.indexOf(messageId);
        const nextIds = ids.filter((id) => id !== messageId);
        // lines chỉ giữ tối đa 5 dòng cuối tương ứng với đuôi của ids
        const lineOffset = ids.length - lines.length;
        const lineIdx = idx - lineOffset;
        const nextLines = lineIdx >= 0 ? lines.filter((_, i) => i !== lineIdx) : lines;
        const nextCount = Math.max(nextIds.length, (Number(nData.count) || 2) - 1);

        if (nextIds.length > 0 && nextLines.length > 0) {
          rebuiltGroupTitle =
            nextCount > 1 ? `${title} (${nextCount} tin nhắn mới)` : title;
          rebuiltGroupOptions = {
            body: nextCount > 1 ? nextLines.join('\n') : nextLines[nextLines.length - 1],
            icon: APP_ICON,
            badge: STATUS_BAR_BADGE,
            tag: `conv-${pushConvId}-${Date.now()}`,
            silent: true,
            renotify: false,
            data: {
              ...nData,
              messageId: nextIds[nextIds.length - 1],
              messageIds: nextIds,
              lines: nextLines,
              count: nextCount
            }
          };
        }
      }

      n.close();
    }

    if (rebuiltGroupOptions) {
      await self.registration.showNotification(rebuiltGroupTitle, rebuiltGroupOptions);
    } else {
      // Đáp ứng quy tắc bắt buộc userVisibleOnly: true của trình duyệt di động mà không gây rung/chuông,
      // ghi đè nội dung nhạy cảm bằng trạng thái thu hồi rồi tự đóng ngay sau 180ms
      const tempTag = messageId ? `msg-${messageId}` : `recall-${Date.now()}`;
      await self.registration.showNotification(title, {
        body: 'Tin nhắn đã được thu hồi',
        icon: APP_ICON,
        ...(apple ? {} : { badge: STATUS_BAR_BADGE, renotify: false }),
        tag: tempTag,
        silent: true,
        data: {
          url: '/',
          conversationId: pushConvId,
          type: 'message-recalled'
        }
      });
      await delay(180);
      const tempList = await self.registration.getNotifications({ tag: tempTag }).catch(() => []);
      tempList.forEach((n) => n.close());
    }

    await notifyOpenClients(data);
    return;
  }

  // 2. Nếu người gọi tắt máy khi chưa bắt máy -> Đóng ngay mọi thông báo đang đổ chuông trên màn hình khóa
  if (data.type === 'call-ended') {
    lastIncomingCallShownAt = 0;
    await closeExistingIncomingCallNotifications();

    await self.registration.showNotification(title || '📞 Cuộc gọi nhỡ', {
      body: data.body || 'Cuộc gọi đến đã kết thúc',
      icon: APP_ICON,
      ...(apple ? {} : { badge: STATUS_BAR_BADGE, renotify: true, vibrate: [150, 80, 150], silent: false }),
      tag: `missed-call-${Date.now()}`,
      data: {
        url: data.url || '/',
        conversationId: pushConvId,
        type: 'missed-call'
      }
    });
    await notifyOpenClients(data);
    return;
  }

  const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

  let safeIcon = data.icon || APP_ICON;
  const uploadsIdx = typeof safeIcon === 'string' ? safeIcon.indexOf('/api/uploads/') : -1;
  if (typeof safeIcon !== 'string' || safeIcon.includes('dicebear.com') || safeIcon.toLowerCase().endsWith('.svg')) {
    safeIcon = APP_ICON;
  } else if (uploadsIdx !== -1) {
    safeIcon = `${apiBase}${safeIcon.slice(uploadsIdx)}`;
  } else if (!safeIcon.startsWith('https://') && !safeIcon.startsWith('/')) {
    safeIcon = APP_ICON;
  }

  // Ảnh xem trước chỉ chấp nhận từ máy chủ API nội bộ
  let safeImage;
  if (typeof data.image === 'string' && data.image.startsWith(`${apiBase}/api/uploads/`)) {
    safeImage = data.image;
  }

  const msgType = data.type || data.data?.type || (data.isCall ? 'incoming-call' : 'message');
  const isCall = Boolean(data.isCall || msgType === 'incoming-call');
  const isOtp = msgType === 'password-reset-otp';
  const isChatMessage = msgType === 'message' && Boolean(pushConvId) && !isCall && !isOtp;
  const shouldGroup = isChatMessage && !data.isMention && !apple;

  // Android / máy tính: chỉ nhường cho trang tự phát chuông khi cửa sổ ĐANG hiển thị trước mặt VÀ đã mở khoá âm thanh thành công.
  // Với mã OTP khôi phục mật khẩu (isOtp) và kiểm tra thiết bị (device-test): LUÔN bật thông báo hệ thống để người dùng thấy rõ mã 6 số.
  // Với cuộc gọi đến (isCall): luôn hiển thị banner + rung mạnh ở nhịp đầu tiên (ringPulse = 0) hoặc khi trang đang ẩn/chưa mở khoá tiếng;
  // chỉ bỏ qua các nhịp nhắc sau (ringPulse > 0) nếu người dùng đang nhìn trực tiếp màn hình cuộc gọi đến đang reo trên Android/PC.
  if (!apple && data.tag !== 'device-test' && !isOtp) {
    const windowClients = await clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .catch(() => []);
    const hasActiveSoundCapableClient = windowClients.some(
      (c) => c.focused === true && c.visibilityState === 'visible' && audioUnlockedClientIds.has(c.id)
    );
    if (hasActiveSoundCapableClient && (!isCall || Number(data.ringPulse) > 0)) {
      await notifyOpenClients(data);
      return;
    }
    if (isCall && Date.now() - lastIncomingCallShownAt < 2600 && windowClients.length > 0) {
      await notifyOpenClients(data);
      return;
    }
  }

  let finalTitle = title;
  let finalBody = data.body || 'Bạn có tin nhắn mới';
  let notificationTag;
  let groupedMessageIds = messageId ? [messageId] : [];
  let groupedLines = [];
  let groupedCount = 1;

  if (isCall) {
    lastIncomingCallShownAt = Date.now();
    await closeExistingIncomingCallNotifications();
    notificationTag = `incoming-call-${Date.now()}`;
  } else if (isOtp) {
    notificationTag = `otp-${Date.now()}`;
  } else if (data.tag === 'device-test') {
    notificationTag = `device-test-${Date.now()}`;
  } else if (shouldGroup) {
    // Gộp các tin nhắn chưa đọc của cùng 1 cuộc trò chuyện vào 1 thẻ thông báo gọn gàng,
    // NHƯNG đóng thẻ cũ rồi đăng thẻ mới với tag mới (conv-id-timestamp) để Android 15/16/17 & Xiaomi HyperOS
    // LUÔN phát tiếng chuông cho mỗi tin nhắn mới (tránh bị hệ điều hành coi là cập nhật ngầm không phát tiếng!)
    const line = data.groupName && data.senderName ? `${data.senderName}: ${finalBody}` : finalBody;
    const allExisting = await self.registration.getNotifications().catch(() => []);
    const convExisting = allExisting.filter(
      (n) => n.data?.conversationId === pushConvId && n.data?.type === 'message'
    );
    // Nếu thông báo của đúng messageId này vừa được SHOW_LOCAL_NOTIFICATION bật trước đó vài chục ms thì bỏ qua tránh kêu 2 lần
    if (
      messageId &&
      convExisting.some(
        (n) =>
          n.data?.messageId === messageId ||
          (Array.isArray(n.data?.messageIds) && n.data.messageIds.includes(messageId))
      )
    ) {
      await notifyOpenClients(data);
      return;
    }
    const prev = convExisting[convExisting.length - 1]?.data || {};
    groupedCount = (Number(prev.count) || 0) + 1;
    groupedLines = [...(Array.isArray(prev.lines) ? prev.lines : []), line].slice(-5);
    groupedMessageIds = [...(Array.isArray(prev.messageIds) ? prev.messageIds : []), messageId]
      .filter(Boolean)
      .slice(-50);
    const baseTitle = data.groupName || data.senderName || title;
    finalTitle = groupedCount > 1 ? `${baseTitle} (${groupedCount} tin nhắn mới)` : title;
    finalBody = groupedCount > 1 ? groupedLines.join('\n') : finalBody;

    convExisting.forEach((n) => n.close());
    notificationTag = `conv-${pushConvId}-${Date.now()}`;
  } else {
    notificationTag = `msg-${messageId || data.timestamp || Date.now()}`;
  }

  const baseData = {
    url: data.url || data.data?.url || '/',
    conversationId: pushConvId,
    messageId,
    messageIds: groupedMessageIds,
    lines: groupedLines,
    count: groupedCount,
    type: isCall ? 'incoming-call' : msgType
  };

  // Trên iOS WebKit: chỉ truyền đúng các trường chuẩn tối giản (KHÔNG truyền silent/actions/vibrate/timestamp)
  // để iOS luôn kích hoạt UNNotificationSound.default theo cài đặt Thông báo của máy!
  const options = apple
    ? {
        body: finalBody,
        icon: APP_ICON,
        tag: notificationTag,
        data: baseData
      }
    : {
        body: finalBody,
        icon: safeIcon,
        badge: STATUS_BAR_BADGE,
        ...(safeImage ? { image: safeImage } : {}),
        dir: 'ltr',
        lang: 'vi',
        timestamp: data.timestamp || Date.now(),
        silent: false,
        renotify: true,
        vibrate: isCall ? [600, 250, 600, 250, 600, 250, 600] : [250, 120, 250],
        tag: notificationTag,
        requireInteraction: isCall || isOtp,
        actions: isCall
          ? [
              { action: 'answer', title: '📞 Trả lời' },
              { action: 'dismiss', title: 'Từ chối' }
            ]
          : isChatMessage
            ? [{ action: 'open', title: '💬 Xem tin nhắn' }]
            : [],
        data: baseData
      };

  try {
    await self.registration.showNotification(finalTitle, options);
  } catch (e) {
    await self.registration.showNotification(finalTitle, {
      body: finalBody,
      icon: APP_ICON,
      tag: notificationTag,
      silent: false,
      data: baseData
    });
  }

  await notifyOpenClients(data);
}

function notifyOpenClients(data) {
  return clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((windowClients) => {
      windowClients.forEach((client) => {
        client.postMessage({
          type: 'SW_PUSH_RECEIVED',
          payload: data
        });
      });
    })
    .catch(() => {});
}

// Tự động gia hạn đăng ký Push nếu trình duyệt hoặc hệ điều hành di động xoay vòng Endpoint
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let newSub = event.newSubscription || null;
        if (!newSub) {
          const options = event.oldSubscription?.options;
          if (options && options.applicationServerKey) {
            newSub = await self.registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: options.applicationServerKey
            });
          }
        }
        if (!newSub) return;
        const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
        windowClients.forEach((client) => {
          client.postMessage({
            type: 'PUSH_SUBSCRIPTION_CHANGED',
            subscription: newSub.toJSON ? newSub.toJSON() : newSub
          });
        });
      } catch (e) {}
    })()
  );
});

// Dọn dẹp các thông báo cũ trên thanh trạng thái điện thoại khi người dùng mở xem cuộc trò chuyện hoặc khi tin nhắn bị thu hồi
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CLIENT_AUDIO_UNLOCKED') {
    if (event.source && event.source.id) {
      audioUnlockedClientIds.add(event.source.id);
    }
    return;
  }
  if (event.data?.type === 'CLIENT_AUDIO_LOCKED') {
    if (event.source && event.source.id) {
      audioUnlockedClientIds.delete(event.source.id);
    }
    return;
  }
  if (event.data?.type === 'CLEAR_CONVERSATION_NOTIFICATIONS') {
    const targetConvId = event.data.conversationId;
    const task = self.registration
      .getNotifications()
      .then((notifications) => {
        notifications.forEach((n) => {
          if (n.tag === 'incoming-call' || (typeof n.tag === 'string' && n.tag.startsWith('incoming-call-'))) {
            return;
          }
          if (!targetConvId || n.data?.conversationId === targetConvId) {
            n.close();
          }
        });
      })
      .catch(() => {});
    if (event.waitUntil) event.waitUntil(task);
  } else if (event.data?.type === 'CLEAR_MESSAGE_NOTIFICATION' && event.data.messageId) {
    const targetId = event.data.messageId;
    const task = self.registration
      .getNotifications()
      .then((notifications) => {
        notifications.forEach((n) => {
          const ids = Array.isArray(n.data?.messageIds) ? n.data.messageIds : [];
          if (n.tag === `msg-${targetId}` || n.data?.messageId === targetId || ids.includes(targetId)) {
            n.close();
          }
        });
      })
      .catch(() => {});
    if (event.waitUntil) event.waitUntil(task);
  } else if (event.data?.type === 'CLEAR_INCOMING_CALL_NOTIFICATIONS') {
    lastIncomingCallShownAt = 0;
    const task = closeExistingIncomingCallNotifications();
    if (event.waitUntil) event.waitUntil(task);
  } else if (event.data?.type === 'SHOW_INCOMING_CALL_NOTIFICATION' && event.data.title) {
    if (Date.now() - lastIncomingCallShownAt < 2600) {
      return;
    }
    lastIncomingCallShownAt = Date.now();
    const apple = isAppleWebKitPush();
    const { title, body, conversationId } = event.data;
    const callTag = `incoming-call-${Date.now()}`;
    const callData = {
      url: '/',
      conversationId: conversationId || null,
      type: 'incoming-call'
    };
    const callOptions = apple
      ? {
          body: body || 'Đang gọi cho bạn... Chạm để trả lời',
          icon: APP_ICON,
          tag: callTag,
          data: callData
        }
      : {
          body: body || 'Đang gọi cho bạn... Chạm để trả lời',
          icon: APP_ICON,
          badge: STATUS_BAR_BADGE,
          tag: callTag,
          silent: false,
          renotify: true,
          requireInteraction: true,
          vibrate: [600, 250, 600, 250, 600, 250, 600],
          actions: [
            { action: 'answer', title: '📞 Trả lời' },
            { action: 'dismiss', title: 'Từ chối' }
          ],
          data: callData
        };
    const task = closeExistingIncomingCallNotifications()
      .then(() => self.registration.showNotification(title, callOptions))
      .catch(() => {});
    if (event.waitUntil) event.waitUntil(task);
  } else if (event.data?.type === 'SHOW_LOCAL_NOTIFICATION' && event.data.title) {
    const { title, body, conversationId, messageId, tag } = event.data;
    const apple = isAppleWebKitPush();
    const task = (async () => {
      const existing = await self.registration.getNotifications().catch(() => []);
      // Nếu gói Web Push từ FCM/APNs đã kịp hiển thị đúng messageId này rồi thì bỏ qua để không bao giờ kêu 2 lần
      if (
        messageId &&
        existing.some(
          (n) =>
            n.data?.messageId === messageId ||
            (Array.isArray(n.data?.messageIds) && n.data.messageIds.includes(messageId))
        )
      ) {
        return;
      }

      const convExisting = conversationId
        ? existing.filter((n) => n.data?.conversationId === conversationId && n.data?.type === 'message')
        : [];
      const prev = convExisting[convExisting.length - 1]?.data || {};
      const nextCount = conversationId && !apple ? (Number(prev.count) || 0) + 1 : 1;
      const cleanLine = body || 'Bạn có tin nhắn mới';
      const nextLines =
        conversationId && !apple
          ? [...(Array.isArray(prev.lines) ? prev.lines : []), cleanLine].slice(-5)
          : [cleanLine];
      const nextIds = [...(Array.isArray(prev.messageIds) ? prev.messageIds : []), messageId]
        .filter(Boolean)
        .slice(-50);

      if (!apple && convExisting.length > 0) {
        convExisting.forEach((n) => n.close());
      }

      const finalTitle = !apple && nextCount > 1 ? `${title} (${nextCount} tin nhắn mới)` : title;
      const finalBody = !apple && nextCount > 1 ? nextLines.join('\n') : cleanLine;
      const finalTag = tag || `conv-${conversationId || 'msg'}-${Date.now()}`;
      const notifData = {
        url: '/',
        conversationId: conversationId || null,
        messageId: messageId || null,
        messageIds: nextIds,
        lines: nextLines,
        count: nextCount,
        type: 'message'
      };

      const notifOptions = apple
        ? {
            body: finalBody,
            icon: APP_ICON,
            tag: finalTag,
            data: notifData
          }
        : {
            body: finalBody,
            icon: APP_ICON,
            badge: STATUS_BAR_BADGE,
            tag: finalTag,
            silent: false,
            renotify: true,
            vibrate: [250, 120, 250],
            data: notifData
          };

      await self.registration.showNotification(finalTitle, notifOptions);
    })().catch(() => {});
    if (event.waitUntil) event.waitUntil(task);
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    lastIncomingCallShownAt = 0;
    event.waitUntil(
      Promise.all([
        closeExistingIncomingCallNotifications(),
        clients
          .matchAll({ type: 'window', includeUncontrolled: true })
          .then((windowClients) => {
            windowClients.forEach((client) => {
              client.postMessage({ type: 'DECLINE_INCOMING_CALL' });
            });
          })
          .catch(() => {})
      ])
    );
    return;
  }

  const notificationData = event.notification.data || {};
  const conversationId = notificationData.conversationId;

  // Tự động đóng tất cả các thông báo khác cùng thuộc cuộc hội thoại vừa bấm
  const closeSiblings = conversationId
    ? self.registration
        .getNotifications()
        .then((notifications) => {
          notifications.forEach((n) => {
            if (n.data?.conversationId === conversationId) {
              n.close();
            }
          });
        })
        .catch(() => {})
    : Promise.resolve();

  // Chỉ cho phép mở đường dẫn nội bộ của ứng dụng (chống chuyển hướng ra trang ngoài qua dữ liệu thông báo)
  let urlObj;
  try {
    urlObj = new URL(notificationData.url || '/', self.location.origin);
  } catch (e) {
    urlObj = new URL('/', self.location.origin);
  }
  if (urlObj.origin !== self.location.origin) {
    urlObj = new URL('/', self.location.origin);
  }
  if (conversationId) {
    urlObj.searchParams.set('convId', conversationId);
  }
  const urlToOpen = urlObj.href;

  const openAndSwitch = async () => {
    // Lưu ý định mở phòng chat vào Cache Storage dùng chung để iPhone PWA luôn đọc được
    // ngay cả khi iOS Standalone cắt bỏ tham số ?convId trên URL lúc khởi động lạnh
    if (conversationId) {
      await saveNavigationIntent(conversationId);
    }

    const windowClients = await clients
      .matchAll({
        type: 'window',
        includeUncontrolled: true
      })
      .catch(() => []);

    const existingClient = windowClients.find((c) => 'focus' in c) || windowClients[0];
    if (existingClient) {
      const focused =
        typeof existingClient.focus === 'function'
          ? await existingClient.focus().catch(() => existingClient)
          : existingClient;
      const target = focused || existingClient;
      if (conversationId && target) {
        target.postMessage({
          type: 'SWITCH_CONVERSATION',
          conversationId
        });
        // Gửi lặp lại sau 450ms phòng trường hợp tiến trình WebKit trên iOS vừa rã đông từ nền
        await delay(450);
        target.postMessage({
          type: 'SWITCH_CONVERSATION',
          conversationId
        });
      }
      return;
    }

    if (clients.openWindow) {
      const openedClient = await clients.openWindow(urlToOpen).catch(() => null);
      if (openedClient && conversationId) {
        await delay(500);
        openedClient.postMessage({
          type: 'SWITCH_CONVERSATION',
          conversationId
        });
      }
    }
  };

  event.waitUntil(Promise.all([closeSiblings, openAndSwitch()]));
});
