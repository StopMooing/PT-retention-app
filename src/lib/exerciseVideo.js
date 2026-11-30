// A coach's own video for an exercise: an uploaded clip or a YouTube link (exercise_media).
// The coach adds it on the Exercises page; their clients see it when they open that
// exercise in a workout. Row level security returns only the coach's own videos to the
// coach, and only their coach's videos to a client.
// Library exercises also have a YouTube video everyone sees (exercise_library_videos,
// mostly Shorts). The coach's own video wins over it.
import { supabase } from '../supabase'
import { canShrink, shrinkVideo } from './shrinkVideo'

const BUCKET = 'exercise-videos'
export const MAX_VIDEO_MB = 50

// The 11-character id from any YouTube link (watch, youtu.be, shorts, embed), or null.
export function youtubeId(url) {
  const m = String(url || '').trim().match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/)
  return m ? m[1] : null
}

export const isShortLink = (url) => /youtube\.com\/shorts\//.test(String(url || ''))

// The coach's (or, for a client, their coach's) own video, or null.
export async function fetchOwnVideo(exerciseId) {
  const { data, error } = await supabase.from('exercise_media').select('id, kind, url, coach_id').eq('exercise_id', exerciseId).limit(1)
  if (error) { console.error('Exercise video load error:', error); return null }
  return data?.[0] ?? null
}

// The library video, shaped like exercise_media, or null (also when the weekly check found
// it no longer plays).
export async function fetchLibraryVideo(exerciseId) {
  const { data, error } = await supabase.from('exercise_library_videos').select('youtube_id, is_short, channel').eq('exercise_id', exerciseId).eq('ok', true).maybeSingle()
  if (error) { console.error('Library video load error:', error); return null }
  if (!data) return null
  const url = data.is_short ? `https://www.youtube.com/shorts/${data.youtube_id}` : `https://www.youtube.com/watch?v=${data.youtube_id}`
  return { kind: 'youtube', url, library: true, channel: data.channel }
}

// What a client sees: the coach's own video first, else the library one.
export async function fetchExerciseVideo(exerciseId) {
  return (await fetchOwnVideo(exerciseId)) ?? (await fetchLibraryVideo(exerciseId))
}

// Which exercises have a working library video: Set of exercise ids.
export async function fetchLibraryVideoIds() {
  const { data, error } = await supabase.from('exercise_library_videos').select('exercise_id').eq('ok', true)
  if (error) { console.error('Library videos load error:', error); return new Set() }
  return new Set((data ?? []).map((r) => r.exercise_id))
}

// Which exercises this coach has a video for: Set of exercise ids.
export async function fetchMyVideoIds(coachId) {
  const { data, error } = await supabase.from('exercise_media').select('exercise_id').eq('coach_id', coachId)
  if (error) { console.error('Exercise videos load error:', error); return new Set() }
  return new Set((data ?? []).map((r) => r.exercise_id))
}

function storagePath(url) {
  const marker = `/object/public/${BUCKET}/`
  const i = String(url).indexOf(marker)
  return i >= 0 ? decodeURIComponent(url.slice(i + marker.length)) : null
}

async function removeFileOf(media) {
  if (media?.kind !== 'upload') return
  const path = storagePath(media.url)
  if (path) await supabase.storage.from(BUCKET).remove([path])
}

async function save(coachId, exerciseId, kind, url, previous) {
  const { data, error } = await supabase.from('exercise_media')
    .upsert({ coach_id: coachId, exercise_id: exerciseId, kind, url, created_at: new Date().toISOString() }, { onConflict: 'coach_id,exercise_id' })
    .select('id, kind, url, coach_id').single()
  if (error) return { error }
  if (previous && previous.url !== url) await removeFileOf(previous)
  return { media: data }
}

export async function saveYoutubeVideo(coachId, exerciseId, link, previous) {
  const id = youtubeId(link)
  if (!id) return { error: new Error('not_youtube') }
  const url = isShortLink(link) ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`
  return save(coachId, exerciseId, 'youtube', url, previous)
}

// Big clips and iPhone .mov files are shrunk first (see shrinkVideo.js), so any normal phone
// video works and plays on every phone. onStage('shrinking', 0..1) then onStage('uploading').
export async function uploadExerciseVideo(coachId, exerciseId, original, previous, onStage) {
  let file = original
  const mov = /quicktime/.test(original.type) || /\.mov$/i.test(original.name || '')
  if (canShrink() && (original.size > 15 * 1024 * 1024 || mov)) {
    try {
      file = await shrinkVideo(original, (p) => onStage?.('shrinking', p))
    } catch (e) {
      if (e.message === 'too_long') return { error: e }
      if (original.size > MAX_VIDEO_MB * 1024 * 1024) return { error: new Error('too_big') }
      file = original
    }
  }
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) return { error: new Error('too_big') }
  onStage?.('uploading')
  const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4'
  const path = `${coachId}/${exerciseId}-${Date.now()}.${ext}`
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'video/mp4', upsert: false })
  if (upErr) return { error: upErr }
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return save(coachId, exerciseId, 'upload', data.publicUrl, previous)
}

export async function removeExerciseVideo(media) {
  const { error } = await supabase.from('exercise_media').delete().eq('id', media.id)
  if (error) return { error }
  await removeFileOf(media)
  return {}
}
