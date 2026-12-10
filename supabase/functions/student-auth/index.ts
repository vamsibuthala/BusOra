import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_FAILED_ATTEMPTS = 8;
const WINDOW_MINUTES = 15;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: 'Server authentication configuration missing' }, 500);
    }

    const payload = await req.json().catch(() => null);
    const rawBusNumber = String(payload?.bus_number ?? '').trim();
    const rawRollNumber = String(payload?.roll_number ?? '').trim();

    if (!rawBusNumber || !rawRollNumber || rawBusNumber.length > 32 || rawRollNumber.length > 48) {
      return jsonResponse({ error: 'Bus number and roll number are required' }, 400);
    }

    const clientIp =
      req.headers.get('cf-connecting-ip') ??
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      'unknown';

    const identifier = `${clientIp}:${rawBusNumber.toUpperCase()}`;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Check rate limit over trailing 15 minutes
    const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
    const { count: failedCount } = await supabaseAdmin
      .from('student_auth_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('identifier', identifier)
      .eq('success', false)
      .gte('attempted_at', windowStart);

    if ((failedCount ?? 0) >= MAX_FAILED_ATTEMPTS) {
      return jsonResponse(
        { error: 'Too many failed attempts. Please wait 15 minutes before trying again.' },
        429
      );
    }

    // 2. Verify bus exists
    const { data: bus, error: busErr } = await supabaseAdmin
      .from('buses')
      .select('id, bus_number, registration_number, status')
      .ilike('bus_number', rawBusNumber)
      .maybeSingle();

    if (busErr || !bus) {
      await supabaseAdmin.from('student_auth_attempts').insert({ identifier, success: false });
      return jsonResponse({ error: 'Invalid bus number or roll number.' }, 401);
    }

    // 3. Verify student belongs to this bus group
    const { data: student, error: studentErr } = await supabaseAdmin
      .from('students')
      .select('id, profile_id, roll_number, department, academic_year, assigned_bus_id')
      .ilike('roll_number', rawRollNumber)
      .eq('assigned_bus_id', bus.id)
      .maybeSingle();

    if (studentErr || !student) {
      await supabaseAdmin.from('student_auth_attempts').insert({ identifier, success: false });
      return jsonResponse({ error: 'Invalid bus number or roll number.' }, 401);
    }

    // 4. Load student profile
    const { data: profile, error: profileErr } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email, role')
      .eq('id', student.profile_id)
      .eq('role', 'student')
      .maybeSingle();

    if (profileErr || !profile) {
      await supabaseAdmin.from('student_auth_attempts').insert({ identifier, success: false });
      return jsonResponse({ error: 'Student account is not configured properly.' }, 401);
    }

    // 5. Mint a genuine Supabase Auth session via magiclink token_hash verification
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: profile.email,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkErr || !tokenHash) {
      return jsonResponse({ error: 'Failed to create student session' }, 500);
    }

    const supabaseAnon = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: otpData, error: otpErr } = await supabaseAnon.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'magiclink',
    });

    if (otpErr || !otpData?.session) {
      return jsonResponse({ error: 'Failed to verify student session' }, 500);
    }

    await supabaseAdmin.from('student_auth_attempts').insert({ identifier, success: true });

    return jsonResponse({
      session: otpData.session,
      user: otpData.user,
      student: {
        id: student.id,
        roll_number: student.roll_number,
        department: student.department,
        academic_year: student.academic_year,
        assigned_bus_id: student.assigned_bus_id,
        full_name: profile.full_name,
        bus_number: bus.bus_number,
      },
    });
  } catch (err) {
    console.error('student-auth error:', err);
    return jsonResponse({ error: 'Unexpected authentication error' }, 500);
  }
});
