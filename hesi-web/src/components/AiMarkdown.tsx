import React from 'react';

interface AiMarkdownProps {
  content: string;
  className?: string;
}

/**
 * 解析行内 Markdown 语法（加粗、斜体、行内代码、安全链接）。
 * 对中文 LLM 常见的 `**文本 **`（闭合前带多余空格）做了自动 trim 容错。
 */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // 先匹配完整成对的双星号/双下划线，再匹配单个星号，避免依赖后行断言
  const tokenPattern =
    /(`[^`\n]+`)|(\[[^\]\n]+\]\([^)\s]+\))|(\*\*[^*\n]+?\*\*|__[^_\n]+?__)|(\*[^*\n]+?\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const [raw, codeToken, linkToken, boldToken, italicToken] = match;

    if (codeToken) {
      const inner = codeToken.slice(1, -1);
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="mx-0.5 rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[12.5px] text-[#1E40AF]"
        >
          {inner}
        </code>,
      );
    } else if (linkToken) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(linkToken);
      if (linkMatch) {
        const [, label, url] = linkMatch;
        const isSafeUrl =
          url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/');
        if (isSafeUrl) {
          nodes.push(
            <a
              key={`a-${keyIdx++}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#2B62F6] underline decoration-[#2B62F6]/40 underline-offset-2 hover:decoration-[#2B62F6]"
            >
              {label}
            </a>,
          );
        } else {
          nodes.push(raw);
        }
      } else {
        nodes.push(raw);
      }
    } else if (boldToken) {
      const inner = boldToken.slice(2, -2).trim();
      if (inner) {
        nodes.push(
          <strong key={`b-${keyIdx++}`} className="font-semibold text-[#111827]">
            {inner}
          </strong>,
        );
      } else {
        nodes.push(raw);
      }
    } else if (italicToken) {
      const inner = italicToken.slice(1, -1).trim();
      if (inner) {
        nodes.push(
          <em key={`i-${keyIdx++}`} className="italic text-[#334155]">
            {inner}
          </em>,
        );
      } else {
        nodes.push(raw);
      }
    }

    lastIndex = tokenPattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function parseTableCells(rowLine: string): string[] {
  const trimmed = rowLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line);
}

function isBlockStarter(line: string, nextLine?: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^(?:---|\*\*\*|___)$/.test(trimmed)) return true;
  if (/^#{1,4}\s+/.test(trimmed)) return true;
  if (/^\*\*[^*\n]+?\*\*$/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^\d+[.、)]\s+/.test(trimmed)) return true;
  if (/^[-*•]\s+/.test(trimmed)) return true;
  if (trimmed.includes('|') && nextLine !== undefined && isTableSeparator(nextLine)) {
    return true;
  }
  return false;
}

export const AiMarkdown: React.FC<AiMarkdownProps> = ({ content, className = '' }) => {
  const normalized = content.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. 跳过空行
    if (!trimmed) {
      i++;
      continue;
    }

    // 2. 围栏代码块
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i++;
      }
      blocks.push(
        <pre
          key={`pre-${blockKey++}`}
          className="my-2.5 overflow-x-auto rounded-xl bg-[#0F172A] px-3.5 py-3 font-mono text-[12.5px] leading-relaxed text-slate-100"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // 3. 水平分隔线
    if (/^(?:---|\*\*\*|___)$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${blockKey++}`} className="my-3 border-t border-[#E6ECF5]" />);
      i++;
      continue;
    }

    // 4. ATX 标题
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      if (level <= 2) {
        blocks.push(
          <h3
            key={`h3-${blockKey++}`}
            className="mt-3.5 mb-1.5 first:mt-0 text-[15.5px] font-semibold leading-snug tracking-[-0.01em] text-[#111827]"
          >
            {renderInline(headingText)}
          </h3>,
        );
      } else {
        blocks.push(
          <h4
            key={`h4-${blockKey++}`}
            className="mt-3 mb-1 first:mt-0 text-[14.5px] font-semibold leading-snug text-[#1F2430]"
          >
            {renderInline(headingText)}
          </h4>,
        );
      }
      i++;
      continue;
    }

    // 5. 独立加粗标题行（如 `**上海→东莞差旅方案（12/6–12/22） **`）
    const standaloneBoldMatch = /^\*\*([^*\n]+?)\*\*$/.exec(trimmed);
    if (standaloneBoldMatch) {
      const titleText = standaloneBoldMatch[1].trim();
      if (titleText) {
        blocks.push(
          <div
            key={`st-${blockKey++}`}
            className="mt-3.5 mb-2.5 first:mt-0 border-b border-[#EDF2FA] pb-2 text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[#111827]"
          >
            {titleText}
          </div>,
        );
        i++;
        continue;
      }
    }

    // 6. 引用块
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="my-2.5 rounded-r-xl border-l-[3px] border-[#2B62F6]/60 bg-[#F6F9FF] px-3.5 py-2.5 text-[13px] leading-[1.7] text-[#475569]"
        >
          {quoteLines.map((ql, qi) => (
            <React.Fragment key={qi}>
              {qi > 0 && <br />}
              {renderInline(ql)}
            </React.Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    // 7. Markdown 表格
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableCells(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${blockKey++}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-[#E5ECF6]"
        >
          <table className="w-full border-collapse text-left text-[13px] tabular-nums">
            <thead className="bg-[#F4F7FC] text-[#334155]">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="border-b border-[#E5ECF6] px-3 py-2 font-semibold whitespace-nowrap"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2FA] bg-white text-[#263042]">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2 align-top">
                      {renderInline(row[ci] ?? '')}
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

    // 8. 有序列表
    if (/^\d+[.、)]\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length) {
        const m = /^\s*(\d+)[.、)]\s+(.+)$/.exec(lines[i]);
        if (!m) break;
        items.push({ num: m[1], text: m[2] });
        i++;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="my-2.5 space-y-2">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="mt-[3px] flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EFF4FF] text-[11.5px] font-semibold text-[#2B62F6] tabular-nums">
                {item.num}
              </span>
              <div className="min-w-0 flex-1 break-words text-[#263042]">
                {renderInline(item.text)}
              </div>
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // 9. 无序列表
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^\s*[-*•]\s+(.+)$/.exec(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="my-2.5 space-y-1.5">
          {items.map((text, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#2B62F6]/70" />
              <div className="min-w-0 flex-1 break-words text-[#263042]">
                {renderInline(text)}
              </div>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // 10. 普通段落（合并相邻非空普通行）
    const paraLines: string[] = [];
    while (i < lines.length && !isBlockStarter(lines[i], lines[i + 1])) {
      paraLines.push(lines[i].trimEnd());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(
        <p key={`p-${blockKey++}`} className="my-2 first:mt-0 last:mb-0 break-words text-[#263042]">
          {paraLines.map((pl, pi) => (
            <React.Fragment key={pi}>
              {pi > 0 && <br />}
              {renderInline(pl)}
            </React.Fragment>
          ))}
        </p>,
      );
    } else {
      i++;
    }
  }

  return (
    <div
      className={`min-w-0 break-words text-[13.5px] leading-[1.75] text-[#263042] sm:text-[14px] ${className}`}
    >
      {blocks}
    </div>
  );
};
