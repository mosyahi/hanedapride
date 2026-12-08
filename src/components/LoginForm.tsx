"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MailCheck,
  PackageCheck,
  ShieldCheck,
  User,
} from "lucide-react";

export default function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { error?: string };

      if (!res.ok) {
        setError(data.error || "Gagal masuk. Periksa username & password.");
        setLoading(false);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Terjadi kesalahan jaringan. Coba lagi.");
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen grid-cols-1 bg-[#F6F7FB] lg:grid-cols-12">
      {/* Left Showcase Panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1020] p-10 text-white lg:col-span-6 lg:flex xl:col-span-7 xl:p-14">
        {/* Decorative ambient glow */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" />

        {/* Brand */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/30">
            <PackageCheck className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight text-white">
              POTrack
            </p>
            <p className="text-xs text-slate-400">hanedapride.vercel.app</p>
          </div>
        </div>

        {/* Hero Copy */}
        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-200">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
            Private Purchasing Workspace
          </div>
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
            Pantau kedatangan PO &amp; status RI lebih rapi, tanpa cek manual
            satu-satu.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Catat estimasi kedatangan dari email supplier, tandai yang sudah
            input RI, dan biarkan sistem mengingatkan supplier otomatis saat
            barang masih outstanding.
          </p>

          {/* Mini feature cards */}
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
              <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
                <BellRing className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-white">Deteksi ETA</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Otomatis tandai PO yang jatuh tempo &amp; telat.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
              <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-white">1-Klik Input RI</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Pisahkan PO outstanding &amp; sudah diterima.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
              <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/20 text-violet-300">
                <MailCheck className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-white">Auto Reminder</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Follow-up email &amp; WA cepat ke supplier.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <p className="relative z-10 text-xs text-slate-500">
          &copy; {new Date().getFullYear()} HanedaPride &middot; Purchasing
          Assistant
        </p>
      </section>

      {/* Right Login Form Panel */}
      <section className="flex flex-col items-center justify-center px-5 py-10 lg:col-span-6 xl:col-span-5">
        <div className="w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <PackageCheck className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              POTrack
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              hanedapride.vercel.app
            </p>
          </div>

          <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_2px_8px_rgba(15,23,42,0.04),0_20px_40px_-20px_rgba(15,23,42,0.12)] sm:p-9">
            <div className="mb-7">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Selamat Datang
              </h2>
              <p className="mt-1.5 text-sm text-slate-500">
                Masuk menggunakan akun pribadi kamu untuk mengakses dashboard
                POTrack.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="username"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-10 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                    aria-label={
                      showPassword ? "Sembunyikan password" : "Lihat password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  "Memproses..."
                ) : (
                  <>
                    Masuk ke Dashboard
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-100 pt-5 text-[11px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
              <span>Akses terenkripsi &middot; Khusus 2 akun terdaftar</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
