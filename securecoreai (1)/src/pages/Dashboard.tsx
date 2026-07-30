import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/axios';
import { AuditLog, SecurityAlert } from '../types';
import {
  SecurityHeader,
  SkeletonCard,
  RiskBadge,
  RoleBadge,
  ErrorCard,
} from '../components/CommonUI';
import {
  ShieldAlert,
  Lock,
  History,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldAlert as ShieldIcon,
  RefreshCw,
  Users,
  Eye,
  FolderOpen,
  MapPin,
  AlertOctagon,
  UserX,
  XCircle,
  Database,
  Search,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';

export const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Metrics states
  const [metrics, setMetrics] = useState<any>({
    total_employees: 0,
    total_managers: 0,
    online_users: 0,
    offline_users: 0,
    locked_accounts: 0,
    blocked_accounts: 0,
    active_sessions: 0,
    today_alerts: 0,
    medium_risk_users: 0,
    high_risk_users: 0,
    critical_risk_users: 0,
    critical_incidents: 0,
    suspicious_logins: 0,
    failed_logins: 0
  });

  const [deptStats, setDeptStats] = useState<any[]>([]);
  const [branchStats, setBranchStats] = useState<any[]>([]);
  const [riskDist, setRiskDist] = useState<any[]>([]);
  const [recentEvents, setRecentEvents] = useState<any[]>([]);
  const [riskTrend, setRiskTrend] = useState<any[]>([]);
  
  // Table search & filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchDashboardStats = async () => {
    try {
      setErrorMsg('');
      const [resDash, resAnalytics] = await Promise.all([
        api.get('/api/stats/dashboard'),
        api.get('/api/stats/analytics')
      ]);

      setMetrics(resDash.data.metrics);
      setDeptStats(resDash.data.department_statistics);
      setBranchStats(resDash.data.branch_statistics);
      setRiskDist(resDash.data.risk_distribution);
      setRecentEvents(resDash.data.recent_events);
      
      setRiskTrend(resAnalytics.data.risk_trend);
    } catch (err: any) {
      console.error('Failed to load dashboard statistics:', err);
      setErrorMsg('Telemetry synchronization offline. Re-establishing connection with server...');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchDashboardStats();

    // Listen to real-time events from websocket manager
    const handleTelemetryEvent = (event: Event) => {
      const customEvent = event as CustomEvent;
      console.log('Dashboard received telemetry broadcast:', customEvent.detail);
      // Auto-update dashboard metrics
      fetchDashboardStats();
    };

    window.addEventListener('telemetry_event', handleTelemetryEvent);
    return () => {
      window.removeEventListener('telemetry_event', handleTelemetryEvent);
    };
  }, []);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchDashboardStats();
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <SecurityHeader title="SOC Control Portal" subtitle="Syncing with operations telemetry feeds..." />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <div className="h-64 bg-[#111827] border border-gray-800 rounded-xl animate-pulse" />
      </div>
    );
  }

  // Filter and Paginate Recent Events
  const filteredEvents = recentEvents.filter((ev) => {
    const matchesSearch =
      ev.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (ev.action && ev.action.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (ev.resource && ev.resource.toLowerCase().includes(searchTerm.toLowerCase()));
    
    if (filterType === 'all') return matchesSearch;
    if (filterType === 'failed') return matchesSearch && !ev.success;
    if (filterType === 'suspicious') return matchesSearch && ev.risk_score >= 50;
    return matchesSearch;
  });

  const totalPages = Math.ceil(filteredEvents.length / itemsPerPage);
  const paginatedEvents = filteredEvents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Pie chart cell colors (Low, Medium, High, Critical)
  const RISK_COLORS = ['#10B981', '#F59E0B', '#EF4444', '#991B1B'];

  return (
    <div className="space-y-8">
      
      {/* SOC Main Title */}
      <SecurityHeader
        title="Security Operations Center"
        subtitle="SecureCore AI Banking Portal Telemetry & Threat Ingestion Console"
        action={
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-4 py-2 bg-gray-900 border border-gray-800 text-gray-300 hover:text-white rounded-lg text-xs font-mono tracking-wider uppercase transition-all hover:bg-gray-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#00D4FF]' : ''}`} />
            {isRefreshing ? 'Syncing...' : 'Sync Telemetry'}
          </button>
        }
      />

      {errorMsg && (
        <ErrorCard message={errorMsg} onRetry={fetchDashboardStats} />
      )}

      {/* ---------------------------------------------------- */}
      {/* 12+ SOC CYBER METRICS GRID */}
      {/* ---------------------------------------------------- */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        
        {/* Metric 1: Total Employees */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Total Employees</span>
            <Users className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-white">{metrics.total_employees}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Monitored Personnel</p>
          </div>
        </div>

        {/* Metric 2: Total Managers */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Total Managers</span>
            <Users className="w-4 h-4 text-purple-400" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-white">{metrics.total_managers}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Elevated Accounts</p>
          </div>
        </div>

        {/* Metric 3: Online Users */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Online Users</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-emerald-400">{metrics.online_users}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Active Terminals</p>
          </div>
        </div>

        {/* Metric 4: Offline Users */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Offline Users</span>
            <span className="w-2 h-2 rounded-full bg-gray-600" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-gray-400">{metrics.offline_users}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Inactive Sessions</p>
          </div>
        </div>

        {/* Metric 5: Active Sessions */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Active Sessions</span>
            <Activity className="w-4 h-4 text-[#00D4FF]" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-white">{metrics.active_sessions}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Ingested WebSockets</p>
          </div>
        </div>

        {/* Metric 6: Today's Alerts */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between" onClick={() => navigate('/investigations')} style={{ cursor: 'pointer' }}>
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Today's Alerts</span>
            <ShieldAlert className="w-4 h-4 text-red-500" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-red-400">{metrics.today_alerts}</h4>
            <p className="text-[9px] text-red-500/80 font-mono mt-1">Pending Alarms</p>
          </div>
        </div>

        {/* Metric 7: Medium Risk Users */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Medium Risk</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-amber-400">{metrics.medium_risk_users}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Suspicious Profiles</p>
          </div>
        </div>

        {/* Metric 8: High Risk Users */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">High Risk</span>
            <AlertOctagon className="w-4 h-4 text-orange-500" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-orange-500">{metrics.high_risk_users}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Restricted Access</p>
          </div>
        </div>

        {/* Metric 9: Critical Incidents */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Critical Incidents</span>
            <ShieldIcon className="w-4 h-4 text-red-600 animate-pulse" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-red-500">{metrics.critical_incidents}</h4>
            <p className="text-[9px] text-red-500 font-mono mt-1">Immediate Attacks</p>
          </div>
        </div>

        {/* Metric 10: Locked Accounts */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Locked Accounts</span>
            <Lock className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-red-400">{metrics.locked_accounts}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Safety Locked</p>
          </div>
        </div>

        {/* Metric 11: Suspicious Logins */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Suspicious Logins</span>
            <UserX className="w-4 h-4 text-orange-400" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-orange-400">{metrics.suspicious_logins}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Risk Score {'>'}= 30</p>
          </div>
        </div>

        {/* Metric 12: Failed Logins */}
        <div className="bg-[#111827] border border-gray-800 hover:border-gray-700/60 transition-all rounded-xl p-4 flex flex-col justify-between">
          <div className="flex justify-between items-center text-gray-500 mb-2">
            <span className="text-[10px] font-mono uppercase tracking-wider">Failed Logins</span>
            <XCircle className="w-4 h-4 text-red-400" />
          </div>
          <div>
            <h4 className="text-2xl font-mono font-bold text-red-400">{metrics.failed_logins}</h4>
            <p className="text-[9px] text-gray-500 font-mono mt-1">Brute Velocity Checks</p>
          </div>
        </div>

      </div>

      {/* ---------------------------------------------------- */}
      {/* CHARTS GRID */}
      {/* ---------------------------------------------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Risk Trend Chart */}
        <div className="lg:col-span-2 bg-[#111827] border border-gray-800/80 rounded-xl p-6">
          <h3 className="text-sm font-mono uppercase tracking-widest text-gray-400 mb-6 flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#00D4FF]" />
            SOC Real-Time Threat Activity Trend
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={riskTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorAlerts" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#EF4444" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#EF4444" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="date" stroke="#6b7280" style={{ fontSize: '10px', fontFamily: 'monospace' }} />
                <YAxis stroke="#6b7280" style={{ fontSize: '10px', fontFamily: 'monospace' }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#111827', borderColor: '#374151', color: '#fff' }}
                  labelStyle={{ fontFamily: 'monospace', color: '#00D4FF' }}
                />
                <Area type="monotone" dataKey="alerts" stroke="#EF4444" strokeWidth={2} fillOpacity={1} fill="url(#colorAlerts)" name="Ingested Alerts" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Risk Distribution Chart */}
        <div className="bg-[#111827] border border-gray-800/80 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-mono uppercase tracking-widest text-gray-400 mb-4 flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#00D4FF]" />
              Risk Distribution
            </h3>
            <div className="h-48 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskDist}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={70}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {riskDist.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={RISK_COLORS[index % RISK_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: '#111827', borderColor: '#374151', color: '#fff' }}
                    itemStyle={{ fontFamily: 'monospace', fontSize: '11px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-2 text-xs font-mono border-t border-gray-800/60 pt-4">
            {riskDist.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-3 h-3 rounded" style={{ backgroundColor: RISK_COLORS[idx] }} />
                <span className="text-gray-400">{item.name}:</span>
                <span className="text-white font-bold">{item.value}</span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* ---------------------------------------------------- */}
      {/* SECTOR STATISTICS MATRIX */}
      {/* ---------------------------------------------------- */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Department Stats */}
        <div className="bg-[#111827] border border-gray-800/80 rounded-xl p-6">
          <h3 className="text-sm font-mono uppercase tracking-widest text-gray-400 mb-4 flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-400" />
            Department Risk Indices
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-800 text-[10px] font-mono text-gray-500 uppercase tracking-wider pb-2">
                  <th className="pb-2 font-medium">Sector Department</th>
                  <th className="pb-2 font-medium text-center">Active Users</th>
                  <th className="pb-2 text-right font-medium">Avg Risk Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-850 text-xs font-mono">
                {deptStats.map((item, idx) => (
                  <tr key={idx} className="hover:bg-gray-900/30 transition-colors">
                    <td className="py-3 text-white">{item.department}</td>
                    <td className="py-3 text-center text-gray-400">{item.count}</td>
                    <td className={`py-3 text-right font-bold ${
                      item.avg_risk >= 70 ? 'text-red-400' : item.avg_risk >= 40 ? 'text-amber-400' : 'text-emerald-400'
                    }`}>{item.avg_risk}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Branch Stats */}
        <div className="bg-[#111827] border border-gray-800/80 rounded-xl p-6">
          <h3 className="text-sm font-mono uppercase tracking-widest text-gray-400 mb-4 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-purple-400" />
            Branch Threat Assessments
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-800 text-[10px] font-mono text-gray-500 uppercase tracking-wider pb-2">
                  <th className="pb-2 font-medium">Branch Location</th>
                  <th className="pb-2 font-medium text-center">Assigned Users</th>
                  <th className="pb-2 text-right font-medium">Threat Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-850 text-xs font-mono">
                {branchStats.map((item, idx) => (
                  <tr key={idx} className="hover:bg-gray-900/30 transition-colors">
                    <td className="py-3 text-white">{item.branch}</td>
                    <td className="py-3 text-center text-gray-400">{item.count}</td>
                    <td className={`py-3 text-right font-bold ${
                      item.avg_risk >= 70 ? 'text-red-400' : item.avg_risk >= 40 ? 'text-amber-400' : 'text-emerald-400'
                    }`}>{item.avg_risk} Score</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* ---------------------------------------------------- */}
      {/* RECENT INCIDENTS & LOGS TABLE */}
      {/* ---------------------------------------------------- */}
      <div className="bg-[#111827] border border-gray-800/80 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h3 className="text-sm font-mono uppercase tracking-widest text-gray-400 flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-500" />
              Live Telemetry Audit Stream
            </h3>
            <p className="text-xs text-gray-500 mt-1">Live incoming activity feeds from Bank Operations Portal</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-500 pointer-events-none">
                <Search className="w-3.5 h-3.5" />
              </span>
              <input
                type="text"
                placeholder="Search telemetry..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 pr-3 py-1.5 bg-gray-900 border border-gray-800 rounded-lg text-xs text-white focus:outline-none focus:border-[#00D4FF] font-mono w-44"
              />
            </div>

            {/* Filter select */}
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-1.5 bg-gray-900 border border-gray-800 rounded-lg text-xs text-gray-300 focus:outline-none focus:border-[#00D4FF] font-mono cursor-pointer"
            >
              <option value="all">All Telemetry</option>
              <option value="failed">Failed Operations</option>
              <option value="suspicious">Suspicious (Score &gt;= 50)</option>
            </select>
          </div>
        </div>

        {/* Telemetry Table */}
        {paginatedEvents.length === 0 ? (
          <div className="py-12 text-center text-gray-500 text-xs font-mono border border-dashed border-gray-800 rounded-xl">
            No telemetry matching selected filters found.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-800 text-[10px] font-mono text-gray-500 uppercase tracking-wider pb-2">
                    <th className="pb-2">Timestamp</th>
                    <th className="pb-2">User / Terminal</th>
                    <th className="pb-2">Action Operation</th>
                    <th className="pb-2">Accessed Resource</th>
                    <th className="pb-2 text-center">IP Address</th>
                    <th className="pb-2 text-center">Risk Score</th>
                    <th className="pb-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-850 text-xs font-mono">
                  {paginatedEvents.map((ev, idx) => (
                    <tr key={ev.id || idx} className="hover:bg-gray-900/30 transition-colors">
                      <td className="py-3 text-gray-500">
                        {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-col">
                          <span className="text-white font-bold">{ev.username}</span>
                          <span className="text-[9px] text-gray-500 uppercase">{ev.role}</span>
                        </div>
                      </td>
                      <td className="py-3 text-yellow-500">{ev.action}</td>
                      <td className="py-3 text-gray-400 truncate max-w-[150px]" title={ev.resource}>
                        {ev.resource || '—'}
                      </td>
                      <td className="py-3 text-center text-gray-400">{ev.ip_address || '—'}</td>
                      <td className="py-3 text-center">
                        <span className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                          ev.risk_score >= 80 ? 'bg-red-500/10 text-red-500 border border-red-500/20' :
                          ev.risk_score >= 50 ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                          'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        }`}>
                          {ev.risk_score}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          ev.success ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'
                        }`}>
                          {ev.success ? 'SUCCESS' : 'FAIL'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-gray-850 pt-4 text-xs font-mono">
                <span className="text-gray-500">
                  Page <strong className="text-white">{currentPage}</strong> of <strong className="text-white">{totalPages}</strong>
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(prev => prev - 1)}
                    className="p-1.5 bg-gray-900 border border-gray-800 text-gray-400 hover:text-white rounded disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(prev => prev + 1)}
                    className="p-1.5 bg-gray-900 border border-gray-800 text-gray-400 hover:text-white rounded disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
};
