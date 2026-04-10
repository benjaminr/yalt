/**
 * React + Vercel AI SDK (useChat) + yalt + KaTeX
 *
 * The most common AI chat stack. useChat manages the conversation and
 * streaming state; yalt extracts math from each message; KaTeX renders it.
 *
 * Because useChat gives you the accumulated message content (not
 * individual chunks), we use yalt's one-shot `parse` on each render.
 * This is simple and fast enough for typical LLM responses. For very
 * long messages where you want true streaming, see react-streaming.tsx.
 *
 * Prerequisites:
 *   npm install ai @benjamin_r/yalt katex
 *
 * Drop this component into a Next.js or Vite React project with a
 * Vercel AI SDK chat endpoint at /api/chat.
 */
import { useChat } from 'ai/react';
import katex from 'katex';
import { useMemo } from 'react';
// --- yalt: import one-shot parse and the renderer helper ---
import { parse, toRenderInput, type MathEvent } from 'yalt';
import 'katex/dist/katex.min.css';

// ── Render a single math event via KaTeX ────────────────────────────

function MathSpan({ event }: { event: MathEvent }) {
  // --- yalt: toRenderInput returns { tex, displayMode } for any renderer ---
  const { tex, displayMode } = toRenderInput(event);
  const html = katex.renderToString(tex, {
    displayMode,
    throwOnError: false,
  });
  return displayMode ? (
    <div dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  );
}

// ── Render a message with math extracted ────────────────────────────

function ChatMessage({ content }: { content: string }) {
  // --- yalt: parse the full message content into text + math events ---
  const events = useMemo(() => parse(content), [content]);
  return (
    <div>
      {events.map((event, i) =>
        event.type === 'text' ? (
          <span key={i}>{event.value}</span>
        ) : (
          <MathSpan key={i} event={event} />
        ),
      )}
    </div>
  );
}

// ── Chat UI ─────────────────────────────────────────────────────────

export default function Chat() {
  const { messages, input, handleInputChange, handleSubmit, isLoading } =
    useChat();

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: 16 }}>
      {messages.map((m) => (
        <div key={m.id} style={{ marginBottom: 16 }}>
          <strong>{m.role === 'user' ? 'You' : 'Assistant'}:</strong>
          {m.role === 'assistant' ? (
            <ChatMessage content={m.content} />
          ) : (
            <p>{m.content}</p>
          )}
        </div>
      ))}

      <form onSubmit={handleSubmit}>
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Ask a math question..."
          disabled={isLoading}
          style={{ width: '100%', padding: 8 }}
        />
      </form>
    </div>
  );
}
