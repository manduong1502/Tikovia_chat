import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import io from 'socket.io-client';
import Auth from './components/Auth';
import Sidebar from './components/Sidebar';
import ChatWindow from './components/ChatWindow';
import RightSidebar from './components/RightSidebar';
import VideoCall from './components/VideoCall';
import NetworkBanner from './components/NetworkBanner';
import ContactsView from './components/ContactsView';
import Lightbox from './components/Lightbox';
import DeleteConversationModal from './components/DeleteConversationModal';
import { DEFAULT_CATEGORY_TAGS } from './components/CategoryTagsModal';
import BottomNav from './components/BottomNav';
import { useRegisterSW } from 'virtual:pwa-register/react';

// Hooks
import useAuth from './hooks/useAuth';
import useCall from './hooks/useCall';
import usePushNotification from './hooks/usePushNotification';
import { initAudioUnlock, playNotificationChime } from './utils/sound';

const ProfileView = React.lazy(() => import('./components/ProfileView'));
const TasksView = React.lazy(() => import('./components/TasksView'));
const AdminUsersView = React.lazy(() => import('./components/AdminUsersView'));

function sortConversationsWithPins(list) {
  return [...list].sort((a, b) => {
    if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
      return a.isPinned ? -1 : 1;
    }
    if (a.isPinned && b.isPinned) {
      const pa = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
      const pb = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
      if (pb !== pa) return pb - pa;
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

function isSameMessageSnapshot(a, b) {
  if (a === b) return true;
  if (!a || !b || a.id !== b.id) return false;
  if (
    a.content !== b.content ||
    a.isRecalled !== b.isRecalled ||
    a.isPinned !== b.isPinned ||
    a.pinnedAt !== b.pinnedAt ||
    a.updatedAt !== b.updatedAt ||
    a.metadata !== b.metadata ||
    a.status !== b.status ||
    (a.replyTo?.id || null) !== (b.replyTo?.id || null) ||
    Array.isArray(a.reactions) !== Array.isArray(b.reactions)
  ) {
    return false;
  }
  const ra = a.reactions;
  const rb = b.reactions;
  const la = Array.isArray(ra) ? ra.length : 0;
  const lb = Array.isArray(rb) ? rb.length : 0;
  if (la !== lb) return false;
  for (let i = 0; i < la; i++) {
    if (ra[i]?.id !== rb[i]?.id || ra[i]?.type !== rb[i]?.type) return false;
  }
  return true;
}

/**
 * Đối chiếu danh sách tin mới tải về với danh sách đang có trong bộ nhớ:
 * - Tái sử dụng đúng tham chiếu object của các tin không đổi để React.memo(MessageItem) không vẽ lại thừa.
 * - Giữ nguyên lịch sử cũ phía trên nếu người dùng đã cuộn lên xem tin cũ.
 * - Trả về chính mảng `prev` (0 re-render) nếu không có bất kỳ thay đổi nào.
 */
function reconcileLatestMessages(prev, incomingList) {
  if (!Array.isArray(incomingList)) return prev;
  if (!Array.isArray(prev) || prev.length === 0) return incomingList;
  if (incomingList.length === 0) return incomingList;

  const prevById = new Map();
  for (let i = 0; i < prev.length; i++) {
    const m = prev[i];
    if (m?.id) prevById.set(m.id, m);
  }

  const nextTail = incomingList.map((m) => {
    const existing = m?.id ? prevById.get(m.id) : null;
    return existing && isSameMessageSnapshot(existing, m) ? existing : m;
  });

  const firstIncomingId = nextTail[0]?.id;
  const anchorIdx = firstIncomingId ? prev.findIndex((m) => m.id === firstIncomingId) : -1;
  const pendingSending = prev.filter(
    (m) => m.status === 'sending' && !incomingList.some((im) => im.id === m.id)
  );

  const merged =
    anchorIdx > 0
      ? [...prev.slice(0, anchorIdx), ...nextTail, ...pendingSending]
      : [...nextTail, ...pendingSending];

  if (merged.length === prev.length) {
    let allSame = true;
    for (let i = 0; i < merged.length; i++) {
      if (merged[i] !== prev[i]) {
        allSame = false;
        break;
      }
    }
    if (allSame) return prev;
  }
  return merged;
}

export default function App() {
  // Mở khóa AudioContext & HTML5 Audio ngay từ cử chỉ chạm đầu tiên trên điện thoại (iOS/Android)
  useEffect(() => {
    initAudioUnlock();
  }, []);
  // === PWA Service Worker Auto-Update ===
  // Kiểm tra bản mới khi mở lại ứng dụng + định kỳ 30 phút (trước đây 30 giây/lần → tốn pin & dữ liệu di động)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker
  } = useRegisterSW({
    onRegistered(r) {
      if (!r) return;
      r.update();
      let lastCheck = Date.now();
      const checkForUpdate = () => {
        if (Date.now() - lastCheck < 15 * 1000) return;
        lastCheck = Date.now();
        r.update().catch(() => { });
      };
      setInterval(checkForUpdate, 15 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
    }
  });

  useEffect(() => {
    if (needRefresh) {
      updateServiceWorker(true);
    }
  }, [needRefresh, updateServiceWorker]);

  // Khi có phiên bản Service Worker mới: tự tải lại ngay lập tức nếu người dùng KHÔNG đang trong cuộc gọi và KHÔNG đang gõ chữ,
  // khắc phục triệt để tình trạng iPhone Home Screen PWA bị kẹt chạy mã JS cũ từ Workbox Precache!
  const callStateRef = useRef('idle');
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let refreshing = false;
    let pendingReload = false;

    const isBusyTyping = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = (el.tagName || '').toUpperCase();
      return (tag === 'TEXTAREA' || tag === 'INPUT') && Boolean(el.value && el.value.trim());
    };

    const reloadNow = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    const tryDeferredReload = () => {
      if (!pendingReload || refreshing) return;
      if (callStateRef.current === 'idle' && (!isBusyTyping() || document.visibilityState === 'hidden')) {
        reloadNow();
      }
    };

    const handleControllerChange = () => {
      if (refreshing) return;
      if (callStateRef.current === 'idle' && !isBusyTyping()) {
        reloadNow();
      } else {
        pendingReload = true;
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    document.addEventListener('visibilitychange', tryDeferredReload);
    window.addEventListener('focusout', tryDeferredReload);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', tryDeferredReload);
      window.removeEventListener('focusout', tryDeferredReload);
    };
  }, []);

  // === Auth Hook ===
  const { user, setUser, token, isOnline, handleAuthSuccess, handleLogout, API_URL } = useAuth();

  // === Core Chat State ===
  const [socket, setSocket] = useState(null);
  const [conversations, setConversations] = useState(() => {
    try {
      const cached = localStorage.getItem('chat_conversations_cache');
      return cached ? JSON.parse(cached) : [];
    } catch (e) {
      return [];
    }
  });
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark';
    localStorage.setItem('theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#f6f8fb' : '#0a0d14');
    }
  }, [theme]);

  // === UI State ===
  const [showRightSidebar, setShowRightSidebar] = useState(false);
  const [mobileActiveView, setMobileActiveView] = useState('list');
  const [showProfile, setShowProfile] = useState(false);
  const [showTasks, setShowTasks] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [pendingTasksCount, setPendingTasksCount] = useState(0);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [activeWallpaper, setActiveWallpaper] = useState('');
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [inAppToast, setInAppToast] = useState(null);
  const lastChimeTimeRef = useRef(0);
  const toastTimeoutRef = useRef(null);
  const notifiedMessageIdsRef = useRef(new Set());

  const recordNotifiedMessageId = useCallback((msgId) => {
    if (!msgId) return false;
    const set = notifiedMessageIdsRef.current;
    if (set.has(msgId)) return true;
    set.add(msgId);
    if (set.size > 200) {
      const first = set.values().next().value;
      set.delete(first);
    }
    return false;
  }, []);

  const triggerSoundAndToast = useCallback((toastData, playSound = true, fallbackNotification = null) => {
    const now = Date.now();
    if (playSound && now - lastChimeTimeRef.current > 900) {
      lastChimeTimeRef.current = now;
      playNotificationChime().then((playedInPage) => {
        // Nếu trang vừa mở/tải lại mà người dùng chưa chạm màn hình khiến Autoplay khoá âm thanh trong trang,
        // nhờ Service Worker bật thông báo hệ thống để hệ điều hành phát tiếng chuông thay thế ngay lập tức!
        if (
          !playedInPage &&
          fallbackNotification?.title &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          'serviceWorker' in navigator &&
          navigator.serviceWorker.controller
        ) {
          navigator.serviceWorker.controller.postMessage({
            type: 'SHOW_LOCAL_NOTIFICATION',
            title: fallbackNotification.title,
            body: fallbackNotification.body,
            conversationId: fallbackNotification.conversationId,
            messageId: fallbackNotification.messageId || null
          });
        }
      });
    }
    if (toastData) {
      setInAppToast(toastData);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = setTimeout(() => {
        setInAppToast(null);
      }, 4500);
    }
  }, []);

  // === Last Read Timestamps ===
  const [lastReadTimestamps, setLastReadTimestamps] = useState(() => {
    try {
      const saved = localStorage.getItem('chat_last_read_timestamps');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  // === Offline Outbox ===
  const [offlineOutbox, setOfflineOutbox] = useState(() => {
    try {
      const saved = localStorage.getItem('chat_offline_outbox');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const offlineOutboxRef = useRef(offlineOutbox);
  useEffect(() => {
    offlineOutboxRef.current = offlineOutbox;
    try {
      localStorage.setItem('chat_offline_outbox', JSON.stringify(offlineOutbox));
    } catch (e) { }
  }, [offlineOutbox]);

  // === Call Hook ===
  const {
    callState, setCallState, callInfo, setCallInfo,
    localStream, setLocalStream, remoteStream, setRemoteStream,
    peerInstance, setPeerInstance, remoteAudioRef, handleStartCall
  } = useCall();

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  // === Push Notification Hook ===
  const {
    pushStatus,
    pushDiagnostic,
    dismissedPushBanner,
    checkPushNotificationStatus,
    handleEnablePushNotifications,
    handleTestPushNotification,
    dismissPushBanner
  } = usePushNotification(token, socket);

  // === Refs ===
  const activeConversationRef = useRef(null);
  const conversationsRef = useRef(conversations);
  const mobileActiveViewRef = useRef(mobileActiveView);
  const messagesRef = useRef(messages);
  const messagesCacheRef = useRef(new Map());
  const hasMoreMessagesRef = useRef(hasMoreMessages);
  const loadingOlderRef = useRef(false);
  const sessionExpiredRef = useRef(() => { });
  const isLoggingOutRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
    const convId = activeConversationRef.current?.id;
    if (convId && Array.isArray(messages)) {
      const cache = messagesCacheRef.current;
      cache.delete(convId);
      cache.set(convId, messages.slice(-80));
      if (cache.size > 18) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
      }
    }
  }, [messages]);
  useEffect(() => {
    hasMoreMessagesRef.current = hasMoreMessages;
  }, [hasMoreMessages]);

  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Gom nhóm ghi lastReadTimestamps xuống localStorage (tránh chặn đồng bộ luồng chính mỗi khi nhận tin nhắn / chuyển phòng)
  useEffect(() => {
    if (!token) return undefined;
    const writeReadCache = () => {
      try {
        localStorage.setItem('chat_last_read_timestamps', JSON.stringify(lastReadTimestamps));
      } catch (e) { }
    };
    const timer = setTimeout(writeReadCache, 1500);
    const flushOnHide = () => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(timer);
        writeReadCache();
      }
    };
    document.addEventListener('visibilitychange', flushOnHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', flushOnHide);
    };
  }, [lastReadTimestamps, token]);

  // Lưu bộ nhớ đệm danh sách hội thoại (để mở app hiện ngay) theo kiểu gom nhóm:
  // ghi 1 lần sau 1,2 giây yên lặng hoặc ngay khi ứng dụng bị ẩn, thay vì ghi đồng bộ ở MỖI tin nhắn đến (gây khựng trên điện thoại yếu)
  useEffect(() => {
    if (!token) return undefined;
    const writeCache = () => {
      try {
        localStorage.setItem('chat_conversations_cache', JSON.stringify(conversations));
      } catch (e) { }
    };
    const timer = setTimeout(writeCache, 1200);
    const flushOnHide = () => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(timer);
        writeCache();
      }
    };
    document.addEventListener('visibilitychange', flushOnHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', flushOnHide);
    };
  }, [conversations, token]);
  useEffect(() => {
    mobileActiveViewRef.current = mobileActiveView;
  }, [mobileActiveView]);

  // === Fetch Functions ===
  const fetchConversations = useCallback(async (overrideToken = null) => {
    const activeToken = typeof overrideToken === 'string' && overrideToken ? overrideToken : token;
    if (!activeToken) return null;
    try {
      const res = await fetch(`${API_URL}/chat/conversations`, {
        headers: { Authorization: `Bearer ${activeToken}` }
      });
      if (res.status === 401) {
        // Chỉ đăng xuất nếu token vừa bị từ chối vẫn là token hiện hành (tránh request cũ vừa bị thay thế khi đổi mật khẩu)
        if (localStorage.getItem('chat_token') === activeToken) {
          sessionExpiredRef.current();
        }
        return null;
      }
      if (res.ok) {
        const data = await res.json();
        setConversations(data);

        if (activeConversationRef.current) {
          const latestActive = data.find((c) => c.id === activeConversationRef.current.id);
          if (latestActive) setActiveConversation(latestActive);
        }

        const onlineIds = [];
        data.forEach((c) => {
          c.members?.forEach((m) => {
            if (m.user?.id !== user?.id && m.user?.status === 'online') {
              onlineIds.push(m.user.id);
            }
          });
        });
        const nextOnline = Array.from(new Set(onlineIds));
        setOnlineUsers((prev) =>
          prev.length === nextOnline.length && nextOnline.every((id) => prev.includes(id)) ? prev : nextOnline
        );
        return data;
      }
    } catch (e) {
      console.error('Lỗi tải danh sách chat:', e);
    }
    return null;
  }, [token, API_URL, user?.id]);

  const fetchGlobalTasksCount = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/tasks`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const count = (data.assignedToMe || []).filter(
          (t) => t.status === 'pending' || t.status === 'in_progress'
        ).length;
        setPendingTasksCount(count);
      }
    } catch (e) {
      console.error('Lỗi lấy số lượng công việc:', e);
    }
  }, [token, API_URL]);

  const fetchGlobalTasksCountRef = useRef(fetchGlobalTasksCount);
  useEffect(() => {
    fetchGlobalTasksCountRef.current = fetchGlobalTasksCount;
  }, [fetchGlobalTasksCount]);

  // === Offline Outbox Sync ===
  const sendOfflineOutbox = useCallback((socketConn) => {
    const currentOutbox = offlineOutboxRef.current;
    if (currentOutbox.length === 0) return;
    currentOutbox.forEach((msg) => {
      socketConn.emit('send-message', msg);
    });
    setOfflineOutbox([]);
  }, []);

  // === Socket.io Initialization ===
  useEffect(() => {
    if (!token || !user) return;

    const socketUrl = API_URL.endsWith('/api') ? API_URL.slice(0, -4) : API_URL;
    const newSocket = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000
    });
    setSocket(newSocket);

    // Phiên đăng nhập bị thu hồi (đổi mật khẩu ở máy khác) hoặc token hết hạn → đăng xuất sạch sẽ thiết bị này
    // (Bỏ qua nếu thiết bị này vừa tự đổi mật khẩu và đã lưu token mới vào localStorage)
    newSocket.on('connect_error', (err) => {
      if (localStorage.getItem('chat_token') !== token) return;
      const msg = String(err?.message || '');
      if (msg.includes('Session revoked') || msg.includes('Invalid token') || msg.includes('Token missing')) {
        sessionExpiredRef.current(msg.includes('Session revoked') ? 'revoked' : 'expired');
      }
    });
    newSocket.on('force-logout', () => {
      if (localStorage.getItem('chat_token') !== token) return;
      sessionExpiredRef.current('revoked');
    });

    newSocket.on('connect', () => {
      newSocket.emit('register-user', user.id);

      fetchConversations();
      fetchGlobalTasksCountRef.current();

      const activeConv = activeConversationRef.current;
      if (activeConv) {
        newSocket.emit('join-conversation', activeConv.id);
        const convIdAtFetch = activeConv.id;
        fetch(`${API_URL}/chat/conversations/${convIdAtFetch}/messages?limit=50`, {
          headers: { Authorization: `Bearer ${token}` }
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (Array.isArray(data) && activeConversationRef.current?.id === convIdAtFetch) {
              setMessages((prev) => reconcileLatestMessages(prev, data));
            }
          })
          .catch(() => { });
      }

      sendOfflineOutbox(newSocket);
    });

    // Lắng nghe tin nhắn mới (Cập nhật state trực tiếp không cần gọi lại fetchConversations)
    newSocket.on('receive-message', (newMessage) => {
      const activeConv = activeConversationRef.current;
      const isSameActiveConv = Boolean(activeConv && activeConv.id === newMessage.conversationId);
      const isChatVisible = window.innerWidth > 768 || mobileActiveViewRef.current === 'chat';
      const isViewingThisConv = Boolean(isSameActiveConv && isChatVisible && document.visibilityState === 'visible');

      // LUÔN cập nhật danh sách tin nhắn nếu đây là phòng đang được giữ trong activeConversation
      // (kể cả khi trên di động người dùng vừa bấm Back ra ngoài danh sách rồi bấm vào lại phòng đó -> không bao giờ bị mất/chậm tin!)
      if (isSameActiveConv) {
        if (isViewingThisConv) {
          const nowIso = new Date().toISOString();
          setLastReadTimestamps((prev) => ({ ...prev, [newMessage.conversationId]: nowIso }));

          // Đồng bộ trạng thái đã đọc lên server khi đang mở xem trực tiếp
          if (newMessage.senderId !== user.id) {
            fetch(`${API_URL}/chat/conversations/${newMessage.conversationId}/read`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` }
            }).catch(() => { });
          }
        }

        setMessages((prev) => {
          if (prev.some((m) => m.id === newMessage.id)) return prev;
          if (newMessage.tempId) {
            const index = prev.findIndex((m) => m.id === newMessage.tempId);
            if (index !== -1) {
              const updated = [...prev];
              updated[index] = { ...newMessage, tempId: undefined };
              return updated;
            }
          }
          const fallbackIndex = prev.findIndex(
            (m) =>
              m.status === 'sending' &&
              m.senderId === newMessage.senderId &&
              m.content === newMessage.content &&
              m.type === newMessage.type
          );
          if (fallbackIndex !== -1) {
            const updated = [...prev];
            updated[fallbackIndex] = { ...newMessage, tempId: undefined };
            return updated;
          }
          return [...prev, newMessage];
        });
      } else if (newMessage.conversationId) {
        // Phòng khác nhận tin nhắn mới -> cập nhật thẳng vào bộ nhớ đệm RAM của phòng đó để khi bấm sang thấy ngay lập tức 0ms!
        const cachedForConv = messagesCacheRef.current.get(newMessage.conversationId);
        if (Array.isArray(cachedForConv) && !cachedForConv.some((m) => m.id === newMessage.id)) {
          messagesCacheRef.current.set(
            newMessage.conversationId,
            [...cachedForConv, newMessage].slice(-80)
          );
        }
      }

      if (newMessage.type === 'task') {
        fetchGlobalTasksCountRef.current();
      }

      const isFromOther = newMessage.senderId !== user.id && newMessage.sender?.id !== user.id;
      const existingConv = conversationsRef.current.find((c) => c.id === newMessage.conversationId);
      const alreadyNotified = recordNotifiedMessageId(newMessage.id);

      if (isViewingThisConv && document.visibilityState === 'visible') {
        setTimeout(() => {
          if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: 'CLEAR_CONVERSATION_NOTIFICATIONS',
              conversationId: newMessage.conversationId
            });
          }
        }, 450);
      }

      if (isFromOther && !existingConv?.isMuted && !alreadyNotified) {
        const senderTitle = existingConv?.isGroup
          ? `${existingConv.name || 'Nhóm chat'} • ${newMessage.sender?.displayName || 'Thành viên'}`
          : newMessage.sender?.displayName || 'Tin nhắn mới';

        let previewBody = newMessage.content || 'Bạn có tin nhắn mới';
        if (newMessage.type === 'image') previewBody = '📷 Đã gửi một hình ảnh';
        else if (newMessage.type === 'file') previewBody = '📁 Đã gửi một tệp đính kèm';
        else if (newMessage.type === 'voice') previewBody = '🎙️ Đã gửi một tin nhắn thoại';
        else if (newMessage.type === 'location') previewBody = '📍 Đã chia sẻ một vị trí';
        else if (newMessage.type === 'sticker') previewBody = '✨ Đã gửi một nhãn dán';
        else if (newMessage.type === 'task') previewBody = `📋 Công việc: ${newMessage.content || ''}`;
        else if (newMessage.type === 'reminder') previewBody = `⏰ Nhắc hẹn: ${newMessage.content || ''}`;

        const notifInfo = {
          title: senderTitle,
          body: previewBody,
          conversationId: newMessage.conversationId,
          messageId: newMessage.id
        };

        triggerSoundAndToast(!isViewingThisConv ? notifInfo : null, true, notifInfo);

        // Dự phòng tự động cho mọi máy Android/ROM China (kể cả khi đã đăng ký FCM nhưng HyperOS đóng băng ngầm GMS/Chrome khi ra màn hình Home):
        // Chờ 950ms cho gói FCM chính thức; nếu FCM bị ROM chặn chưa tới mà Socket nền vẫn sống -> Service Worker tự bật thông báo hệ thống ngay (không bao giờ trùng nhờ khớp messageId)!
        if (
          document.visibilityState === 'hidden' &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          'serviceWorker' in navigator
        ) {
          setTimeout(() => {
            if (navigator.serviceWorker.controller) {
              navigator.serviceWorker.controller.postMessage({
                type: 'SHOW_LOCAL_NOTIFICATION',
                title: senderTitle,
                body: previewBody,
                conversationId: newMessage.conversationId,
                messageId: newMessage.id
              });
            }
          }, 950);
        }
      }

      // Cập nhật danh sách hội thoại ngay tại chỗ (tránh bão HTTP request)
      const existsInList = Boolean(existingConv);
      if (existsInList) {
        setConversations((prev) => {
          const updatedList = prev.map((c) => {
            if (c.id !== newMessage.conversationId) return c;
            return {
              ...c,
              messages: [newMessage],
              updatedAt: newMessage.createdAt || new Date().toISOString(),
              unreadCount: isViewingThisConv
                ? 0
                : isFromOther
                  ? (c.unreadCount || 0) + 1
                  : c.unreadCount || 0,
              lastReadAt: isViewingThisConv ? new Date().toISOString() : c.lastReadAt
            };
          });
          return sortConversationsWithPins(updatedList);
        });
      } else {
        fetchConversations();
      }
    });

    newSocket.on('conversation-updated', () => {
      fetchConversations();
    });

    // Đồng bộ ghim/bỏ ghim cuộc hội thoại giữa các thiết bị của cùng người dùng
    newSocket.on('conversation-pin-sync', ({ conversationId, isPinned, pinnedAt } = {}) => {
      if (!conversationId) return;
      setConversations((prev) =>
        sortConversationsWithPins(
          prev.map((c) => (c.id === conversationId ? { ...c, isPinned: Boolean(isPinned), pinnedAt } : c))
        )
      );
      setActiveConversation((prev) =>
        prev && prev.id === conversationId ? { ...prev, isPinned: Boolean(isPinned), pinnedAt } : prev
      );
    });

    // Đồng bộ xóa cuộc hội thoại ở phía tôi trên các thiết bị khác
    newSocket.on('conversation-deleted-for-me', ({ conversationId } = {}) => {
      if (!conversationId) return;
      messagesCacheRef.current.delete(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversationRef.current?.id === conversationId) {
        activeConversationRef.current = null;
        setActiveConversation(null);
        setMessages([]);
        setShowRightSidebar(false);
        setMobileActiveView('list');
      }
    });

    // Đã đọc trên thiết bị khác (hoặc vừa trả lời) → xoá số chưa đọc + thông báo cũ của cuộc trò chuyện này trên máy hiện tại
    newSocket.on('conversation-read-sync', ({ conversationId, lastReadAt } = {}) => {
      if (!conversationId) return;
      const readIso = lastReadAt || new Date().toISOString();
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0, lastReadAt: readIso } : c))
      );
      setLastReadTimestamps((prev) => ({ ...prev, [conversationId]: readIso }));
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CLEAR_CONVERSATION_NOTIFICATIONS',
          conversationId
        });
      }
    });

    // Cập nhật realtime thời điểm đã đọc của từng thành viên trong phòng để hiển thị ảnh đại diện "Đã xem" kiểu Messenger
    newSocket.on('member-read', ({ conversationId, userId: readerId, lastReadAt } = {}) => {
      if (!conversationId || !readerId || !lastReadAt) return;
      const nextTs = new Date(lastReadAt).getTime();
      if (!nextTs) return;

      const updateConvMembersRead = (conv) => {
        if (!conv || conv.id !== conversationId || !Array.isArray(conv.members)) return conv;
        let changed = false;
        const nextMembers = conv.members.map((m) => {
          if (m.user?.id !== readerId) return m;
          const prevTs = m.lastReadAt ? new Date(m.lastReadAt).getTime() : 0;
          if (prevTs >= nextTs) return m;
          changed = true;
          return { ...m, lastReadAt };
        });
        return changed ? { ...conv, members: nextMembers } : conv;
      };

      setConversations((prev) => prev.map(updateConvMembersRead));
      setActiveConversation((prev) => updateConvMembersRead(prev));
    });

    // Hiển thị mã OTP khôi phục mật khẩu trên thiết bị đang đăng nhập (kèm fallback thông báo hệ thống cho ROM China đang ở màn hình Home)
    newSocket.on('password-reset-otp', ({ code } = {}) => {
      if (!code) return;
      const otpTitle = 'Mã khôi phục mật khẩu ChatTikovia';
      const otpBody = `Mã OTP của bạn là: ${code} (hiệu lực 5 phút). Không chia sẻ mã này.`;
      const otpInfo = {
        title: otpTitle,
        body: otpBody,
        conversationId: null,
        messageId: `otp-${code}`
      };
      triggerSoundAndToast(otpInfo, true, otpInfo);
      if (
        document.visibilityState === 'hidden' &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        'serviceWorker' in navigator
      ) {
        setTimeout(() => {
          if (navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: 'SHOW_LOCAL_NOTIFICATION',
              title: otpTitle,
              body: otpBody,
              conversationId: null,
              messageId: `otp-${code}`
            });
          }
        }, 950);
      }
    });

    newSocket.on('conversation-removed', ({ conversationId } = {}) => {
      if (!conversationId) return;
      messagesCacheRef.current.delete(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      const activeConv = activeConversationRef.current;
      if (activeConv && activeConv.id === conversationId) {
        activeConversationRef.current = null;
        setActiveConversation(null);
        setMessages([]);
        setShowRightSidebar(false);
        setMobileActiveView('list');
      }
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CLEAR_CONVERSATION_NOTIFICATIONS',
          conversationId
        });
      }
      fetchConversations();
    });

    newSocket.on('user-typing', ({ conversationId, userId, displayName, isTyping }) => {
      const activeConv = activeConversationRef.current;
      if (!activeConv || activeConv.id !== conversationId || userId === user.id) return;
      setTypingUsers((prev) => {
        if (isTyping) {
          if (prev.some((u) => u.userId === userId)) return prev;
          return [...prev, { userId, displayName }];
        } else {
          if (!prev.some((u) => u.userId === userId)) return prev;
          return prev.filter((u) => u.userId !== userId);
        }
      });
    });

    // Trạng thái online thay đổi liên tục (mỗi lần ai đó khoá/mở máy) → chỉ cập nhật state khi thật sự khác,
    // tránh vẽ lại toàn bộ giao diện vô ích
    newSocket.on('user-status-changed', ({ userId, status }) => {
      setOnlineUsers((prev) => {
        const isListed = prev.includes(userId);
        if (status === 'online') return isListed ? prev : [...prev, userId];
        return isListed ? prev.filter((id) => id !== userId) : prev;
      });
    });

    newSocket.on('message-pin-toggled', ({ messageId, isPinned, message }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, isPinned, pinnedBy: message.pinnedBy, pinnedAt: message.pinnedAt }
            : m
        )
      );
    });

    newSocket.on('message-pinned', (updatedMsg) => {
      if (!updatedMsg?.id) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === updatedMsg.id
            ? { ...m, isPinned: updatedMsg.isPinned, pinnedBy: updatedMsg.pinnedBy, pinnedAt: updatedMsg.pinnedAt }
            : m
        )
      );
    });

    newSocket.on('message-reaction-updated', ({ messageId, reactions }) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    });

    newSocket.on('message-recalled', ({ messageId, conversationId }) => {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller && messageId) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CLEAR_MESSAGE_NOTIFICATION',
          messageId
        });
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, isRecalled: true, content: null, metadata: null, isPinned: false, pinnedBy: null, pinnedAt: null }
            : m
        )
      );
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          const lastMsg = c.messages?.[0];
          if (lastMsg && lastMsg.id === messageId) {
            return { ...c, messages: [{ ...lastMsg, isRecalled: true, content: null }] };
          }
          return c;
        })
      );
    });

    newSocket.on('message-edited', ({ messageId, conversationId, content }) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, content } : m)));
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          const lastMsg = c.messages?.[0];
          if (lastMsg && lastMsg.id === messageId) {
            return { ...c, messages: [{ ...lastMsg, content }] };
          }
          return c;
        })
      );
    });

    newSocket.on('task-status-updated', ({ taskId, status, assigneeId, assigneeName }) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.type === 'task') {
            try {
              const meta = typeof m.metadata === 'string' ? JSON.parse(m.metadata) : m.metadata;
              if (meta && meta.taskId === taskId) {
                meta.status = status;
                if (assigneeId) {
                  meta.assigneeId = assigneeId;
                  meta.assigneeName = assigneeName;
                }
                return { ...m, metadata: JSON.stringify(meta) };
              }
            } catch (e) { }
          }
          return m;
        })
      );
      fetchGlobalTasksCountRef.current();
    });

    newSocket.on('reminder-trigger', (reminder) => {
      triggerSoundAndToast(
        {
          title: `⏰ Nhắc hẹn: ${reminder.title}`,
          body: `Tạo bởi: ${reminder.creatorName} - Đã đến giờ hẹn!`,
          conversationId: reminder.conversationId
        },
        true
      );
    });

    // Đồng bộ tức thì thẻ phân loại hội thoại giữa các thiết bị của cùng người dùng
    newSocket.on('conversation-tag-sync', ({ conversationId, categoryTagId } = {}) => {
      if (!conversationId) return;
      const normalized = categoryTagId || null;
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, categoryTagId: normalized } : c))
      );
      setActiveConversation((prev) =>
        prev && prev.id === conversationId ? { ...prev, categoryTagId: normalized } : prev
      );
    });

    newSocket.on('user-category-tags-sync', ({ categoryTags: syncedTags } = {}) => {
      if (!Array.isArray(syncedTags) || syncedTags.length === 0) return;
      const validIds = new Set(syncedTags.map((t) => t.id));
      setUser((prev) => {
        if (!prev) return prev;
        const nextUser = { ...prev, categoryTags: syncedTags };
        try {
          localStorage.setItem('chat_user', JSON.stringify(nextUser));
        } catch (e) { }
        return nextUser;
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.categoryTagId && !validIds.has(c.categoryTagId) ? { ...c, categoryTagId: null } : c
        )
      );
      setActiveConversation((prev) =>
        prev && prev.categoryTagId && !validIds.has(prev.categoryTagId)
          ? { ...prev, categoryTagId: null }
          : prev
      );
    });

    return () => {
      newSocket.disconnect();
    };
  }, [token, user?.id, API_URL, fetchConversations, sendOfflineOutbox, triggerSoundAndToast]);

  const [convReopenTick, setConvReopenTick] = useState(0);

  // Mở hoặc chuyển cuộc hội thoại tức thì (nạp ngay từ bộ nhớ đệm RAM 0ms + tin mới nhất ở Sidebar, không bao giờ chậm hay thiếu tin)
  const handleSelectConversation = useCallback((conv) => {
    if (!conv) {
      activeConversationRef.current = null;
      setActiveConversation(null);
      setMessages([]);
      return;
    }
    const prevId = activeConversationRef.current?.id;
    activeConversationRef.current = conv;
    setActiveConversation(conv);

    const previewLatest = conv.messages?.[0] || null;
    if (prevId !== conv.id) {
      let cachedMsgs = messagesCacheRef.current.get(conv.id) || [];
      if (previewLatest?.id && !cachedMsgs.some((m) => m.id === previewLatest.id)) {
        cachedMsgs = [...cachedMsgs, previewLatest];
      }
      messagesRef.current = cachedMsgs;
      setMessages(cachedMsgs);
    } else {
      // Bấm mở lại đúng phòng vừa thoát ra ở danh sách Mobile: đảm bảo chèn ngay tin mới nhất nếu thiếu và kích hoạt đồng bộ đã đọc
      if (previewLatest?.id && !messagesRef.current.some((m) => m.id === previewLatest.id)) {
        setMessages((prev) => (prev.some((m) => m.id === previewLatest.id) ? prev : [...prev, previewLatest]));
      }
      setConvReopenTick((t) => t + 1);
    }
    setShowAdmin(false);
    setShowTasks(false);
    setMobileActiveView('chat');
  }, []);

  // Mở thẳng phòng chat theo ID (dùng khi người dùng chạm vào thông báo đẩy trên iPhone / Android)
  const openConversationById = useCallback(
    async (convId) => {
      if (!convId || !token) return false;
      const activateConv = (conv) => {
        handleSelectConversation(conv);
        setShowProfile(false);
        setShowTasks(false);
        setShowRightSidebar(false);
      };

      const existing = conversationsRef.current.find((c) => c.id === convId);
      if (existing) {
        activateConv(existing);
        return true;
      }

      const freshList = await fetchConversations();
      if (Array.isArray(freshList)) {
        const found = freshList.find((c) => c.id === convId);
        if (found) {
          activateConv(found);
          return true;
        }
      }
      return false;
    },
    [token, fetchConversations]
  );

  // Đọc & xử lý ý định mở cuộc trò chuyện từ cả URL (?convId=...) VÀ Cache Storage dùng chung với Service Worker
  // (Khắc phục triệt để việc iOS Standalone PWA bỏ qua tham số URL khi mở từ màn hình khóa)
  const consumePendingNotificationIntent = useCallback(async () => {
    if (!token) return;

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlConvId = urlParams.get('convId');
      if (urlConvId) {
        const url = new URL(window.location.href);
        url.searchParams.delete('convId');
        window.history.replaceState({}, '', url.pathname + url.search);
        await openConversationById(urlConvId);
      }
    } catch (e) { }

    if ('caches' in window) {
      try {
        const cache = await caches.open('chattikovia-nav-intent-v1');
        const matched = await cache.match('/__open_conversation__');
        if (matched) {
          await cache.delete('/__open_conversation__');
          const intent = await matched.json().catch(() => null);
          if (intent?.conversationId && (!intent.ts || Date.now() - intent.ts < 120000)) {
            await openConversationById(intent.conversationId);
          }
        }
      } catch (e) { }
    }
  }, [token, openConversationById]);

  // === Service Worker Message Handler ===
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSWMessage = (event) => {
      if (event.data?.type === 'SW_PUSH_RECEIVED') {
        const payload = event.data.payload || {};
        const pushConvId = payload.conversationId || payload.data?.conversationId || null;
        const pushMsgId = payload.data?.messageId || payload.messageId || null;

        // Nếu nhận tín hiệu thu hồi qua Push khi ứng dụng vừa mở lại trước khi Socket kịp kết nối
        if (payload.type === 'message-recalled' && pushMsgId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === pushMsgId
                ? { ...m, isRecalled: true, content: null, metadata: null, isPinned: false, pinnedBy: null, pinnedAt: null }
                : m
            )
          );
          fetchConversations();
          return;
        }

        const activeConv = activeConversationRef.current;
        const isChatVisible = window.innerWidth > 768 || mobileActiveViewRef.current === 'chat';
        const isViewingThisConv = Boolean(activeConv && activeConv.id === pushConvId && isChatVisible);

        if (isViewingThisConv && document.visibilityState === 'visible' && pushConvId) {
          setTimeout(() => {
            if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
              navigator.serviceWorker.controller.postMessage({
                type: 'CLEAR_CONVERSATION_NOTIFICATIONS',
                conversationId: pushConvId
              });
            }
          }, 350);
        }

        // Nếu tin nhắn này đã được thông báo qua Socket.io thì bỏ qua để tránh kêu chuông 2 lần
        if (pushMsgId && recordNotifiedMessageId(pushMsgId)) {
          return;
        }

        // Nếu Web Push đến trước khi Socket kịp kết nối lại sau khi mở khóa màn hình, đồng bộ ngay dữ liệu mới
        fetchConversations();
        if (activeConv && pushConvId && activeConv.id === pushConvId && token) {
          const convIdAtPush = activeConv.id;
          fetch(`${API_URL}/chat/conversations/${convIdAtPush}/messages?limit=50`, {
            headers: { Authorization: `Bearer ${token}` }
          })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
              if (Array.isArray(data) && activeConversationRef.current?.id === convIdAtPush) {
                setMessages((prev) => reconcileLatestMessages(prev, data));
              }
            })
            .catch(() => { });
        }

        // Cuộc gọi đến đã có nhạc chuông riêng của VideoCall -> không phát chồng chuông tin nhắn
        if (payload.isCall || payload.type === 'incoming-call') {
          return;
        }

        triggerSoundAndToast(
          !isViewingThisConv && payload.title
            ? {
              title: payload.title,
              body: payload.body || 'Bạn có thông báo mới',
              conversationId: pushConvId
            }
            : null,
          true
        );
      } else if (event.data?.type === 'SWITCH_CONVERSATION') {
        const { conversationId } = event.data;
        if ('caches' in window) {
          caches
            .open('chattikovia-nav-intent-v1')
            .then((c) => c.delete('/__open_conversation__'))
            .catch(() => { });
        }
        openConversationById(conversationId);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSWMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSWMessage);
    };
  }, [token, API_URL, fetchConversations, openConversationById, recordNotifiedMessageId, triggerSoundAndToast]);

  // === Initial Data Loading, Notification Deep-Link & Foreground Wakeup Sync ===
  useEffect(() => {
    if (token) {
      fetchConversations().then(() => {
        consumePendingNotificationIntent();
      });
      fetchGlobalTasksCount();
      checkPushNotificationStatus();
      consumePendingNotificationIntent();
    }
  }, [token, fetchConversations, fetchGlobalTasksCount, checkPushNotificationStatus, consumePendingNotificationIntent]);

  // Tự động đồng bộ lại tin nhắn, mở phòng chat vừa chạm từ thông báo & kết nối Socket ngay khi mở khoá điện thoại
  useEffect(() => {
    if (!token) return;
    let hiddenAt = 0;
    let lastFullSyncAt = 0;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (document.visibilityState !== 'visible') return;

      const socketDisconnected = Boolean(socket && !socket.connected);
      if (socketDisconnected) {
        socket.connect();
      }
      consumePendingNotificationIntent();

      const activeConv = activeConversationRef.current;
      if (activeConv && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CLEAR_CONVERSATION_NOTIFICATIONS',
          conversationId: activeConv.id
        });
      }

      const now = Date.now();
      const hiddenDuration = hiddenAt > 0 ? now - hiddenAt : Infinity;
      const hasUnreadInActive = Boolean(
        activeConv &&
          (activeConv.unreadCount > 0 ||
            conversationsRef.current.find((c) => c.id === activeConv.id)?.unreadCount > 0)
      );

      // Nếu chỉ vừa Alt+Tab vài giây, Socket vẫn đang kết nối liên tục và phòng đang mở không có tin chưa đọc -> bỏ qua bão gọi lại 3 API
      if (!socketDisconnected && !hasUnreadInActive && hiddenDuration < 10000 && now - lastFullSyncAt < 15000) {
        return;
      }
      lastFullSyncAt = now;

      fetchConversations();
      fetchGlobalTasksCountRef.current();

      if (activeConv) {
        const convIdAtWake = activeConv.id;
        fetch(`${API_URL}/chat/conversations/${convIdAtWake}/messages?limit=50`, {
          headers: { Authorization: `Bearer ${token}` }
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (Array.isArray(data) && activeConversationRef.current?.id === convIdAtWake) {
              setMessages((prev) => reconcileLatestMessages(prev, data));
            }
          })
          .catch(() => { });
      }
    };

    const handlePageShow = () => {
      consumePendingNotificationIntent();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [token, socket, API_URL, fetchConversations, consumePendingNotificationIntent]);

  // === Active Conversation Effects ===
  useEffect(() => {
    if (activeConversation?.id) {
      setActiveWallpaper(localStorage.getItem(`chat_wallpaper_${activeConversation.id}`) || '');
    } else {
      setActiveWallpaper('');
    }
  }, [activeConversation?.id]);

  useEffect(() => {
    setHasMoreMessages(true);
    setTypingUsers([]);
    if (activeConversation) {
      const nowIso = new Date().toISOString();
      setLastReadTimestamps((prev) => ({ ...prev, [activeConversation.id]: nowIso }));
      // Xóa ngay số đếm chưa đọc trên giao diện khi mở cuộc hội thoại
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversation.id ? { ...c, unreadCount: 0, lastReadAt: nowIso } : c))
      );

      // Báo cho Service Worker tự động đóng các thông báo cũ của phòng chat này trên thanh thông báo điện thoại
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CLEAR_CONVERSATION_NOTIFICATIONS',
          conversationId: activeConversation.id
        });
      }
    }
  }, [activeConversation?.id, convReopenTick]);

  useEffect(() => {
    if (!activeConversation || !token) return;
    const targetConvId = activeConversation.id;
    const abortController = new AbortController();

    fetch(`${API_URL}/chat/conversations/${targetConvId}/messages?limit=50`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: abortController.signal
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP error ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (activeConversationRef.current?.id !== targetConvId) return;
        const msgList = Array.isArray(data) ? data : [];
        setMessages((prev) => reconcileLatestMessages(prev, msgList));
        if (msgList.length < 50) setHasMoreMessages(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        console.error('Lỗi tải tin nhắn:', err);
        if (activeConversationRef.current?.id === targetConvId && messagesRef.current.length === 0) {
          setMessages([]);
        }
      });
    if (socket) socket.emit('join-conversation', targetConvId);
    return () => {
      abortController.abort();
    };
  }, [activeConversation?.id, convReopenTick, token, socket, API_URL]);

  // === Action Handlers ===
  // Dùng ref đồng bộ (loadingOlderRef) chống gọi trùng khi nhiều sự kiện scroll bắn trong cùng 1 khung hình,
  // khử trùng lặp ID tin nhắn và giữ tham chiếu hàm ổn định để ChatWindow (React.memo) không phải vẽ lại thừa
  const fetchOlderMessages = useCallback(async () => {
    const activeConv = activeConversationRef.current;
    const currentMessages = messagesRef.current;
    if (
      loadingOlderRef.current ||
      !hasMoreMessagesRef.current ||
      !activeConv ||
      !token ||
      currentMessages.length === 0
    ) {
      return;
    }
    loadingOlderRef.current = true;
    setIsLoadingOlder(true);
    const convIdAtStart = activeConv.id;
    const oldestMessageId = currentMessages[0].id;
    try {
      const res = await fetch(
        `${API_URL}/chat/conversations/${convIdAtStart}/messages?before=${oldestMessageId}&limit=50`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (res.ok && activeConversationRef.current?.id === convIdAtStart) {
        const data = await res.json();
        if (data.length < 50) {
          hasMoreMessagesRef.current = false;
          setHasMoreMessages(false);
        }
        if (data.length > 0) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const uniqueOlder = data.filter((m) => m?.id && !existingIds.has(m.id));
            return uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
          });
        }
      }
    } catch (e) {
      console.error('Lỗi tải tin nhắn cũ:', e);
    } finally {
      loadingOlderRef.current = false;
      setIsLoadingOlder(false);
    }
  }, [token, API_URL]);

  // Nạp tự động lịch sử cho tới khi gặp tin nhắn mục tiêu (phục vụ bấm thanh ghim tự cuộn tới tin ghim cũ giống Zalo)
  const ensureMessageLoaded = useCallback(
    async (targetMsgId) => {
      if (!targetMsgId) return false;
      if (messagesRef.current.some((m) => m.id === targetMsgId)) return true;
      const activeConv = activeConversationRef.current;
      if (!activeConv || !token || !hasMoreMessagesRef.current) return false;

      while (loadingOlderRef.current) {
        await new Promise((r) => setTimeout(r, 40));
      }
      if (messagesRef.current.some((m) => m.id === targetMsgId)) return true;

      loadingOlderRef.current = true;
      setIsLoadingOlder(true);
      const convIdAtStart = activeConv.id;
      let cursorId = messagesRef.current[0]?.id;
      const collectedOlder = [];
      let found = false;

      try {
        for (let batch = 0; batch < 15 && cursorId; batch++) {
          const res = await fetch(
            `${API_URL}/chat/conversations/${convIdAtStart}/messages?before=${cursorId}&limit=100`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (!res.ok || activeConversationRef.current?.id !== convIdAtStart) break;
          const data = await res.json();
          if (!Array.isArray(data) || data.length === 0) {
            hasMoreMessagesRef.current = false;
            setHasMoreMessages(false);
            break;
          }
          collectedOlder.unshift(...data);
          cursorId = data[0]?.id;
          if (data.some((m) => m.id === targetMsgId)) {
            found = true;
          }
          if (data.length < 100) {
            hasMoreMessagesRef.current = false;
            setHasMoreMessages(false);
            break;
          }
          if (found) break;
        }

        if (collectedOlder.length > 0 && activeConversationRef.current?.id === convIdAtStart) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            const uniqueOlder = [];
            for (const m of collectedOlder) {
              if (m?.id && !existingIds.has(m.id)) {
                existingIds.add(m.id);
                uniqueOlder.push(m);
              }
            }
            const next = uniqueOlder.length > 0 ? [...uniqueOlder, ...prev] : prev;
            messagesRef.current = next;
            return next;
          });
        }
      } catch (e) {
        console.error('Lỗi tải lịch sử tới tin nhắn ghim:', e);
      } finally {
        loadingOlderRef.current = false;
        setIsLoadingOlder(false);
      }

      return found || messagesRef.current.some((m) => m.id === targetMsgId);
    },
    [token, API_URL]
  );

  const handleSendMessage = useCallback(
    (messageData) => {
      const tempId = 'temp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      const payload = { ...messageData, senderId: user.id, tempId };
      const fullMessage = {
        id: tempId,
        senderId: user.id,
        sender: { id: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl, username: user.username },
        createdAt: new Date().toISOString(),
        status: 'sending',
        ...messageData
      };
      if (activeConversationRef.current && messageData.conversationId === activeConversationRef.current.id) {
        setMessages((prev) => [...prev, fullMessage]);
      }
      if (isOnline && socket?.connected) {
        socket.emit('send-message', payload);
      } else {
        setOfflineOutbox((prev) => [...prev, payload]);
      }
    },
    [user, isOnline, socket]
  );

  const handlePinMessage = useCallback(
    (messageId, conversationId) => {
      if (socket) socket.emit('pin-message', { messageId, conversationId, pinnedBy: user.id });
    },
    [socket, user]
  );

  const handleToggleReaction = useCallback(
    (messageId, emojiType) => {
      const activeConv = activeConversationRef.current;
      if (socket && activeConv) {
        socket.emit('toggle-reaction', {
          messageId,
          userId: user.id,
          type: emojiType,
          conversationId: activeConv.id
        });
      }
    },
    [socket, user]
  );

  const handleRecallMessage = useCallback(
    (messageId) => {
      const activeConv = activeConversationRef.current;
      if (socket && activeConv) {
        socket.emit('recall-message', { messageId, conversationId: activeConv.id, userId: user.id });
      }
    },
    [socket, user]
  );

  const handleEditMessage = useCallback(
    (messageId, newContent) => {
      const activeConv = activeConversationRef.current;
      if (socket && activeConv) {
        socket.emit('edit-message', { messageId, content: newContent, conversationId: activeConv.id });
      }
    },
    [socket]
  );

  const handleDeleteMessageForMe = useCallback(
    async (messageId) => {
      if (!token) return;
      try {
        const res = await fetch(`${API_URL}/chat/messages/${messageId}/delete-for-me`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
        });
        if (res.ok) {
          const activeConvId = activeConversationRef.current?.id;
          setMessages((prev) => {
            const next = prev.filter((m) => m.id !== messageId);
            if (activeConvId) {
              const nextLast = next[next.length - 1] || null;
              setConversations((cPrev) =>
                cPrev.map((c) =>
                  c.id === activeConvId ? { ...c, messages: nextLast ? [nextLast] : [] } : c
                )
              );
            }
            return next;
          });
        } else {
          const errData = await res.json();
          alert(errData.error || 'Lỗi khi xóa tin nhắn');
        }
      } catch (e) {
        console.error('Lỗi xóa tin nhắn:', e);
      }
    },
    [token, API_URL]
  );

  const handleBulkDeleteMessagesForMe = useCallback(
    async (messageIds) => {
      if (!token || !Array.isArray(messageIds) || messageIds.length === 0) return false;
      try {
        const res = await fetch(`${API_URL}/chat/messages/bulk-delete-for-me`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageIds })
        });
        if (res.ok) {
          const removedSet = new Set(messageIds);
          const activeConvId = activeConversationRef.current?.id;
          setMessages((prev) => {
            const next = prev.filter((m) => !removedSet.has(m.id));
            if (activeConvId) {
              const nextLast = next[next.length - 1] || null;
              setConversations((cPrev) =>
                cPrev.map((c) =>
                  c.id === activeConvId ? { ...c, messages: nextLast ? [nextLast] : [] } : c
                )
              );
            }
            return next;
          });
          return true;
        }
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Lỗi khi xóa các tin nhắn đã chọn');
      } catch (e) {
        console.error('Lỗi xóa nhiều tin nhắn:', e);
      }
      return false;
    },
    [token, API_URL]
  );

  const handleTogglePinConversation = useCallback(
    async (convId, explicitNextPinned) => {
      if (!token || !convId) return;
      const targetConv = conversationsRef.current.find((c) => c.id === convId);
      const nextPinned =
        typeof explicitNextPinned === 'boolean' ? explicitNextPinned : !Boolean(targetConv?.isPinned);
      const optimisticPinnedAt = nextPinned ? new Date().toISOString() : null;

      setConversations((prev) =>
        sortConversationsWithPins(
          prev.map((c) =>
            c.id === convId ? { ...c, isPinned: nextPinned, pinnedAt: optimisticPinnedAt } : c
          )
        )
      );
      setActiveConversation((prev) =>
        prev && prev.id === convId ? { ...prev, isPinned: nextPinned, pinnedAt: optimisticPinnedAt } : prev
      );

      try {
        const res = await fetch(`${API_URL}/chat/conversations/${convId}/pin`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPinned: nextPinned })
        });
        if (!res.ok) {
          fetchConversations();
        }
      } catch (e) {
        fetchConversations();
      }
    },
    [token, API_URL, fetchConversations]
  );

  const categoryTags = useMemo(
    () =>
      Array.isArray(user?.categoryTags) && user.categoryTags.length > 0
        ? user.categoryTags
        : DEFAULT_CATEGORY_TAGS,
    [user?.categoryTags]
  );

  const handleSetConversationTag = useCallback(
    async (convId, nextTagId) => {
      if (!token || !convId) return;
      const normalized = nextTagId || null;

      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, categoryTagId: normalized } : c))
      );
      setActiveConversation((prev) =>
        prev && prev.id === convId ? { ...prev, categoryTagId: normalized } : prev
      );

      try {
        const res = await fetch(`${API_URL}/chat/conversations/${convId}/tag`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ tagId: normalized })
        });
        if (!res.ok) {
          fetchConversations();
        }
      } catch (e) {
        fetchConversations();
      }
    },
    [token, API_URL, fetchConversations]
  );

  const handleSaveCategoryTags = useCallback(
    async (nextTags) => {
      if (!token) return { ok: false, error: 'Phiên đăng nhập không hợp lệ' };
      try {
        const res = await fetch(`${API_URL}/auth/category-tags`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ tags: nextTags })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Không thể lưu thẻ phân loại' };
        }
        const savedTags = Array.isArray(data.categoryTags) ? data.categoryTags : nextTags;
        const validIds = new Set(savedTags.map((t) => t.id));
        setUser((prev) => {
          if (!prev) return prev;
          const nextUser = { ...prev, categoryTags: savedTags };
          try {
            localStorage.setItem('chat_user', JSON.stringify(nextUser));
          } catch (e) { }
          return nextUser;
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.categoryTagId && !validIds.has(c.categoryTagId) ? { ...c, categoryTagId: null } : c
          )
        );
        setActiveConversation((prev) =>
          prev && prev.categoryTagId && !validIds.has(prev.categoryTagId)
            ? { ...prev, categoryTagId: null }
            : prev
        );
        return { ok: true, categoryTags: savedTags };
      } catch (e) {
        return { ok: false, error: 'Lỗi kết nối máy chủ khi lưu thẻ phân loại' };
      }
    },
    [token, API_URL, setUser]
  );

  const [deleteConvTarget, setDeleteConvTarget] = useState(null);
  const [deletingConvLoading, setDeletingConvLoading] = useState(false);

  const handleRequestDeleteConversation = useCallback((convOrId) => {
    if (!convOrId) return;
    if (typeof convOrId === 'object' && convOrId.id) {
      setDeleteConvTarget(convOrId);
      return;
    }
    const found =
      conversationsRef.current.find((c) => c.id === convOrId) ||
      (activeConversationRef.current?.id === convOrId ? activeConversationRef.current : null);
    if (found) setDeleteConvTarget(found);
  }, []);

  const handleDeleteConversationForMe = useCallback(
    async (convId) => {
      if (!token || !convId) return false;
      setDeletingConvLoading(true);
      try {
        const res = await fetch(`${API_URL}/chat/conversations/${convId}/for-me`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          messagesCacheRef.current.delete(convId);
          setConversations((prev) => prev.filter((c) => c.id !== convId));
          if (activeConversationRef.current?.id === convId) {
            activeConversationRef.current = null;
            setActiveConversation(null);
            setMessages([]);
            setShowRightSidebar(false);
            setMobileActiveView('list');
          }
          setDeleteConvTarget(null);
          return true;
        }
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Không thể xóa cuộc hội thoại');
      } catch (e) {
        console.error('Lỗi xóa cuộc hội thoại:', e);
      } finally {
        setDeletingConvLoading(false);
      }
      return false;
    },
    [token, API_URL]
  );

  const handleDeleteConversationForEveryone = useCallback(
    async (convId) => {
      if (!token || !convId) return false;
      setDeletingConvLoading(true);
      try {
        const res = await fetch(`${API_URL}/chat/conversations/${convId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          messagesCacheRef.current.delete(convId);
          setConversations((prev) => prev.filter((c) => c.id !== convId));
          if (activeConversationRef.current?.id === convId) {
            activeConversationRef.current = null;
            setActiveConversation(null);
            setMessages([]);
            setShowRightSidebar(false);
            setMobileActiveView('list');
          }
          setDeleteConvTarget(null);
          return true;
        }
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Không thể xóa cuộc hội thoại cho cả hai phía');
      } catch (e) {
        console.error('Lỗi xóa vĩnh viễn cuộc hội thoại:', e);
      } finally {
        setDeletingConvLoading(false);
      }
      return false;
    },
    [token, API_URL]
  );

  const handleUpdateNickname = useCallback(
    (targetUserId, nickname) => {
      setActiveConversation((prev) => {
        if (!prev) return null;
        return { ...prev, members: prev.members.map((m) => (m.user.id === targetUserId ? { ...m, nickname } : m)) };
      });
      fetchConversations();
    },
    [fetchConversations]
  );

  const handleToggleMute = useCallback((convId, muted) => {
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, isMuted: muted } : c)));
    setActiveConversation((prev) => (prev && prev.id === convId ? { ...prev, isMuted: muted } : prev));
  }, []);

  const performLogout = useCallback(() => {
    handleLogout(socket);
    setConversations([]);
    setActiveConversation(null);
    setMessages([]);
    setShowAdmin(false);
    setShowTasks(false);
    setShowProfile(false);
    setMobileActiveView('list');
  }, [handleLogout, socket]);

  // Cập nhật hàm xử lý hết phiên mới nhất cho các listener Socket / fetch dùng qua ref
  useEffect(() => {
    sessionExpiredRef.current = (reason = 'expired') => {
      if (isLoggingOutRef.current) return;
      isLoggingOutRef.current = true;
      performLogout();
      setTimeout(() => {
        alert(
          reason === 'revoked'
            ? '🔒 Mật khẩu tài khoản vừa được thay đổi trên thiết bị khác. Vui lòng đăng nhập lại bằng mật khẩu mới.'
            : '⏰ Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        );
        isLoggingOutRef.current = false;
      }, 50);
    };
  }, [performLogout]);

  // Các hàm truyền xuống ChatWindow được giữ nguyên tham chiếu (useCallback) để React.memo bỏ qua các lần vẽ lại không cần thiết
  const handleStartCallInActive = useCallback(
    (isVideo) => handleStartCall(isVideo, activeConversationRef.current, user),
    [handleStartCall, user]
  );

  const handleToggleRightSidebar = useCallback(() => {
    setShowRightSidebar((prev) => {
      const next = !prev;
      setMobileActiveView(next ? 'options' : 'chat');
      return next;
    });
  }, []);

  const handleOpenLightbox = useCallback((url) => setLightboxImage(url), []);
  const handleCloseLightbox = useCallback(() => setLightboxImage(null), []);

  const handleShowProfile = useCallback(() => {
    setShowProfile(true);
    setShowTasks(false);
    setShowAdmin(false);
    setMobileActiveView('profile');
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const handleShowTasks = useCallback(() => {
    setShowAdmin(false);
    setShowTasks((prev) => {
      const next = !prev;
      if (next) setMobileActiveView('tasks');
      else if (mobileActiveViewRef.current === 'tasks') setMobileActiveView('list');
      return next;
    });
    setShowProfile(false);
  }, []);

  const handleShowAdmin = useCallback(() => {
    if (user?.username !== 'BossGk') return;
    setShowTasks(false);
    setShowProfile(false);
    setShowRightSidebar(false);
    setShowAdmin((prev) => {
      const next = !prev;
      if (next) setMobileActiveView('admin');
      else if (mobileActiveViewRef.current === 'admin') setMobileActiveView('list');
      return next;
    });
  }, [user?.username]);

  // === Computed Values ===
  const totalUnreadChats = useMemo(() => {
    if (!conversations || !Array.isArray(conversations)) return 0;
    let total = 0;
    conversations.forEach((conv) => {
      if (activeConversation?.id === conv.id) return;
      if (typeof conv.unreadCount === 'number' && conv.unreadCount > 0) {
        total += conv.unreadCount;
        return;
      }
      const lastMsg = conv.messages?.[0];
      if (lastMsg && lastMsg.senderId !== user?.id && lastMsg.sender?.id !== user?.id) {
        const lastRead = lastReadTimestamps?.[conv.id] || conv.lastReadAt;
        if (!lastRead || new Date(lastMsg.createdAt) > new Date(lastRead)) total += 1;
      }
    });
    return total;
  }, [conversations, activeConversation, lastReadTimestamps, user]);

  // Đồng bộ huy hiệu (App Badge) trên màn hình chính điện thoại (iOS/Android PWA)
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const totalBadge = totalUnreadChats + pendingTasksCount;
    if ('setAppBadge' in navigator && 'clearAppBadge' in navigator) {
      if (totalBadge > 0) {
        navigator.setAppBadge(totalBadge).catch(() => { });
      } else {
        navigator.clearAppBadge().catch(() => { });
      }
    }
  }, [totalUnreadChats, pendingTasksCount]);

  // === Render ===
  if (!token || !user) {
    return <Auth onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div style={styles.appContainer}>
      <NetworkBanner />

      {/* Thanh thông báo nổi trong ứng dụng (In-App Notification Banner) */}
      {inAppToast && (
        <div
          onClick={() => {
            if (inAppToast.conversationId) {
              const target = conversations.find((c) => c.id === inAppToast.conversationId);
              if (target) {
                handleSelectConversation(target);
                setShowTasks(false);
                setShowProfile(false);
              }
            }
            setInAppToast(null);
          }}
          style={{
            position: 'fixed',
            top: 'calc(8px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9999,
            width: 'min(92vw, 400px)',
            background: 'rgba(15, 23, 42, 0.94)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(99, 102, 241, 0.45)',
            borderRadius: '16px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            boxShadow: '0 14px 34px rgba(0, 0, 0, 0.45)',
            cursor: 'pointer'
          }}
          className="anim-scale-in"
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '12px',
              background: 'var(--primary-gradient)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.1rem',
              flexShrink: 0
            }}
          >
            🔔
          </div>
          <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
            <div
              style={{
                fontSize: '0.84rem',
                fontWeight: '700',
                color: '#ffffff',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              {inAppToast.title}
            </div>
            <div
              style={{
                fontSize: '0.76rem',
                color: '#cbd5e1',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                marginTop: '2px'
              }}
            >
              {inAppToast.body}
            </div>
          </div>
        </div>
      )}

      <div style={styles.mainLayout}>
        {/* 1. Left Sidebar */}
        <Sidebar
          user={user}
          token={token}
          conversations={conversations}
          activeConversation={activeConversation}
          setActiveConversation={handleSelectConversation}
          onlineUsers={onlineUsers}
          onLogout={performLogout}
          onRefreshConversations={fetchConversations}
          onShowProfile={handleShowProfile}
          mobileActiveView={mobileActiveView}
          setMobileActiveView={setMobileActiveView}
          className={mobileActiveView === 'list' ? 'mobile-show-list' : 'mobile-hide-list'}
          theme={theme}
          toggleTheme={handleToggleTheme}
          pushStatus={pushStatus}
          onEnablePush={handleEnablePushNotifications}
          dismissedPushBanner={dismissedPushBanner}
          onDismissPushBanner={dismissPushBanner}
          onShowTasks={handleShowTasks}
          pendingTasksCount={pendingTasksCount}
          lastReadTimestamps={lastReadTimestamps}
          onTogglePinConversation={handleTogglePinConversation}
          onDeleteConversation={handleRequestDeleteConversation}
          categoryTags={categoryTags}
          onSetConversationTag={handleSetConversationTag}
          onSaveCategoryTags={handleSaveCategoryTags}
          onShowAdmin={user?.username === 'BossGk' ? handleShowAdmin : null}
          showAdmin={showAdmin}
        />

        {/* Danh bạ */}
        <ContactsView
          mobileActiveView={mobileActiveView}
          user={user}
          conversations={conversations}
          onlineUsers={onlineUsers}
          onSelectConversation={handleSelectConversation}
        />

        {/* 2. Center: Admin (riêng BossGk), Tasks hoặc Chat */}
        {user?.username === 'BossGk' && (showAdmin || mobileActiveView === 'admin') ? (
          <Suspense
            fallback={
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '100%',
                  width: '100%',
                  background: 'var(--bg-chat-gradient)',
                  color: 'var(--text-secondary)'
                }}
              >
                <span className="typing-dot"></span>
                <span className="typing-dot"></span>
                <span className="typing-dot"></span>
                <p style={{ marginTop: '10px', fontSize: '0.85rem' }}>Đang tải bảng quản trị tài khoản...</p>
              </div>
            }
          >
            <AdminUsersView
              user={user}
              token={token}
              onlineUsers={onlineUsers}
              onClose={() => {
                setShowAdmin(false);
                if (mobileActiveView === 'admin') setMobileActiveView('list');
              }}
              onAccountDeleted={() => {
                fetchConversations();
              }}
              className={showAdmin || mobileActiveView === 'admin' ? 'mobile-show-chat' : 'mobile-hide-chat'}
            />
          </Suspense>
        ) : showTasks || mobileActiveView === 'tasks' ? (
          <Suspense
            fallback={
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '100%',
                  width: '100%',
                  background: 'var(--bg-chat-gradient)',
                  color: 'var(--text-secondary)'
                }}
              >
                <span className="typing-dot"></span>
                <span className="typing-dot"></span>
                <span className="typing-dot"></span>
                <p style={{ marginTop: '10px', fontSize: '0.85rem' }}>Đang tải bảng công việc...</p>
              </div>
            }
          >
            <TasksView
              user={user}
              token={token}
              onClose={() => {
                setShowTasks(false);
                if (mobileActiveView === 'tasks') setMobileActiveView('list');
              }}
              onSelectConversation={(convId) => {
                const target = conversations.find((c) => c.id === convId);
                if (target) {
                  handleSelectConversation(target);
                  setShowTasks(false);
                }
              }}
              socket={socket}
              mobileActiveView={mobileActiveView}
              setMobileActiveView={setMobileActiveView}
              className={showTasks || mobileActiveView === 'tasks' ? 'mobile-show-chat' : 'mobile-hide-chat'}
            />
          </Suspense>
        ) : (
          <ChatWindow
            user={user}
            token={token}
            socket={socket}
            conversation={activeConversation}
            conversations={conversations}
            wallpaper={activeWallpaper}
            messages={messages}
            typingUsers={typingUsers}
            onSendMessage={handleSendMessage}
            onPinMessage={handlePinMessage}
            onToggleReaction={handleToggleReaction}
            onRecallMessage={handleRecallMessage}
            onEditMessage={handleEditMessage}
            onDeleteMessage={handleDeleteMessageForMe}
            onBulkDeleteMessages={handleBulkDeleteMessagesForMe}
            onStartCall={handleStartCallInActive}
            toggleRightSidebar={handleToggleRightSidebar}
            onlineUsers={onlineUsers}
            mobileActiveView={mobileActiveView}
            setMobileActiveView={setMobileActiveView}
            className={mobileActiveView === 'chat' ? 'mobile-show-chat' : 'mobile-hide-chat'}
            onImageClick={handleOpenLightbox}
            fetchOlderMessages={fetchOlderMessages}
            onEnsureMessageLoaded={ensureMessageLoaded}
            hasMoreMessages={hasMoreMessages}
            isLoadingOlder={isLoadingOlder}
          />
        )}

        {/* 3. Right Sidebar */}
        {showRightSidebar && activeConversation && (
          <RightSidebar
            user={user}
            token={token}
            conversation={activeConversation}
            socket={socket}
            onClose={() => {
              setShowRightSidebar(false);
              setMobileActiveView('chat');
            }}
            onUpdateNickname={handleUpdateNickname}
            onToggleMute={handleToggleMute}
            onTogglePinConversation={handleTogglePinConversation}
            onDeleteConversation={handleRequestDeleteConversation}
            onUpdateWallpaper={(val) => {
              setActiveWallpaper(val);
              if (activeConversation) {
                if (val) localStorage.setItem(`chat_wallpaper_${activeConversation.id}`, val);
                else localStorage.removeItem(`chat_wallpaper_${activeConversation.id}`);
              }
            }}
            mobileActiveView={mobileActiveView}
            setMobileActiveView={setMobileActiveView}
            className={mobileActiveView === 'options' ? 'mobile-show-options' : 'mobile-hide-options'}
            onImageClick={(url) => setLightboxImage(url)}
          />
        )}
      </div>

      {/* 4. Video/Voice Call Overlay */}
      <VideoCall
        user={user}
        token={token}
        socket={socket}
        callState={callState}
        setCallState={setCallState}
        callInfo={callInfo}
        setCallInfo={setCallInfo}
        localStream={localStream}
        setLocalStream={setLocalStream}
        remoteStream={remoteStream}
        setRemoteStream={setRemoteStream}
        peerInstance={peerInstance}
        setPeerInstance={setPeerInstance}
        remoteAudioRef={remoteAudioRef}
        conversation={activeConversation}
      />

      {/* 5. Profile Overlay */}
      {showProfile && (
        <Suspense
          fallback={
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(0, 0, 0, 0.4)',
                backdropFilter: 'blur(10px)'
              }}
            >
              <span className="typing-dot"></span>
              <span className="typing-dot"></span>
              <span className="typing-dot"></span>
            </div>
          }
        >
          <ProfileView
            user={user}
            token={token}
            onClose={() => {
              setShowProfile(false);
              if (mobileActiveView === 'profile') setMobileActiveView('list');
            }}
            onProfileUpdate={(updatedUser, newToken) => {
              if (newToken) {
                // Đổi mật khẩu: chuyển sang token mới → Socket tự kết nối lại bằng phiên mới
                handleAuthSuccess(updatedUser, newToken);
                fetchConversations(newToken);
              } else {
                setUser(updatedUser);
                fetchConversations();
              }
            }}
            pushStatus={pushStatus}
            pushDiagnostic={pushDiagnostic}
            onEnablePush={handleEnablePushNotifications}
            onTestPush={handleTestPushNotification}
            mobileActiveView={mobileActiveView}
            currentSocketId={socket?.id || null}
            onOpenAdmin={
              user?.username === 'BossGk'
                ? () => {
                    setShowProfile(false);
                    setShowTasks(false);
                    setShowAdmin(true);
                    setMobileActiveView('admin');
                  }
                : null
            }
          />
        </Suspense>
      )}

      {/* 6. Lightbox & Hộp thoại xác nhận Xóa cuộc hội thoại 2 chiều */}
      <Lightbox image={lightboxImage} onClose={handleCloseLightbox} />
      <DeleteConversationModal
        conversation={deleteConvTarget}
        currentUserId={user?.id}
        loading={deletingConvLoading}
        onDeleteForEveryone={handleDeleteConversationForEveryone}
        onDeleteForMe={handleDeleteConversationForMe}
        onClose={() => !deletingConvLoading && setDeleteConvTarget(null)}
      />

      {/* 7. Bottom Navigation (Mobile) */}
      <BottomNav
        mobileActiveView={mobileActiveView}
        setMobileActiveView={setMobileActiveView}
        showProfile={showProfile}
        setShowProfile={setShowProfile}
        setShowTasks={setShowTasks}
        totalUnreadChats={totalUnreadChats}
        pendingTasksCount={pendingTasksCount}
      />
    </div>
  );
}

const styles = {
  appContainer: {
    height: 'var(--app-height, 100dvh)',
    width: '100%',
    position: 'fixed',
    top: 'var(--app-offset-top, 0px)',
    left: 0,
    right: 0,
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingLeft: 'env(safe-area-inset-left, 0px)',
    paddingRight: 'env(safe-area-inset-right, 0px)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    backgroundColor: 'var(--bg-primary)'
  },
  mainLayout: {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    height: '100%',
    width: '100%',
    overflow: 'hidden'
  }
};
