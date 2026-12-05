import { Lock, Search } from "lucide-react";
import { useState } from "react";
import { formatApplicationStatus } from "../../lib/formatters";
import type { LegalAidApplication } from "../../mocks/contractMocks";

interface IntakeQueueSidebarProps {
  applications: LegalAidApplication[];
  selectedId: string;
  searchQuery: string;
  statusFilter: string;
  langFilter: string;
  channelFilter: string;
  priorityFilter: string;
  langLabels: Record<"or" | "sat" | "en", string>;
  onSelect: (id: string) => void;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onLangChange: (value: string) => void;
  onChannelChange: (value: string) => void;
  onPriorityChange: (value: string) => void;
}

const APP_STATUS_DOT: Record<LegalAidApplication["status"], string> = {
  NEW: "bg-amber-500",
  PENDING_VERIFICATION: "bg-slate-400",
  VERIFIED: "bg-emerald-600",
  REFERRED_TO_COUNSEL: "bg-[#0f4c5c]",
};

export function IntakeQueueSidebar({
  applications,
  selectedId,
  searchQuery,
  statusFilter,
  langFilter,
  channelFilter,
  priorityFilter,
  langLabels,
  onSelect,
  onSearchChange,
  onStatusChange,
  onLangChange,
  onChannelChange,
  onPriorityChange,
}: IntakeQueueSidebarProps) {
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  return (
    <div className="lg:col-span-4 lg:sticky lg:top-6 lg:self-start rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
      <div className="border-b border-slate-200 p-3.5 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search ID, applicant, or district..."
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            aria-label="Filter by Status"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="ALL">All Statuses</option>
            <option value="NEW">New</option>
            <option value="PENDING_VERIFICATION">Pending</option>
            <option value="VERIFIED">Verified</option>
            <option value="REFERRED_TO_COUNSEL">Referred</option>
          </select>

          <select
            value={langFilter}
            onChange={(e) => onLangChange(e.target.value)}
            aria-label="Filter by Language"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="ALL">All Languages</option>
            <option value="or">Odia</option>
            <option value="sat">Santali</option>
            <option value="en">English</option>
          </select>
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-2 gap-2 text-xs pt-0.5">
            <select
              value={channelFilter}
              onChange={(e) => onChannelChange(e.target.value)}
              aria-label="Filter by Channel"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="ALL">All Channels</option>
              <option value="FRONT_OFFICE">Front Office</option>
              <option value="IVR">Feature-Phone IVR</option>
              <option value="ESEWA">e-Sewa Kendra</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => onPriorityChange(e.target.value)}
              aria-label="Filter by Priority"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="ALL">All Priorities</option>
              <option value="URGENT_CUSTODY">Urgent Custody</option>
              <option value="HIGH">High Priority</option>
              <option value="STANDARD">Standard</option>
            </select>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowMoreFilters((prev) => !prev)}
          className="text-xs font-medium text-[#0f4c5c] hover:underline"
        >
          {showMoreFilters ? "Hide extra filters" : "More filters (channel, priority)"}
        </button>
      </div>

      <div className="max-h-[520px] lg:max-h-[calc(100vh-14rem)] divide-y divide-slate-100 overflow-y-auto">
        {applications.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            No applications match the selected filters.
          </p>
        ) : (
          applications.map((app) => {
            const active = app.id === selectedId;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => onSelect(app.id)}
                className={
                  active
                    ? "w-full bg-teal-50/65 px-3.5 py-3 text-left transition-colors"
                    : "w-full px-3.5 py-3 text-left hover:bg-slate-50/80 transition-colors"
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={
                      active
                        ? "text-sm font-semibold text-[#0f4c5c] leading-snug"
                        : "text-sm font-medium text-slate-900 leading-snug"
                    }
                  >
                    {app.applicantName}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-600">
                    <span
                      className={`h-2 w-2 rounded-full ${APP_STATUS_DOT[app.status]}`}
                      aria-hidden="true"
                    />
                    {formatApplicationStatus(app.status)}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-mono text-slate-700">{app.id}</span>
                  <span>· {app.district}</span>
                  <span>· {langLabels[app.language]}</span>
                  {app.sealedCover && (
                    <Lock className="h-3 w-3 text-rose-700" aria-label="Sealed cover" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
