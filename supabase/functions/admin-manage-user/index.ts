import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function randomPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') + '!Bus9';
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

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Invalid session' }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (callerProfile?.role !== 'admin') {
      return jsonResponse({ error: 'Forbidden: Admin access required' }, 403);
    }

    const body = await req.json();
    const action = String(body?.action ?? '');

    if (action === 'create_driver') {
      const fullName = String(body.full_name ?? '').trim();
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const mobile = String(body.mobile_number ?? '').trim();
      const assignedBusId = body.assigned_bus_id ? String(body.assigned_bus_id) : null;

      if (!fullName || !email || password.length < 6) {
        return jsonResponse({ error: 'Full name, valid email, and password (min 6 chars) are required' }, 400);
      }

      const { data: createdAuth, error: createAuthErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { role: 'driver', full_name: fullName },
      });

      if (createAuthErr || !createdAuth?.user) {
        return jsonResponse({ error: createAuthErr?.message ?? 'Failed to create auth user' }, 400);
      }

      const userId = createdAuth.user.id;
      const { error: profileErr } = await supabaseAdmin.from('profiles').insert({
        id: userId,
        full_name: fullName,
        email,
        role: 'driver',
        mobile_number: mobile,
      });

      if (profileErr) {
        await supabaseAdmin.auth.admin.deleteUser(userId);
        return jsonResponse({ error: profileErr.message }, 400);
      }

      const { data: driverRow, error: driverErr } = await supabaseAdmin
        .from('drivers')
        .insert({
          profile_id: userId,
          assigned_bus_id: null,
          account_status: 'active',
        })
        .select('*')
        .single();

      if (driverErr || !driverRow) {
        await supabaseAdmin.auth.admin.deleteUser(userId);
        return jsonResponse({ error: driverErr?.message ?? 'Failed to create driver record' }, 400);
      }

      if (assignedBusId) {
        // Clear any existing assignment on target bus
        const { data: targetBus } = await supabaseAdmin
          .from('buses')
          .select('driver_id')
          .eq('id', assignedBusId)
          .maybeSingle();

        if (targetBus?.driver_id) {
          await supabaseAdmin
            .from('drivers')
            .update({ assigned_bus_id: null })
            .eq('id', targetBus.driver_id);
          await supabaseAdmin
            .from('buses')
            .update({ driver_id: null })
            .eq('id', assignedBusId);
        }

        await supabaseAdmin
          .from('drivers')
          .update({ assigned_bus_id: assignedBusId })
          .eq('id', driverRow.id);
        await supabaseAdmin
          .from('buses')
          .update({ driver_id: driverRow.id })
          .eq('id', assignedBusId);
      }

      return jsonResponse({ driver: driverRow });
    }

    if (action === 'toggle_driver_status') {
      const driverId = String(body.driver_id ?? '');
      const status = String(body.account_status ?? '');
      if (!driverId || !['active', 'inactive', 'suspended'].includes(status)) {
        return jsonResponse({ error: 'Valid driver_id and account_status are required' }, 400);
      }

      const { data: driver, error: dErr } = await supabaseAdmin
        .from('drivers')
        .update({ account_status: status })
        .eq('id', driverId)
        .select('id, profile_id, account_status')
        .single();

      if (dErr || !driver) {
        return jsonResponse({ error: dErr?.message ?? 'Driver not found' }, 404);
      }

      await supabaseAdmin.auth.admin.updateUserById(driver.profile_id, {
        ban_duration: status === 'active' ? 'none' : '876000h',
      });

      return jsonResponse({ driver });
    }

    if (action === 'create_student') {
      const fullName = String(body.full_name ?? '').trim();
      const rollNumber = String(body.roll_number ?? '').trim().toUpperCase();
      const department = String(body.department ?? '').trim();
      const academicYear = String(body.academic_year ?? '').trim();
      const mobile = String(body.mobile_number ?? '').trim();
      const assignedBusId = body.assigned_bus_id ? String(body.assigned_bus_id) : null;
      const customEmail = String(body.email ?? '').trim().toLowerCase();
      const email =
        customEmail ||
        `${rollNumber.toLowerCase().replace(/[^a-z0-9]/g, '')}@student.busora.app`;

      if (!fullName || !rollNumber || !department || !academicYear) {
        return jsonResponse(
          { error: 'Full name, roll number, department, and academic year are required' },
          400
        );
      }

      const { data: createdAuth, error: createAuthErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: randomPassword(),
        email_confirm: true,
        user_metadata: { role: 'student', full_name: fullName, roll_number: rollNumber },
      });

      if (createAuthErr || !createdAuth?.user) {
        return jsonResponse({ error: createAuthErr?.message ?? 'Failed to create student auth user' }, 400);
      }

      const userId = createdAuth.user.id;
      const { error: profileErr } = await supabaseAdmin.from('profiles').insert({
        id: userId,
        full_name: fullName,
        email,
        role: 'student',
        mobile_number: mobile,
      });

      if (profileErr) {
        await supabaseAdmin.auth.admin.deleteUser(userId);
        return jsonResponse({ error: profileErr.message }, 400);
      }

      const { data: studentRow, error: studentErr } = await supabaseAdmin
        .from('students')
        .insert({
          profile_id: userId,
          roll_number: rollNumber,
          department,
          academic_year: academicYear,
          assigned_bus_id: assignedBusId,
        })
        .select('*')
        .single();

      if (studentErr || !studentRow) {
        await supabaseAdmin.auth.admin.deleteUser(userId);
        return jsonResponse({ error: studentErr?.message ?? 'Failed to create student record' }, 400);
      }

      return jsonResponse({ student: studentRow });
    }

    if (action === 'delete_user') {
      const profileId = String(body.profile_id ?? '');
      if (!profileId || profileId === userData.user.id) {
        return jsonResponse({ error: 'Cannot delete own admin account or missing profile_id' }, 400);
      }

      const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(profileId);
      if (delErr) {
        return jsonResponse({ error: delErr.message }, 400);
      }
      return jsonResponse({ deleted: true });
    }

    return jsonResponse({ error: 'Unsupported action' }, 400);
  } catch (err) {
    console.error('admin-manage-user error:', err);
    return jsonResponse({ error: 'Unexpected server error' }, 500);
  }
});
