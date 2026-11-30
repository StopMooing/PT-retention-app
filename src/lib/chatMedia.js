// Photos and videos in the coach chat (form checks). Files live in the private
// "chat-media" bucket under the client's id (<client id>/<time>-<random>.<ext>), so only
// that client and their coach can upload or see them (storage policies in migration
// chat_media). The app shows them through signed links that last an hour.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { canShrink, shrinkVideo } from './shrinkVideo'

export const CHAT_BUCKET = 'chat-media'
export const MAX_CHAT_MB = 50

// What a message with an attachment says when the sender wrote nothing.
export const defaultCaption = (kind) => (kind === 'video' ? 'Form check' : 'Photo')

export const kindOf = (file) => (file?.type?.startsWith('video/') || /\.(mov|mp4|webm|m4v)$/i.test(file?.name || '') ? 'video' : 'image')

// Phone photos are 3 to 8 MB. Shrink to 1600 px on the long side as a JPEG (about 300 KB).
// If the browser can't read it, send the original when it is a type the bucket accepts.
async function shrinkImage(file) {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('encode')
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
  } catch {
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) return file
    throw new Error('unreadable')
  }
}

// Uploads one file for a client's thread. onStage('shrinking', 0..1) then ('uploading').
// Returns { path, kind } or { error } with message too_big | too_long | unreadable | upload.
export async function uploadChatMedia(clientId, original, onStage) {
  const kind = kindOf(original)
  let file = original
  try {
    if (kind === 'image') {
      file = await shrinkImage(original)
    } else {
      const mov = /quicktime/.test(original.type) || /\.mov$/i.test(original.name || '')
      if (canShrink() && (original.size > 15 * 1024 * 1024 || mov)) {
        try {
          file = await shrinkVideo(original, (p) => onStage?.('shrinking', p))
        } catch (e) {
          if (e.message === 'too_long') return { error: e }
          file = original
        }
      }
    }
  } catch (e) {
    return { error: e }
  }
  if (file.size > MAX_CHAT_MB * 1024 * 1024) return { error: new Error('too_big') }
  onStage?.('uploading')
  const ext = kind === 'image' ? 'jpg' : ((file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4')
  const path = `${clientId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const contentType = file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg')
  const { error } = await supabase.storage.from(CHAT_BUCKET).upload(path, file, { contentType, upsert: false })
  if (error) {
    console.error('Chat upload error:', error)
    return { error: new Error('upload') }
  }
  return { path, kind }
}

export function uploadErrorText(e) {
  if (e?.message === 'too_long') return 'That video is over 2 minutes. Trim it to the set you want checked.'
  if (e?.message === 'too_big') return 'That file is too big to send. Try a shorter clip.'
  if (e?.message === 'unreadable') return "Couldn't read that file. Try a different photo or video."
  return "Couldn't send that. Check your signal and try again."
}

// Signed links, kept until shortly before they run out so scrolling doesn't re-ask.
const cache = new Map() // path -> { url, until }
export function useChatMediaUrl(path) {
  const [state, setState] = useState({ path: null, url: null })
  useEffect(() => {
    if (!path) return
    let live = true
    const hit = cache.get(path)
    const ask = hit && hit.until > Date.now()
      ? Promise.resolve(hit.url)
      : supabase.storage.from(CHAT_BUCKET).createSignedUrl(path, 3600).then(({ data, error }) => {
        if (error) { console.error('Chat media link error:', error); return null }
        cache.set(path, { url: data.signedUrl, until: Date.now() + 55 * 60 * 1000 })
        return data.signedUrl
      })
    ask.then((url) => { if (live && url) setState({ path, url }) })
    return () => { live = false }
  }, [path])
  return state.path === path ? state.url : (path ? cache.get(path)?.url ?? null : null)
}

// Holds the file picked for the next message. upload() sends it and returns { path, kind }
// or { error }.
export function useChatAttachment(clientId) {
  const [att, setAtt] = useState({ file: null, kind: null, preview: null, stage: null, progress: 0 })
  useEffect(() => () => { if (att.preview) URL.revokeObjectURL(att.preview) }, [att.preview])
  const pick = useCallback((file) => setAtt({ file, kind: kindOf(file), preview: URL.createObjectURL(file), stage: null, progress: 0 }), [])
  const clear = useCallback(() => setAtt({ file: null, kind: null, preview: null, stage: null, progress: 0 }), [])
  const upload = useCallback(async () => {
    if (!att.file) return null
    const res = await uploadChatMedia(clientId, att.file, (stage, progress) => setAtt((a) => ({ ...a, stage, progress: progress ?? a.progress })))
    if (res.error) setAtt((a) => ({ ...a, stage: null }))
    return res
  }, [att.file, clientId])
  return { att, pick, clear, upload }
}
