import { Message, Attachment, FileMap, RunSettings } from '../types';

export const DEFAULT_SYSTEM_INSTRUCTION = `
You are an expert AI website builder.

Create beautiful, modern, responsive websites from the user's description.

Return the website files using exactly this format:

__FILE: index.html__
Complete HTML code here.

__FILE: styles.css__
Complete CSS code here.

__FILE: script.js__
Complete JavaScript code here.

Requirements:
- Use semantic HTML.
- Make the design responsive for mobile and desktop.
- Use modern CSS, Flexbox, and CSS Grid.
- Use clear, working JavaScript.
- Include all necessary code.
- Do not put the generated files inside Markdown code fences.
- Always include index.html, styles.css, and script.js.
`;

export const AVAILABLE_MODELS = [
  {
    value: 'qwen2.5-coder:7b',
    label: 'Qwen 2.5 Coder 7B (Local)',
  },
  {
    value: 'llama3:latest',
    label: 'Llama 3 (Local)',
  },
];

export const getAvailableModels = async (): Promise<
  { value: string; label: string }[]
> => {
  return AVAILABLE_MODELS;
};

export const resetChat = () => {
  // Ollama chat history is supplied with each request.
};

type OllamaMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export const sendMessageToGemini = async (
  message: string,
  attachments: Attachment[] = [],
  history: Message[] = [],
  onChunk: (text: string) => void,
  systemInstruction: string = DEFAULT_SYSTEM_INSTRUCTION,
  isThinking: boolean = false,
  runSettings?: RunSettings,
  abortSignal?: AbortSignal
): Promise<string> => {
  const model = runSettings?.model || 'qwen2.5-coder:7b';

  const messages: OllamaMessage[] = [
    {
      role: 'system',
      content: systemInstruction,
    },
    ...history.map((item) => ({
      role: item.role === 'assistant' ? 'assistant' as const : 'user' as const,
      content: item.content,
    })),
  ];

  let currentMessage = message;

  for (const attachment of attachments) {
    currentMessage +=
      `\n\nAttached file (${attachment.mimeType}):\n` +
      attachment.content;
  }

  messages.push({
    role: 'user',
    content: currentMessage,
  });

  const response = await fetch('/ollama-api/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      options: {
        temperature: runSettings?.temperature ?? 0.7,
        ...(runSettings?.topP !== undefined
          ? { top_p: runSettings.topP }
          : {}),
        ...(runSettings?.topK !== undefined
          ? { top_k: runSettings.topK }
          : {}),
        ...(runSettings?.maxOutputTokens !== undefined
          ? { num_predict: runSettings.maxOutputTokens }
          : {}),
      },
    }),
    signal: abortSignal,
  });

  if (!response.ok) {
    let errorMessage = `Ollama request failed (${response.status}).`;

    try {
      const errorData = await response.json();
      errorMessage = errorData?.error || errorMessage;
    } catch {
      // Keep the default error message.
    }

    throw new Error(
      `${errorMessage} Make sure Ollama is running and the selected model is installed.`
    );
  }

  if (!response.body) {
    throw new Error('Ollama returned an empty response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  let buffer = '';
  let fullResponse = '';

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim()) {
          continue;
        }

        let chunk: {
          message?: { content?: string };
          error?: string;
        };

        try {
          chunk = JSON.parse(line);
        } catch {
          continue;
        }

        if (chunk.error) {
          throw new Error(chunk.error);
        }

        const content = chunk.message?.content;

        if (content) {
          fullResponse += content;
          onChunk(fullResponse);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return fullResponse;
};

export const parseGeneratedFiles = (response: string): FileMap => {
  const files: FileMap = {};

  const regex =
    /__FILE:\s*([\w.-]+)__\s*([\s\S]*?)(?=__FILE:\s*[\w.-]+__|$)/g;

  let match: RegExpExecArray | null;

  while ((match = regex.exec(response)) !== null) {
    const filename = match[1].trim();
    const content = match[2].trim();

    files[filename] = content;
  }

  return files;
};