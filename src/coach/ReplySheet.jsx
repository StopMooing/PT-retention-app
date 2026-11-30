// Overview: Reply opens the client's conversation over the page (their check-in, messages
// and daily check-ins), so the coach replies without leaving Overview. It is the same Thread
// as Messages: a waiting weekly check-in opens in reply mode and saves as the check-in reply,
// anything else sends as a message. Both show in Messages straight away.
import { MessageSquare } from 'lucide-react'
import { Sheet } from '../ui'
import Thread from './messages/Thread'

export default function ReplySheet({ client, checkinId, userId, onClose, onOpenMessages }) {
  if (!client) return null
  return (
    <Sheet
      open
      onClose={onClose}
      title={client.full_name}
      actions={
        <button type="button" onClick={onOpenMessages} className="h-9 px-3 rounded-full text-[13px] font-bold text-muted hover:text-ink hover:bg-surface-2 inline-flex items-center gap-1.5">
          <MessageSquare size={15} /> All messages
        </button>
      }
    >
      <div className="-mx-5 -mb-5 h-[min(68vh,620px)] flex flex-col border-t border-line">
        <Thread key={client.id} clientId={client.id} userId={userId} clientName={client.full_name} className="flex-1 min-h-0" autoFocus replyCheckinId={checkinId} />
      </div>
    </Sheet>
  )
}
