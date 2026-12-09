import type { RelayDraftData } from '../lib/relayCommands';
import type { RelayPreparedAttachment } from '../lib/relayFiles';
import {
  extractEdgeFunctionError,
  fail,
  ok,
  requireSupabaseClient,
  type ServiceResult,
} from './base';

export interface RelayChatMessage {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  displayContent?: string;
  attachments?: RelayPreparedAttachment[];
  draft?: RelayDraftData;
}

export interface RelayChatResponse {
  reply: string;
  model: string;
}

async function uploadLargeAttachment(
  attachment: RelayPreparedAttachment,
): Promise<ServiceResult<{ fileUri: string; fileName: string }>> {
  if (attachment.uploadedUri && attachment.uploadedName) {
    return ok({
      fileUri: attachment.uploadedUri,
      fileName: attachment.uploadedName,
    });
  }

  if (!attachment.rawFile) {
    return fail(`Missing file payload for "${attachment.name}".`, 'UPLOAD_FAILED');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: startData, error: startError } =
    await client.data.functions.invoke<{ uploadUrl?: string; error?: string }>(
      'relay-ai-chat',
      {
        body: {
          action: 'create_upload_url',
          fileName: attachment.name,
          mimeType: attachment.mimeType,
          sizeBytes: attachment.sizeBytes,
        },
      },
    );

  if (startError) {
    const parsed = await extractEdgeFunctionError(
      startError,
      'Unable to initialize file upload.',
    );
    return fail(parsed.message, parsed.code ?? 'UPLOAD_FAILED');
  }

  if (!startData?.uploadUrl) {
    return fail(
      startData?.error ?? 'Unable to initialize file upload.',
      'UPLOAD_FAILED',
    );
  }

  const uploadResponse = await fetch(startData.uploadUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: attachment.rawFile,
  });

  if (!uploadResponse.ok) {
    return fail(
      `Failed to upload "${attachment.name}" (HTTP ${uploadResponse.status}).`,
      'UPLOAD_FAILED',
    );
  }

  const uploadedJson = (await uploadResponse.json()) as {
    file?: { uri?: string; name?: string };
  };

  if (!uploadedJson.file?.uri || !uploadedJson.file?.name) {
    return fail(`Upload response missing file URI for "${attachment.name}".`, 'UPLOAD_FAILED');
  }

  attachment.uploadedUri = uploadedJson.file.uri;
  attachment.uploadedName = uploadedJson.file.name;

  return ok({
    fileUri: uploadedJson.file.uri,
    fileName: uploadedJson.file.name,
  });
}

/**
 * Sends a conversation turn (including multimodal attachments up to 100 MB)
 * to `relay-ai-chat`, using direct resumable uploads for large files.
 */
export async function sendRelayAiMessage(
  messages: RelayChatMessage[],
): Promise<ServiceResult<RelayChatResponse>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  // Ensure any large `upload` attachments on the latest turn are uploaded first.
  const latestMessage = messages[messages.length - 1];
  if (latestMessage?.attachments) {
    for (const att of latestMessage.attachments) {
      if (att.kind === 'upload' && !att.uploadedUri) {
        const uploaded = await uploadLargeAttachment(att);
        if (uploaded.error) {
          return fail(uploaded.error.message, uploaded.error.code);
        }
      }
    }
  }

  const lastIndex = messages.length - 1;
  const serializedMessages = messages.map((msg, idx) => {
    const keepInlineData = idx >= lastIndex - 1;
    return {
      role: msg.role,
      content: msg.content,
      attachments: msg.attachments?.map((att) => {
        if (att.kind === 'upload' && att.uploadedUri) {
          return {
            name: att.name,
            mimeType: att.mimeType,
            kind: 'file_uri' as const,
            data: att.uploadedUri,
            fileName: att.uploadedName,
          };
        }
        if (att.kind === 'inline' && !keepInlineData) {
          return {
            name: att.name,
            mimeType: 'text/plain',
            kind: 'text' as const,
            data: `[Previously attached ${att.category}: ${att.name}]`,
          };
        }
        return {
          name: att.name,
          mimeType: att.mimeType,
          kind: att.kind === 'upload' ? ('text' as const) : att.kind,
          data: att.data,
        };
      }),
    };
  });

  const { data, error } = await client.data.functions.invoke<{
    reply?: string;
    model?: string;
    error?: string;
  }>('relay-ai-chat', {
    body: { messages: serializedMessages },
  });

  if (error) {
    const parsed = await extractEdgeFunctionError(error, 'Unable to reach Relay AI.');
    if (parsed.status === 401) {
      return fail(
        parsed.message || 'Sign in with an active account to use Relay AI.',
        'UNAUTHENTICATED',
      );
    }
    if (parsed.status === 403) {
      return fail(
        parsed.message || 'Active school account required to use Relay AI.',
        'FORBIDDEN',
      );
    }
    return fail(parsed.message, parsed.code ?? 'RELAY_AI_ERROR');
  }

  if (data?.error || !data?.reply) {
    return fail(data?.error ?? 'No response returned by Relay AI.', 'RELAY_AI_ERROR');
  }

  return ok({
    reply: data.reply,
    model: data.model ?? 'gemini',
  });
}
