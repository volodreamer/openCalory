import { NextResponse } from 'next/server';
import {
  getServerAiConfig,
  getServerAiTimeouts,
  callVisionChatCompletion,
  AiServiceError,
} from '@/lib/ai/openai-compat';
import { parseAiJsonResponse, AiMealScanResponseSchema } from '@/lib/ai/schemas';
import { createProgressStreamResponse } from '@/lib/ai/progress-response';
import { wantsProgressStream, type AiProgressPhase } from '@/lib/ai/meal-scan-progress';
import { enrichMealItemsWithStaples } from '@/lib/foods/staples-search';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { requireNotServerLocalOnly } from '@/lib/config/server-local-only';
import { runDiagnosedRoute } from '@/lib/server-diagnostics';
import {
  SCAN_JOB_HEADER,
  getScanJob,
  isValidJobId,
  startOrJoinScanJob,
  type ScanEmit,
} from '@/lib/ai/scan-jobs';

export const maxDuration = 240;

const CHUNK_EMIT_INTERVAL_MS = 120;
const CHUNK_EMIT_STEP = 4;
const KEEPALIVE_EMIT_INTERVAL_MS = 15_000;

export async function POST(request: Request) {
  return runDiagnosedRoute('ai_meal_scan', () => handlePost(request), {
    signal: request.signal,
  });
}

/** Poll a background scan job: 202 while running, 200 with the result, or the error. */
export async function GET(request: Request) {
  const localOnlyError = requireNotServerLocalOnly();
  if (localOnlyError) return localOnlyError;
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  const id = new URL(request.url).searchParams.get('job');
  if (!isValidJobId(id)) {
    return NextResponse.json({ error: 'Invalid job id' }, { status: 400, headers: NO_STORE_HEADERS });
  }
  const job = getScanJob(id);
  if (!job) {
    return NextResponse.json({ state: 'missing' }, { status: 404, headers: NO_STORE_HEADERS });
  }
  if (job.state === 'pending') {
    return NextResponse.json(
      { state: 'pending', phase: job.lastPhase ?? 'connecting', chunks: job.lastChunks ?? 0 },
      { status: 202, headers: NO_STORE_HEADERS }
    );
  }
  if (job.state === 'error') {
    return NextResponse.json(
      { state: 'error', error: job.error },
      { status: job.status ?? 500, headers: NO_STORE_HEADERS }
    );
  }
  return NextResponse.json(
    { state: 'done', result: job.result },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

async function handlePost(request: Request) {
  const localOnlyError = requireNotServerLocalOnly();
  if (localOnlyError) return localOnlyError;

  const authError = requireSyncAuth(request);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { imageDataUrl, contextPrompt } = body as {
    imageDataUrl?: string;
    contextPrompt?: string;
  };

  const trimmedImage = typeof imageDataUrl === 'string' ? imageDataUrl.trim() : '';
  const trimmedContext = typeof contextPrompt === 'string' ? contextPrompt.trim() : '';

  if (trimmedImage && !trimmedImage.startsWith('data:image/')) {
    return NextResponse.json(
      { error: 'Invalid imageDataUrl: must be a valid data:image/ base64 data URL' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!trimmedImage && !trimmedContext) {
    return NextResponse.json(
      {
        error:
          'Missing meal input: provide a valid imageDataUrl (data:image/...) or a non-empty contextPrompt',
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const config = getServerAiConfig();
  if (!config.isConfigured) {
    return NextResponse.json(
      { error: 'AI service is not configured. Please set server environment variables.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const promptText = [
    'Output JSON immediately without extended thinking.',
    trimmedImage
      ? 'Decompose this meal image into non-overlapping whole-food/ingredient components (do NOT double-count composite dishes; split bun, patty, cheese, sauce, oils).'
      : 'Decompose this meal description into non-overlapping whole-food/ingredient components (do NOT double-count composite dishes; split bun, patty, cheese, sauce, oils).',
    trimmedContext
      ? trimmedImage
        ? `USER-PROVIDED MEAL DESCRIPTION (ground truth): "${trimmedContext}". Use this with the image for exact cuts, brands, hidden oils/sauces, prep methods, and stated weights.`
        : `USER-PROVIDED MEAL DESCRIPTION (ground truth): "${trimmedContext}". Estimate realistic portion weights in grams when not explicitly stated, and honor exact cuts, brands, hidden oils/sauces, prep methods, and stated weights.`
      : '',
    'Per component you MUST provide: name, grams (>0), per100g (calories, protein, carbs, fat, fiber in g), and microsPer100g (estimated per 100g for all applicable keys: sodiumMg, potassiumMg, calciumMg, ironMg, magnesiumMg, zincMg, vitaminAMcg, vitaminCMg, vitaminDMcg, vitaminB6Mg, vitaminB12Mcg, folateMcg, sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG).',
    'ALWAYS include a populated microsPer100g object on every item with realistic non-zero estimates for its vitamins, minerals, and extended nutrients (sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG); only omit individual keys whose value is 0.',
    'Also group the components into the dishes as served (e.g. "Philadelphia Salmon Roll", 4 pieces; "Greek Salad", 1 bowl) in a top-level "dishes" array, and give every item "dish" (0-based index into dishes) plus a kitchen measure "amount" and "unit" that matches its grams (e.g. 0.5 cup, 4 slices, 1.5 tbsp, 1 medium). Name items in USDA style ("White Rice, Cooked", "Cream Cheese").',
    'Give every item "measures": 3-8 common ways to measure that food with grams per one unit (e.g. bread: [{"unit":"slice","grams":30},{"unit":"thin slice","grams":20},{"unit":"large slice","grams":40}]; banana: small/medium/large). Include volume units (tbsp, cup) only if natural for the food. Also give "gPerMl" (density, e.g. 0.25 for bread, 1.03 for milk).',
    'Return ONLY a compact JSON object with top-level "dishes" and "items" arrays (NOT a bare array) matching this schema:',
    '{"dishes":[{"name":"Grilled Chicken with Rice","quantity":1,"unit":"plate"}],"items":[{"name":"Chicken Breast, Grilled","grams":150,"dish":0,"amount":1,"unit":"breast","measures":[{"unit":"breast","grams":150},{"unit":"small breast","grams":110},{"unit":"cup, diced","grams":140}],"gPerMl":0.6,"per100g":{"calories":165,"protein":31,"carbs":0,"fat":3.6,"fiber":0},"microsPer100g":{"sodiumMg":74,"potassiumMg":256,"calciumMg":15,"ironMg":1,"magnesiumMg":29,"zincMg":1,"vitaminB6Mg":0.6,"vitaminB12Mcg":0.3,"folateMcg":4,"saturatedFatG":1,"cholesterolMg":85}}]}',
  ]
    .filter(Boolean)
    .join('\n');

  const userContent = trimmedImage
    ? [
        { type: 'text', text: promptText },
        {
          type: 'image_url',
          image_url: {
            url: trimmedImage,
          },
        },
      ]
    : promptText;

  const runMealScan = async (
    emit?: (phase: AiProgressPhase, chunks?: number, message?: string) => void,
    signal?: AbortSignal
  ) => {
    let lastChunkEmitAt = 0;
    let lastEmittedChunks = 0;
    let latestChunks = 0;
    let lastKeepaliveAt = 0;

    const rawAiOutput = await callVisionChatCompletion(
      [
        {
          role: 'user',
          content: userContent,
        },
      ],
      {
        temperature: 0,
        // Gemini counts its thinking against this limit, so leave plenty of room for the reply.
        maxTokens: 8192,
        signal,
        ...(emit
          ? {
              stream: true,
              onPhase: (phase: AiProgressPhase) => {
                if (phase === 'receiving_output') {
                  return;
                }
                if (phase === 'provider_connected') {
                  lastKeepaliveAt = Date.now();
                }
                if (phase === 'finalizing' && latestChunks > lastEmittedChunks) {
                  lastEmittedChunks = latestChunks;
                  emit('receiving_output', latestChunks);
                }
                emit(phase);
              },
              onActivity: () => {
                if (latestChunks > 0) return;
                const now = Date.now();
                if (now - lastKeepaliveAt >= KEEPALIVE_EMIT_INTERVAL_MS) {
                  lastKeepaliveAt = now;
                  emit('provider_connected');
                }
              },
              onChunk: ({ chunks }: { chunks: number; bytes: number }) => {
                latestChunks = chunks;
                const now = Date.now();
                if (
                  chunks === 1 ||
                  chunks - lastEmittedChunks >= CHUNK_EMIT_STEP ||
                  now - lastChunkEmitAt >= CHUNK_EMIT_INTERVAL_MS
                ) {
                  lastEmittedChunks = chunks;
                  lastChunkEmitAt = now;
                  emit('receiving_output', chunks);
                }
              },
            }
          : {}),
      }
    );

    try {
      const parsed = parseAiJsonResponse(rawAiOutput, AiMealScanResponseSchema);
      const enrichedItems = await enrichMealItemsWithStaples(parsed.items);
      return { items: enrichedItems, ...(parsed.dishes?.length ? { dishes: parsed.dishes } : {}) };
    } catch (err: unknown) {
      if (err instanceof AiServiceError) {
        throw err;
      }
      const message = err instanceof Error ? err.message : 'Failed to scan meal';
      throw new AiServiceError(message, 422);
    }
  };

  const jobId = request.headers.get(SCAN_JOB_HEADER);
  if (isValidJobId(jobId)) {
    // Run detached from this request: if the phone locks, the scan still finishes and
    // the client picks the result up with GET ?job=<id> (or by POSTing again).
    const job = startOrJoinScanJob(jobId, (emit) => runMealScan(emit, undefined));
    const follow = async (emit?: ScanEmit) => {
      if (emit) {
        job.listeners.add(emit);
        if (job.lastPhase) emit(job.lastPhase, job.lastChunks);
      }
      try {
        return await job.promise;
      } finally {
        if (emit) job.listeners.delete(emit);
      }
    };
    if (wantsProgressStream(request)) {
      return createProgressStreamResponse((emit) => follow(emit), {
        timeoutMs: getServerAiTimeouts().overallTimeoutMs,
      });
    }
    try {
      const result = await follow();
      return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS });
    } catch (err: unknown) {
      const status = err instanceof AiServiceError ? err.status : 422;
      const message = err instanceof Error ? err.message : 'Failed to scan meal';
      return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
    }
  }

  if (wantsProgressStream(request)) {
    return createProgressStreamResponse((emit) => runMealScan(emit, request.signal), {
      timeoutMs: getServerAiTimeouts().overallTimeoutMs,
    });
  }

  try {
    const result = await runMealScan(undefined, request.signal);
    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    if (err instanceof AiServiceError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      );
    }
    const message = err instanceof Error ? err.message : 'Failed to scan meal';
    return NextResponse.json(
      { error: message },
      { status: 422, headers: NO_STORE_HEADERS }
    );
  }
}
