import { textParagraphs, type HubBlock } from '@/lib/hub-tabs';
import { Panel, formatDate } from './ui';

/** Plain text with paragraphs, line breaks and clickable web addresses. Never renders HTML. */
export function PlainText({ text }: { text: string }) {
  return (
    <div className="space-y-3 leading-relaxed text-graphite">
      {textParagraphs(text).map((parts, i) => (
        <p key={i} className="break-words">
          {parts.map((part, j) =>
            part.kind === 'br' ? (
              <br key={j} />
            ) : part.kind === 'link' ? (
              <a
                key={j}
                href={part.value}
                target="_blank"
                rel="noopener noreferrer"
                className="text-cobalt underline underline-offset-2 hover:text-ink"
              >
                {part.value}
              </a>
            ) : (
              <span key={j}>{part.value}</span>
            )
          )}
        </p>
      ))}
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function AnnouncementCard({ block }: { block: HubBlock }) {
  return (
    <Panel className="p-6 sm:p-7">
      <p className="text-sm text-slate">Posted {formatDate(block.created_at)}</p>
      {block.title && <h2 className="mt-1 text-lg font-semibold text-ink">{block.title}</h2>}
      <div className={block.title ? 'mt-3' : 'mt-2'}>
        <PlainText text={block.body} />
      </div>
    </Panel>
  );
}

export function LinkRow({ block }: { block: HubBlock }) {
  if (!block.url) return null;
  return (
    <a
      href={block.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-mist/60"
    >
      <span className="min-w-0">
        <span className="block font-semibold text-ink group-hover:underline group-hover:underline-offset-2">
          {block.title}
        </span>
        {block.body && <span className="mt-0.5 block text-sm text-slate">{block.body}</span>}
      </span>
      <span className="shrink-0 text-sm text-slate">
        {hostOf(block.url)} <span aria-hidden>↗</span>
      </span>
    </a>
  );
}

/** Announcements as cards; links next to each other share one panel. */
export default function HubBlocks({ blocks }: { blocks: HubBlock[] }) {
  const groups: HubBlock[][] = [];
  for (const block of blocks) {
    const last = groups[groups.length - 1];
    if (block.type === 'link' && last?.[0].type === 'link') last.push(block);
    else groups.push([block]);
  }

  return (
    <div className="space-y-4">
      {groups.map((group) =>
        group[0].type === 'announcement' ? (
          <AnnouncementCard key={group[0].id} block={group[0]} />
        ) : (
          <Panel key={group[0].id} className="divide-y divide-rule overflow-hidden">
            {group.map((block) => (
              <LinkRow key={block.id} block={block} />
            ))}
          </Panel>
        )
      )}
    </div>
  );
}
