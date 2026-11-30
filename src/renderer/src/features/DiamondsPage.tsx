import { useEffect, useState } from 'react';
import { CheckCircle2, Diamond, Layers, Plus, Save, ShieldCheck } from 'lucide-react';
import type {
  DashboardSnapshot,
  DiamondDimensions,
  FacetParameter,
} from '../../../shared/contracts';
import { Diamond3DView } from '../components/Diamond3DView';
import {
  Button,
  Callout,
  INPUT_CLASS,
  PANEL_CLASS,
  PanelHeading,
  SearchBox,
  StatusBadge,
  TD_CLASS,
  TH_CLASS,
  TableToolbar,
} from '../components/UiPrimitives';

export function DiamondsPage({
  snapshot,
  search,
  onSearch,
  onCreate,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  search: string;
  onSearch: (value: string) => void;
  onCreate: () => void;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const diamonds = snapshot.diamonds;
  const filtered = diamonds.filter((d) =>
    `${d.internalReference} ${d.shape} ${d.materialType}`.toLowerCase().includes(search.toLowerCase()),
  );
  const [selectedId, setSelectedId] = useState<string>(diamonds[0]?.id ?? '');
  const selected = diamonds.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  const [dims, setDims] = useState<DiamondDimensions | null>(selected?.dimensions ?? null);
  const [facets, setFacets] = useState<FacetParameter[]>(selected?.facets ?? []);
  const [selectedFacetId, setSelectedFacetId] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>(selected?.notes ?? '');

  useEffect(() => {
    if (selected) {
      setDims({ ...selected.dimensions });
      setFacets(selected.facets.map((f) => ({ ...f })));
      setNotes(selected.notes);
      setSelectedFacetId(selected.facets[0]?.id ?? null);
    }
  }, [selected?.id, selected?.revision]);

  const updateDim = (key: keyof DiamondDimensions, val: number) => {
    if (!dims) return;
    setDims({ ...dims, [key]: val });
  };

  const updateFacet = (id: string, patch: Partial<FacetParameter>) => {
    setFacets((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const addFacet = () => {
    const newFacet: FacetParameter = {
      id: `facet-${Date.now()}`,
      name: `Custom Facet ${facets.length + 1}`,
      tier: 'Crown',
      azimuthDeg: 0,
      elevationDeg: dims?.crownAngleDeg ?? 34.5,
      rotaryIndexDeg: 0,
      targetDepthMm: 0.45,
      feedRateMmMin: 30,
      spindleRpm: 3400,
      polishingPressureN: 7.0,
      polishingDwellSec: 18,
    };
    setFacets((prev) => [...prev, newFacet]);
    setSelectedFacetId(newFacet.id);
  };

  return (
    <>
      <Callout
        tone="neutral"
        icon={<Diamond size={18} strokeWidth={1.65} />}
        title="Diamond design, parametric 3D geometry & revision approval"
        message="Define shape proportions, facet azimuth/elevation cutting angles, and per-facet polishing parameters. Saving geometry edits creates a new Draft revision that must be reviewed and approved before production execution."
      />

      <div className={`${PANEL_CLASS} mb-4 overflow-hidden`}>
        <TableToolbar title="Diamond register" subtitle={`${diamonds.length} versioned stone records`}>
          <SearchBox value={search} onChange={onSearch} placeholder="Search stones..." />
          <Button onClick={onCreate}>
            <Plus size={15} strokeWidth={1.75} /> Add diamond
          </Button>
        </TableToolbar>

        <div className="grid grid-cols-1 gap-3 px-4 pb-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((diamond) => {
            const active = selected?.id === diamond.id;
            return (
              <button
                key={diamond.id}
                type="button"
                onClick={() => setSelectedId(diamond.id)}
                className={`cursor-pointer rounded-[6px] border p-3.5 text-left transition-colors ${
                  active ? 'border-brand bg-brand-soft/60' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-subtle/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-semibold text-ink-secondary">{diamond.internalReference}</span>
                  <StatusBadge
                    label={`${diamond.approvalStatus} · R${diamond.revision}`}
                    tone={diamond.approvalStatus === 'Approved' ? 'success' : diamond.approvalStatus === 'In review' ? 'warning' : 'neutral'}
                  />
                </div>
                <strong className="mt-2 block text-[14px] font-semibold text-ink">{diamond.shape}</strong>
                <span className="mt-0.5 block text-[12px] text-muted">
                  {diamond.materialType} {diamond.carat ? `· ${diamond.carat.toFixed(2)} ct` : ''} · {diamond.facets.length} facets
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {selected && dims && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.15fr)]">
          <div className="flex flex-col gap-4">
            <Diamond3DView
              shape={selected.shape}
              dimensions={dims}
              facets={facets}
              selectedFacetId={selectedFacetId}
              heightClass="h-[300px]"
            />

            <div className={`${PANEL_CLASS} p-5`}>
              <PanelHeading
                title="Geometry revision & approval"
                subtitle={`Current: ${selected.internalReference} · Revision R${selected.revision}`}
              />
              <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
                <StatusBadge
                  label={selected.approvalStatus}
                  tone={selected.approvalStatus === 'Approved' ? 'success' : selected.approvalStatus === 'In review' ? 'warning' : 'neutral'}
                />
                {selected.approvedBy && (
                  <span className="text-[12px] text-muted">
                    Approved by {selected.approvedBy} ({selected.approvedAt ? new Date(selected.approvedAt).toLocaleDateString() : ''})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy}
                  onClick={() =>
                    void onAction(
                      () =>
                        window.zyvora.updateDiamondGeometry({
                          id: selected.id,
                          dimensions: dims,
                          facets,
                          notes,
                        }),
                      `Saved geometry revision R${selected.revision + 1} (Draft).`,
                    )
                  }
                >
                  <Save size={14} strokeWidth={1.65} /> Save new revision (R{selected.revision + 1})
                </Button>
                {selected.approvalStatus === 'Draft' && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void onAction(
                        () => window.zyvora.transitionDiamondApproval(selected.id, 'In review', snapshot.profile.activeOperator),
                        `${selected.internalReference} submitted for review.`,
                      )
                    }
                  >
                    <Layers size={14} strokeWidth={1.65} /> Submit for review
                  </Button>
                )}
                {selected.approvalStatus !== 'Approved' && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void onAction(
                        () => window.zyvora.transitionDiamondApproval(selected.id, 'Approved', snapshot.profile.activeOperator),
                        `${selected.internalReference} R${selected.revision} approved.`,
                      )
                    }
                  >
                    <ShieldCheck size={14} strokeWidth={1.65} /> Approve geometry
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className={`${PANEL_CLASS} p-5`}>
              <PanelHeading title="Nominal dimensions & cut proportions" subtitle="Changes update the 3D diamond geometry preview live" />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {(
                  [
                    ['diameterMm', 'Diameter (mm)', 0.05],
                    ['totalDepthMm', 'Total depth (mm)', 0.05],
                    ['tablePercent', 'Table (%)', 0.5],
                    ['crownAngleDeg', 'Crown angle (°)', 0.2],
                    ['crownHeightPercent', 'Crown height (%)', 0.5],
                    ['pavilionAngleDeg', 'Pavilion angle (°)', 0.2],
                    ['pavilionDepthPercent', 'Pavilion depth (%)', 0.5],
                    ['girdleThicknessPercent', 'Girdle (%)', 0.2],
                    ['culetPercent', 'Culet (%)', 0.1],
                  ] as [keyof DiamondDimensions, string, number][]
                ).map(([key, label, step]) => (
                  <label key={String(key)} className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                    <span>{label}</span>
                    <input
                      type="number"
                      step={step}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                      value={dims[key]}
                      onChange={(e) => updateDim(key, Number(e.target.value))}
                    />
                  </label>
                ))}
              </div>
              <label className="mt-3.5 flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Geometry &amp; provenance notes</span>
                <input
                  className={INPUT_CLASS}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
            </div>

            <div className={`${PANEL_CLASS} overflow-hidden p-5`}>
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="m-0 text-[15px] font-semibold text-ink">Facet positions, cutting angles &amp; polishing parameters</h2>
                  <p className="mt-0.5 mb-0 text-[12px] text-muted">Select a facet row to highlight its azimuth position on the 3D stone</p>
                </div>
                <Button variant="secondary" onClick={addFacet}>
                  <Plus size={14} strokeWidth={1.75} /> Add facet
                </Button>
              </div>
              <div className="max-h-[300px] overflow-auto rounded-[6px] border border-line">
                <table className="w-full min-w-[680px] border-collapse text-left">
                  <thead>
                    <tr>
                      <th className={TH_CLASS}>Facet</th>
                      <th className={TH_CLASS}>Tier</th>
                      <th className={TH_CLASS}>Azimuth (°)</th>
                      <th className={TH_CLASS}>Cut angle (°)</th>
                      <th className={TH_CLASS}>Rotary A (°)</th>
                      <th className={TH_CLASS}>Spindle RPM</th>
                      <th className={TH_CLASS}>Pressure (N)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facets.map((f) => {
                      const isSel = selectedFacetId === f.id;
                      return (
                        <tr
                          key={f.id}
                          onClick={() => setSelectedFacetId(f.id)}
                          className={`cursor-pointer ${isSel ? 'bg-brand-soft/60' : 'hover:bg-surface-subtle/60'}`}
                        >
                          <td className={TD_CLASS}>
                            <input
                              className="w-[118px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 text-[12.5px] text-ink"
                              value={f.name}
                              onChange={(e) => updateFacet(f.id, { name: e.target.value })}
                            />
                          </td>
                          <td className={TD_CLASS}>
                            <select
                              className="rounded-[5px] border border-line-strong bg-surface px-2 py-1 text-[12.5px] text-ink"
                              value={f.tier}
                              onChange={(e) => updateFacet(f.id, { tier: e.target.value as FacetParameter['tier'] })}
                            >
                              <option>Table</option>
                              <option>Crown</option>
                              <option>Girdle</option>
                              <option>Pavilion</option>
                              <option>Culet</option>
                            </select>
                          </td>
                          <td className={TD_CLASS}>
                            <input
                              type="number"
                              step={0.5}
                              className="w-[70px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums"
                              value={f.azimuthDeg}
                              onChange={(e) => updateFacet(f.id, { azimuthDeg: Number(e.target.value) })}
                            />
                          </td>
                          <td className={TD_CLASS}>
                            <input
                              type="number"
                              step={0.1}
                              className="w-[70px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums"
                              value={f.elevationDeg}
                              onChange={(e) => updateFacet(f.id, { elevationDeg: Number(e.target.value) })}
                            />
                          </td>
                          <td className={TD_CLASS}>
                            <input
                              type="number"
                              step={0.5}
                              className="w-[70px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums"
                              value={f.rotaryIndexDeg}
                              onChange={(e) => updateFacet(f.id, { rotaryIndexDeg: Number(e.target.value) })}
                            />
                          </td>
                          <td className={TD_CLASS}>
                            <input
                              type="number"
                              step={100}
                              className="w-[78px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums"
                              value={f.spindleRpm}
                              onChange={(e) => updateFacet(f.id, { spindleRpm: Number(e.target.value) })}
                            />
                          </td>
                          <td className={TD_CLASS}>
                            <input
                              type="number"
                              step={0.5}
                              className="w-[66px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums"
                              value={f.polishingPressureN}
                              onChange={(e) => updateFacet(f.id, { polishingPressureN: Number(e.target.value) })}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex items-center gap-2 text-[12px] text-muted">
                <CheckCircle2 size={15} strokeWidth={1.65} className="text-ok" />
                <span>Approved diamond revisions generate validated cutting &amp; polishing waypoints automatically.</span>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
