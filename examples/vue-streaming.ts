/**
 * Vue 3 composable + yalt (parseStream) + KaTeX
 *
 * A reusable composable that streams from a chat endpoint, extracts
 * math with yalt, and exposes reactive events for the template.
 *
 * Expects the server to return a plain text stream (not SSE). With
 * the Vercel AI SDK that's `result.toTextStreamResponse()`, or any
 * backend that writes chunks to the response body as text/plain.
 *
 * Prerequisites:
 *   npm install vue @benjamin_r/yalt katex
 *
 * Usage in a Single File Component:
 *
 *   <script setup lang="ts">
 *   import { ref } from 'vue';
 *   import { useMathChat, renderMath } from './vue-streaming';
 *
 *   const { events, isStreaming, send } = useMathChat('/api/chat');
 *   const input = ref('');
 *
 *   function onSubmit() {
 *     send(input.value);
 *     input.value = '';
 *   }
 *   </script>
 *
 *   <template>
 *     <div>
 *       <template v-for="(event, i) in events" :key="i">
 *         <span v-if="event.type === 'text'">{{ event.value }}</span>
 *         <component
 *           v-else-if="event.type === 'math'"
 *           :is="event.display === 'block' ? 'div' : 'span'"
 *           v-html="renderMath(event)"
 *         />
 *       </template>
 *       <span v-if="isStreaming" style="color: #999">...</span>
 *     </div>
 *     <form @submit.prevent="onSubmit">
 *       <input v-model="input" placeholder="Ask a math question..." />
 *     </form>
 *   </template>
 */
import { ref } from 'vue';
import katex from 'katex';
// --- yalt: import the streaming parser, renderer helper, and event types ---
import { parseStream, toRenderInput, type MathEvent, type YaltEvent } from 'yalt';

// ── Read a text/plain streaming response as string chunks ───────────

async function* readTextStream(response: Response): AsyncIterable<string> {
  const reader = response.body!
    .pipeThrough(new TextDecoderStream())
    .getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

// ── Composable ──────────────────────────────────────────────────────

export function useMathChat(endpoint: string) {
  const events = ref<YaltEvent[]>([]);
  const isStreaming = ref(false);
  let controller: AbortController | null = null;

  async function send(message: string) {
    controller?.abort();
    controller = new AbortController();

    events.value = [];
    isStreaming.value = true;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
      signal: controller.signal,
    });

    // --- yalt: pipe the text stream through parseStream for O(n) tokenising ---
    const accumulated: YaltEvent[] = [];
    for await (const event of parseStream(readTextStream(response))) {
      accumulated.push(event);
      events.value = [...accumulated];
    }

    isStreaming.value = false;
  }

  return { events, isStreaming, send };
}

// ── Renderer helper ─────────────────────────────────────────────────

// --- yalt: toRenderInput returns { tex, displayMode } for any renderer ---
export function renderMath(event: MathEvent): string {
  const { tex, displayMode } = toRenderInput(event);
  return katex.renderToString(tex, { displayMode, throwOnError: false });
}
