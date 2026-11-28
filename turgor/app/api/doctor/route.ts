// POST /api/doctor { plant_id, message } → the answer, streamed as plain text (PLAN.md 6.7).
// The context is built on the server from the plant's own data; history is saved; 20 questions per
// plant per day keeps it inside Gemini's free tier.
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { GEMINI_MODEL, getGemini } from '@/lib/gemini';
import { getDoctorInput } from '@/lib/data';
import { buildDoctorContext, HISTORY_TURNS, MAX_QUESTION_CHARS, QUESTIONS_PER_DAY, systemPrompt } from '@/lib/doctor';

const Body = z.object({ plant_id: z.uuid(), message: z.string().trim().min(1).max(MAX_QUESTION_CHARS) });

export async function POST(req: Request) {
  const db = await createClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  const gemini = getGemini();
  const admin = createAdminClient();
  if (!gemini || !admin) return Response.json({ error: 'The plant doctor needs GEMINI_API_KEY and SUPABASE_SERVICE_ROLE_KEY on the server.' }, { status: 503 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: `Ask a question of up to ${MAX_QUESTION_CHARS} characters.` }, { status: 400 });
  const { plant_id, message } = parsed.data;

  const input = await getDoctorInput(plant_id); // RLS: null unless the plant is theirs
  if (!input) return Response.json({ error: 'Plant not found.' }, { status: 404 });

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db.from('doctor_messages').select('id', { count: 'exact', head: true })
    .eq('plant_id', plant_id).eq('role', 'user').gte('created_at', since);
  if ((count ?? 0) >= QUESTIONS_PER_DAY) {
    return Response.json({ error: `That's ${QUESTIONS_PER_DAY} questions about ${input.plant.name} today. Ask again tomorrow.` }, { status: 429 });
  }

  const { data: history } = await db.from('doctor_messages').select('role, content').eq('plant_id', plant_id)
    .order('created_at', { ascending: false }).limit(HISTORY_TURNS);
  const { error: saveErr } = await db.from('doctor_messages').insert({ plant_id, role: 'user', content: message });
  if (saveErr) return Response.json({ error: 'Could not save the question.' }, { status: 400 });

  const contents = [
    ...(history ?? []).reverse().map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content as string }] })),
    { role: 'user', parts: [{ text: message }] },
  ];
  const instruction = systemPrompt(buildDoctorContext(input), message);
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let answer = '';
      try {
        const chunks = await gemini.models.generateContentStream({
          model: GEMINI_MODEL, contents,
          config: { systemInstruction: instruction, temperature: 0.3, maxOutputTokens: 400 },
        });
        for await (const chunk of chunks) {
          const t = chunk.text ?? '';
          if (t) { answer += t; controller.enqueue(enc.encode(t)); }
        }
      } catch (e) {
        console.error('plant doctor failed', e);
        if (!answer) controller.enqueue(enc.encode('The plant doctor is busy right now. Try again in a minute.'));
      } finally {
        if (answer.trim()) await admin.from('doctor_messages').insert({ plant_id, role: 'assistant', content: answer.trim() });
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
