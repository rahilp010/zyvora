import { useState } from 'react';
import { Download, Eye, Plus, X } from 'lucide-react';
import type { DashboardSnapshot, Job, JobStatus } from '../../../shared/contracts';
import {
  Button,
  EmptyState,
  ICON_BUTTON_CLASS,
  Modal,
  PANEL_CLASS,
  ProgressBar,
  SearchBox,
  StatusBadge,
  StatusDot,
  TD_CLASS,
  TEXT_ACTION_CLASS,
  TH_CLASS,
  TableFooter,
  TableToolbar,
  formatTime,
} from '../components/UiPrimitives';

export function JobsPage({
  snapshot,
  search,
  onSearch,
  onCreate,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  search: string;
  onSearch: (value: string) => void;
  onCreate: () => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const jobs = snapshot.jobs;
  const [inspectJob, setInspectJob] = useState<Job | null>(null);
  const filtered = jobs.filter((job) =>
    `${job.jobNumber} ${job.customerReference} ${job.shape} ${job.operation}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <>
      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <TableToolbar title="Job register" subtitle={`${jobs.length} local production records · linked diamonds, runs & PDF job sheets`}>
          <SearchBox value={search} onChange={onSearch} placeholder="Search jobs..." />
          <Button onClick={onCreate}>
            <Plus size={15} strokeWidth={1.75} /> New job
          </Button>
        </TableToolbar>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left md:min-w-0">
            <thead>
              <tr>
                <th className={TH_CLASS}>Job / operator</th>
                <th className={TH_CLASS}>Customer / linked stone</th>
                <th className={TH_CLASS}>Shape &amp; operation</th>
                <th className={TH_CLASS}>Priority</th>
                <th className={TH_CLASS}>Status</th>
                <th className={TH_CLASS}>Progress</th>
                <th className={`${TH_CLASS} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((job) => {
                const diamond = snapshot.diamonds.find((d) => d.id === job.diamondId);
                return (
                  <JobRow
                    key={job.id}
                    job={job}
                    diamondRef={diamond?.internalReference}
                    onInspect={() => setInspectJob(job)}
                    onAction={onAction}
                  />
                );
              })}
              {filtered.length === 0 && (
                <tr className="group">
                  <td className={TD_CLASS} colSpan={7}>
                    <EmptyState
                      title={jobs.length ? 'No matching jobs' : 'No jobs yet'}
                      message={jobs.length ? 'Try another search term.' : 'Add a job to establish your local production queue.'}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TableFooter left={`Showing ${filtered.length} of ${jobs.length} jobs`} right="Open Details to view process history & export a PDF job sheet" />
      </div>

      {inspectJob && (
        <JobDetailModal
          job={inspectJob}
          snapshot={snapshot}
          onClose={() => setInspectJob(null)}
          onAction={onAction}
        />
      )}
    </>
  );
}

function JobRow({
  job,
  diamondRef,
  onInspect,
  onAction,
}: {
  job: Job;
  diamondRef?: string;
  onInspect: () => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const nextStatus: JobStatus =
    job.status === 'Queued'
      ? 'In progress'
      : job.status === 'In progress'
        ? 'On hold'
        : job.status === 'On hold'
          ? 'In progress'
          : 'Queued';
  const setStatus = () =>
    void onAction(() => window.zyvora.updateJobStatus(job.id, nextStatus), `Job ${job.jobNumber} updated to ${nextStatus}.`);
  const remove = () => {
    if (window.confirm(`Delete job ${job.jobNumber}? This removes its local workflow record.`)) {
      void onAction(() => window.zyvora.deleteJob(job.id), `Job ${job.jobNumber} deleted.`);
    }
  };
  return (
    <tr className="group hover:bg-surface-subtle/60">
      <td className={TD_CLASS}>
        <div className="flex flex-col">
          <strong className="font-mono text-[13px] font-semibold text-ink">{job.jobNumber}</strong>
          <span className="text-[12px] text-muted">{job.assignedOperator}</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <div className="flex flex-col">
          <span className="font-medium text-ink">{job.customerReference || '—'}</span>
          <span className="text-[12px] text-muted">{diamondRef ? `Stone: ${diamondRef}` : 'No stone linked'}</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <div className="flex flex-col">
          <span className="font-medium text-ink">{job.shape}</span>
          <span className="text-[12px] text-muted">{job.operation}</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <span className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${job.priority === 'High' ? 'text-warn' : 'text-ink-secondary'}`}>
          <StatusDot tone={job.priority === 'High' ? 'warning' : 'neutral'} />
          {job.priority}
        </span>
      </td>
      <td className={TD_CLASS}>
        <StatusBadge label={job.status} tone={job.status === 'Complete' ? 'success' : job.status === 'On hold' ? 'warning' : 'neutral'} />
      </td>
      <td className={TD_CLASS}>
        <div className="flex w-[108px] items-center gap-2">
          <ProgressBar progress={job.progress} className="flex-1" />
          <span className="w-8 text-right font-mono text-[12px] text-muted tabular-nums">{job.progress}%</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <div className="flex items-center justify-end gap-1.5">
          <button type="button" className={TEXT_ACTION_CLASS} onClick={onInspect}>
            <span className="inline-flex items-center gap-1"><Eye size={13} strokeWidth={1.65} /> Details</span>
          </button>
          {job.status !== 'Complete' && (
            <button type="button" className={TEXT_ACTION_CLASS} onClick={setStatus}>
              {job.status === 'Queued' ? 'Start' : job.status === 'On hold' ? 'Resume' : 'Hold'}
            </button>
          )}
          <button
            type="button"
            className={`${ICON_BUTTON_CLASS} h-7 w-7 text-muted hover:bg-[#FEF2F2] hover:text-danger`}
            aria-label={`Delete ${job.jobNumber}`}
            onClick={remove}
          >
            <X size={15} strokeWidth={1.65} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function JobDetailModal({
  job,
  snapshot,
  onClose,
  onAction,
}: {
  job: Job;
  snapshot: DashboardSnapshot;
  onClose: () => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const diamond = snapshot.diamonds.find((d) => d.id === job.diamondId);
  const runs = snapshot.executionRuns.filter((r) => r.jobId === job.id);
  const inspections = snapshot.inspections.filter((i) => i.jobId === job.id);

  return (
    <Modal title={`Job sheet — ${job.jobNumber}`} onClose={onClose} maxWidth="max-w-[700px]">
      <div className="mb-4 grid grid-cols-2 gap-3 rounded-[6px] border border-line bg-surface-subtle p-3.5 text-[13px] md:grid-cols-4">
        <div><span className="text-[11.5px] font-medium text-muted">Customer</span><strong className="mt-0.5 block text-ink">{job.customerReference || '—'}</strong></div>
        <div><span className="text-[11.5px] font-medium text-muted">Operator</span><strong className="mt-0.5 block text-ink">{job.assignedOperator}</strong></div>
        <div><span className="text-[11.5px] font-medium text-muted">Operation</span><strong className="mt-0.5 block text-ink">{job.operation} · {job.shape}</strong></div>
        <div><span className="text-[11.5px] font-medium text-muted">Status</span><strong className="mt-0.5 block font-mono text-ink">{job.status} ({job.progress}%)</strong></div>
      </div>

      {diamond && (
        <div className="mb-4 rounded-[6px] border border-line p-3.5 text-[13px]">
          <strong className="text-ink">Linked diamond: {diamond.internalReference} ({diamond.shape} · R{diamond.revision} · {diamond.approvalStatus})</strong>
          <p className="mt-1 mb-0 font-mono text-[12px] text-muted tabular-nums">
            {diamond.materialType} · {diamond.carat ? `${diamond.carat.toFixed(2)} ct` : '—'} · Dia {diamond.dimensions.diameterMm} mm · Depth {diamond.dimensions.totalDepthMm} mm · Table {diamond.dimensions.tablePercent}%
          </p>
        </div>
      )}

      <div className="mb-4">
        <strong className="mb-2 block text-[13.5px] font-semibold text-ink">Process execution history ({runs.length})</strong>
        {runs.length ? (
          <div className="space-y-1.5">
            {runs.map((r) => (
              <div key={r.id} className="flex justify-between rounded-[6px] border border-line px-3 py-2 text-[12.5px]">
                <span>{r.operationType} ({r.mode}) · <strong>{r.status}</strong> ({r.progress}%)</span>
                <span className="font-mono text-muted tabular-nums">Err {(r.maxFollowingErrorMm * 1000).toFixed(2)} µm · {formatTime(r.startedAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-muted">No cutting or polishing runs executed for this job yet.</p>
        )}
      </div>

      <div className="mb-5">
        <strong className="mb-2 block text-[13.5px] font-semibold text-ink">Vision &amp; quality measurements ({inspections.length})</strong>
        {inspections.length ? (
          <div className="space-y-1.5">
            {inspections.map((ins) => (
              <div key={ins.id} className="flex justify-between rounded-[6px] border border-line px-3 py-2 text-[12.5px]">
                <span>{ins.inspectionType} [{ins.result}] · Dia {ins.measuredDiameterMm} mm · Table {ins.measuredTablePercent}%</span>
                <span className="font-mono text-muted tabular-nums">Conf {ins.confidenceScore}% · {formatTime(ins.createdAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-muted">No optical inspection captures linked to this job yet.</p>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-line-subtle pt-3.5">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <Button
          onClick={() =>
            void onAction(
              () => window.zyvora.exportPdfReport({ kind: 'job', id: job.id }),
              `Exported PDF Job Sheet for ${job.jobNumber}.`,
            )
          }
        >
          <Download size={14} strokeWidth={1.65} /> Export job sheet PDF
        </Button>
      </div>
    </Modal>
  );
}
