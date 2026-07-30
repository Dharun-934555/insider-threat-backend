import React, { useEffect, useState } from 'react';
import api from '../services/axios';
import { Investigation } from '../types';
import { useAuth } from '../context/AuthContext';
import { SecurityHeader, LoadingSpinner, RiskBadge, ErrorCard } from '../components/CommonUI';
import {
  AlertOctagon,
  CheckCircle,
  ShieldAlert,
  RefreshCw,
  User,
  Clock,
  MessageSquare,
  AlertTriangle,
  FolderLock,
  Download,
  Calendar,
  Send
} from 'lucide-react';
import toast from 'react-hot-toast';

export const Investigations: React.FC = () => {
  const { user } = useAuth();
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Selected investigation details state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedInv, setSelectedInv] = useState<Investigation | null>(null);

  // Form states
  const [officerName, setOfficerName] = useState('');
  const [newComment, setNewComment] = useState('');
  const [resolutionText, setResolutionText] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  // Filters
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRisk, setFilterRisk] = useState('all');

  const loadInvestigations = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await api.get<Investigation[]>('/api/investigations');
      setInvestigations(res.data);
      if (selectedId) {
        // Reload details for current selected item
        const detail = res.data.find(i => i.id === selectedId);
        if (detail) setSelectedInv(detail);
      }
    } catch (err: any) {
      console.error('Incident warnings load failure:', err);
      setErrorMsg('Incidents repository could not be reached. Verify access parameters.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvestigations();
  }, []);

  const handleSelectInvestigation = async (id: string) => {
    setSelectedId(id);
    try {
      const res = await api.get<Investigation>(`/api/investigations/${id}`);
      setSelectedInv(res.data);
      setOfficerName(res.data.assigned_officer || '');
      setResolutionText(res.data.resolution || '');
    } catch (err) {
      toast.error('Failed to load incident investigation timeline.');
    }
  };

  // Actions: Assign Officer
  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !officerName.trim()) return;
    setSubmittingAction(true);
    try {
      await api.post(`/api/investigations/${selectedId}/assign`, { officer: officerName.trim() });
      toast.success('Security officer assigned successfully.');
      loadInvestigations();
    } catch (err) {
      toast.error('Failed to assign officer. Check role clearance.');
    } finally {
      setSubmittingAction(false);
    }
  };

  // Actions: Change Status
  const handleStatusChange = async (newStatus: string) => {
    if (!selectedId) return;
    try {
      await api.post(`/api/investigations/${selectedId}/status`, { status: newStatus });
      toast.success(`Investigation status updated to '${newStatus}'.`);
      loadInvestigations();
    } catch (err) {
      toast.error('Failed to update status.');
    }
  };

  // Actions: Add Comment
  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !newComment.trim()) return;
    setSubmittingAction(true);
    try {
      await api.post(`/api/investigations/${selectedId}/comment`, { comment: newComment.trim() });
      setNewComment('');
      toast.success('Investigation comment logged.');
      
      // Update details immediately
      const res = await api.get<Investigation>(`/api/investigations/${selectedId}`);
      setSelectedInv(res.data);
      loadInvestigations();
    } catch (err) {
      toast.error('Failed to submit comment.');
    } finally {
      setSubmittingAction(false);
    }
  };

  // Actions: Resolve Investigation
  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !resolutionText.trim()) return;
    setSubmittingAction(true);
    try {
      await api.post(`/api/investigations/${selectedId}/resolve`, { resolution: resolutionText.trim() });
      toast.success('Incident closed. Alert resolved and account suspension lifted.');
      loadInvestigations();
    } catch (err) {
      toast.error('Failed to resolve investigation.');
    } finally {
      setSubmittingAction(false);
    }
  };

  // Trigger Excel (CSV) Download
  const handleExportCSV = () => {
    window.open('http://127.0.0.1:8001/api/investigations/export/investigations', '_blank');
  };

  if (loading && investigations.length === 0) {
    return (
      <div className="space-y-6">
        <SecurityHeader title="Incident Investigations Console" subtitle="Connecting to incident event triggers..." />
        <LoadingSpinner />
      </div>
    );
  }

  // Filter list
  const filteredInvs = investigations.filter(i => {
    const statusMatch = filterStatus === 'all' || i.status.toLowerCase() === filterStatus.toLowerCase();
    const riskMatch = filterRisk === 'all' || i.risk_level.toLowerCase() === filterRisk.toLowerCase();
    return statusMatch && riskMatch;
  });

  const isWriteAllowed = user?.role === 'Bank Owner' || user?.role === 'Security Administrator';

  return (
    <div className="space-y-6">
      
      {/* Page Header */}
      <SecurityHeader
        title="Incident Investigations Console"
        subtitle="Manage alarms raised by the behavioral rules engine, review evidence, and record resolutions."
        action={
          <div className="flex gap-3">
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-2 px-3 py-1.5 bg-gray-900 border border-gray-800 text-gray-300 hover:text-white rounded-lg text-xs font-mono uppercase transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
            
            <button
              onClick={loadInvestigations}
              className="flex items-center gap-2 px-3 py-1.5 bg-gray-950 border border-gray-800 text-gray-400 hover:text-white rounded-lg text-xs font-mono uppercase transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Poll Records</span>
            </button>
          </div>
        }
      />

      {errorMsg && <ErrorCard message={errorMsg} onRetry={loadInvestigations} />}

      {/* Main Grid View */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 1/3: Incidents list & filters */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-[#111827] border border-gray-800 rounded-xl p-4 space-y-3 font-mono text-xs">
            <h4 className="text-gray-400 uppercase tracking-widest border-b border-gray-850 pb-2 flex items-center gap-2">
              <FolderLock className="w-4 h-4 text-[#00D4FF]" />
              Console Filter
            </h4>
            
            <div className="space-y-3">
              <div>
                <label className="block text-gray-500 mb-1">Incident Status:</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full px-3 py-1.5 bg-gray-900 border border-gray-800 rounded-lg text-white font-mono"
                >
                  <option value="all">All States</option>
                  <option value="open">Open Alerts</option>
                  <option value="under investigation">Under Investigation</option>
                  <option value="resolved">Resolved Cases</option>
                </select>
              </div>

              <div>
                <label className="block text-gray-500 mb-1">Risk Severity:</label>
                <select
                  value={filterRisk}
                  onChange={(e) => setFilterRisk(e.target.value)}
                  className="w-full px-3 py-1.5 bg-gray-900 border border-gray-800 rounded-lg text-white font-mono"
                >
                  <option value="all">All Severities</option>
                  <option value="low">Low Risk</option>
                  <option value="medium">Medium Risk</option>
                  <option value="high">High Risk</option>
                  <option value="critical">Critical Risk</option>
                </select>
              </div>
            </div>
          </div>

          {/* Incidents listing */}
          <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
            {filteredInvs.length === 0 ? (
              <div className="bg-[#111827] border border-gray-800 rounded-xl p-6 text-center text-gray-500 text-xs font-mono">
                No active investigation records found matching criteria.
              </div>
            ) : (
              filteredInvs.map((inv) => (
                <div
                  key={inv.id}
                  onClick={() => handleSelectInvestigation(inv.id)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 relative ${
                    selectedId === inv.id
                      ? 'bg-[#00D4FF]/5 border-[#00D4FF]/40 shadow-[0_0_20px_rgba(0,212,255,0.05)]'
                      : 'bg-[#111827] border-gray-800 hover:border-gray-700/60'
                  }`}
                >
                  {inv.status === 'Open' && (
                    <div className="absolute top-0 right-0 w-2 h-2 bg-red-500 rounded-full m-3 animate-ping" />
                  )}
                  
                  <div className="space-y-1">
                    <div className="flex justify-between items-start gap-2">
                      <h4 className="font-sans font-bold text-white text-xs truncate w-2/3" title={inv.rule_triggered}>
                        {inv.rule_triggered}
                      </h4>
                      <RiskBadge level={inv.risk_level} />
                    </div>
                    <p className="text-[10px] font-mono text-gray-500">Case Target: <strong className="text-white">{inv.username}</strong></p>
                  </div>
                  
                  <div className="flex justify-between items-center text-[10px] font-mono text-gray-400 pt-2 border-t border-gray-850">
                    <span className={`px-2 py-0.5 rounded ${
                      inv.status === 'Resolved' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25' :
                      inv.status === 'Under Investigation' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/25' :
                      'bg-red-500/10 text-red-400 border border-red-500/25'
                    }`}>{inv.status.toUpperCase()}</span>
                    <span>{new Date(inv.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right 2/3: Selected Investigation Details */}
        <div className="lg:col-span-2">
          {!selectedInv ? (
            <div className="h-full bg-[#111827] border border-gray-850 rounded-2xl p-12 flex flex-col justify-center items-center text-center text-gray-500 font-mono text-sm border-dashed">
              <AlertTriangle className="w-12 h-12 text-gray-600 mb-3" />
              <span>Select an incident from the console list to engage investigation details.</span>
            </div>
          ) : (
            <div className="bg-[#111827] border border-gray-800 rounded-2xl p-6 space-y-6">
              
              {/* Header Details */}
              <div className="border-b border-gray-850 pb-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono text-gray-500">CASE ID: {selectedInv.id}</span>
                  <h3 className="text-lg font-sans font-bold text-white flex items-center gap-2">
                    <AlertOctagon className="w-5 h-5 text-red-500" />
                    {selectedInv.rule_triggered}
                  </h3>
                </div>
                
                <div className="flex flex-wrap gap-2.5">
                  <RiskBadge level={selectedInv.risk_level} />
                  
                  {isWriteAllowed ? (
                    <select
                      value={selectedInv.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-gray-900 border border-gray-800 rounded-md font-mono text-gray-300 focus:outline-none focus:border-[#00D4FF] cursor-pointer"
                    >
                      <option value="Open">Open</option>
                      <option value="Under Investigation">Under Investigation</option>
                      <option value="Resolved">Resolved</option>
                      <option value="Dismissed">Dismissed</option>
                    </select>
                  ) : (
                    <span className="px-2.5 py-1 border border-gray-800 bg-gray-900 text-xs font-mono text-gray-400 rounded-md uppercase">
                      Status: {selectedInv.status}
                    </span>
                  )}
                </div>
              </div>

              {/* Ingestion metadata / Evidence */}
              <div className="space-y-2">
                <h4 className="text-xs font-mono uppercase tracking-wider text-gray-400">Captured Telemetry Evidence</h4>
                <div className="bg-gray-950 p-4 rounded-xl border border-gray-850">
                  <p className="text-xs font-sans text-gray-300 mb-3 leading-relaxed">
                    <strong>Incident Description:</strong> {selectedInv.description}
                  </p>
                  
                  <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest block mb-2">RAW TELEMETRY</span>
                  <pre className="text-[11px] font-mono text-[#00D4FF] leading-relaxed overflow-x-auto bg-black/50 p-3 rounded border border-gray-850/40">
                    {JSON.stringify(JSON.parse(selectedInv.evidence || '{}'), null, 2)}
                  </pre>
                </div>
              </div>

              {/* Assignment (Owner/Admin only) */}
              {isWriteAllowed && (
                <div className="bg-gray-900/60 p-4 rounded-xl border border-gray-850 flex flex-col md:flex-row justify-between items-center gap-4">
                  <div className="text-left w-full md:w-2/3">
                    <h4 className="text-xs font-mono font-bold text-white uppercase">Assign Security Officer</h4>
                    <p className="text-[10px] text-gray-400 mt-0.5">Assign an investigator to command threat cleanup and record comments.</p>
                  </div>
                  <form onSubmit={handleAssign} className="flex gap-2 w-full md:w-1/3">
                    <input
                      type="text"
                      placeholder="e.g. sec_admin_1"
                      required
                      value={officerName}
                      onChange={(e) => setOfficerName(e.target.value)}
                      className="px-3 py-1.5 bg-gray-950 border border-gray-800 rounded-lg text-xs text-white focus:outline-none focus:border-[#00D4FF] font-mono w-full"
                    />
                    <button
                      type="submit"
                      disabled={submittingAction}
                      className="px-3 py-1.5 bg-[#00D4FF] hover:bg-[#00c2eb] text-black font-mono font-bold text-xs rounded-lg transition-all cursor-pointer"
                    >
                      Assign
                    </button>
                  </form>
                </div>
              )}

              {/* Comment thread log */}
              <div className="space-y-3">
                <h4 className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center gap-1">
                  <MessageSquare className="w-4 h-4" />
                  Investigation Log & Comments ({selectedInv.comments.length})
                </h4>

                <div className="space-y-3 max-h-48 overflow-y-auto pr-1">
                  {selectedInv.comments.length === 0 ? (
                    <p className="text-xs text-gray-500 font-mono italic">No investigator comments added yet.</p>
                  ) : (
                    selectedInv.comments.map((c, idx) => (
                      <div key={idx} className="bg-gray-900/40 border border-gray-850 p-3 rounded-lg space-y-1.5 text-xs font-mono">
                        <div className="flex justify-between text-[10px] text-gray-400">
                          <span className="font-bold text-white">{c.author} ({c.role})</span>
                          <span>{new Date(c.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="text-gray-300 text-[11px] font-sans leading-relaxed">{c.text}</p>
                      </div>
                    ))
                  )}
                </div>

                {/* Post comment form */}
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add investigator note or log progress..."
                    required
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    className="flex-1 px-4 py-2 bg-gray-900 border border-gray-800 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#00D4FF] font-mono"
                  />
                  <button
                    type="submit"
                    disabled={submittingAction}
                    className="p-2 bg-gray-900 hover:bg-gray-800 border border-gray-800 text-[#00D4FF] rounded-lg transition-all cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>

              {/* Resolution Form (Owner/Admin only, only show if not resolved) */}
              {isWriteAllowed && selectedInv.status !== 'Resolved' && (
                <div className="border-t border-gray-850 pt-4 space-y-3">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-red-400">Incident Resolution & Mitigation</h4>
                  <form onSubmit={handleResolve} className="space-y-3">
                    <textarea
                      placeholder="Specify resolution actions taken, evidence audit logs reviewed, and system reinstatement remarks..."
                      required
                      rows={3}
                      value={resolutionText}
                      onChange={(e) => setResolutionText(e.target.value)}
                      className="w-full px-4 py-2 bg-gray-900 border border-gray-800 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#00D4FF] font-mono resize-none"
                    />
                    <button
                      type="submit"
                      disabled={submittingAction}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-mono font-bold text-xs rounded-lg shadow-lg hover:shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>Archive & Close Investigation (Resolve Alert)</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Resolution details (if Resolved) */}
              {selectedInv.status === 'Resolved' && (
                <div className="border-t border-gray-850 pt-4 space-y-2">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4" />
                    Resolution Summary (Archived Case)
                  </h4>
                  <div className="bg-emerald-950/10 border border-emerald-900/35 p-3 rounded-lg text-xs leading-relaxed text-gray-300">
                    {selectedInv.resolution}
                  </div>
                </div>
              )}

              {/* Timeline event log */}
              <div className="border-t border-gray-850 pt-4 space-y-3">
                <h4 className="text-xs font-mono uppercase tracking-wider text-gray-400 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-purple-400" />
                  Audit Trail Timeline
                </h4>
                
                <div className="relative pl-4 border-l border-gray-850 space-y-4 font-mono text-[10px] text-gray-400">
                  {selectedInv.timeline.map((event, idx) => (
                    <div key={idx} className="relative">
                      <div className="absolute -left-[21px] top-1 w-2 h-2 rounded-full bg-[#00D4FF] border border-[#0A0E17]" />
                      <div className="flex justify-between mb-0.5 text-gray-500">
                        <span>{new Date(event.timestamp).toLocaleString()}</span>
                      </div>
                      <p className="text-gray-300">{event.message}</p>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          )}
        </div>

      </div>

    </div>
  );
};
