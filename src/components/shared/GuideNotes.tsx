/**
 * GuideNotes — our own words on a work or a city (src/data/guides.ts), set like
 * a programme note: eyebrow, serif heading, paragraphs, an optional short list.
 * Renders nothing when there is no note. Server component.
 */
import type { GuideNote } from '@/data/guides'

export default function GuideNotes({ note, className = '' }: { note?: GuideNote; className?: string }) {
  if (!note) return null
  return (
    <section aria-label={note.eyebrow} className={`border-t border-ivory pt-6 ${className}`}>
      <p className="eyebrow mb-2">{note.eyebrow}</p>
      <h2 className="font-serif text-3xl md:text-4xl leading-tight">{note.heading}</h2>
      <div className="mt-4 grid gap-4 max-w-3xl text-[17px] leading-relaxed text-ivory/85">
        {note.paragraphs.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </div>
      {note.list && (
        <div className="mt-5 max-w-3xl">
          <p className="text-sm font-semibold">{note.list.title}</p>
          <ul className="mt-2 grid gap-1.5 text-[15px] text-ivory/80 list-disc pl-5">
            {note.list.items.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
