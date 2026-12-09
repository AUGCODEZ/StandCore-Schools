// StandCore Schools — Relay AI Multimodal Edge Function
// Keeps GEMINI_API_KEY strictly server-side, verifies caller JWT + active profile,
// supports inline attachments, text/code files, and direct 100 MB resumable uploads via Gemini Files API.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash'];
const MAX_MESSAGES = 20;
const MAX_CHARS_PER_MESSAGE = 4000;
const MAX_ATTACHMENTS_PER_MESSAGE = 4;
const MAX_INLINE_BASE64_LENGTH = 5_000_000; // ~3.7 MB raw binary
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_TEXT_ATTACHMENT_CHARS = 120_000;
const GEMINI_TIMEOUT_MS = 30000;

interface RelayAttachmentInput {
  name: string;
  mimeType: string;
  kind: 'inline' | 'text' | 'file_uri';
  data: string; // base64 for 'inline', UTF-8 text for 'text', fileUri for 'file_uri'
  fileName?: string; // Gemini Files API resource name (e.g., files/abc123)
}

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
  attachments?: RelayAttachmentInput[];
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { mimeType: string; fileUri: string } };

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isAllowedBinaryMime(mimeType: string): boolean {
  return (
    mimeType.startsWith('image/') ||
    mimeType.startsWith('video/') ||
    mimeType.startsWith('audio/') ||
    mimeType === 'application/pdf'
  );
}

function isAllowedGeminiFileUri(uri: string): boolean {
  return uri.startsWith('https://generativelanguage.googleapis.com/');
}

function buildSystemInstruction(
  role: string,
  schoolName: string | null,
  schoolCode: string | null,
): string {
  const schoolLabel = schoolName
    ? `${schoolName}${schoolCode ? ` (${schoolCode})` : ''}`
    : 'StandCore Schools';

  return [
    `You are Relay AI, the institutional assistant inside StandCore Schools for ${schoolLabel}.`,
    `The authenticated user's verified role is: ${role}.`,
    'Keep responses concise, structured, and practical for school workflows. Do not use emojis.',
    'You can analyze uploaded images, videos, audio, PDFs, and text/code files, as well as /report, /notice, /poll, /summarize commands and @announcements or @SC-XXXX context tags.',
    'Formatting rules (important — rendered into interactive UI cards and chips):',
    '- When a prompt uses /report, /notice, /poll, or /summarize, or asks to draft a grievance, announcement, poll, or brief, include a single compact metadata block on its own line at the end:',
    '  [RELAY_DRAFT]{"kind":"report|notice|poll|summary","title":"Concise title","category":"Academic|Facilities|Safety & Conduct|Operations|Student Life|IT & Access","priority":"Low|Medium|High|Urgent","privacyMode":"Anonymous|Private (Named)|Staff Only|Class Audience|School-Wide","summary":"1-2 sentence summary"}[/RELAY_DRAFT]',
    '- When generating poll questions or choices, use numbered items and place choices cleanly on the same item as: (Options: Option A | Option B | Option C).',
    '- When offering follow-up refinements or next actions, include a single line formatted strictly as: Suggestions: Action 1 | Action 2 | Action 3.',
    'Security & privacy rules:',
    '- Never invent or pretend to know private student records, grades, disciplinary files, or grievance details.',
    '- Never claim to have written records to the database yourself; drafts are reviewed and submitted by the user via the interactive card.',
    '- If asked for confidential records or actions outside the user role, explain clearly what is restricted.',
  ].join('\n');
}

async function waitForGeminiFileActive(
  apiKey: string,
  fileName: string,
): Promise<void> {
  if (!/^files\/[a-zA-Z0-9_-]+$/.test(fileName)) {
    return;
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}`,
      {
        headers: { 'x-goog-api-key': apiKey },
      },
    );
    if (!res.ok) return;
    const data = (await res.json()) as { state?: string };
    if (data.state === 'ACTIVE') return;
    if (data.state === 'FAILED') {
      throw new Error('Uploaded media file failed processing.');
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

function buildGeminiParts(message: ChatMessageInput): GeminiPart[] {
  const parts: GeminiPart[] = [];

  if (message.attachments && message.attachments.length > 0) {
    for (const att of message.attachments) {
      if (att.kind === 'inline') {
        parts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data,
          },
        });
      } else if (att.kind === 'file_uri') {
        parts.push({
          fileData: {
            mimeType: att.mimeType,
            fileUri: att.data,
          },
        });
      } else {
        parts.push({
          text: `[Attached file: ${att.name} (${att.mimeType})]\n${att.data}`,
        });
      }
    }
  }

  const promptText =
    message.content.trim() ||
    (message.attachments && message.attachments.length > 0
      ? 'Analyze the attached file(s) and summarize key details.'
      : '');

  if (promptText) {
    parts.push({ text: promptText });
  }

  return parts;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemInstruction: string,
  messages: ChatMessageInput[],
): Promise<
  | { ok: true; reply: string; model: string }
  | { ok: false; status: number; error: string }
> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: buildGeminiParts(m),
        })),
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1536,
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    return {
      ok: false,
      status: 504,
      error: err instanceof Error ? err.message : 'Request timed out',
    };
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errText = await response.text();
    return {
      ok: false,
      status: response.status,
      error: errText.slice(0, 300),
    };
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const reply =
    data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim() ?? '';

  if (!reply) {
    return {
      ok: false,
      status: 502,
      error: 'Empty response from Gemini.',
    };
  }

  return { ok: true, reply, model };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  const authHeader = req.headers.get('Authorization');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: 'Supabase environment not configured.' }, 500);
  }

  if (!geminiApiKey) {
    return jsonResponse({ error: 'GEMINI_API_KEY secret is not configured.' }, 500);
  }

  if (!authHeader) {
    return jsonResponse({ error: 'Sign in to use Relay AI.' }, 401);
  }

  // 1. Verify caller JWT.
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Unauthorized session.' }, 401);
  }

  // 2. Verify active profile.
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('role, account_status, school_id')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileError || !profile || profile.account_status !== 'active') {
    return jsonResponse({ error: 'Active account required for Relay AI.' }, 403);
  }

  let body: {
    action?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    messages?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request.' }, 400);
  }

  // Action A: Issue single-use resumable upload URL for files up to 100 MB (without exposing GEMINI_API_KEY).
  if (body.action === 'create_upload_url') {
    const fileName = (body.fileName ?? 'attachment').trim().slice(0, 140);
    const mimeType = (body.mimeType ?? '').trim().toLowerCase();
    const sizeBytes = Number(body.sizeBytes ?? 0);

    if (!isAllowedBinaryMime(mimeType) && !mimeType.startsWith('text/')) {
      return jsonResponse({ error: `Unsupported file type: ${mimeType}` }, 400);
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_UPLOAD_BYTES) {
      return jsonResponse(
        { error: 'File size must be between 1 byte and 100 MB.' },
        400,
      );
    }

    const startRes = await fetch(
      'https://generativelanguage.googleapis.com/upload/v1beta/files',
      {
        method: 'POST',
        headers: {
          'x-goog-api-key': geminiApiKey,
          'X-Goog-Upload-Protocol': 'resumable',
          'X-Goog-Upload-Command': 'start',
          'X-Goog-Upload-Header-Content-Length': String(sizeBytes),
          'X-Goog-Upload-Header-Content-Type': mimeType,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ file: { display_name: fileName } }),
      },
    );

    const uploadUrl = startRes.headers.get('x-goog-upload-url');
    if (!startRes.ok || !uploadUrl) {
      return jsonResponse({ error: 'Failed to initialize file upload.' }, 502);
    }

    return jsonResponse({ uploadUrl }, 200);
  }

  // Action B: Chat completion
  let schoolName: string | null = null;
  let schoolCode: string | null = null;
  if (profile.school_id) {
    const { data: school } = await adminClient
      .from('schools')
      .select('name, school_code')
      .eq('id', profile.school_id)
      .maybeSingle();
    schoolName = school?.name ?? null;
    schoolCode = school?.school_code ?? null;
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return jsonResponse({ error: 'At least one message is required.' }, 400);
  }

  const sanitizedMessages: ChatMessageInput[] = [];
  const fileNamesToActivate: string[] = [];

  for (const item of body.messages.slice(-MAX_MESSAGES)) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }

    const rawRole = (item as { role?: unknown }).role;
    const rawContent = (item as { content?: unknown }).content;
    const rawAttachments = (item as { attachments?: unknown }).attachments;

    if (rawRole !== 'user' && rawRole !== 'assistant') {
      continue;
    }

    const content =
      typeof rawContent === 'string'
        ? rawContent.trim().slice(0, MAX_CHARS_PER_MESSAGE)
        : '';

    const attachments: RelayAttachmentInput[] = [];
    if (Array.isArray(rawAttachments)) {
      for (const rawAtt of rawAttachments.slice(0, MAX_ATTACHMENTS_PER_MESSAGE)) {
        if (typeof rawAtt !== 'object' || rawAtt === null) continue;
        const att = rawAtt as {
          name?: unknown;
          mimeType?: unknown;
          kind?: unknown;
          data?: unknown;
          fileName?: unknown;
        };

        if (
          typeof att.name !== 'string' ||
          typeof att.mimeType !== 'string' ||
          typeof att.data !== 'string'
        ) {
          continue;
        }

        const safeName = att.name.trim().slice(0, 140) || 'attachment';
        const mimeType = att.mimeType.trim().toLowerCase();

        if (att.kind === 'inline') {
          if (!isAllowedBinaryMime(mimeType)) {
            return jsonResponse(
              { error: `Unsupported file type: ${mimeType}` },
              400,
            );
          }
          if (att.data.length > MAX_INLINE_BASE64_LENGTH) {
            return jsonResponse(
              { error: `Inline file "${safeName}" is too large.` },
              400,
            );
          }
          attachments.push({
            name: safeName,
            mimeType,
            kind: 'inline',
            data: att.data,
          });
        } else if (att.kind === 'file_uri') {
          if (!isAllowedGeminiFileUri(att.data)) {
            return jsonResponse({ error: 'Invalid file reference.' }, 400);
          }
          const resourceName =
            typeof att.fileName === 'string' ? att.fileName : undefined;
          if (resourceName) {
            fileNamesToActivate.push(resourceName);
          }
          attachments.push({
            name: safeName,
            mimeType,
            kind: 'file_uri',
            data: att.data,
            fileName: resourceName,
          });
        } else if (att.kind === 'text') {
          attachments.push({
            name: safeName,
            mimeType,
            kind: 'text',
            data: att.data.slice(0, MAX_TEXT_ATTACHMENT_CHARS),
          });
        }
      }
    }

    if (content || attachments.length > 0) {
      sanitizedMessages.push({
        role: rawRole,
        content,
        ...(attachments.length > 0 ? { attachments } : {}),
      });
    }
  }

  if (
    sanitizedMessages.length === 0 ||
    sanitizedMessages[sanitizedMessages.length - 1].role !== 'user'
  ) {
    return jsonResponse({ error: 'Final message must be from the user.' }, 400);
  }

  try {
    await Promise.all(
      fileNamesToActivate.map((fname) =>
        waitForGeminiFileActive(geminiApiKey, fname),
      ),
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Media processing failed.' },
      502,
    );
  }

  const systemInstruction = buildSystemInstruction(
    profile.role,
    schoolName,
    schoolCode,
  );

  let geminiResult = await callGemini(
    geminiApiKey,
    PRIMARY_MODEL,
    systemInstruction,
    sanitizedMessages,
  );

  for (const fallbackModel of FALLBACK_MODELS) {
    if (geminiResult.ok) break;
    if (![404, 429, 500, 502, 503, 504].includes(geminiResult.status)) break;
    geminiResult = await callGemini(
      geminiApiKey,
      fallbackModel,
      systemInstruction,
      sanitizedMessages,
    );
  }

  if (!geminiResult.ok) {
    return jsonResponse(
      { error: `Relay AI error: ${geminiResult.error}` },
      502,
    );
  }

  return jsonResponse(
    {
      reply: geminiResult.reply,
      model: geminiResult.model,
    },
    200,
  );
});
