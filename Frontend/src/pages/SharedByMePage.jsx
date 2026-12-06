import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Share2,
  Link2,
  UserCheck,
  Lock,
  Ban,
  Clock,
  Plus,
} from "lucide-react";
import {
  getSentShares,
  updateSharePermission,
  revokeShare,
} from "../api/sharesApi";
import { extractApiError, formatDate } from "../utils/formatters";
import { useToast } from "../context/ToastContext";
import { SkeletonTable } from "../components/LoadingSkeleton";
import EmptyState from "../components/EmptyState";
import ErrorState from "../components/ErrorState";
import ConfirmModal from "../components/ConfirmModal";

export default function SharedByMePage() {
  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [updatingId, setUpdatingId] = useState(null);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);

  const toast = useToast();

  const loadSentShares = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getSentShares();
      setShares(data.shares || []);
    } catch (err) {
      setError(await extractApiError(err, "Failed to load sent shares."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSentShares();
  }, [loadSentShares]);

  const filteredShares = useMemo(() => {
    if (filter === "users") return shares.filter((s) => Boolean(s.recipient));
    if (filter === "links") return shares.filter((s) => !s.recipient);
    return shares;
  }, [shares, filter]);

  const getStatusInfo = (share) => {
    if (share.isRevoked) {
      return {
        label: "Revoked",
        cls: "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300",
        active: false,
      };
    }
    if (share.expiresAt && new Date(share.expiresAt) <= new Date()) {
      return {
        label: "Expired",
        cls: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
        active: false,
      };
    }
    return {
      label: "Active",
      cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
      active: true,
    };
  };

  const handlePermissionChange = async (share, nextPermission) => {
    setUpdatingId(share.id);
    try {
      const res = await updateSharePermission(share.id, nextPermission);
      setShares((prev) =>
        prev.map((s) => (s.id === share.id ? { ...s, permission: res.share.permission } : s))
      );
      toast.success(`Updated permission to "${nextPermission}".`);
    } catch (err) {
      toast.error(await extractApiError(err, "Failed to update permission."));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await revokeShare(revokeTarget.id);
      setShares((prev) =>
        prev.map((s) => (s.id === revokeTarget.id ? { ...s, isRevoked: true } : s))
      );
      toast.success("Share access revoked.");
      setRevokeTarget(null);
    } catch (err) {
      toast.error(await extractApiError(err, "Failed to revoke share."));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Shared By Me
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Update recipient permissions or revoke active user shares and public links.
          </p>
        </div>

        <Link to="/share-link" className="btn-primary">
          <Plus className="h-4 w-4" />
          New Share / Link
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        {[
          { key: "all", label: `All (${shares.length})` },
          {
            key: "users",
            label: `User Shares (${shares.filter((s) => Boolean(s.recipient)).length})`,
          },
          {
            key: "links",
            label: `Public Links (${shares.filter((s) => !s.recipient).length})`,
          },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              filter === tab.key
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadSentShares} />
      ) : filteredShares.length === 0 ? (
        <EmptyState
          icon={Share2}
          title="No outgoing shares found"
          description="Share an encrypted document with a registered user or generate a secure link."
          action={
            <Link to="/share-link" className="btn-primary">
              Create Share or Link
            </Link>
          }
        />
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Document</th>
                  <th className="px-4 py-3.5">Target</th>
                  <th className="px-4 py-3.5">Permission</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Expires</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredShares.map((share) => {
                  const status = getStatusInfo(share);
                  return (
                    <tr
                      key={share.id}
                      className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-5 py-3.5 font-semibold text-slate-900 dark:text-white">
                        {share.document?.originalName || "Deleted document"}
                      </td>
                      <td className="px-4 py-3.5">
                        {share.recipient ? (
                          <div className="flex items-center gap-2">
                            <UserCheck className="h-4 w-4 text-indigo-500" />
                            <div>
                              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                {share.recipient.fullName}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {share.recipient.email}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Link2 className="h-4 w-4 text-emerald-500" />
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              Public Link
                            </span>
                            {share.hasPassword && (
                              <span
                                title="Password protected"
                                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              >
                                <Lock className="h-3 w-3" />
                                Password
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          value={share.permission}
                          disabled={!status.active || updatingId === share.id}
                          onChange={(e) => handlePermissionChange(share, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold capitalize text-slate-700 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <option value="viewer">Viewer</option>
                          <option value="downloader">Downloader</option>
                        </select>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.cls}`}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {share.expiresAt ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {formatDate(share.expiresAt)}
                          </span>
                        ) : (
                          "No expiry"
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {!share.isRevoked ? (
                          <button
                            type="button"
                            onClick={() => setRevokeTarget(share)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Revoke
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Revoked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(revokeTarget)}
        title="Revoke Document Access"
        description={
          revokeTarget?.recipient
            ? `Revoke access for ${revokeTarget.recipient.email} on "${revokeTarget.document?.originalName}"?`
            : `Revoke this public sharing link for "${revokeTarget?.document?.originalName}"? Anyone holding the link will immediately lose access.`
        }
        confirmLabel="Revoke Access"
        loading={revoking}
        onConfirm={handleConfirmRevoke}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
