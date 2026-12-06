import { Fragment, useState } from 'react';
import { Check, Copy, Sparkles } from 'lucide-react';
import { cn } from '../../lib/cn';
import { extractStructuredDraftFromReply } from '../../lib/relayCommands';

interface RelayMessageContentProps {
  content: string;
  onSelectSuggestion?: (prompt: string) => void;
  disabled?: boolean;
}

interface ParsedListItem {
  index?: string;
  text: string;
  options: string[];
}

type ContentBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'list'; ordered: boolean; items: ParsedListItem[] }
  | { kind: 'chips'; label: string; items: string[] };

function parseInlineSegments(text: string) {
  // Renders **bold**, *italic*, and `code` cleanly without leaving raw markdown tokens.
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong
          key={idx}
          className="font-semibold text-zinc-900 dark:text-[#FAFAFA]"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-zinc-700 dark:text-zinc-300">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded border border-zinc-200 bg-zinc-100 px-1 py-0.5 font-mono text-[11px] text-zinc-800 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function splitOptionValues(raw: string): string[] {
  const delimiter = raw.includes('|') ? '|' : '/';
  return raw
    .split(delimiter)
    .map((item) => item.replace(/^[*`\s]+|[*`\s]+$/g, '').trim())
    .filter(Boolean);
}

function extractInlineOptions(line: string): { cleanText: string; options: string[] } {
  // Matches `*(Options: A / B / C)*`, `(Options: A | B | C)`, or `Options: A / B / C`
  const parenMatch = line.match(/\s*\*?\(Options:\s*([^)]+)\)\*?\s*$/i);
  if (parenMatch) {
    const options = splitOptionValues(parenMatch[1]);
    const cleanText = line.slice(0, parenMatch.index).trim();
    return { cleanText, options };
  }

  const trailingMatch = line.match(/\s*(?:[-—]\s*)?Options:\s*(.+)$/i);
  if (trailingMatch) {
    const options = splitOptionValues(trailingMatch[1]);
    if (options.length >= 2) {
      const cleanText = line.slice(0, trailingMatch.index).trim();
      return { cleanText, options };
    }
  }

  return { cleanText: line, options: [] };
}

function parseRelayBlocks(rawContent: string): ContentBlock[] {
  const lines = rawContent.replace(/\r\n/g, '\n').split('\n');
  const blocks: ContentBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    // Standalone Options / Suggestions chip line
    const chipMatch = line.match(
      /^\*?(Options|Suggestions|Next steps|Actions)\*?:\s*(.+)$/i,
    );
    if (chipMatch) {
      const items = splitOptionValues(chipMatch[2]);
      if (items.length >= 1) {
        blocks.push({
          kind: 'chips',
          label: chipMatch[1],
          items,
        });
        i += 1;
        continue;
      }
    }

    // Heading
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ kind: 'heading', text: headingMatch[1].trim() });
      i += 1;
      continue;
    }

    // Ordered or bulleted list
    const isOrdered = /^\d+\.\s+/.test(line);
    const isBulleted = /^[-*•]\s+/.test(line);
    if (isOrdered || isBulleted) {
      const items: ParsedListItem[] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        if (!current) break;

        const orderedMatch = current.match(/^(\d+)\.\s+(.+)$/);
        const bulletMatch = current.match(/^[-*•]\s+(.+)$/);

        if (isOrdered && orderedMatch) {
          const { cleanText, options } = extractInlineOptions(orderedMatch[2]);
          items.push({ index: orderedMatch[1], text: cleanText, options });
          i += 1;
          continue;
        }
        if (!isOrdered && bulletMatch) {
          const { cleanText, options } = extractInlineOptions(bulletMatch[1]);
          items.push({ text: cleanText, options });
          i += 1;
          continue;
        }

        // Check if the next line is a standalone `Options:` line belonging to previous item
        const subOptionMatch = current.match(/^\*?Options\*?:\s*(.+)$/i);
        if (subOptionMatch && items.length > 0) {
          const options = splitOptionValues(subOptionMatch[1]);
          items[items.length - 1].options.push(...options);
          i += 1;
          continue;
        }

        break;
      }

      blocks.push({ kind: 'list', ordered: isOrdered, items });
      continue;
    }

    // Paragraph (coalesce contiguous non-special lines)
    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i].trim();
      if (
        !current ||
        /^#{1,4}\s+/.test(current) ||
        /^\d+\.\s+/.test(current) ||
        /^[-*•]\s+/.test(current) ||
        /^\*?(Options|Suggestions|Next steps|Actions)\*?:\s+/i.test(current)
      ) {
        break;
      }
      paragraphLines.push(current);
      i += 1;
    }

    if (paragraphLines.length > 0) {
      blocks.push({ kind: 'paragraph', text: paragraphLines.join(' ') });
    }
  }

  return blocks;
}

export function RelayMessageContent({
  content,
  onSelectSuggestion,
  disabled = false,
}: RelayMessageContentProps) {
  const { cleanReply } = extractStructuredDraftFromReply(content);
  const blocks = parseRelayBlocks(cleanReply);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      globalThis.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-zinc-800 dark:text-[#FAFAFA]">
      {blocks.map((block, blockIdx) => {
        if (block.kind === 'heading') {
          return (
            <h4
              key={blockIdx}
              className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]"
            >
              {parseInlineSegments(block.text)}
            </h4>
          );
        }

        if (block.kind === 'paragraph') {
          return (
            <p key={blockIdx} className="text-zinc-700 dark:text-zinc-300">
              {parseInlineSegments(block.text)}
            </p>
          );
        }

        if (block.kind === 'chips') {
          const isSuggestionRow =
            block.label.toLowerCase().includes('suggestion') ||
            block.label.toLowerCase().includes('next') ||
            block.label.toLowerCase().includes('action');

          return (
            <div key={blockIdx} className="space-y-1.5 pt-1">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                {isSuggestionRow && (
                  <Sparkles className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                )}
                <span>{block.label}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {block.items.map((chip) => {
                  const chipKey = `block-${blockIdx}`;
                  const isPicked = selectedOptions[chipKey] === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (isSuggestionRow && onSelectSuggestion) {
                          onSelectSuggestion(chip);
                        } else {
                          setSelectedOptions((prev) => ({
                            ...prev,
                            [chipKey]: chip,
                          }));
                        }
                      }}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
                        isPicked
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-600 dark:hover:bg-zinc-800',
                      )}
                    >
                      {isPicked && (
                        <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                      )}
                      <span>{chip}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }

        // Structured list (with interactive option chips when options are present)
        return (
          <div
            key={blockIdx}
            className="divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-zinc-50/40 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]"
          >
            {block.items.map((item, itemIdx) => {
              const rowKey = `${blockIdx}-${itemIdx}`;
              const selectedValue = selectedOptions[rowKey];
              const copyPayload =
                item.options.length > 0
                  ? `${item.text.replace(/\*\*/g, '')}\nOptions: ${item.options.join(' | ')}`
                  : item.text.replace(/\*\*/g, '');

              return (
                <div key={rowKey} className="space-y-2 px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 font-mono text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                        {item.index
                          ? item.index.padStart(2, '0')
                          : '•'}
                      </span>
                      <div className="text-xs text-zinc-800 dark:text-[#FAFAFA]">
                        {parseInlineSegments(item.text)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopy(rowKey, copyPayload)}
                      aria-label="Copy item"
                      title="Copy"
                      className="shrink-0 cursor-pointer rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
                    >
                      {copiedKey === rowKey ? (
                        <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {item.options.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pl-6">
                      {item.options.map((opt) => {
                        const isPicked = selectedValue === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [rowKey]: prev[rowKey] === opt ? '' : opt,
                              }))
                            }
                            aria-pressed={isPicked}
                            className={cn(
                              'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                              isPicked
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-zinc-600 dark:hover:text-[#FAFAFA]',
                            )}
                          >
                            {isPicked && (
                              <Check
                                className="h-2.5 w-2.5 text-emerald-500"
                                aria-hidden="true"
                              />
                            )}
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
