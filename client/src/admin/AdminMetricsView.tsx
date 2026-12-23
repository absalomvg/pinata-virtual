import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Camera,
  Database,
  Lock,
  LogOut,
  RefreshCw,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import type { UsageMetricsSummary } from '../../../shared/types';
import { PapelPicadoBanner } from '../components/FestiveDecor';

const TOKEN_STORAGE_KEY = 'pinata_admin_token';

interface AdminMetricsViewProps {
  onNavigateHome: () => void;
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatDateTime(ms: number): string {
  try {
    return new Date(ms).toLocaleString('es-MX', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(ms);
  }
}

export const AdminMetricsView: React.FC<AdminMetricsViewProps> = ({ onNavigateHome }) => {
  const [token, setToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const fromQuery = (params.get('token') || '').trim();
    if (fromQuery) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, fromQuery);
      window.history.replaceState({}, '', window.location.pathname);
      return fromQuery;
    }
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  });
  const [tokenDraft, setTokenDraft] = useState('');
  const [days, setDays] = useState<number>(30);
  const [summary, setSummary] = useState<UsageMetricsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);

  const fetchMetrics = useCallback(
    async (activeToken: string, windowDays: number) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/admin/metrics?days=${windowDays}`, {
          headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
        });
        const data = (await res.json()) as {
          ok: boolean;
          summary?: UsageMetricsSummary;
          error?: string;
        };
        if (res.status === 401) {
          setNeedsAuth(true);
          setSummary(null);
          setErrorMsg(activeToken ? data.error || 'Token inválido.' : null);
          return;
        }
        if (!res.ok || !data.ok || !data.summary) {
          setErrorMsg(data.error || 'No se pudieron cargar las métricas.');
          return;
        }
        setNeedsAuth(false);
        setSummary(data.summary);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Error de red consultando métricas.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void fetchMetrics(token, days);
  }, [days, fetchMetrics, token]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenDraft.trim();
    if (!cleaned) return;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, cleaned);
    setToken(cleaned);
    setTokenDraft('');
  };

  const handleLogout = () => {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken('');
    setSummary(null);
    setNeedsAuth(true);
  };

  const maxDailySessions = Math.max(
    1,
    ...(summary?.daily.map((d) => Math.max(d.sessions, d.players)) ?? [1]),
  );
  const totalSourceHits = summary
    ? Math.max(
        1,
        summary.hitsBySource.gyro +
          summary.hitsBySource.webcam +
          summary.hitsBySource.touch +
          summary.hitsBySource.keyboard,
      )
    : 1;

  return (
    <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col">
      <PapelPicadoBanner variant="wide" />

      <div className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onNavigateHome}
              className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Inicio
            </button>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-black leading-none text-[#261A16]">
                Registro interno de uso
              </h1>
              <p className="text-xs font-semibold text-[#665249] mt-1">
                Conteos anónimos de sesiones, jugadores y palos de piñata virtuales (sin IPs ni cuentas).
              </p>
            </div>
          </div>

          {!needsAuth && summary && (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0_#261A16] ${
                  summary.backend === 'postgres'
                    ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                    : 'bg-[#E5A91A] text-[#261A16]'
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                {summary.backend === 'postgres' ? 'PostgreSQL' : 'Memoria local'}
              </span>

              <div className="inline-flex rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] p-0.5 shadow-[2px_2px_0_#261A16]">
                {[7, 30, 90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`rounded-[3px] px-2.5 py-1 font-mono text-[11px] font-bold ${
                      days === d ? 'bg-[#1E6FA8] text-[#FBF7EE]' : 'text-[#261A16] hover:bg-[#EFE4CC]'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void fetchMetrics(token, days)}
                disabled={loading}
                className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-3 py-1.5 text-xs font-extrabold uppercase text-[#261A16]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Actualizar
              </button>

              {token && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#F6ECD6] px-3 py-1.5 text-xs font-extrabold uppercase text-[#C82829]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Salir
                </button>
              )}
            </div>
          )}
        </header>

        {/* Auth Gate */}
        {needsAuth ? (
          <form onSubmit={handleLoginSubmit} className="loteria-card max-w-md mx-auto mt-10">
            <div className="loteria-card-inner border-[#1E6FA8] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Lock className="h-5 w-5 text-[#1E6FA8]" />
                <h2 className="font-display text-xl font-black">Acceso interno</h2>
              </div>
              <p className="text-xs text-[#665249] leading-relaxed">
                Ingresa el valor de <code className="font-mono font-bold">ADMIN_METRICS_TOKEN</code>{' '}
                configurado en Render para consultar las métricas.
              </p>
              <input
                type="password"
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="Token de administrador"
                className="w-full rounded-[4px] border-2 border-[#261A16] bg-white px-3 py-2 font-mono text-sm text-[#261A16]"
              />
              {errorMsg && (
                <div className="rounded-[4px] border-2 border-[#C82829] bg-[#C82829]/12 px-3 py-2 text-xs font-bold text-[#9B1C1C]">
                  {errorMsg}
                </div>
              )}
              <button
                type="submit"
                className="loteria-btn w-full rounded-[4px] border-2 border-[#261A16] bg-[#1E6FA8] py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
              >
                Entrar al panel
              </button>
            </div>
          </form>
        ) : (
          <>
            {errorMsg && (
              <div className="rounded-[4px] border-2 border-[#C82829] bg-[#C82829]/12 px-4 py-2.5 text-xs font-bold text-[#9B1C1C]">
                {errorMsg}
              </div>
            )}

            {summary && (
              <>
                {summary.backend === 'memory' && (
                  <div className="rounded-[4px] border-2 border-[#F08A1A] bg-[#F6ECD6] px-4 py-2.5 text-xs font-semibold text-[#261A16]">
                    Mostrando almacenamiento <strong>en memoria RAM</strong> (se reinicia al
                    redesplegar). Configura <code className="font-mono font-bold">DATABASE_URL</code>{' '}
                    en Render para persistencia permanente en PostgreSQL.
                  </div>
                )}

                {/* Primary KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="loteria-card">
                    <div className="loteria-card-inner border-[#2A7B4F] p-3.5 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#2A7B4F]">
                        <span>En vivo ahora</span>
                        <Activity className="h-3.5 w-3.5" />
                      </div>
                      <div className="font-mono text-3xl font-bold text-[#261A16]">
                        {summary.activeRoomsNow}
                      </div>
                      <div className="text-[11px] font-semibold text-[#665249]">
                        {summary.activePlayersNow} jugadores conectados
                      </div>
                    </div>
                  </div>

                  <div className="loteria-card">
                    <div className="loteria-card-inner border-[#1E6FA8] p-3.5 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#1E6FA8]">
                        <span>Sesiones ({summary.windowDays}d)</span>
                        <Sparkles className="h-3.5 w-3.5" />
                      </div>
                      <div className="font-mono text-3xl font-bold text-[#261A16]">
                        {summary.totals.sessions}
                      </div>
                      <div className="text-[11px] font-semibold text-[#665249]">
                        {summary.totals.freePlaySessions} en modo juego libre
                      </div>
                    </div>
                  </div>

                  <div className="loteria-card">
                    <div className="loteria-card-inner border-[#C82829] p-3.5 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#C82829]">
                        <span>Usuarios / sesión</span>
                        <Users className="h-3.5 w-3.5" />
                      </div>
                      <div className="font-mono text-3xl font-bold text-[#261A16]">
                        {summary.totals.avgPlayersPerSession.toFixed(1)}
                      </div>
                      <div className="text-[11px] font-semibold text-[#665249]">
                        {summary.totals.uniquePlayersTotal} totales · pico {summary.totals.maxPeakPlayers}
                      </div>
                    </div>
                  </div>

                  <div className="loteria-card">
                    <div className="loteria-card-inner border-[#E5A91A] p-3.5 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                        <span>Piñatas rotas</span>
                        <Smartphone className="h-3.5 w-3.5" />
                      </div>
                      <div className="font-mono text-3xl font-bold text-[#261A16]">
                        {summary.totals.pinatasBroken}
                      </div>
                      <div className="text-[11px] font-semibold text-[#665249]">
                        {summary.totals.roundsStarted} rondas · {summary.totals.totalHits} golpes
                      </div>
                    </div>
                  </div>
                </div>

                {/* Middle Row: Interaction sources + Daily chart */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="loteria-card">
                    <div className="loteria-card-inner border-[#261A16] p-4 space-y-3 h-full">
                      <h2 className="font-display text-lg font-black">Medios de interacción</h2>
                      <div className="space-y-2.5 text-xs">
                        {(
                          [
                            { label: 'Giroscopio celular', value: summary.hitsBySource.gyro, color: '#1E6FA8' },
                            { label: 'Cámara / palo de piñata virtual', value: summary.hitsBySource.webcam, color: '#2A7B4F' },
                            { label: 'Táctil en celular', value: summary.hitsBySource.touch, color: '#F08A1A' },
                            { label: 'Teclado (Espacio)', value: summary.hitsBySource.keyboard, color: '#C82829' },
                          ] as const
                        ).map((item) => {
                          const pct = Math.round((item.value / totalSourceHits) * 100);
                          return (
                            <div key={item.label} className="space-y-1">
                              <div className="flex justify-between font-bold">
                                <span>{item.label}</span>
                                <span className="font-mono">
                                  {item.value} ({pct}%)
                                </span>
                              </div>
                              <div className="h-2.5 w-full rounded-[2px] border border-[#261A16] bg-[#EFE4CC] overflow-hidden">
                                <div
                                  className="h-full"
                                  style={{ width: `${Math.max(item.value > 0 ? 3 : 0, pct)}%`, backgroundColor: item.color }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="kermes-perf pt-3 grid grid-cols-2 gap-2 font-mono text-center">
                        <div className="rounded-[4px] border border-[#261A16]/25 bg-[#F6ECD6] p-2">
                          <div className="text-[10px] uppercase text-[#665249] flex items-center justify-center gap-1">
                            <Camera className="h-3 w-3" /> Lab visits
                          </div>
                          <div className="text-lg font-bold">{summary.totals.webcamLabVisits}</div>
                        </div>
                        <div className="rounded-[4px] border border-[#261A16]/25 bg-[#E3EFF5] p-2">
                          <div className="text-[10px] uppercase text-[#665249]">Cámara QR</div>
                          <div className="text-lg font-bold">
                            {summary.totals.remoteCameraPairs}/{summary.totals.remoteCameraSessions}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="loteria-card lg:col-span-2">
                    <div className="loteria-card-inner border-[#261A16] p-4 space-y-3 h-full flex flex-col">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-lg font-black">Sesiones y jugadores por día</h2>
                        <div className="flex items-center gap-3 text-[10px] font-extrabold uppercase">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1E6FA8] border border-[#261A16]" />
                            Sesiones
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-[2px] bg-[#C82829] border border-[#261A16]" />
                            Jugadores
                          </span>
                        </div>
                      </div>

                      {summary.daily.length === 0 ? (
                        <div className="flex-1 flex items-center justify-center rounded-[4px] border-2 border-dashed border-[#261A16]/25 bg-[#F6ECD6] p-6 text-xs font-semibold text-[#665249]">
                          Aún no hay sesiones registradas en este periodo.
                        </div>
                      ) : (
                        <div className="flex-1 flex items-end gap-2 overflow-x-auto pt-4 pb-1 min-h-[180px]">
                          {summary.daily.map((d) => (
                            <div key={d.day} className="flex flex-col items-center gap-1 min-w-[34px] flex-1">
                              <div className="flex items-end gap-0.5 h-32 w-full justify-center">
                                <div
                                  title={`${d.day}: ${d.sessions} sesiones`}
                                  className="w-3 rounded-t-[2px] border border-[#261A16] bg-[#1E6FA8]"
                                  style={{ height: `${Math.max(d.sessions > 0 ? 6 : 0, (d.sessions / maxDailySessions) * 100)}%` }}
                                />
                                <div
                                  title={`${d.day}: ${d.players} jugadores`}
                                  className="w-3 rounded-t-[2px] border border-[#261A16] bg-[#C82829]"
                                  style={{ height: `${Math.max(d.players > 0 ? 6 : 0, (d.players / maxDailySessions) * 100)}%` }}
                                />
                              </div>
                              <span className="font-mono text-[9px] font-bold text-[#665249]">
                                {d.day.slice(5)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {summary.topPinatas.length > 0 && (
                        <div className="kermes-perf pt-2.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase text-[#665249] mr-1">
                            Top piñatas:
                          </span>
                          {summary.topPinatas.map((p) => (
                            <span
                              key={p.presetId}
                              className="inline-flex items-center gap-1 rounded-[3px] border border-[#261A16] bg-[#F6ECD6] px-2 py-0.5 font-mono text-[10px] font-bold"
                            >
                              {p.presetId} ({p.count})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Recent Sessions Table */}
                <div className="loteria-card">
                  <div className="loteria-card-inner border-[#261A16] p-4 space-y-3">
                    <h2 className="font-display text-lg font-black">Sesiones recientes</h2>
                    {summary.recentSessions.length === 0 ? (
                      <div className="text-xs font-semibold text-[#665249] py-4 text-center">
                        Sin sesiones todavía.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b-2 border-[#261A16] font-mono text-[10px] uppercase text-[#665249]">
                              <th className="py-2 pr-3">Inicio</th>
                              <th className="py-2 pr-3">Sala</th>
                              <th className="py-2 pr-3">Duración</th>
                              <th className="py-2 pr-3 text-right">Usuarios</th>
                              <th className="py-2 pr-3 text-right">Pico</th>
                              <th className="py-2 pr-3 text-right">Rondas</th>
                              <th className="py-2 pr-3 text-right">Golpes</th>
                              <th className="py-2 pr-3">Piñata</th>
                              <th className="py-2 pr-3">Modo</th>
                              <th className="py-2">Estado</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono text-[11px]">
                            {summary.recentSessions.map((s) => (
                              <tr key={s.sessionId} className="border-b border-[#261A16]/15 hover:bg-[#F6ECD6]/70">
                                <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(s.startedAt)}</td>
                                <td className="py-2 pr-3 font-bold text-[#1E6FA8]">{s.roomCode}</td>
                                <td className="py-2 pr-3">{formatDuration(s.durationSec)}</td>
                                <td className="py-2 pr-3 text-right font-bold">{s.uniquePlayers}</td>
                                <td className="py-2 pr-3 text-right">{s.peakPlayers}</td>
                                <td className="py-2 pr-3 text-right">{s.roundsStarted}</td>
                                <td className="py-2 pr-3 text-right">
                                  {s.totalHits}
                                  {s.hitsWebcam > 0 && (
                                    <span className="ml-1 text-[10px] text-[#2A7B4F]">(cam:{s.hitsWebcam})</span>
                                  )}
                                </td>
                                <td className="py-2 pr-3">{s.lastPresetId}</td>
                                <td className="py-2 pr-3">
                                  {s.freePlayMode ? (
                                    <span className="rounded bg-[#E5A91A] border border-[#261A16] px-1.5 py-0.5 text-[9px] font-bold uppercase">
                                      Libre
                                    </span>
                                  ) : (
                                    <span className="text-[#665249]">Fila</span>
                                  )}
                                </td>
                                <td className="py-2">
                                  <span
                                    className={`rounded border border-[#261A16] px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                      s.closed
                                        ? 'bg-[#EFE4CC] text-[#665249]'
                                        : 'bg-[#2A7B4F] text-[#FBF7EE]'
                                    }`}
                                  >
                                    {s.closed ? 'Cerrada' : 'Activa'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
