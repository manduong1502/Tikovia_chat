import { useState, useCallback, useRef } from 'react';
import { primeMediaElement, setVoiceCallAudioMode } from '../utils/sound';

export default function useCall() {
  const [callState, setCallState] = useState('idle'); // 'idle', 'calling', 'incoming', 'connected'
  const [callInfo, setCallInfo] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [peerInstance, setPeerInstance] = useState(null);
  const remoteAudioRef = useRef(null);

  // Nhận tín hiệu gọi thoại/video trực tiếp từ cử chỉ bấm nút của người dùng
  const handleStartCall = useCallback((isVideoCall, activeConversation, user) => {
    if (!activeConversation || !user) return;
    const otherMember = activeConversation.members?.find((m) => m.user?.id !== user.id);
    if (!otherMember?.user) return;

    // Chuyển phiên âm thanh iOS sang 'play-and-record' TRƯỚC khi mở micro & mở khóa thẻ <audio> ngay trong cú chạm
    setVoiceCallAudioMode(true);
    primeMediaElement(remoteAudioRef.current);

    setCallInfo({
      to: otherMember.user.id,
      from: user.id,
      callerName: otherMember.nickname || otherMember.user.displayName,
      callerAvatar: otherMember.user.avatarUrl,
      isVideo: Boolean(isVideoCall),
      conversationId: activeConversation.id
    });
    setCallState('calling');
  }, []);

  return {
    callState,
    setCallState,
    callInfo,
    setCallInfo,
    localStream,
    setLocalStream,
    remoteStream,
    setRemoteStream,
    peerInstance,
    setPeerInstance,
    remoteAudioRef,
    handleStartCall
  };
}
