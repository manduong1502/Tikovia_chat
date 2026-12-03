// Đồng bộ chính xác chiều cao & vị trí khung nhìn (Viewport) trên mọi điện thoại:
// - iPhone (Dynamic Island / Tai thỏ / Home Indicator, iOS Standalone PWA)
// - Android (bao gồm cả Xiaomi HyperOS / Redmi K-series nội địa, Mi Browser, Zalo WebView, Samsung, Oppo)
// Đảm bảo khi bật bàn phím ảo, thanh nhập tin nhắn LUÔN nằm ngay trên bàn phím, không bao giờ bị che khuất.

let isInitialized = false;

export function initMobileViewportFix() {
  if (typeof window === 'undefined' || typeof document === 'undefined' || isInitialized) return;
  isInitialized = true;

  const root = document.documentElement;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const checkStandalone = () =>
    Boolean(
      window.navigator?.standalone ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
    );

  const updateViewport = () => {
    const vv = window.visualViewport;
    const innerH = window.innerHeight || 0;
    const vvHeight = vv && vv.height > 0 ? Math.min(vv.height, innerH || vv.height) : innerH;
    // Trên một số trình duyệt Android (Mi Browser, Zalo WebView), khi mở bàn phím trình duyệt trượt offsetTop xuống thay vì co innerHeight
    const vvOffsetTop = !isIOS && vv && vv.offsetTop > 0 ? vv.offsetTop : 0;

    const isPortrait = innerH >= (window.innerWidth || 0);
    const screenW = window.screen?.width || 0;
    const screenH = window.screen?.height || 0;
    const physicalScreenHeight = isPortrait ? Math.max(screenW, screenH) : Math.min(screenW, screenH);
    const physicalScreenWidth = isPortrait ? Math.min(screenW, screenH) : Math.max(screenW, screenH);

    const isFullWidthWindow = physicalScreenWidth > 0 && Math.abs(physicalScreenWidth - window.innerWidth) <= 32;
    const heightDiff = physicalScreenHeight > 0 ? physicalScreenHeight - vvHeight : 0;
    const isKeyboardOpen = (isFullWidthWindow && heightDiff > 115) || (vv && innerH - vv.height > 90);

    root.classList.toggle('keyboard-open', Boolean(isKeyboardOpen));

    let targetHeight = vvHeight;
    // Trên iPhone chạy chế độ ứng dụng màn hình chính (Standalone PWA):
    // khi bàn phím đang đóng, lấp đầy đúng chiều cao màn hình vật lý CSS để không bị hở dải đen ở đáy.
    if (
      isIOS &&
      checkStandalone() &&
      isFullWidthWindow &&
      !isKeyboardOpen &&
      physicalScreenHeight >= vvHeight &&
      heightDiff <= 115
    ) {
      targetHeight = physicalScreenHeight;
    }

    if (targetHeight > 0) {
      if (isIOS) {
        root.style.setProperty('--app-height', `${Math.round(targetHeight)}px`);
      } else {
        // Trên Android 15/16 (đặc biệt HyperOS 3 trên Redmi K90 Pro Max chạy WebAPK tràn viền Edge-to-Edge):
        // visualViewport.height đôi khi đứng yên khi mở bàn phím trong khi 100dvh (nhờ interactive-widget=resizes-content) tự co lại,
        // hoặc ngược lại. Dùng min(100dvh, targetHeight) đảm bảo khung chat LUÔN lấy chiều cao nhỏ hơn để nâng ô nhập lên trên bàn phím!
        root.style.setProperty('--app-height', `min(100dvh, ${Math.round(targetHeight)}px)`);
      }
    }
    root.style.setProperty('--app-offset-top', `${Math.round(vvOffsetTop)}px`);

    if (isIOS && (window.scrollY !== 0 || window.scrollX !== 0)) {
      window.scrollTo(0, 0);
    }
  };

  updateViewport();

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', updateViewport);
    window.visualViewport.addEventListener('scroll', updateViewport);
  }
  window.addEventListener('resize', updateViewport);
  window.addEventListener('pageshow', updateViewport);
  window.addEventListener('orientationchange', () => {
    setTimeout(updateViewport, 100);
    setTimeout(updateViewport, 300);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      updateViewport();
    }
  });
  // Bắt trọn quá trình trượt bàn phím ảo của Android (HyperOS / Sogou / Gboard) khi bấm vào ô nhập
  document.addEventListener(
    'focusin',
    () => {
      setTimeout(updateViewport, 60);
      setTimeout(updateViewport, 180);
      setTimeout(updateViewport, 380);
    },
    true
  );
  document.addEventListener(
    'focusout',
    () => {
      setTimeout(() => {
        if (isIOS) window.scrollTo(0, 0);
        updateViewport();
      }, 80);
      setTimeout(updateViewport, 280);
    },
    true
  );
}
