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
          <Button className="max-md:flex-none" onClick={onCreate}>
            <Plus size={16} /> New job
          </Button>
        </TableToolbar>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left md:min-w-0">
            <thead>
              <tr>
                <th className={TH_CLASS}>JOB / OPERATOR</th>
                <th className={TH_CLASS}>CUSTOMER / LINKED STONE</th>
                <th className={TH_CLASS}>SHAPE & OPERATION</th>
                <th className={TH_CLASS}>PRIORITY</th>
                <th className={TH_CLASS}>STATUS</th>
                <th className={TH_CLASS}>PROGRESS</th>
                <th className={`${TH_CLASS} text-right`}>ACTIONS</th>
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

        <TableFooter left={`Showing ${filtered.length} of ${jobs.length} jobs`} right="Click Details to view process history & export PDF job sheet" />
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
    <tr className="group hover:bg-[#fcfdff]">
      <td className={TD_CLASS}>
        <div className="flex flex-col gap-[3px]">
          <strong className="text-[9px] font-bold text-[#43516a]">{job.jobNumber}</strong>
          <span className="text-[8px] text-[#95a0af]">{job.assignedOperator}</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <div className="flex flex-col gap-[3px]">
          <span className="font-medium text-[#536178]">{job.customerReference || '—'}</span>
          <span className="text-[7.5px] text-[#8d99a9]">{diamondRef ? `Stone: ${diamondRef}` : 'No stone linked'}</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <div className="flex flex-col gap-[3px]">
          <span className="text-[9px] font-medium text-[#536178]">{job.shape}</span>
          <span className="text-[8px] text-[#95a0af]">{job.operation}</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <span className={`inline-flex items-center gap-[5px] text-[8px] ${job.priority === 'High' ? 'text-[#b47b33]' : 'text-[#8290a3]'}`}>
          <span aria-hidden="true" className={`h-[5px] w-[5px] rounded-full ${job.priority === 'High' ? 'bg-[#c78d3c]' : 'bg-[#a0acbd]'}`} />
          {job.priority}
        </span>
      </td>
      <td className={TD_CLASS}>
        <StatusBadge label={job.status} tone={job.status === 'Complete' ? 'success' : job.status === 'On hold' ? 'warning' : 'neutral'} />
      </td>
      <td className={TD_CLASS}>
        <div className="flex w-[92px] items-center gap-[7px]">
          <ProgressBar progress={job.progress} className="flex-1" />
          <span className="w-6 text-right text-[8px] text-[#8d99a9]">{job.progress}%</span>
        </div>
      </td>
      <td className={TD_CLASS}>
        <div className="flex items-center justify-end gap-[5px]">
          <button type="button" className={TEXT_ACTION_CLASS} onClick={onInspect}>
            <span className="inline-flex items-center gap-1"><Eye size={12} /> Details</span>
          </button>
          {job.status !== 'Complete' && (
            <button type="button" className={TEXT_ACTION_CLASS} onClick={setStatus}>
              {job.status === 'Queued' ? 'Start' : job.status === 'On hold' ? 'Resume' : 'Hold'}
            </button>
          )}
          <button
            type="button"
            className={`${ICON_BUTTON_CLASS} h-[25px] w-[25px] text-[#a3adba] hover:bg-[#fff3f2] hover:text-[#b95359]`}
            aria-label={`Delete ${job.jobNumber}`}
            onClick={remove}
          >
            <X size={15} />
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
    <Modal title={`Job Sheet — ${job.jobNumber}`} onClose={onClose} maxWidth="max-w-[680px]">
      <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-[7px] border border-[#edf0f5] bg-[#fafbfd] p-3 text-[9px] md:grid-cols-4">
        <div><span className="text-[7.5px] font-bold text-[#9aa5b4] uppercase">Customer</span><strong className="mt-0.5 block text-[#35435a]">{job.customerReference || '—'}</strong></div>
        <div><span className="text-[7.5px] font-bold text-[#9aa5b4] uppercase">Operator</span><strong className="mt-0.5 block text-[#35435a]">{job.assignedOperator}</strong></div>
        <div><span className="text-[7.5px] font-bold text-[#9aa5b4] uppercase">Operation</span><strong className="mt-0.5 block text-[#35435a]">{job.operation} · {job.shape}</strong></div>
        <div><span className="text-[7.5px] font-bold text-[#9aa5b4] uppercase">Status</span><strong className="mt-0.5 block text-[#35435a]">{job.status} ({job.progress}%)</strong></div>
      </div>

      {diamond && (
        <div className="mb-3 rounded-[7px] border border-[#edf0f5] p-3 text-[8.5px]">
          <strong className="text-[#35435a]">Linked Diamond: {diamond.internalReference} ({diamond.shape} · R{diamond.revision} · {diamond.approvalStatus})</strong>
          <p className="mt-1 mb-0 text-[#7a879b]">
            {diamond.materialType} · {diamond.carat ? `${diamond.carat.toFixed(2)} ct` : '—'} · Dia {diamond.dimensions.diameterMm} mm · Depth {diamond.dimensions.totalDepthMm} mm · Table {diamond.dimensions.tablePercent}%
          </p>
        </div>
      )}

      <div className="mb-3">
        <strong className="mb-1.5 block text-[9.5px] text-[#35435a]">Process Execution History ({runs.length})</strong>
        {runs.length ? (
          <div className="space-y-1.5">
            {runs.map((r) => (
              <div key={r.id} className="flex justify-between rounded border border-[#eef1f6] px-2.5 py-1.5 text-[8px]">
                <span>{r.operationType} ({r.mode}) · <strong>{r.status}</strong> ({r.progress}%)</span>
                <span className="text-[#7a879b]">Err {(r.maxFollowingErrorMm * 1000).toFixed(2)} µm · {formatTime(r.startedAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[8px] text-[#8d99a9]">No cutting or polishing runs executed for this job yet.</p>
        )}
      </div>

      <div className="mb-4">
        <strong className="mb-1.5 block text-[9.5px] text-[#35435a]">Vision & Quality Measurements ({inspections.length})</strong>
        {inspections.length ? (
          <div className="space-y-1.5">
            {inspections.map((ins) => (
              <div key={ins.id} className="flex justify-between rounded border border-[#eef1f6] px-2.5 py-1.5 text-[8px]">
                <span>{ins.inspectionType} [{ins.result}] · Dia {ins.measuredDiameterMm} mm · Table {ins.measuredTablePercent}%</span>
                <span className="text-[#7a879b]">Conf {ins.confidenceScore}% · {formatTime(ins.createdAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[8px] text-[#8d99a9]">No optical inspection captures linked to this job yet.</p>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-[#eff1f5] pt-3">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <Button
          onClick={() =>
            void onAction(
              () => window.zyvora.exportPdfReport({ kind: 'job', id: job.id }),
              `Exported PDF Job Sheet for ${job.jobNumber}.`,
            )
          }
        >
          <Download size={14} /> Export Job Sheet PDF
        </Button>
      </div>
    </Modal>
  );
}
