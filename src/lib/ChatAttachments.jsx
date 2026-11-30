// The chat's photo and video pieces, shared by the client's Messages and the coach's
// thread: the attachment inside a message, the attach button, the file waiting to be sent,
// (useChatAttachment in chatMedia.js holds that file and uploads it on send).
import { useRef, useState } from 'react'
import { Paperclip, X, Play } from 'lucide-react'
import { PhotoViewer } from '../ui'
import { useChatMediaUrl } from './chatMedia'

// A photo or video in a message. Photos open full screen; videos play in place.
export function ChatAttachment({ path, kind }) {
  const url = useChatMediaUrl(path)
  const [open, setOpen] = useState(false)
  const box = 'block w-[240px] max-w-full rounded-[18px] overflow-hidden bg-surface-2'
  if (!url) return <span className={`${box} aspect-[3/4] animate-pulse`} aria-label="Loading" />
  if (kind === 'video') {
    return <video src={url} controls playsInline preload="metadata" className={`${box} max-h-[360px]`} />
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={box} aria-label="Open photo">
        <img src={url} alt="" className="w-full h-auto max-h-[360px] object-cover" loading="lazy" />
      </button>
      {open && <PhotoViewer src={url} onClose={() => setOpen(false)} />}
    </>
  )
}

// A paperclip that opens the phone's photos and camera.
export function AttachButton({ onPick, disabled }) {
  const ref = useRef(null)
  return (
    <>
      <button
        type="button" onClick={() => ref.current?.click()} disabled={disabled} aria-label="Add a photo or video"
        className="w-11 h-11 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-surface-2 shrink-0 disabled:opacity-40"
      >
        <Paperclip size={20} />
      </button>
      <input
        ref={ref} type="file" accept="image/*,video/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }}
      />
    </>
  )
}

// The picked file above the message box, with its upload progress.
export function PendingAttachment({ att, onRemove }) {
  if (!att.file) return null
  const status = att.stage === 'shrinking' ? `Getting the video ready, ${Math.round((att.progress || 0) * 100)}%` : att.stage === 'uploading' ? 'Sending...' : att.kind === 'video' ? 'Video ready to send' : 'Photo ready to send'
  return (
    <div className="flex items-center gap-3 mb-2 p-1.5 pr-2 rounded-[18px] bg-surface-2">
      <span className="relative w-12 h-12 rounded-[12px] overflow-hidden bg-surface shrink-0">
        {att.kind === 'image'
          ? <img src={att.preview} alt="" className="w-full h-full object-cover" />
          : <><video src={att.preview} muted playsInline preload="metadata" className="w-full h-full object-cover" /><Play size={16} className="absolute inset-0 m-auto text-on-hero" fill="currentColor" /></>}
      </span>
      <span className="flex-1 min-w-0 text-[13px] font-semibold text-ink truncate">{status}</span>
      {!att.stage && (
        <button type="button" onClick={onRemove} aria-label="Remove attachment" className="w-9 h-9 rounded-full flex items-center justify-center text-muted hover:bg-surface shrink-0">
          <X size={18} />
        </button>
      )}
    </div>
  )
}
