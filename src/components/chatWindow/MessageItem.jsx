import React from 'react';
import { FiCheck, FiCheckSquare, FiSmile, FiCopy, FiCornerUpLeft, FiShare2, FiEdit3, FiTrash2, FiMoreHorizontal } from 'react-icons/fi';
import { BsPinAngle } from 'react-icons/bs';
import Avatar from '../Avatar';
import MessageContent, { ReplyContext } from './MessageContent';
import { styles } from './chatWindowStyles';
import { spawnReactionBurst } from './chatWindowUtils';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😭', '😡'];

// Tái sử dụng 1 instance Intl.DateTimeFormat duy nhất (nhanh hơn ~800 lần so với gọi toLocaleTimeString tạo mới mỗi dòng)
const MESSAGE_TIME_FORMATTER = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' });
function formatMessageTime(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  return Number.isNaN(d.getTime()) ? '' : MESSAGE_TIME_FORMATTER.format(d);
}

/**
 * Một dòng tin nhắn trong khung chat (dải phân cách ngày + bong bóng + menu thao tác + cảm xúc + giờ gửi).
 * Được bọc React.memo: mọi prop là giá trị nguyên thủy, chính đối tượng `msg` (chỉ đổi khi tin nhắn đó đổi)
 * hoặc đối tượng `actions` ổn định → dòng không liên quan sẽ không vẽ lại khi trạng thái của dòng khác thay đổi.
 */
function MessageItem({
  msg,
  isMe,
  userId,
  dateSeparatorText,
  isGroupStart,
  isGroupEnd,
  senderName,
  replySenderName,
  isPopoverOpen,
  popoverDirection,
  popoverStyle,
  isReactPickerOpen,
  isTimeShown,
  isSearchMatch,
  isActiveSearchMatch,
  isJumpHighlighted,
  isSelectMode,
  isSelected,
  readBy,
  actions
}) {
  const totalReactions = msg.reactions?.length || 0;
  const reactionCounts = msg.reactions?.reduce((acc, r) => {
    acc[r.type] = (acc[r.type] || 0) + 1;
    return acc;
  }, {}) || {};
  const reactionTypes = Object.keys(reactionCounts).sort((a, b) => reactionCounts[b] - reactionCounts[a]);

  const isSingle = isGroupStart && isGroupEnd;
  const isPinnedActive = Boolean(msg.isPinned && !msg.isRecalled);
  const canSelect = Boolean(!msg.isRecalled && msg.status !== 'sending');

  return (
    <React.Fragment>
      {dateSeparatorText != null && (
        <div style={styles.dateSeparator}>
          <span style={styles.dateSeparatorText}>
            {dateSeparatorText}
          </span>
        </div>
      )}
      <div 
        id={`msg-${msg.id}`}
        className="message-row-hover"
        onClick={
          isSelectMode && canSelect
            ? (e) => {
                e.stopPropagation();
                actions.toggleSelectMsg(msg.id);
              }
            : undefined
        }
        style={{
          ...styles.messageRow,
          ...(isSelectMode
            ? {
                width: '100%',
                maxWidth: '100%',
                alignSelf: 'stretch',
                justifyContent: 'flex-start',
                alignItems: 'center',
                padding: '4px 8px',
                borderRadius: '12px',
                background: isSelected ? 'rgba(59, 130, 246, 0.11)' : 'transparent',
                cursor: canSelect ? 'pointer' : 'default'
              }
            : {
                alignSelf: isMe ? 'flex-end' : 'flex-start',
                justifyContent: isMe ? 'flex-end' : 'flex-start'
              }),
          marginBottom: totalReactions > 0 ? '16px' : isGroupEnd ? '12px' : '3px'
        }}
      >
        {isSelectMode && (
          <div
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              border: isSelected ? '1.5px solid #3b82f6' : '1.5px solid rgba(148, 163, 184, 0.5)',
              background: isSelected ? '#3b82f6' : 'rgba(15, 23, 42, 0.45)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              marginRight: '10px',
              opacity: canSelect ? 1 : 0.3
            }}
          >
            {isSelected && <FiCheck size={12} strokeWidth={3} />}
          </div>
        )}
        {!isMe && (
          !isGroupEnd ? (
            <div style={{ width: '32px', height: '32px' }} />
          ) : (
            <Avatar 
              url={msg.sender?.avatarUrl} 
              name={msg.sender?.displayName || msg.sender?.username || 'User'} 
              size={32} 
              style={styles.messageAvatar}
            />
          )
        )}
        <div
          style={{
            ...styles.messageContentWrapper,
            ...(isSelectMode && isMe ? { marginLeft: 'auto', maxWidth: '82%' } : isSelectMode ? { maxWidth: '82%' } : {})
          }}
        >
          {senderName != null && <span style={styles.senderLabel}>{senderName}</span>}
          {isPinnedActive && (
            <div
              style={{
                alignSelf: isMe ? 'flex-end' : 'flex-start',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '1px 8px',
                borderRadius: '999px',
                background: 'rgba(244, 63, 94, 0.14)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                color: '#fda4af',
                fontSize: '0.66rem',
                fontWeight: '600',
                marginBottom: '2px'
              }}
            >
              <BsPinAngle size={10} style={{ transform: 'rotate(45deg)' }} />
              <span>Đã ghim</span>
            </div>
          )}
          
          <div style={{
            ...styles.bubbleWrapper,
            flexDirection: isMe ? 'row-reverse' : 'row',
            alignSelf: isMe ? 'flex-end' : 'flex-start'
          }}>
            <div 
              className={`chat-message-bubble ${
                msg.isRecalled 
                  ? '' 
                  : (msg.type === 'image' || msg.type === 'sticker') 
                  ? 'bubble-media' 
                  : (msg.type === 'call' || msg.type === 'task' || msg.type === 'file')
                  ? 'bubble-call' 
                  : isMe 
                  ? 'bubble-sent-premium' 
                  : 'bubble-received-premium'
              } ${
                !isSingle
                  ? (isMe
                      ? (isGroupStart ? 'bubble-group-sent-start' : isGroupEnd ? 'bubble-group-sent-end' : 'bubble-group-sent-middle')
                      : (isGroupStart ? 'bubble-group-received-start' : isGroupEnd ? 'bubble-group-received-end' : 'bubble-group-received-middle'))
                  : ''
              } ${isPinnedActive ? 'bubble-pinned-highlight' : ''} ${isJumpHighlighted ? 'bubble-jump-highlight' : ''}`}
              onContextMenu={(e) => {
                e.preventDefault();
                if (isSelectMode || msg.status === 'sending' || msg.isRecalled) return;
                if (isPopoverOpen) {
                  actions.closePopover();
                } else {
                  actions.openPopover(e, msg.id, isMe);
                }
              }}
              onTouchStart={(e) => {
                if (isSelectMode || msg.status === 'sending' || msg.isRecalled) return;
                actions.startLongPress(e, msg.id, isMe);
              }}
              onTouchEnd={actions.cancelLongPress}
              onTouchMove={actions.cancelLongPress}
              onClick={(e) => {
                if (isSelectMode) {
                  if (canSelect) {
                    e.stopPropagation();
                    actions.toggleSelectMsg(msg.id);
                  }
                  return;
                }
                e.stopPropagation();
                if (!isGroupEnd) {
                  actions.toggleTime(msg.id);
                }
              }}
              style={{
                ...styles.messageBubble,
                background: msg.isRecalled ? 'rgba(255,255,255,0.02)' : (msg.type === 'image' || msg.type === 'sticker' || msg.type === 'file') ? 'transparent' : ['call', 'task'].includes(msg.type) ? 'var(--bg-glass-active)' : undefined,
                border: isSearchMatch
                  ? '1px solid #f59e0b'
                  : ((msg.type === 'image' || msg.type === 'sticker' || msg.type === 'file') && !msg.isRecalled ? 'none' : ['call', 'task'].includes(msg.type) ? '1px solid var(--border-color)' : undefined),
                boxShadow: isSearchMatch
                  ? (isActiveSearchMatch
                      ? '0 0 0 3px #f59e0b, 0 4px 14px rgba(245, 158, 11, 0.4)'
                      : '0 0 0 2px rgba(245, 158, 11, 0.4)')
                  : ((msg.type === 'image' || msg.type === 'sticker' || msg.type === 'file' || ['call', 'task'].includes(msg.type)) && !msg.isRecalled ? 'none' : undefined),
                padding: (msg.type === 'image' || msg.type === 'sticker' || msg.type === 'file' || ['call', 'task'].includes(msg.type)) && !msg.isRecalled ? '0' : '10px 14px',
                color: ['call', 'task'].includes(msg.type) ? 'var(--text-primary)' : isMe ? '#ffffff' : 'var(--text-primary)',
                borderRadius: ['call', 'task', 'file'].includes(msg.type) ? '14px' : !isSingle ? undefined : isMe ? 'var(--radius-md) var(--radius-md) 4px var(--radius-md)' : 'var(--radius-md) var(--radius-md) var(--radius-md) 4px',
                cursor: !isGroupEnd ? 'pointer' : 'default',
                opacity: msg.status === 'sending' ? 0.6 : 1,
                transform: isActiveSearchMatch ? 'scale(1.03)' : 'none',
                transition: 'all 0.25s ease'
              }}
            >
              {msg.replyTo && <ReplyContext replyTo={msg.replyTo} isMe={isMe} senderName={replySenderName} />}
              <div style={isSelectMode ? { pointerEvents: 'none' } : undefined}>
                <MessageContent msg={msg} isMe={isMe} userId={userId} actions={actions} />
              </div>
            </div>

            {/* Options Trigger Buttons next to bubble — bọc vùng đệm vô hình liền mạch với bong bóng để di chuột sang bấm cực dễ */}
            {!isSelectMode && !msg.isRecalled && msg.status !== 'sending' && (
              <div
                style={{
                  position: 'absolute',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  ...(isMe
                    ? { right: '100%', left: 'auto', padding: '12px 8px 12px 14px' }
                    : { left: '100%', right: 'auto', padding: '12px 14px 12px 8px' }),
                  display: 'flex',
                  alignItems: 'center',
                  zIndex: 15
                }}
                className={`hover-menu-btn-desktop${isReactPickerOpen ? ' is-open' : ''}`}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '3px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    padding: '4px 6px',
                    borderRadius: '22px',
                    boxShadow: 'var(--shadow-sm)',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {/* 1. Emoji Reaction Button */}
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.setReactPicker(isReactPickerOpen ? null : msg.id);
                      }}
                      style={styles.inlineActionBtn}
                      className="inline-action-btn btn-interactive"
                      title="Thả cảm xúc"
                    >
                      <FiSmile size={16} />
                    </button>
                    {/* Inline emoji picker popup — dùng paddingBottom thay vì marginBottom để nối liền vùng hover */}
                    {isReactPickerOpen && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '100%',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          paddingBottom: '10px',
                          zIndex: 1000
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            background: 'rgba(17, 21, 32, 0.96)',
                            backdropFilter: 'blur(16px)',
                            WebkitBackdropFilter: 'blur(16px)',
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            padding: '5px 8px',
                            borderRadius: '22px',
                            gap: '4px',
                            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.55)'
                          }}
                        >
                          {REACTION_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              onClick={(e) => {
                                e.stopPropagation();
                                spawnReactionBurst(emoji, e.clientX, e.clientY);
                                actions.toggleReaction(msg.id, emoji);
                                actions.setReactPicker(null);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                fontSize: '1.25rem',
                                cursor: 'pointer',
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                              className="inline-action-btn btn-interactive"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2. Copy Text Button (Only for text type) */}
                  {msg.type === 'text' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard.writeText(msg.content);
                      }}
                      style={styles.inlineActionBtn}
                      className="inline-action-btn btn-interactive"
                      title="Sao chép"
                    >
                      <FiCopy size={15} />
                    </button>
                  )}

                  {/* 3. Reply Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      actions.reply(msg);
                    }}
                    style={styles.inlineActionBtn}
                    className="inline-action-btn btn-interactive"
                    title="Trả lời"
                  >
                    <FiCornerUpLeft size={16} />
                  </button>

                  {/* 4. Forward Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      actions.forward(msg);
                    }}
                    style={styles.inlineActionBtn}
                    className="inline-action-btn btn-interactive"
                    title="Chuyển tiếp"
                  >
                    <FiShare2 size={15} />
                  </button>

                  {/* 5. Pin Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      actions.pin(msg.id);
                    }}
                    style={{
                      ...styles.inlineActionBtn,
                      ...(msg.isPinned
                        ? { color: '#fb7185', background: 'rgba(244, 63, 94, 0.14)' }
                        : {})
                    }}
                    className="inline-action-btn btn-interactive"
                    title={msg.isPinned ? 'Bỏ ghim' : 'Ghim tin nhắn'}
                  >
                    <BsPinAngle size={15} style={{ transform: msg.isPinned ? 'rotate(45deg)' : 'none' }} />
                  </button>

                  {/* 6. Edit Button (Only for own text messages) */}
                  {isMe && msg.type === 'text' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.edit(msg);
                      }}
                      style={styles.inlineActionBtn}
                      className="inline-action-btn btn-interactive"
                      title="Sửa tin nhắn"
                    >
                      <FiEdit3 size={15} />
                    </button>
                  )}

                  {/* 7. Recall Button (Only for own messages) */}
                  {isMe && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm('Bạn có chắc muốn thu hồi tin nhắn này đối với mọi người?')) {
                          actions.recall(msg.id);
                        }
                      }}
                      style={{
                        ...styles.inlineActionBtn,
                        color: 'var(--danger)'
                      }}
                      className="inline-action-btn btn-interactive"
                      title="Gỡ tin nhắn"
                    >
                      <FiTrash2 size={15} />
                    </button>
                  )}
                  {/* 8. More Button (mở menu đầy đủ gồm Chọn nhiều tin nhắn / Xóa phía tôi ngay trên Desktop giống Zalo) */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isPopoverOpen) {
                        actions.closePopover();
                      } else {
                        actions.openPopover(e, msg.id, isMe);
                      }
                    }}
                    style={styles.inlineActionBtn}
                    className="inline-action-btn btn-interactive"
                    title="Thêm tùy chọn"
                  >
                    <FiMoreHorizontal size={15} />
                  </button>
                </div>
              </div>
            )}

            {/* Popover Action Menu */}
            {isPopoverOpen && (
              <div 
                style={{
                  ...styles.actionPopover,
                  ...popoverStyle
                }}
                className={`action-popover-box ${isMe ? 'is-me-popover' : 'is-other-popover'} dir-${popoverDirection}`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Emojis selection row */}
                <div style={styles.popoverEmojisRow}>
                  {REACTION_EMOJIS.map(emoji => {
                    const hasReacted = msg.reactions?.some(r => r.userId === userId && r.type === emoji);
                    return (
                      <button 
                        key={emoji} 
                        onClick={(e) => {
                          spawnReactionBurst(emoji, e.clientX, e.clientY);
                          actions.toggleReaction(msg.id, emoji);
                          actions.closePopover();
                        }}
                        style={{
                          ...styles.popoverEmojiBtn,
                          background: hasReacted ? 'rgba(255,255,255,0.15)' : 'none'
                        }}
                        className="btn-interactive"
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>

                {/* Actions list */}
                <div style={styles.popoverActionsRow}>
                  {msg.type === 'text' && (
                    <button 
                      onClick={() => {
                        navigator.clipboard.writeText(msg.content);
                        actions.closePopover();
                      }}
                      style={styles.popoverActionItem}
                      className="btn-interactive"
                    >
                      Sao chép
                    </button>
                  )}
                  <button 
                    onClick={() => {
                      actions.reply(msg);
                      actions.closePopover();
                    }}
                    style={styles.popoverActionItem}
                    className="btn-interactive"
                  >
                    Trả lời
                  </button>
                  <button 
                    onClick={() => {
                      actions.pin(msg.id);
                      actions.closePopover();
                    }}
                    style={styles.popoverActionItem}
                    className="btn-interactive"
                  >
                    {msg.isPinned ? 'Bỏ ghim' : 'Ghim'}
                  </button>
                  <button 
                    onClick={() => {
                      actions.forward(msg);
                      actions.closePopover();
                    }}
                    style={styles.popoverActionItem}
                    className="btn-interactive"
                  >
                    Chuyển tiếp
                  </button>
                  {isMe && (
                    <button 
                      onClick={() => {
                        if (confirm('Bạn có chắc muốn thu hồi tin nhắn này đối với mọi người?')) {
                          actions.recall(msg.id);
                        }
                        actions.closePopover();
                      }}
                      style={{...styles.popoverActionItem, color: 'var(--danger)'}}
                      className="btn-interactive"
                    >
                      Gỡ/Thu hồi
                    </button>
                  )}
                  {isMe && !msg.isRecalled && msg.type === 'text' && (
                    <button 
                      onClick={() => {
                        actions.edit(msg);
                        actions.closePopover();
                      }}
                      style={styles.popoverActionItem}
                      className="btn-interactive"
                    >
                      Sửa tin nhắn
                    </button>
                  )}
                  <button
                    onClick={() => {
                      actions.enterSelectMode(msg.id);
                      actions.closePopover();
                    }}
                    style={{ ...styles.popoverActionItem, display: 'flex', alignItems: 'center', gap: '8px' }}
                    className="btn-interactive"
                  >
                    <FiCheckSquare size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                    <span>Chọn nhiều tin nhắn</span>
                  </button>
                  <button 
                    onClick={() => {
                        if (confirm('Xóa tin nhắn này phía bạn? Người khác vẫn sẽ nhìn thấy.')) {
                          actions.deleteForMe(msg.id);
                        }
                        actions.closePopover();
                    }}
                    style={{...styles.popoverActionItem, color: 'var(--danger)'}}
                    className="btn-interactive"
                  >
                    Xóa chỉ ở phía tôi
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Reaction Badges */}
          {totalReactions > 0 && (
            <div style={{
              ...styles.reactionsWrapper,
              alignSelf: isMe ? 'flex-end' : 'flex-start',
              justifyContent: isMe ? 'flex-end' : 'flex-start'
            }}>
              {reactionTypes.map(type => (
                <div 
                  key={type} 
                  style={styles.reactionBadge} 
                  title={msg.reactions.filter(r => r.type === type).map(r => r.user.displayName).join(', ')}
                >
                  <span>{type}</span>
                  <span style={styles.reactionCount}>{reactionCounts[type]}</span>
                </div>
              ))}
            </div>
          )}

          {(isGroupEnd || isTimeShown || msg.status === 'sending') && (
            <span style={{
              ...styles.messageTime,
              textAlign: isMe ? 'right' : 'left'
            }}>
              {msg.status === 'sending' 
                ? 'Đang gửi...' 
                : formatMessageTime(msg.createdAt)}
            </span>
          )}
        </div>
      </div>

      {/* Dãy ảnh đại diện thu nhỏ của những người đã đọc tới tin nhắn này (kiểu Messenger) */}
      {readBy && readBy.length > 0 && (
        <div
          style={styles.readReceiptsRow}
          title={`Đã xem bởi ${readBy.map((r) => r.name).join(', ')}`}
        >
          {readBy.slice(0, 5).map((reader) => (
            <Avatar
              key={reader.id}
              url={reader.avatarUrl}
              name={reader.name}
              size={16}
              style={{
                border: '1.5px solid var(--bg-primary)',
                boxShadow: '0 1px 3px rgba(0,0,0,0.35)'
              }}
            />
          ))}
          {readBy.length > 5 && (
            <span style={styles.readReceiptExtraBadge}>+{readBy.length - 5}</span>
          )}
        </div>
      )}
    </React.Fragment>
  );
}

export default React.memo(MessageItem);
