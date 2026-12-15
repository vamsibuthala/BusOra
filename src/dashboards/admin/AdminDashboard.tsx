import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bus as BusIcon,
  Compass,
  Edit3,
  GraduationCap,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { LeafletMap } from '../../components/LeafletMap';
import { useAuth } from '../../context/AuthContext';
import { AppShell, type NavItem } from '../../layouts/AppShell';
import {
  assignDriverToBus,
  createBus,
  createDriverAccount,
  createStudentAccount,
  deleteBus,
  deleteManagedUser,
  deleteRoute,
  fetchAllBuses,
  fetchAllDrivers,
  fetchAllStudents,
  fetchRoutes,
  fetchTrips,
  toggleDriverStatus,
  transferStudentToBus,
  updateBus,
} from '../../services/busoraService';
import type {
  Bus,
  BusStatus,
  DriverRecord,
  LearnedRoute,
  StudentRecord,
  Trip,
} from '../../types/database';
import { formatRelativeTime } from '../../utils/geo';

type AdminTab = 'overview' | 'buses' | 'drivers' | 'students' | 'routes';

export function AdminDashboard() {
  const { profile, logout } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [buses, setBuses] = useState<Bus[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [routes, setRoutes] = useState<LearnedRoute[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Bus Form State
  const [busNumber, setBusNumber] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [editingBus, setEditingBus] = useState<Bus | null>(null);

  // Driver Form State
  const [drvName, setDrvName] = useState('');
  const [drvEmail, setDrvEmail] = useState('');
  const [drvPassword, setDrvPassword] = useState('');
  const [drvMobile, setDrvMobile] = useState('');
  const [drvBusId, setDrvBusId] = useState('');

  // Student Form State
  const [stuName, setStuName] = useState('');
  const [stuRoll, setStuRoll] = useState('');
  const [stuDept, setStuDept] = useState('CSE');
  const [stuYear, setStuYear] = useState('3rd Year');
  const [stuMobile, setStuMobile] = useState('');
  const [stuBusId, setStuBusId] = useState('');

  // Bus Group & Route Inspection State
  const [selectedGroupBusId, setSelectedGroupBusId] = useState<string>('');
  const [inspectedRouteId, setInspectedRouteId] = useState<string | null>(null);
  const [routeBusFilter, setRouteBusFilter] = useState<string>('all');

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, d, s, r, t] = await Promise.all([
        fetchAllBuses(),
        fetchAllDrivers(),
        fetchAllStudents(),
        fetchRoutes(),
        fetchTrips(),
      ]);
      setBuses(b);
      setDrivers(d);
      setStudents(s);
      setRoutes(r);
      setTrips(t);
      if (b.length > 0 && !selectedGroupBusId) {
        setSelectedGroupBusId(b[0].id);
      }
      if (r.length > 0 && !inspectedRouteId) {
        setInspectedRouteId(r[0].id);
      }
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Failed to load data.' });
    } finally {
      setLoading(false);
    }
  }, [selectedGroupBusId, inspectedRouteId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const driverMap = useMemo(() => {
    const m = new Map<string, DriverRecord>();
    drivers.forEach((d) => m.set(d.id, d));
    return m;
  }, [drivers]);

  const busMap = useMemo(() => {
    const m = new Map<string, Bus>();
    buses.forEach((b) => m.set(b.id, b));
    return m;
  }, [buses]);

  const activeTripsCount = useMemo(
    () => trips.filter((t) => t.trip_status === 'in_progress').length,
    [trips]
  );

  const selectedGroupStudents = useMemo(
    () => students.filter((s) => s.assigned_bus_id === selectedGroupBusId),
    [students, selectedGroupBusId]
  );

  const filteredRoutes = useMemo(
    () => (routeBusFilter === 'all' ? routes : routes.filter((r) => r.bus_id === routeBusFilter)),
    [routes, routeBusFilter]
  );

  const inspectedRoute = useMemo(
    () => routes.find((r) => r.id === inspectedRouteId) ?? filteredRoutes[0] ?? null,
    [routes, inspectedRouteId, filteredRoutes]
  );

  const handleSaveBus = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingBus) {
        await updateBus(editingBus.id, {
          bus_number: busNumber.trim().toUpperCase(),
          registration_number: regNumber.trim().toUpperCase(),
        });
        setEditingBus(null);
        setFeedback({ type: 'ok', text: 'Bus updated successfully.' });
      } else {
        await createBus({ bus_number: busNumber, registration_number: regNumber });
        setFeedback({ type: 'ok', text: 'Bus added to fleet.' });
      }
      setBusNumber('');
      setRegNumber('');
      await refreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save bus.' });
    }
  };

  const handleDeleteBus = async (id: string) => {
    if (!window.confirm('Delete this bus? Assigned students and drivers will be unassigned.')) return;
    try {
      await deleteBus(id);
      setFeedback({ type: 'ok', text: 'Bus deleted.' });
      await refreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    }
  };

  const handleCreateDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await createDriverAccount({
        full_name: drvName,
        email: drvEmail,
        password: drvPassword,
        mobile_number: drvMobile,
        assigned_bus_id: drvBusId || null,
      });
      setDrvName('');
      setDrvEmail('');
      setDrvPassword('');
      setDrvMobile('');
      setDrvBusId('');
      setFeedback({ type: 'ok', text: 'Driver account created.' });
      await refreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create driver.' });
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await createStudentAccount({
        full_name: stuName,
        roll_number: stuRoll,
        department: stuDept,
        academic_year: stuYear,
        mobile_number: stuMobile,
        assigned_bus_id: stuBusId || null,
      });
      setStuName('');
      setStuRoll('');
      setStuMobile('');
      setFeedback({ type: 'ok', text: 'Student registered and added to Bus Group.' });
      await refreshAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create student.' });
    }
  };

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'buses', label: 'Buses', icon: <BusIcon className="h-4 w-4" /> },
    { id: 'drivers', label: 'Drivers', icon: <Users className="h-4 w-4" /> },
    { id: 'students', label: 'Students', icon: <GraduationCap className="h-4 w-4" /> },
    { id: 'routes', label: 'Routes', icon: <Compass className="h-4 w-4" /> },
  ];

  return (
    <AppShell
      profile={profile}
      onLogout={logout}
      navItems={navItems}
      activeNav={tab}
      onSelectNav={(id) => setTab(id as AdminTab)}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-900">
              Fleet &amp; Route Admin Console
            </h1>
            <p className="text-xs text-slate-500">
              Manage buses, drivers, automatic student bus groups, and learned GPS routes.
            </p>
          </div>
          <button type="button" onClick={refreshAll} className="btn-secondary text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync Data
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
              feedback.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="card p-4">
                <span className="text-xs text-slate-500">Total Buses</span>
                <p className="mt-1 font-display text-2xl font-bold text-navy-900">{buses.length}</p>
              </div>
              <div className="card p-4">
                <span className="text-xs text-slate-500">Active Trips</span>
                <p className="mt-1 font-display text-2xl font-bold text-emerald-600">
                  {activeTripsCount}
                </p>
              </div>
              <div className="card p-4">
                <span className="text-xs text-slate-500">Drivers</span>
                <p className="mt-1 font-display text-2xl font-bold text-navy-900">
                  {drivers.length}
                </p>
              </div>
              <div className="card p-4">
                <span className="text-xs text-slate-500">Students</span>
                <p className="mt-1 font-display text-2xl font-bold text-navy-900">
                  {students.length}
                </p>
              </div>
              <div className="card col-span-2 p-4 sm:col-span-1">
                <span className="text-xs text-slate-500">Learned Routes</span>
                <p className="mt-1 font-display text-2xl font-bold text-sky-600">{routes.length}</p>
              </div>
            </div>

            {/* Automatic Bus Groups Quick View */}
            <div className="card p-5">
              <h2 className="text-sm font-bold text-navy-900">Automatic Bus Groups</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Assigning students to a bus automatically groups them under that bus.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {buses.map((bus) => {
                  const drv = bus.driver_id ? driverMap.get(bus.driver_id) : null;
                  const groupCount = students.filter((s) => s.assigned_bus_id === bus.id).length;
                  const routeCount = routes.filter((r) => r.bus_id === bus.id).length;
                  return (
                    <div
                      key={bus.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-base font-bold text-navy-900">
                          {bus.bus_number}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            bus.status === 'running'
                              ? 'bg-emerald-100 text-emerald-700'
                              : bus.status === 'maintenance'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {bus.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-500">{bus.registration_number}</p>
                      <div className="mt-3 space-y-1 text-slate-700">
                        <p>
                          Driver:{' '}
                          <strong>{drv?.profile?.full_name ?? 'Unassigned'}</strong>
                        </p>
                        <p>
                          Students in Group: <strong>{groupCount}</strong>
                        </p>
                        <p>
                          Learned Routes: <strong>{routeCount}</strong>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* BUSES MANAGEMENT */}
        {tab === 'buses' && (
          <div className="grid gap-5 lg:grid-cols-3">
            <form onSubmit={handleSaveBus} className="card h-fit space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <Plus className="h-4 w-4 text-sky-500" />
                {editingBus ? `Edit ${editingBus.bus_number}` : 'Add New Bus'}
              </h2>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-900">Bus Number</label>
                <input
                  type="text"
                  value={busNumber}
                  onChange={(e) => setBusNumber(e.target.value)}
                  placeholder="BUS-04"
                  className="input-field uppercase"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy-900">
                  Registration Number
                </label>
                <input
                  type="text"
                  value={regNumber}
                  onChange={(e) => setRegNumber(e.target.value)}
                  placeholder="AP-03-TD-1004"
                  className="input-field uppercase"
                  required
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="btn-primary flex-1 text-xs">
                  {editingBus ? 'Save Changes' : 'Add Bus'}
                </button>
                {editingBus && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBus(null);
                      setBusNumber('');
                      setRegNumber('');
                    }}
                    className="btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="card p-5 lg:col-span-2">
              <h2 className="text-sm font-bold text-navy-900">Fleet Directory ({buses.length})</h2>
              <div className="mt-4 space-y-3">
                {buses.map((bus) => (
                  <div
                    key={bus.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-bold text-navy-900">
                          {bus.bus_number}
                        </span>
                        <span className="text-xs text-slate-500">{bus.registration_number}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Last GPS: {formatRelativeTime(bus.last_location_at)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={bus.status}
                        onChange={async (e) => {
                          await updateBus(bus.id, { status: e.target.value as BusStatus });
                          await refreshAll();
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-navy-900"
                      >
                        <option value="idle">Idle (Available)</option>
                        <option value="running">Running</option>
                        <option value="maintenance">Maintenance</option>
                        <option value="inactive">Inactive</option>
                      </select>

                      <select
                        value={bus.driver_id ?? ''}
                        onChange={async (e) => {
                          await assignDriverToBus(bus.id, e.target.value || null);
                          setFeedback({ type: 'ok', text: 'Driver assignment updated.' });
                          await refreshAll();
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-navy-900"
                      >
                        <option value="">Unassigned Driver</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.profile?.full_name ?? d.id}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingBus(bus);
                          setBusNumber(bus.bus_number);
                          setRegNumber(bus.registration_number);
                        }}
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:text-navy-900"
                        title="Edit bus"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteBus(bus.id)}
                        className="rounded-xl border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50"
                        title="Delete bus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* DRIVERS MANAGEMENT */}
        {tab === 'drivers' && (
          <div className="grid gap-5 lg:grid-cols-3">
            <form onSubmit={handleCreateDriver} className="card h-fit space-y-3.5 p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <UserPlus className="h-4 w-4 text-sky-500" />
                Register Driver Account
              </h2>
              <input
                type="text"
                value={drvName}
                onChange={(e) => setDrvName(e.target.value)}
                placeholder="Full Name"
                className="input-field"
                required
              />
              <input
                type="email"
                value={drvEmail}
                onChange={(e) => setDrvEmail(e.target.value)}
                placeholder="Driver Email"
                className="input-field"
                required
              />
              <input
                type="password"
                value={drvPassword}
                onChange={(e) => setDrvPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                minLength={6}
                className="input-field"
                required
              />
              <input
                type="tel"
                value={drvMobile}
                onChange={(e) => setDrvMobile(e.target.value)}
                placeholder="Mobile Number"
                className="input-field"
              />
              <select
                value={drvBusId}
                onChange={(e) => setDrvBusId(e.target.value)}
                className="input-field"
              >
                <option value="">Assign Bus (Optional)</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bus_number} ({b.registration_number})
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary w-full text-xs">
                Create Driver Account
              </button>
            </form>

            <div className="card p-5 lg:col-span-2">
              <h2 className="text-sm font-bold text-navy-900">Drivers ({drivers.length})</h2>
              <div className="mt-4 space-y-3">
                {drivers.map((drv) => {
                  const bus = drv.assigned_bus_id ? busMap.get(drv.assigned_bus_id) : null;
                  return (
                    <div
                      key={drv.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="font-bold text-navy-900">{drv.profile?.full_name}</p>
                        <p className="text-xs text-slate-500">
                          {drv.profile?.email} &middot; {drv.profile?.mobile_number || 'No phone'}
                        </p>
                        <p className="mt-1 text-xs text-sky-700">
                          Assigned Bus: <strong>{bus?.bus_number ?? 'Unassigned'}</strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={drv.assigned_bus_id ?? ''}
                          onChange={async (e) => {
                            if (e.target.value) {
                              await assignDriverToBus(e.target.value, drv.id);
                            } else if (drv.assigned_bus_id) {
                              await assignDriverToBus(drv.assigned_bus_id, null);
                            }
                            await refreshAll();
                          }}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <option value="">Unassigned</option>
                          {buses.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.bus_number}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus =
                              drv.account_status === 'active' ? 'inactive' : 'active';
                            await toggleDriverStatus(drv.id, nextStatus);
                            await refreshAll();
                          }}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                            drv.account_status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {drv.account_status === 'active' ? 'Active' : 'Inactive'}
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm('Delete this driver account?')) return;
                            await deleteManagedUser(drv.profile_id);
                            await refreshAll();
                          }}
                          className="rounded-xl border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STUDENTS & AUTOMATIC BUS GROUPS */}
        {tab === 'students' && (
          <div className="grid gap-5 lg:grid-cols-3">
            <form onSubmit={handleCreateStudent} className="card h-fit space-y-3.5 p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <UserPlus className="h-4 w-4 text-sky-500" />
                Register Student
              </h2>
              <input
                type="text"
                value={stuName}
                onChange={(e) => setStuName(e.target.value)}
                placeholder="Student Full Name"
                className="input-field"
                required
              />
              <input
                type="text"
                value={stuRoll}
                onChange={(e) => setStuRoll(e.target.value)}
                placeholder="Roll Number (e.g. 23A91A0501)"
                className="input-field uppercase"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={stuDept}
                  onChange={(e) => setStuDept(e.target.value)}
                  placeholder="Department"
                  className="input-field"
                  required
                />
                <input
                  type="text"
                  value={stuYear}
                  onChange={(e) => setStuYear(e.target.value)}
                  placeholder="Year"
                  className="input-field"
                  required
                />
              </div>
              <input
                type="tel"
                value={stuMobile}
                onChange={(e) => setStuMobile(e.target.value)}
                placeholder="Mobile Number (Optional)"
                className="input-field"
              />
              <select
                value={stuBusId}
                onChange={(e) => setStuBusId(e.target.value)}
                className="input-field"
              >
                <option value="">Assign Bus Group</option>
                {buses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bus_number}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary w-full text-xs">
                Register &amp; Assign to Bus
              </button>
            </form>

            <div className="space-y-5 lg:col-span-2">
              {/* Bus Group Inspector */}
              <div className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-navy-900">Bus Group Members</h2>
                  <select
                    value={selectedGroupBusId}
                    onChange={(e) => setSelectedGroupBusId(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
                  >
                    {buses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bus_number} Group ({students.filter((s) => s.assigned_bus_id === b.id).length})
                      </option>
                    ))}
                  </select>
                </div>
                {selectedGroupStudents.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    No students assigned to this bus group yet.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedGroupStudents.map((s) => (
                      <span
                        key={s.id}
                        className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
                      >
                        {s.roll_number} &middot; {s.profile?.full_name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* All Students & Transfer */}
              <div className="card p-5">
                <h2 className="text-sm font-bold text-navy-900">
                  All Students ({students.length})
                </h2>
                <div className="mt-4 space-y-2.5">
                  {students.map((stu) => (
                    <div
                      key={stu.id}
                      className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="font-bold text-navy-900">
                          {stu.profile?.full_name}{' '}
                          <span className="ml-1 rounded bg-navy-800 px-1.5 py-0.5 text-[10px] text-white">
                            {stu.roll_number}
                          </span>
                        </p>
                        <p className="mt-0.5 text-slate-500">
                          {stu.department} &middot; {stu.academic_year}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={stu.assigned_bus_id ?? ''}
                          onChange={async (e) => {
                            await transferStudentToBus(stu.id, e.target.value || null);
                            setFeedback({ type: 'ok', text: 'Student transferred to new bus group.' });
                            await refreshAll();
                          }}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <option value="">Unassigned</option>
                          {buses.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.bus_number}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm('Delete this student?')) return;
                            await deleteManagedUser(stu.profile_id);
                            await refreshAll();
                          }}
                          className="rounded-xl border border-red-200 bg-white p-2 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* LEARNED ROUTES & COMPLETED TRIPS */}
        {tab === 'routes' && (
          <div className="space-y-5">
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="card space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-navy-900">
                    Learned Routes ({filteredRoutes.length})
                  </h2>
                  <select
                    value={routeBusFilter}
                    onChange={(e) => setRouteBusFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="all">All Buses</option>
                    {buses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bus_number}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredRoutes.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No learned routes yet. Routes appear automatically after drivers complete trips.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {filteredRoutes.map((r) => {
                      const bus = busMap.get(r.bus_id);
                      const selected = inspectedRoute?.id === r.id;
                      return (
                        <div
                          key={r.id}
                          onClick={() => setInspectedRouteId(r.id)}
                          className={`cursor-pointer rounded-2xl border p-3 text-xs transition ${
                            selected
                              ? 'border-sky-500 bg-sky-50'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-navy-900">
                              {bus?.bus_number}: {r.route_name}
                            </span>
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!window.confirm(`Delete learned route "${r.route_name}"?`)) return;
                                await deleteRoute(r.id);
                                setFeedback({ type: 'ok', text: `Deleted learned route "${r.route_name}".` });
                                await refreshAll();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                              title="Delete learned route"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </div>
                          <p className="mt-1 text-slate-600">
                            {r.total_distance.toFixed(2)} km &middot; {r.direction} &middot;{' '}
                            {r.trip_count} trips
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Last used: {formatRelativeTime(r.last_used_at)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="card p-3 lg:col-span-2">
                <LeafletMap
                  routes={inspectedRoute ? [inspectedRoute] : []}
                  highlightedRouteId={inspectedRoute?.id ?? null}
                  heightClass="h-80 sm:h-[420px]"
                />
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-bold text-navy-900">Recent &amp; Completed Trips</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Bus</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Distance</th>
                      <th className="py-2 pr-3">Avg Speed</th>
                      <th className="py-2 pr-3">Max Speed</th>
                      <th className="py-2">Started</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trips.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-3 font-bold text-navy-900">
                          {busMap.get(t.bus_id)?.bus_number ?? 'Bus'}
                        </td>
                        <td className="py-2.5 pr-3 uppercase font-semibold">{t.trip_status}</td>
                        <td className="py-2.5 pr-3">{t.distance.toFixed(2)} km</td>
                        <td className="py-2.5 pr-3">{t.average_speed.toFixed(1)} km/h</td>
                        <td className="py-2.5 pr-3">{t.max_speed.toFixed(1)} km/h</td>
                        <td className="py-2.5 text-slate-500">
                          {new Date(t.start_time).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
