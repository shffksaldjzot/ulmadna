import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';

const MAX_ESTIMATES = 10;

// service_role 클라이언트를 안전하게 가져온다 — 환경변수(SUPABASE_SERVICE_ROLE_KEY)가
// 없으면 여기서 에러를 던지는데, 그걸 각 핸들러가 잡아서 "DB 불가"를 깔끔한 500 JSON으로 응답한다.
// (안 잡으면 Next.js가 영어 스택트레이스 500 페이지를 그대로 노출함)
function getAdminClientOrThrow() {
  return getSupabaseAdmin();
}

/** DB 오류는 서버 기록에만 남기고, 화면에는 영어 오류문 대신 한 줄만 준다 */
function dbError(where: string, error: { message: string }) {
  console.error(`[estimates][${where}]`, error.message);
  return NextResponse.json({ error: '잠시 뒤 다시 해 주세요' }, { status: 500 });
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let supabase;
  try {
    supabase = getAdminClientOrThrow();
  } catch (e) {
    console.error('[estimates][GET] Supabase 초기화 실패:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'DB 연결 설정 오류 (SUPABASE_SERVICE_ROLE_KEY 확인 필요)' }, { status: 500 });
  }

  // ★ user_id 필터는 서버가 강제 — 클라이언트가 뭘 보내든 본인 견적만 조회됨
  const { data, error } = await supabase
    .from('saved_estimates')
    .select('*')
    .eq('user_id', session.user.id)
    .order('created_at', { ascending: false })
    .limit(MAX_ESTIMATES);

  if (error) return dbError('GET', error);

  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let supabase;
  try {
    supabase = getAdminClientOrThrow();
  } catch (e) {
    console.error('[estimates][POST] Supabase 초기화 실패:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'DB 연결 설정 오류 (SUPABASE_SERVICE_ROLE_KEY 확인 필요)' }, { status: 500 });
  }

  const body = await req.json().catch(() => null);
  if (!body?.input || typeof body.output?.total !== 'number') {
    return NextResponse.json({ error: '저장할 견적이 없어요' }, { status: 400 });
  }
  const userId = session.user.id;

  // 10개가 찼으면 말없이 지우지 않는다(2026-12-28) — 가장 오래된 것이 무엇인지 돌려주고(409),
  // 화면이 물어본 뒤 replaceId 로 그 견적을 짚어 다시 보낼 때만 바꿔 저장한다
  const { data: mine, error: listError } = await supabase
    .from('saved_estimates')
    .select('id, title, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (listError) return dbError('POST', listError);

  const oldest = mine.length >= MAX_ESTIMATES ? mine[0] : null;
  if (oldest && body.replaceId !== oldest.id) {
    return NextResponse.json({ error: `저장은 ${MAX_ESTIMATES}개까지예요`, max: MAX_ESTIMATES, oldest }, { status: 409 });
  }

  const { data, error } = await supabase
    .from('saved_estimates')
    .insert({
      user_id: userId,
      title: body.title || '내 견적',
      input: body.input,
      // total·perPyeong·subtotal 은 공급가(부가세 별도) — 예전 저장분과 같은 뜻이다. 부가세는 보여 줄 때 더한다(calc-v2/vat.ts)
      output: {
        total: body.output.total,
        perPyeong: body.output.perPyeong,
        subtotal: body.output.subtotal,
        rationality: body.output.rationality,
      },
    })
    .select()
    .single();

  if (error) return dbError('POST', error);

  // 새 견적이 들어간 뒤에 지운다 — 넣기가 실패해 옛 것만 사라지는 일이 없게. 본인 것만(user_id) 지운다
  if (oldest) {
    const { error: delError } = await supabase.from('saved_estimates').delete().eq('id', oldest.id).eq('user_id', userId);
    if (delError) console.error('[estimates][POST] 오래된 견적 삭제 실패:', delError.message);
  }

  return NextResponse.json(data);
}

export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let supabase;
  try {
    supabase = getAdminClientOrThrow();
  } catch (e) {
    console.error('[estimates][DELETE] Supabase 초기화 실패:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'DB 연결 설정 오류 (SUPABASE_SERVICE_ROLE_KEY 확인 필요)' }, { status: 500 });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  }

  // ★ id + user_id 둘 다 일치해야 삭제됨 — 다른 사람 id를 넣어도 못 지움
  const { error } = await supabase
    .from('saved_estimates')
    .delete()
    .eq('id', id)
    .eq('user_id', session.user.id);

  if (error) return dbError('DELETE', error);

  return NextResponse.json({ success: true });
}
