import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1C1C]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="rounded bg-[#FFF2EB] px-1.5 py-0.5 font-mono text-[11px] text-[#FF5200]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

export function RichMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim())) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      nodes.push(
        <div key={`tbl_${i}`} className="my-2 overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-zinc-50 text-zinc-700">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-3 py-2 font-semibold border-b border-zinc-200">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-zinc-50/70">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-zinc-700">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (!trimmed) {
      nodes.push(<div key={`sp_${i}`} className="h-1" />);
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
      nodes.push(
        <div key={`li_${i}`} className="flex items-start gap-2 pl-1">
          <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#FF5200] shrink-0" />
          <span>{renderInline(trimmed.slice(2))}</span>
        </div>,
      );
    } else {
      nodes.push(<p key={`p_${i}`}>{renderInline(lines[i])}</p>);
    }
    i += 1;
  }

  return <div className="space-y-1.5">{nodes}</div>;
}
