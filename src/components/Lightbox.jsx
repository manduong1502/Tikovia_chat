import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiDownload, FiRotateCw, FiX, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import { getDownloadFileUrl } from './chatWindow/chatWindowUtils';

const MIN_SCALE = 1;
const MAX_SCALE = 6;

export default function Lightbox({ image, onClose }) {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const overlayRef = useRef(null);
  const dragRef = useRef({
    active: false,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    moved: false
  });
  const pinchRef = useRef({
    active: false,
    initialDist: 0,
    initialScale: 1,
    initialMidX: 0,
    initialMidY: 0,
    originX: 0,
    originY: 0
  });
  const suppressBackdropClickRef = useRef(false);

  // Đặt lại trạng thái zoom / xoay mỗi khi mở ảnh mới
  useEffect(() => {
    setView({ scale: 1, x: 0, y: 0 });
    setRotation(0);
    setIsDragging(false);
    suppressBackdropClickRef.current = false;
  }, [image]);

  const zoomAtPoint = useCallback((nextScaleRaw, clientX, clientY) => {
    setView((prev) => {
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScaleRaw));
      if (nextScale <= 1.01) {
        return { scale: 1, x: 0, y: 0 };
      }
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const mx = (clientX ?? cx) - cx;
      const my = (clientY ?? cy) - cy;
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: mx - (mx - prev.x) * ratio,
        y: my - (my - prev.y) * ratio
      };
    });
  }, []);

  const handleStepZoom = useCallback(
    (factor) => {
      setView((prev) => {
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor));
        if (nextScale <= 1.01) return { scale: 1, x: 0, y: 0 };
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: prev.x * ratio,
          y: prev.y * ratio
        };
      });
    },
    []
  );

  const handleResetView = useCallback(() => {
    setView({ scale: 1, x: 0, y: 0 });
    setRotation(0);
  }, []);

  // Lăn cuộn chuột / pinch trackpad để phóng to - thu nhỏ mượt ngay tại vị trí con trỏ chuột
  useEffect(() => {
    if (!image) return;
    const el = overlayRef.current;
    if (!el) return;

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const intensity = e.ctrlKey ? 0.012 : 0.0022;
      const factor = Math.exp(-e.deltaY * intensity);
      setView((prev) => {
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor));
        if (nextScale <= 1.01) {
          return { scale: 1, x: 0, y: 0 };
        }
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight / 2;
        const mx = e.clientX - cx;
        const my = e.clientY - cy;
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: mx - (mx - prev.x) * ratio,
          y: my - (my - prev.y) * ratio
        };
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [image]);

  // Phím tắt bàn phím: Esc đóng, +/- phóng to thu nhỏ, 0 đặt lại 100%
  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleStepZoom(1.25);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleStepZoom(1 / 1.25);
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [image, onClose, handleStepZoom, handleResetView]);

  // Kéo chuột di chuyển ảnh khi đang zoom > 1x
  useEffect(() => {
    if (!isDragging) return;

    const onMouseMove = (e) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.startClientX;
      const dy = e.clientY - dragRef.current.startClientY;
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
        suppressBackdropClickRef.current = true;
      }
      setView((prev) => ({
        ...prev,
        x: dragRef.current.originX + dx,
        y: dragRef.current.originY + dy
      }));
    };

    const onMouseUp = () => {
      dragRef.current.active = false;
      setIsDragging(false);
      setTimeout(() => {
        suppressBackdropClickRef.current = false;
      }, 60);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isDragging]);

  if (!image) return null;

  const handleMouseDownImage = (e) => {
    if (e.button !== 0 || view.scale <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: view.x,
      originY: view.y,
      moved: false
    };
    setIsDragging(true);
  };

  const handleDoubleClickImage = (e) => {
    e.stopPropagation();
    if (view.scale > 1.05) {
      setView({ scale: 1, x: 0, y: 0 });
    } else {
      zoomAtPoint(2.4, e.clientX, e.clientY);
    }
  };

  // Cảm ứng 2 ngón (pinch-to-zoom) và 1 ngón kéo ảnh trên điện thoại
  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      pinchRef.current = {
        active: true,
        initialDist: Math.max(dist, 1),
        initialScale: view.scale,
        initialMidX: (t1.clientX + t2.clientX) / 2,
        initialMidY: (t1.clientY + t2.clientY) / 2,
        originX: view.x,
        originY: view.y
      };
      dragRef.current.active = false;
    } else if (e.touches.length === 1 && view.scale > 1) {
      const t = e.touches[0];
      dragRef.current = {
        active: true,
        startClientX: t.clientX,
        startClientY: t.clientY,
        originX: view.x,
        originY: view.y,
        moved: false
      };
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2 && pinchRef.current.active) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      const nextScale = Math.min(
        MAX_SCALE,
        Math.max(MIN_SCALE, pinchRef.current.initialScale * (dist / pinchRef.current.initialDist))
      );
      if (nextScale <= 1.01) {
        setView({ scale: 1, x: 0, y: 0 });
        return;
      }
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const initMx = pinchRef.current.initialMidX - cx;
      const initMy = pinchRef.current.initialMidY - cy;
      const ratio = nextScale / pinchRef.current.initialScale;
      const panDeltaX = midX - pinchRef.current.initialMidX;
      const panDeltaY = midY - pinchRef.current.initialMidY;
      setView({
        scale: nextScale,
        x: initMx - (initMx - pinchRef.current.originX) * ratio + panDeltaX,
        y: initMy - (initMy - pinchRef.current.originY) * ratio + panDeltaY
      });
      suppressBackdropClickRef.current = true;
    } else if (e.touches.length === 1 && dragRef.current.active) {
      const t = e.touches[0];
      const dx = t.clientX - dragRef.current.startClientX;
      const dy = t.clientY - dragRef.current.startClientY;
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
        suppressBackdropClickRef.current = true;
      }
      setView((prev) => ({
        ...prev,
        x: dragRef.current.originX + dx,
        y: dragRef.current.originY + dy
      }));
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current.active = false;
    dragRef.current.active = false;
    setTimeout(() => {
      suppressBackdropClickRef.current = false;
    }, 80);
  };

  const handleBackdropClick = () => {
    if (suppressBackdropClickRef.current) return;
    onClose();
  };

  const rawFileName =
    image.split('?')[0].substring(image.split('?')[0].lastIndexOf('/') + 1) || 'image.png';
  const downloadHref = getDownloadFileUrl(image, rawFileName);
  const zoomPercent = Math.round(view.scale * 100);

  return createPortal(
    <div
      ref={overlayRef}
      style={styles.overlay}
      onClick={handleBackdropClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="anim-fade"
    >
      {/* Nút đóng góc phải trên */}
      <button
        type="button"
        style={styles.closeBtn}
        className="btn-interactive"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        title="Đóng (Esc)"
        aria-label="Đóng xem ảnh"
      >
        <FiX size={20} />
      </button>

      {/* Ảnh chính hỗ trợ lăn chuột zoom, đúp chuột phóng nhanh và giữ kéo */}
      <img
        src={image}
        alt="Xem ảnh phóng to"
        draggable={false}
        onMouseDown={handleMouseDownImage}
        onDoubleClick={handleDoubleClickImage}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...styles.img,
          cursor: view.scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
          willChange: isDragging || pinchRef.current.active ? 'transform' : 'auto',
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale}) rotate(${rotation}deg)`,
          transition:
            isDragging || pinchRef.current.active
              ? 'none'
              : 'transform 0.14s cubic-bezier(0.22, 1, 0.36, 1)'
        }}
      />

      {/* Thanh điều khiển Zoom / Xoay / Tải ảnh nổi phía dưới */}
      <div
        style={styles.toolbar}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => handleStepZoom(1 / 1.25)}
          disabled={view.scale <= MIN_SCALE + 0.01}
          style={{
            ...styles.toolBtn,
            opacity: view.scale <= MIN_SCALE + 0.01 ? 0.4 : 1,
            cursor: view.scale <= MIN_SCALE + 0.01 ? 'not-allowed' : 'pointer'
          }}
          className="btn-interactive"
          title="Thu nhỏ (-)"
          aria-label="Thu nhỏ"
        >
          <FiZoomOut size={17} />
        </button>

        <button
          type="button"
          onClick={handleResetView}
          style={styles.zoomBadgeBtn}
          className="btn-interactive"
          title="Đặt lại kích thước gốc (100%)"
        >
          {zoomPercent}%
        </button>

        <button
          type="button"
          onClick={() => handleStepZoom(1.25)}
          disabled={view.scale >= MAX_SCALE - 0.01}
          style={{
            ...styles.toolBtn,
            opacity: view.scale >= MAX_SCALE - 0.01 ? 0.4 : 1,
            cursor: view.scale >= MAX_SCALE - 0.01 ? 'not-allowed' : 'pointer'
          }}
          className="btn-interactive"
          title="Phóng to (+)"
          aria-label="Phóng to"
        >
          <FiZoomIn size={17} />
        </button>

        <div style={styles.divider} />

        <button
          type="button"
          onClick={() => setRotation((r) => (r + 90) % 360)}
          style={styles.toolBtn}
          className="btn-interactive"
          title="Xoay ảnh 90°"
          aria-label="Xoay ảnh 90 độ"
        >
          <FiRotateCw size={16} />
        </button>

        <a
          href={downloadHref}
          download={rawFileName}
          target="_blank"
          rel="noopener noreferrer"
          style={styles.toolBtn}
          className="btn-interactive"
          title="Tải ảnh gốc về máy"
          aria-label="Tải ảnh về máy"
        >
          <FiDownload size={16} />
        </a>
      </div>
    </div>,
    document.body
  );
}

const styles = {
  overlay: {
    position: 'fixed',
    inset: 0,
    width: '100vw',
    height: 'var(--app-height, 100dvh)',
    backgroundColor: 'rgba(6, 9, 16, 0.9)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    zIndex: 99999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    touchAction: 'none',
    userSelect: 'none'
  },
  closeBtn: {
    position: 'absolute',
    top: 'calc(16px + env(safe-area-inset-top, 0px))',
    right: '20px',
    background: 'rgba(20, 26, 40, 0.78)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    color: '#ffffff',
    width: '42px',
    height: '42px',
    borderRadius: '50%',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
    zIndex: 100001
  },
  img: {
    maxWidth: '90vw',
    maxHeight: '86vh',
    objectFit: 'contain',
    borderRadius: '8px',
    boxShadow: '0 16px 48px rgba(0, 0, 0, 0.55)',
    userSelect: 'none',
    WebkitUserDrag: 'none'
  },
  toolbar: {
    position: 'absolute',
    bottom: 'calc(22px + env(safe-area-inset-bottom, 0px))',
    left: '50%',
    transform: 'translateX(-50%)',
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    padding: '6px 10px',
    borderRadius: '999px',
    background: 'rgba(17, 22, 35, 0.88)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    zIndex: 100001
  },
  toolBtn: {
    width: '34px',
    height: '34px',
    borderRadius: '50%',
    border: 'none',
    background: 'transparent',
    color: '#f8fafc',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    textDecoration: 'none'
  },
  zoomBadgeBtn: {
    minWidth: '56px',
    height: '30px',
    padding: '0 8px',
    borderRadius: '999px',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    background: 'rgba(255, 255, 255, 0.06)',
    color: '#f8fafc',
    fontSize: '0.78rem',
    fontWeight: '600',
    fontVariantNumeric: 'tabular-nums',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  divider: {
    width: '1px',
    height: '18px',
    background: 'rgba(255, 255, 255, 0.14)',
    margin: '0 4px'
  }
};
