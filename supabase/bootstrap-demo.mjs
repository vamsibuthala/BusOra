import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables first.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function ensureUser({ email, password, role, fullName, mobile }) {
  const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  let userId = existing?.id;

  if (!userId) {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role, full_name: fullName },
    });
    if (error) throw error;
    userId = data.user.id;
  }

  await supabase.from('profiles').upsert({
    id: userId,
    full_name: fullName,
    email,
    role,
    mobile_number: mobile,
  });

  return userId;
}

async function main() {
  const buses = [
    { bus_number: 'BUS-01', registration_number: 'AP-03-TD-1001', status: 'idle' },
    { bus_number: 'BUS-02', registration_number: 'AP-03-TD-1002', status: 'idle' },
    { bus_number: 'BUS-03', registration_number: 'AP-03-TD-1003', status: 'idle' },
  ];

  for (const b of buses) {
    await supabase.from('buses').upsert(b, { onConflict: 'bus_number' });
  }

  const { data: busRows } = await supabase.from('buses').select('*');
  const busByNum = new Map(busRows.map((b) => [b.bus_number, b]));

  // Admin
  await ensureUser({
    email: process.env.BUSORA_ADMIN_EMAIL || 'admin@busora.app',
    password: process.env.BUSORA_ADMIN_PASSWORD || 'BusoraAdmin@2026',
    role: 'admin',
    fullName: 'Transport Administrator',
    mobile: '+91 98765 00001',
  });

  // Drivers
  const driversSeed = [
    {
      email: 'driver1@busora.app',
      password: process.env.BUSORA_DRIVER_PASSWORD || 'BusoraDriver@2026',
      fullName: 'Rajesh Kumar',
      mobile: '+91 98765 00002',
      busNumber: 'BUS-01',
    },
    {
      email: 'driver2@busora.app',
      password: process.env.BUSORA_DRIVER_PASSWORD || 'BusoraDriver@2026',
      fullName: 'Sunil Verma',
      mobile: '+91 98765 00003',
      busNumber: 'BUS-02',
    },
  ];

  for (const d of driversSeed) {
    const uid = await ensureUser({
      email: d.email,
      password: d.password,
      role: 'driver',
      fullName: d.fullName,
      mobile: d.mobile,
    });
    const bus = busByNum.get(d.busNumber);
    const { data: drvRow } = await supabase
      .from('drivers')
      .upsert(
        { profile_id: uid, assigned_bus_id: bus?.id ?? null, account_status: 'active' },
        { onConflict: 'profile_id' }
      )
      .select('*')
      .single();

    if (bus && drvRow) {
      await supabase.from('buses').update({ driver_id: drvRow.id }).eq('id', bus.id);
    }
  }

  // Students
  const studentsSeed = [
    {
      fullName: 'Aarav Sharma',
      rollNumber: '23A91A0501',
      department: 'CSE',
      academicYear: '3rd Year',
      busNumber: 'BUS-01',
    },
    {
      fullName: 'Priya Patel',
      rollNumber: '23A91A0502',
      department: 'ECE',
      academicYear: '3rd Year',
      busNumber: 'BUS-01',
    },
    {
      fullName: 'Kiran Kumar',
      rollNumber: '23A91A0401',
      department: 'EEE',
      academicYear: '2nd Year',
      busNumber: 'BUS-02',
    },
  ];

  for (const s of studentsSeed) {
    const email = `${s.rollNumber.toLowerCase()}@student.busora.app`;
    const uid = await ensureUser({
      email,
      password: `Stu#${s.rollNumber}!2026`,
      role: 'student',
      fullName: s.fullName,
      mobile: '',
    });
    const bus = busByNum.get(s.busNumber);
    await supabase.from('students').upsert(
      {
        profile_id: uid,
        roll_number: s.rollNumber,
        department: s.department,
        academic_year: s.academicYear,
        assigned_bus_id: bus?.id ?? null,
      },
      { onConflict: 'profile_id' }
    );
  }

  console.log('BUSORA bootstrap complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
