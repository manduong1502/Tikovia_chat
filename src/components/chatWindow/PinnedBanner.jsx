import React, { useState } from 'react';
import {
  FiMessageSquare,
  FiImage,
  FiFileText,
  FiMic,
  FiMapPin,
  FiCheckSquare,
  FiClock,
  FiChevronDown,
  FiChevronUp,
  FiX
} from 'react-icons/fi';
import { BsPinAngle } from 'react-icons/bs';
import { parseMessageMetadata } from './chatWindowUtils';

function getPinnedItemMeta(msg) {
  const meta = parseMessageMetadata(msg);
  switch (msg.type) {
    case 'image':
      return { label: 'Hình ảnh', Icon: FiImage, preview: '[Hình ảnh]' };
    case 'file':
      return {
        label: 'Tài liệu',
        Icon: FiFileText,
        preview: meta.fileName || 'Tệp đính kèm'
      };
    case 'voice':
      return { label: 'Tin nhắn thoại', Icon: FiMic, preview: '[Ghi âm giọng nói]' };
    case 'location':
      return { label: 'Vị trí', Icon: FiMapPin, preview: meta.address || 'Vị trí chia sẻ' };
    case 'task':
      return { label: 'Công việc', Icon: FiCheckSquare, preview: msg.content || 'Công việc nhóm' };
    case 'reminder':
      return { label: 'Nhắc hẹn', Icon: FiClock, preview: msg.content || 'Nhắc hẹn' };
    case 'sticker':
      return { label: 'Nhãn dán', Icon: FiMessageSquare, preview: '[Nhãn dán]' };
    case 'text':
    default: {
      const raw = String(msg.content || '').trim();
      const isLink = /^https?:\/\/\S+$/i.test(raw) || /https?:\/\/\S+/i.test(raw);
      return {
        label: 'Tin nhắn',
        Icon: FiMessageSquare,
        preview: isLink && !raw.toLowerCase().startsWith('link') ? `Link · ${raw}` : raw
      };
    }
  }
}

/**
 * Thanh quản lý nhiều tin nhắn ghim kiểu Zalo:
 * - Chế độ thu gọn (Ảnh 2): Hiển thị tin ghim mới nhất + nút "+N ghim ⌄" (Xem thêm) + bấm vào tự cuộn tới tin nhắn gốc.
 * - Chế độ mở rộng (Ảnh 3): Hiển thị "Danh sách ghim (N)" + nút "Thu gọn ⌃", bấm vào từng dòng tự cuộn tới tin đó, kèm nút Bỏ ghim nhanh.
 */
export default function PinnedBanner({
  pinnedMessages,
  getSenderName,
  onSelectPinned,
  onUnpinMessage
}) {
  const [expanded, setExpanded] = useState(false);

  if (!pinnedMessages || pinnedMessages.length === 0) return null;

  const primaryMsg = pinnedMessages[0];
  const extraCount = pinnedMessages.length - 1;

  if (!expanded) {
    const { label, Icon, preview } = getPinnedItemMeta(primaryMsg);
    const senderLabel = getSenderName ? getSenderName(primaryMsg) : primaryMsg.sender?.displayName || 'Thành viên';

    return (
      <div style={bannerStyles.wrapper}>
        <div style={bannerStyles.collapsedBar}>
          <div
            style={bannerStyles.clickableMain}
            className="list-row-smooth"
            onClick={() => onSelectPinned && onSelectPinned(primaryMsg.id)}
            title="Bấm để cuộn tới tin nhắn được ghim"
          >
            <div style={bannerStyles.iconCircle}>
              <Icon size={15} />
            </div>
            <div style={bannerStyles.textCol}>
              <div style={bannerStyles.typeTitleRow}>
                <span style={bannerStyles.typeTitle}>{label}</span>
              </div>
              <div style={bannerStyles.previewLine}>
                <span style={bannerStyles.senderSpan}>{senderLabel}: </span>
                <span>{preview}</span>
              </div>
            </div>
          </div>

          <div style={bannerStyles.rightActions}>
            {extraCount > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(true);
                }}
                style={bannerStyles.morePinsBtn}
                className="btn-interactive"
                title="Xem toàn bộ danh sách tin nhắn đã ghim"
              >
                <span>+{extraCount} ghim</span>
                <FiChevronDown size={13} />
              </button>
            )}
            {onUnpinMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnpinMessage(primaryMsg.id);
                }}
                style={bannerStyles.unpinIconBtn}
                className="inline-action-btn"
                title="Bỏ ghim tin nhắn này"
              >
                <FiX size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={bannerStyles.wrapper}>
      <div style={bannerStyles.expandedPanel}>
        <div style={bannerStyles.expandedHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <BsPinAngle size={13} style={{ color: '#fb7185', transform: 'rotate(45deg)' }} />
            <span style={bannerStyles.expandedHeaderTitle}>
              Danh sách ghim ({pinnedMessages.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            style={bannerStyles.collapseBtn}
            className="btn-interactive"
          >
            <span>Thu gọn</span>
            <FiChevronUp size={14} />
          </button>
        </div>

        <div style={bannerStyles.expandedList} className="scroll-optimized">
          {pinnedMessages.map((item, idx) => {
            const { label, Icon, preview } = getPinnedItemMeta(item);
            const senderLabel = getSenderName ? getSenderName(item) : item.sender?.displayName || 'Thành viên';
            return (
              <div
                key={item.id}
                style={{
                  ...bannerStyles.expandedRow,
                  borderBottom:
                    idx < pinnedMessages.length - 1 ? '1px solid var(--border-color)' : 'none'
                }}
                className="list-row-smooth"
                onClick={() => {
                  setExpanded(false);
                  if (onSelectPinned) onSelectPinned(item.id);
                }}
                title="Bấm để cuộn tới vị trí tin nhắn này"
              >
                <div style={bannerStyles.iconCircle}>
                  <Icon size={15} />
                </div>
                <div style={bannerStyles.textCol}>
                  <span style={bannerStyles.typeTitle}>{label}</span>
                  <div style={bannerStyles.previewLine}>
                    <span style={bannerStyles.senderSpan}>{senderLabel}: </span>
                    <span>{preview}</span>
                  </div>
                </div>
                {onUnpinMessage && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUnpinMessage(item.id);
                    }}
                    style={bannerStyles.unpinRowBtn}
                    className="btn-interactive"
                    title="Bỏ ghim tin nhắn này"
                  >
                    Bỏ ghim
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const bannerStyles = {
  wrapper: {
    margin: '0 16px 6px 16px',
    zIndex: 6,
    flexShrink: 0
  },
  collapsedBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '10px',
    background: 'var(--bg-secondary)',
    border: '1px solid rgba(244, 63, 94, 0.28)',
    borderRadius: '14px',
    padding: '6px 10px 6px 8px',
    boxShadow: 'var(--shadow-sm)'
  },
  clickableMain: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flex: 1,
    minWidth: 0,
    padding: '4px 6px',
    borderRadius: '10px',
    cursor: 'pointer'
  },
  iconCircle: {
    width: '30px',
    height: '30px',
    borderRadius: '50%',
    background: 'rgba(59, 130, 246, 0.14)',
    border: '1px solid rgba(59, 130, 246, 0.28)',
    color: '#60a5fa',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  textCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
    flex: 1,
    minWidth: 0
  },
  typeTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px'
  },
  typeTitle: {
    fontSize: '0.76rem',
    fontWeight: '700',
    color: 'var(--text-primary)',
    lineHeight: '1.2'
  },
  previewLine: {
    fontSize: '0.78rem',
    color: 'var(--text-secondary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    lineHeight: '1.3'
  },
  senderSpan: {
    color: 'var(--text-primary)',
    fontWeight: '500'
  },
  rightActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    flexShrink: 0
  },
  morePinsBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '5px 10px',
    borderRadius: '8px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    fontSize: '0.75rem',
    fontWeight: '600',
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  },
  unpinIconBtn: {
    width: '28px',
    height: '28px',
    borderRadius: '50%',
    border: 'none',
    background: 'none',
    color: 'var(--text-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  expandedPanel: {
    background: 'var(--bg-secondary)',
    border: '1px solid rgba(244, 63, 94, 0.32)',
    borderRadius: '14px',
    boxShadow: 'var(--shadow-md)',
    overflow: 'hidden'
  },
  expandedHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 14px',
    borderBottom: '1px solid var(--border-color)',
    background: 'rgba(255, 255, 255, 0.02)'
  },
  expandedHeaderTitle: {
    fontSize: '0.8rem',
    fontWeight: '700',
    color: 'var(--text-primary)'
  },
  collapseBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    fontSize: '0.76rem',
    fontWeight: '600',
    cursor: 'pointer',
    padding: '4px 6px',
    borderRadius: '6px'
  },
  expandedList: {
    maxHeight: '230px',
    overflowY: 'auto'
  },
  expandedRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '9px 14px',
    cursor: 'pointer'
  },
  unpinRowBtn: {
    padding: '4px 8px',
    borderRadius: '6px',
    border: '1px solid rgba(244, 63, 94, 0.28)',
    background: 'rgba(244, 63, 94, 0.1)',
    color: '#fda4af',
    fontSize: '0.7rem',
    fontWeight: '600',
    cursor: 'pointer',
    flexShrink: 0
  }
};
