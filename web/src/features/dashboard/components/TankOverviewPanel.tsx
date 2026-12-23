import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { useAuthStore } from '@/stores/useAuthStore';

// Types

interface TankUnit {
  id: string;
  name: string;
  type: 'storage' | 'transfer';
  currentBalance: number;
  tankSize: number;
  currentPrice?: number;
  isActive: boolean;
  updatedAt?: any;
  lastPurchaseDate?: any;
  lastPurchaseQty?: number;
  lastPurchaseInvoice?: string;
  fuelType?: string;
}

// Helpers

function clamp(v: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

// Raw percentage — NOT clamped, so overfill (>100) is preserved for display
function fillPct(current: number, tank: number): number {
  if (!tank || tank <= 0) return 0;
  return (current / tank) * 100;
}

// Clamped 0-100 — only for visual gauge/bar widths
function fillPctClamped(current: number, tank: number): number {
  return clamp(fillPct(current, tank));
}

function fuelColor(p: number): { fill: string; bg: string; border: string; label: string } {
  if (p > 100) return { fill: '#006fa9', bg: '#eff6ff', border: '#bfdbfe', label: 'Overfill' };
  if (p <= 20)  return { fill: '#ef4444', bg: '#fef2f2', border: '#fecaca', label: 'Critical' };
  if (p <= 50)  return { fill: '#f59e0b', bg: '#fffbeb', border: '#fde68a', label: 'Low' };
  if (p <= 80)  return { fill: '#22c55e', bg: '#f0fdf4', border: '#bbf7d0', label: 'Good' };
  return { fill: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0', label: 'Full' };
}

function formatL(v: number) {
  return v.toLocaleString('en-ZA', { maximumFractionDigits: 0 });
}

function formatDate(ts: any) {
  if (!ts) return '—';
  try {
    const d = ts?.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '—';
  }
}

// Data fetching hook

function useTankUnits(companyId: string) {
  const { uid } = useAuthStore();
  const [units, setUnits] = useState<TankUnit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId || !uid) return;

    let cancelled = false;

    const fetchUnits = async () => {
      try {
        setLoading(true);
        setError(null);

        const unitsSnap = await getDocs(
          query(
            collection(db, 'units'),
            where('companyId', '==', companyId),
            where('isActive', '==', true),
          ),
        );

        if (cancelled) return;

        if (unitsSnap.empty) {
          setUnits([]);
          return;
        }

        const enriched: TankUnit[] = await Promise.all(
          unitsSnap.docs.map(async (unitDoc) => {
            const u = unitDoc.data() as any;

            let lastPurchaseDate = null;
            let lastPurchaseQty = null;
            let lastPurchaseInvoice = null;

            try {
              const purchaseSnap = await getDocs(
                query(
                  collection(db, 'transactions'),
                  where('companyId', '==', companyId),
                  where('unitId', '==', unitDoc.id),
                  where('type', '==', 'purchase'),
                  where('isActive', '==', true),
                  orderBy('date', 'desc'),
                  limit(1),
                ),
              );
              const last = purchaseSnap.docs[0]?.data();
              if (last) {
                lastPurchaseDate = last.date ?? null;
                lastPurchaseQty = last.quantity ?? null;
                lastPurchaseInvoice = last.invoiceNo ?? null;
              }
            } catch {
              // last purchase is optional
            }

            return {
              id: unitDoc.id,
              name: u.name ?? '',
              type: (u.type ?? 'storage') as 'storage' | 'transfer',
              currentBalance: u.currentBalance ?? u.openingBalance ?? 0,
              tankSize: u.tankSize ?? 0,
              currentPrice: u.currentPrice,
              isActive: u.isActive ?? true,
              updatedAt: u.updatedAt ?? null,
              fuelType: u.fuelType ?? null,
              lastPurchaseDate,
              lastPurchaseQty,
              lastPurchaseInvoice,
            };
          }),
        );

        if (!cancelled) setUnits(enriched);
      } catch (err: any) {
        console.error('TankOverviewPanel fetch error:', err);
        if (!cancelled) {
          setError(
            err?.code === 'permission-denied'
              ? 'Permission denied — ensure you are logged in as a company member.'
              : 'Failed to load tank data.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchUnits();
    return () => { cancelled = true; };
  }, [companyId, uid]);

  return { units, loading, error };
}

// Tank visibility filter hook
// Reads / writes the SAME Firestore doc the mobile app uses
// (companies/{companyId}/settings/tankOverview -> { visibleTankIds: string[] })
// so a filter set on one platform is respected on the other.

function useTankFilter(companyId: string, allTankIds: string[]) {
  // null = no preference saved yet -> show all tanks
  const [visibleTankIds, setVisibleTankIds] = useState<Set<string> | null>(null);
  const [filterLoading, setFilterLoading] = useState(true);
  const [savingFilter, setSavingFilter] = useState(false);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;

    const loadTankFilter = async () => {
      setFilterLoading(true);
      try {
        const snap = await getDoc(
          doc(db, 'companies', companyId, 'settings', 'tankOverview'),
        );
        if (cancelled) return;
        if (snap.exists()) {
          const ids = snap.data()?.['visibleTankIds'];
          if (Array.isArray(ids)) {
            setVisibleTankIds(new Set(ids));
          }
        }
      } catch (error) {
        console.error('Failed to load tank filter preferences:', error);
      } finally {
        if (!cancelled) setFilterLoading(false);
      }
    };

    loadTankFilter();
    return () => { cancelled = true; };
  }, [companyId]);

  const saveTankFilter = async (ids: string[]) => {
    if (!companyId) return;
    setSavingFilter(true);
    try {
      await setDoc(
        doc(db, 'companies', companyId, 'settings', 'tankOverview'),
        { visibleTankIds: ids, updatedAt: new Date() },
        { merge: true },
      );
      setVisibleTankIds(new Set(ids));
    } catch (error) {
      console.error('Failed to save tank filter preferences:', error);
      throw error;
    } finally {
      setSavingFilter(false);
    }
  };

  return { visibleTankIds, filterLoading, savingFilter, saveTankFilter };
}

// Compact Gauge SVG 

function GaugeSVG({
  percentage,
  color,
  id,
  fuelType,
}: {
  percentage: number;  
  color: string;
  id: string;
  fuelType?: string;
}) {
  const [animPct, setAnimPct] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setAnimPct(clamp(percentage)), 80);
    return () => clearTimeout(t);
  }, [percentage]);

  const pct = clamp(animPct);
  const arcTotal = 110;
  const fillLen = (pct / 100) * arcTotal;

  const needleAngle = Math.PI - (pct / 100) * Math.PI;
  const needleR = 26;
  const cx = 83, cy = 66;
  const nx = cx + needleR * Math.cos(needleAngle);
  const ny = cy - needleR * Math.sin(needleAngle);

  const tankTop = 22, tankBottom = 110;
  const fuelY = tankBottom - (pct / 100) * (tankBottom - tankTop);
  const label = (fuelType ?? 'DIESEL').toUpperCase();

  return (
    <svg width="166" height="148" viewBox="0 0 166 148" style={{ overflow: 'visible' }}>
      <defs>
        <clipPath id={`tc-${id}`}>
          <rect x="8" y="22" width="150" height="88" rx="44" />
        </clipPath>
      </defs>

      {/* Shadow */}
      <ellipse cx="83" cy="126" rx="66" ry="5" fill="#b0bec8" opacity="0.35" />

      {/* Tank body */}
      <rect x="8" y="22" width="150" height="88" rx="44" fill="#d4e4f0" stroke="#90afc8" strokeWidth="2" />

      {/* Gloss */}
      <rect x="18" y="26" width="130" height="18" rx="12" fill="white" opacity="0.2" />

      {/* Fuel fill */}
      <rect
        x="8" y={fuelY} width="150" height={tankBottom - fuelY + 2}
        fill={color} opacity="0.48"
        clipPath={`url(#tc-${id})`}
        style={{ transition: 'y 1.2s ease-out, height 1.2s ease-out' }}
      />

      {/* Tank outline over fill */}
      <rect x="8" y="22" width="150" height="88" rx="44" fill="none" stroke="#90afc8" strokeWidth="2" />

      {/* End caps */}
      <ellipse cx="8"   cy="66" rx="13" ry="31" fill="#b8d0e4" stroke="#90afc8" strokeWidth="1.2" />
      <ellipse cx="158" cy="66" rx="13" ry="31" fill="#b8d0e4" stroke="#90afc8" strokeWidth="1.2" />

      {/* Pipes */}
      <rect x="56"  y="2"  width="7" height="22" rx="2.5" fill="#8aa0b8" stroke="#607888" strokeWidth="0.7" />
      <rect x="51"  y="0"  width="17" height="5" rx="1.5" fill="#607888" />
      <rect x="103" y="2"  width="7" height="22" rx="2.5" fill="#8aa0b8" stroke="#607888" strokeWidth="0.7" />
      <rect x="98"  y="0"  width="17" height="5" rx="1.5" fill="#607888" />
      <rect x="63"  y="2"  width="46" height="3.5" rx="1.5" fill="#8aa0b8" />

      {/* Hazard sign */}
      <polygon points="16,54 25,38 34,54" fill="#fbbf24" stroke="#d97706" strokeWidth="0.8" />
      <text x="25" y="51" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#1c1917">!</text>

      {/* Gauge face */}
      <circle cx={cx} cy={cy} r="34" fill="white" opacity="0.88" stroke="#b0c8dc" strokeWidth="1" />

      {/* Arc bands */}
      <path d={`M${cx-28},${cy} A28,28 0 0,1 ${cx+28},${cy}`}
        fill="none" stroke="#ef4444" strokeWidth="10" strokeLinecap="butt"
        strokeDasharray={`${0.2*arcTotal} ${arcTotal}`} opacity="0.28" />
      <path d={`M${cx-28},${cy} A28,28 0 0,1 ${cx+28},${cy}`}
        fill="none" stroke="#f59e0b" strokeWidth="10" strokeLinecap="butt"
        strokeDasharray={`${0.3*arcTotal} ${arcTotal}`} strokeDashoffset={`${-0.2*arcTotal}`} opacity="0.28" />
      <path d={`M${cx-28},${cy} A28,28 0 0,1 ${cx+28},${cy}`}
        fill="none" stroke="#22c55e" strokeWidth="10" strokeLinecap="butt"
        strokeDasharray={`${0.5*arcTotal} ${arcTotal}`} strokeDashoffset={`${-0.5*arcTotal}`} opacity="0.28" />

      {/* Active fill arc */}
      {pct > 0 && (
        <path d={`M${cx-28},${cy} A28,28 0 0,1 ${cx+28},${cy}`}
          fill="none" stroke={color} strokeWidth="10" strokeLinecap="butt"
          strokeDasharray={`${fillLen} ${arcTotal - fillLen}`}
          style={{ transition: 'stroke-dasharray 1.2s cubic-bezier(0.34,1.56,0.64,1)' }} />
      )}

      {/* Ticks */}
      <line x1={cx-28} y1={cy} x2={cx-33} y2={cy} stroke="#64748b" strokeWidth="1" />
      <line x1={cx+28} y1={cy} x2={cx+33} y2={cy} stroke="#64748b" strokeWidth="1" />
      <line x1={cx} y1={cy-28} x2={cx} y2={cy-33} stroke="#64748b" strokeWidth="1" />

      {/* Needle */}
      <line x1={cx} y1={cy} x2={nx} y2={ny}
        stroke="#1e293b" strokeWidth="2" strokeLinecap="round"
        style={{ transition: 'all 1.2s cubic-bezier(0.34,1.56,0.64,1)' }} />
      <circle cx={cx} cy={cy} r="3.5" fill="#1e293b" />
      <circle cx={cx} cy={cy} r="1.5" fill="white" />

      {/* % text */}
      <text x={cx} y={cy - 7} textAnchor="middle" fontSize="11" fontWeight="bold" fill={color}>
        {Math.round(pct)}%
      </text>

      {/* Fuel badge */}
      <rect x={cx - 22} y={cy + 5} width="44" height="13" rx="3" fill="#fbbf24" />
      <text x={cx} y={cy + 14} textAnchor="middle" fontSize="7" fontWeight="bold"
        fill="#1c1917" letterSpacing="1">{label}</text>

      {/* Stand legs */}
      <rect x="38"  y="108" width="8" height="18" rx="2" fill="#8aa0b8" />
      <rect x="120" y="108" width="8" height="18" rx="2" fill="#8aa0b8" />
      <rect x="30"  y="123" width="106" height="5" rx="2" fill="#7a90a8" />
    </svg>
  );
}

// Single tank card

function TankCard({ unit, index }: { unit: TankUnit; index: number }) {
  // Raw pct — may exceed 100 for overfill
  const pct = fillPct(unit.currentBalance, unit.tankSize);
  // Clamped pct — used only for gauge visual and progress bar width
  const visualPct = fillPctClamped(unit.currentBalance, unit.tankSize);
  const { fill, bg, border, label } = fuelColor(pct);
  const remaining = Math.max(0, unit.tankSize - unit.currentBalance);

  return (
    <div
      className="bg-white rounded-xl border border-gray-200 p-3 flex flex-col gap-2.5 shadow-sm"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <p className="text-[9px] font-semibold uppercase tracking-widest text-gray-400 leading-none mb-0.5">
            {unit.type === 'storage' ? 'Storage' : 'Transfer'}
          </p>
          <h3 className="text-xs font-bold text-gray-800 truncate">{unit.name}</h3>
        </div>
        <span
          className="text-[9px] font-bold px-2 py-0.5 rounded-full border flex-shrink-0 ml-2"
          style={{ color: fill, background: bg, borderColor: border }}
        >
          {label.toUpperCase()}
        </span>
      </div>

      {/* Gauge — compact, centred */}
      <div className="flex justify-center">
        <GaugeSVG percentage={visualPct} color={fill} id={unit.id} fuelType={unit.fuelType} />
      </div>

      {/* Percentage readout */}
      <p className="text-center text-lg font-black tabular-nums -mt-3" style={{ color: fill }}>
        {Math.round(pct)}<span className="text-xs font-semibold">%</span>
      </p>

      {/* Current / Capacity row */}
      <div className="grid grid-cols-2 gap-1.5">
        <div className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5">
          <p className="text-[9px] text-gray-400 uppercase tracking-wider leading-none mb-0.5">Current</p>
          <p className="text-xs font-bold text-gray-800">{formatL(unit.currentBalance)} L</p>
        </div>
        <div className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5">
          <p className="text-[9px] text-gray-400 uppercase tracking-wider leading-none mb-0.5">Capacity</p>
          <p className="text-xs font-bold text-gray-800">{formatL(unit.tankSize)} L</p>
        </div>
      </div>

      {/* Filled / Remaining / Price */}
      <div className="space-y-1">
        <div className="flex justify-between items-center">
          <span className="text-[10px] text-gray-500">Filled</span>
          <span className="text-[10px] font-semibold" style={{ color: fill }}>
            {formatL(unit.currentBalance)} L
          </span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-1 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-1000"
            style={{ width: `${visualPct}%`, backgroundColor: fill }}
          />
        </div>
        <div className="flex justify-between items-center">
          <span className="text-[10px] text-gray-500">Remaining</span>
          <span className="text-[10px] font-semibold text-gray-500">{formatL(remaining)} L</span>
        </div>
        {unit.currentPrice != null && (
          <div className="flex justify-between items-center">
            <span className="text-[10px] text-gray-500">Price/L</span>
            <span className="text-[10px] font-semibold text-gray-600">
              R {unit.currentPrice.toFixed(2)}
            </span>
          </div>
        )}
      </div>

      {/* Last purchase */}
      {(unit.lastPurchaseDate || unit.lastPurchaseQty) && (
        <div className="rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5">
          <p className="text-[9px] font-semibold uppercase tracking-widest text-gray-400 mb-0.5">
            Last Purchase
          </p>
          {unit.lastPurchaseQty && (
            <p className="text-[10px] text-gray-700">
              <span className="font-bold">{formatL(unit.lastPurchaseQty)} L</span>
              {unit.lastPurchaseInvoice && (
                <span className="text-gray-400"> · #{unit.lastPurchaseInvoice}</span>
              )}
            </p>
          )}
          {unit.lastPurchaseDate && (
            <p className="text-[9px] text-gray-400">{formatDate(unit.lastPurchaseDate)}</p>
          )}
        </div>
      )}

      {unit.updatedAt && (
        <p className="text-[9px] text-gray-400 text-center">
          Updated {formatDate(unit.updatedAt)}
        </p>
      )}
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-3 flex flex-col gap-2.5 animate-pulse shadow-sm">
      <div className="flex justify-between">
        <div className="space-y-1">
          <div className="h-2 w-12 rounded bg-gray-100" />
          <div className="h-2.5 w-20 rounded bg-gray-100" />
        </div>
        <div className="h-5 w-12 rounded-full bg-gray-100" />
      </div>
      <div className="h-32 rounded-lg bg-gray-100 mx-auto w-full" />
      <div className="grid grid-cols-2 gap-1.5">
        <div className="h-10 rounded-lg bg-gray-100" />
        <div className="h-10 rounded-lg bg-gray-100" />
      </div>
      <div className="h-10 rounded-lg bg-gray-50 border border-gray-100" />
    </div>
  );
}

// ─── Filter modal ─────────────────────────────────────────────────────────────

interface TankFilterModalProps {
  open: boolean;
  tanks: TankUnit[];
  initialSelection: Set<string>;
  saving: boolean;
  onClose: () => void;
  onSave: (ids: string[]) => void;
}

function TankFilterModal({
  open,
  tanks,
  initialSelection,
  saving,
  onClose,
  onSave,
}: TankFilterModalProps) {
  const [pendingSelection, setPendingSelection] = useState<Set<string>>(initialSelection);

  // Reset the working selection whenever the modal is (re)opened
  useEffect(() => {
    if (open) setPendingSelection(new Set(initialSelection));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const toggleTank = (id: string) => {
    setPendingSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-sm p-5 max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-bold text-gray-800">Show Tanks</h3>
        <p className="text-xs text-gray-400 mt-0.5 mb-3">
          Choose which tanks appear on your dashboard.
        </p>

        <div className="overflow-y-auto flex-1 -mx-1 px-1">
          {tanks.map((tank) => {
            const checked = pendingSelection.has(tank.id);
            return (
              <label
                key={tank.id}
                className="flex items-center gap-3 py-2 cursor-pointer select-none"
              >
                <span
                  onClick={() => toggleTank(tank.id)}
                  className="w-5 h-5 flex-shrink-0 rounded border-2 flex items-center justify-center"
                  style={
                    checked
                      ? { backgroundColor: '#006fa9', borderColor: '#006fa9' }
                      : { borderColor: '#d1d5db' }
                  }
                >
                  {checked && (
                    <svg viewBox="0 0 12 10" className="w-2.5 h-2.5" fill="none">
                      <path d="M1 5L4.5 8.5L11 1.5" stroke="white" strokeWidth="2"
                        strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span
                  className="text-xs font-medium text-gray-700 truncate"
                  onClick={() => toggleTank(tank.id)}
                >
                  {tank.name}
                </span>
              </label>
            );
          })}
        </div>

        <div className="flex justify-between mt-2">
          <button
            type="button"
            className="text-xs font-semibold"
            style={{ color: '#006fa9' }}
            onClick={() => setPendingSelection(new Set(tanks.map((t) => t.id)))}
          >
            Select all
          </button>
          <button
            type="button"
            className="text-xs font-semibold"
            style={{ color: '#006fa9' }}
            onClick={() => setPendingSelection(new Set())}
          >
            Deselect all
          </button>
        </div>

        <div className="flex gap-3 mt-4">
          <button
            type="button"
            className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-600 disabled:opacity-50"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="button"
            className="flex-1 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-50 transition-colors"
            style={{ backgroundColor: '#006fa9' }}
            onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#005a8a')}
            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#006fa9')}
            onClick={() => onSave(Array.from(pendingSelection))}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

interface TankOverviewPanelProps {
  companyId: string;
}

export default function TankOverviewPanel({ companyId }: TankOverviewPanelProps) {
  const { units, loading, error } = useTankUnits(companyId);
  const allTankIds = useMemo(() => units.map((u) => u.id), [units]);
  const {
    visibleTankIds,
    filterLoading,
    savingFilter,
    saveTankFilter,
  } = useTankFilter(companyId, allTankIds);

  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const filteredUnits = useMemo(() => {
    if (!visibleTankIds) return units;
    return units.filter((u) => visibleTankIds.has(u.id));
  }, [units, visibleTankIds]);

  const handleSaveFilter = async (ids: string[]) => {
    try {
      await saveTankFilter(ids);
      setFilterModalOpen(false);
    } catch {
      // error already logged/surfaced via savingFilter state; keep modal open
    }
  };

  return (
    <div className="mb-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-semibold text-gray-800">Tank Overview</h2>

        {units.length > 0 && (
          <button
            type="button"
            onClick={() => setFilterModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-[#006fa9] text-white rounded-md hover:bg-[#005a8a] transition-colors text-sm font-medium"
          >
            <svg viewBox="0 0 16 12" className="w-3.5 h-3" fill="none">
              <line x1="0" y1="1" x2="16" y2="1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="2.5" y1="6" x2="13.5" y2="6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="5" y1="11" x2="11" y2="11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            {visibleTankIds ? 'Filtered' : 'Filter'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-600 mb-3">
          {error}
        </div>
      )}

      {(loading || filterLoading) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {[...Array(3)].map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}

      {!loading && !filterLoading && !error && units.length === 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-400 text-xs">
          No active fuel units configured.
        </div>
      )}

      {!loading && !filterLoading && !error && units.length > 0 && filteredUnits.length === 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-400 text-xs">
          {visibleTankIds && visibleTankIds.size === 0
            ? 'Tank Overview is hidden. Tap Filter to show tanks again.'
            : 'No tanks match your current filter.'}
          <div className="mt-2">
            <button
              type="button"
              className="text-xs font-semibold"
              style={{ color: '#006fa9' }}
              onClick={() => setFilterModalOpen(true)}
            >
              Edit filter
            </button>
          </div>
        </div>
      )}

      {!loading && !filterLoading && filteredUnits.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {filteredUnits.map((unit, i) => (
            <TankCard key={unit.id} unit={unit} index={i} />
          ))}
        </div>
      )}

      <TankFilterModal
        open={filterModalOpen}
        tanks={units}
        initialSelection={visibleTankIds ?? new Set(allTankIds)}
        saving={savingFilter}
        onClose={() => setFilterModalOpen(false)}
        onSave={handleSaveFilter}
      />
    </div>
  );
}