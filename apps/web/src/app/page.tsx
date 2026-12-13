import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <div className="rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <span className="inline-block rounded bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
          ACADEMIC SIMULATION ONLY — NOT FOR REAL EMERGENCIES
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          Smart Ambulance &amp; Emergency Response System
        </h1>
        <p className="mt-3 text-sm text-slate-600">
          Role-based coordination console for Patients, Dispatchers, Hospital Staff, System
          Administrators, and authorized Family Tracking links.
        </p>

        <nav className="mt-8 grid gap-4 sm:grid-cols-2" aria-label="Role Portals">
          <Link
            href="/login"
            className="rounded-md border border-slate-300 bg-slate-900 px-4 py-3 text-center text-sm font-medium text-white hover:bg-slate-800"
          >
            Sign In to Role Console
          </Link>
          <Link
            href="/dispatcher"
            className="rounded-md border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            Dispatcher Console
          </Link>
          <Link
            href="/hospital"
            className="rounded-md border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            Hospital Staff Portal
          </Link>
          <Link
            href="/simulation"
            className="rounded-md border border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            System Design Simulation Playground (Dev)
          </Link>
        </nav>
      </div>
    </main>
  );
}

