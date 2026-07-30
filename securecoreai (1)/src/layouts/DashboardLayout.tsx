import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  ShieldCheck,
  LayoutDashboard,
  User as UserIcon,
  FileCode,
  AlertOctagon,
  Lock,
  Database,
  Settings as SettingsIcon,
  LogOut,
  Bell,
  Menu,
  X,
  ShieldAlert,
  TrendingUp,
  Users,
  AlertTriangle,
  Volume2
} from 'lucide-react';
import { RoleBadge, RiskBadge } from '../components/CommonUI';

interface SidebarItem {
  name: string;
  path: string;
  icon: React.ComponentType<any>;
  allowedRoles: string[];
}

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([
    { id: 1, title: 'Portal Ready', desc: 'SecureCore AI portal session successfully established.', time: 'Just now', unread: false }
  ]);

  // Critical Alert overlay states
  const [criticalAlert, setCriticalAlert] = useState<any | null>(null);

  // Play cybersecurity warning beep
  const playAlertSound = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      
      // Dual-tone siren beep
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(600, audioCtx.currentTime);
      osc1.frequency.linearRampToValueAtTime(800, audioCtx.currentTime + 0.3);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1200, audioCtx.currentTime);
      osc2.frequency.linearRampToValueAtTime(1600, audioCtx.currentTime + 0.3);

      gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);

      osc1.start();
      osc2.start();
      osc1.stop(audioCtx.currentTime + 0.4);
      osc2.stop(audioCtx.currentTime + 0.4);
    } catch (e) {
      console.warn('Audio Context beep synthesis failed:', e);
    }
  };

  // Telemetry stream listener via WebSockets
  useEffect(() => {
    if (!user) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    // Port 8001 is where the backend is hosted
    const wsUrl = `${protocol}//127.0.0.1:8001/ws`;
    console.log(`Connecting to Telemetry WebSocket: ${wsUrl}`);
    
    let socket: WebSocket;
    let reconnectTimeout: any;

    const connectWS = () => {
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        console.log('SecureCore AI WebSocket telemetry channel connected.');
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          console.log('Ingested real-time event:', payload);

          // Dispatch standard JS window event to update pages (Dashboard, Analytics, etc.)
          const telemetryEvent = new CustomEvent('telemetry_event', { detail: payload });
          window.dispatchEvent(telemetryEvent);

          // If there is an alert in the payload
          if (payload.alert) {
            const isCritical = payload.alert.risk_level === 'critical';
            
            // Add notification
            setNotifications((prev) => [
              {
                id: Date.now(),
                title: `${payload.alert.rule_triggered}`,
                desc: payload.alert.description,
                time: 'Just now',
                unread: true,
                critical: isCritical
              },
              ...prev
            ]);

            // Trigger alarm beep and popup if critical
            if (isCritical) {
              playAlertSound();
              setCriticalAlert({
                id: payload.alert.id,
                rule: payload.alert.rule_triggered,
                description: payload.alert.description,
                score: payload.alert.risk_score,
                user: payload.user?.username || 'Unknown Operator',
                location: payload.activity?.location || 'Unknown',
                ip: payload.activity?.ip_address || '127.0.0.1'
              });
            }
          }
        } catch (err) {
          console.error('Error parsing live socket telemetry:', err);
        }
      };

      socket.onclose = () => {
        console.warn('WebSocket disconnected. Attempting reconnection...');
        reconnectTimeout = setTimeout(connectWS, 5000);
      };

      socket.onerror = (err) => {
        console.error('WebSocket connection error:', err);
        socket.close();
      };
    };

    connectWS();

    return () => {
      if (socket) socket.close();
      clearTimeout(reconnectTimeout);
    };
  }, [user]);

  if (!user) return null;

  // Sidebar links configured strictly for the 4 portal roles
  const sidebarItems: SidebarItem[] = [
    {
      name: 'SOC Dashboard',
      path: '/dashboard',
      icon: LayoutDashboard,
      allowedRoles: ['Bank Owner', 'Main Branch Authority', 'Security Administrator', 'Internal Auditor'],
    },
    {
      name: 'Incident Investigations',
      path: '/investigations',
      icon: AlertOctagon,
      allowedRoles: ['Bank Owner', 'Main Branch Authority', 'Security Administrator', 'Internal Auditor'],
    },
    {
      name: 'Analytics & Reports',
      path: '/analytics',
      icon: TrendingUp,
      allowedRoles: ['Bank Owner', 'Main Branch Authority', 'Security Administrator', 'Internal Auditor'],
    },
    {
      name: 'User Control Panel',
      path: '/users',
      icon: Users,
      allowedRoles: ['Bank Owner', 'Security Administrator'],
    },
    {
      name: 'Audit Log Ledger',
      path: '/logs',
      icon: FileCode,
      allowedRoles: ['Bank Owner', 'Main Branch Authority', 'Security Administrator', 'Internal Auditor'],
    },
    {
      name: 'Ledger Integrity',
      path: '/integrity',
      icon: Database,
      allowedRoles: ['Bank Owner', 'Internal Auditor'],
    },
    {
      name: 'Settings',
      path: '/settings',
      icon: SettingsIcon,
      allowedRoles: ['Bank Owner', 'Main Branch Authority', 'Security Administrator', 'Internal Auditor'],
    },
  ];

  const allowedItems = sidebarItems.filter((item) =>
    item.allowedRoles.includes(user.role)
  );

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const unreadCount = notifications.filter(n => n.unread).length;

  return (
    <div className="h-screen bg-[#0A0E17] text-gray-100 flex flex-col font-sans overflow-hidden select-none relative">
      
      {/* ---------------------------------------------------- */}
      {/* CRITICAL POPUP ALARM OVERLAY */}
      {/* ---------------------------------------------------- */}
      {criticalAlert && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#7f1d1d_0%,transparent_75%)] opacity-35 animate-pulse" />
          
          <div className="w-full max-w-lg border-2 border-red-500 rounded-2xl bg-[#0F0202] p-8 shadow-[0_0_80px_rgba(239,68,68,0.35)] relative overflow-hidden animate-in zoom-in duration-200">
            <div className="absolute top-0 inset-x-0 h-1.5 bg-red-500 animate-pulse" />
            
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="p-3 bg-red-500/10 border-2 border-red-500/30 rounded-full animate-bounce">
                <ShieldAlert className="w-10 h-10 text-red-500" />
              </div>
              
              <div className="space-y-1">
                <h2 className="text-2xl font-mono font-extrabold tracking-wider text-red-500 uppercase">
                  CRITICAL INCIDENT DETECTED
                </h2>
                <p className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">
                  SecureCore Real-Time Alarm Ingestion
                </p>
              </div>

              <div className="w-full bg-red-950/20 border border-red-900/40 p-4 rounded-xl text-left space-y-3 font-mono text-xs">
                <div className="flex justify-between border-b border-red-900/20 pb-1.5">
                  <span className="text-gray-500">Incident Rule:</span>
                  <span className="text-white font-bold">{criticalAlert.rule}</span>
                </div>
                <div className="flex justify-between border-b border-red-900/20 pb-1.5">
                  <span className="text-gray-500">Target User:</span>
                  <span className="text-white font-bold">{criticalAlert.user}</span>
                </div>
                <div className="flex justify-between border-b border-red-900/20 pb-1.5">
                  <span className="text-gray-500">IP / Country:</span>
                  <span className="text-white font-bold">{criticalAlert.ip} ({criticalAlert.location})</span>
                </div>
                <div className="flex justify-between border-b border-red-900/20 pb-1.5">
                  <span className="text-gray-500">Evaluated Score:</span>
                  <span className="text-red-400 font-extrabold">{criticalAlert.score} / 100</span>
                </div>
                <div>
                  <span className="text-gray-500 block mb-1">Details:</span>
                  <p className="text-gray-300 leading-relaxed bg-black/40 p-2 rounded border border-red-950 text-[11px] font-sans">
                    {criticalAlert.description}
                  </p>
                </div>
              </div>

              <div className="flex gap-4 w-full pt-2">
                <button
                  onClick={() => setCriticalAlert(null)}
                  className="flex-1 py-2.5 bg-gray-900 hover:bg-gray-800 border border-gray-800 text-gray-400 hover:text-white rounded-lg text-xs font-mono font-bold tracking-widest uppercase transition-all cursor-pointer"
                >
                  Acknowledge Alarm
                </button>
                <button
                  onClick={() => {
                    setCriticalAlert(null);
                    navigate('/investigations');
                  }}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-mono font-bold tracking-widest uppercase shadow-[0_0_15px_rgba(220,38,38,0.4)] transition-all cursor-pointer"
                >
                  Open Investigation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top Navbar */}
      <header className="bg-[#0A0E17] border-b border-gray-800 px-4 lg:px-8 h-16 flex items-center justify-between flex-shrink-0 z-10">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="lg:hidden text-gray-400 hover:text-white p-1 rounded-md"
            aria-label="Toggle navigation menu"
          >
            {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>

          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => navigate('/dashboard')}>
            <ShieldCheck className="w-8 h-8 text-[#00D4FF]" />
            <div className="flex flex-col">
              <span className="font-sans font-extrabold text-lg tracking-wider text-white uppercase">
                SecureCore<span className="text-[#00D4FF]">AI</span>
              </span>
              <span className="text-[9px] font-mono tracking-widest text-[#00D4FF]/70 uppercase hidden sm:inline">
                Security Portal v3.0
              </span>
            </div>
          </div>
          <div className="hidden md:block h-4 w-px bg-gray-800 mx-2"></div>
          <span className="hidden md:inline text-[10px] font-mono text-gray-500 uppercase tracking-widest flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Portal: Active Ingestion
          </span>
        </div>

        {/* User Info Bar */}
        <div className="flex items-center gap-4">
          <div className="hidden md:flex flex-col items-end">
            <span className="text-sm font-sans font-bold text-white">{user.username}</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-[9px] font-mono bg-blue-900/40 text-blue-300 px-1.5 py-0.5 rounded border border-blue-800">
                {user.role.toUpperCase()}
              </span>
            </div>
          </div>

          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#00D4FF] to-blue-600 flex items-center justify-center text-white font-extrabold text-sm uppercase shadow-[0_0_15px_rgba(0,212,255,0.2)]">
            {user.username.slice(0, 2)}
          </div>

          {/* Notifications Trigger */}
          <div className="relative">
            <button
              onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-800/50 rounded-lg relative transition-all"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <>
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-ping" />
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full" />
                </>
              )}
            </button>

            {isNotificationsOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsNotificationsOpen(false)} />
                <div className="absolute right-0 mt-2 w-80 bg-[#111827] border border-gray-800 rounded-xl shadow-2xl p-4 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="flex items-center justify-between border-b border-gray-800 pb-2 mb-3">
                    <h3 className="font-sans font-bold text-sm flex items-center gap-1.5 text-[#00D4FF]">
                      <ShieldAlert className="w-4 h-4" />
                      Live Alarms
                    </h3>
                    {unreadCount > 0 && (
                      <span className="text-xs font-mono bg-red-500/10 text-red-400 px-2 py-0.5 rounded-full">
                        {unreadCount} NEW
                      </span>
                    )}
                  </div>
                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {notifications.map((notif) => (
                      <div
                        key={notif.id}
                        onClick={() => {
                          notif.unread = false;
                          setIsNotificationsOpen(false);
                          navigate('/investigations');
                        }}
                        className={`p-2.5 rounded-lg border text-xs leading-relaxed transition-all cursor-pointer ${
                          notif.critical
                            ? 'bg-red-500/5 border-red-500/20 hover:bg-red-500/10'
                            : 'bg-[#00D4FF]/5 border-[#00D4FF]/20 hover:bg-[#00D4FF]/10'
                        }`}
                      >
                        <div className="flex justify-between font-semibold text-white mb-1">
                          <span className={notif.critical ? 'text-red-400' : 'text-[#00D4FF]'}>{notif.title}</span>
                          <span className="text-[10px] font-mono text-gray-500">{notif.time}</span>
                        </div>
                        <p className="text-gray-400 font-mono text-[10px]">{notif.desc}</p>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      navigate('/investigations');
                    }}
                    className="w-full text-center text-xs font-mono text-[#00D4FF] hover:underline border-t border-gray-800/60 pt-2 mt-3 block"
                  >
                    Manage Security Incidents
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Logout Button */}
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-950/40 hover:bg-red-950/60 border border-red-900/40 hover:border-red-900 text-red-400 rounded-lg text-xs font-mono tracking-wider uppercase transition-all"
            title="Disconnect operator session"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden md:inline">Disconnect</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex flex-1 relative overflow-hidden">
        {/* Left Sidebar - Desktop */}
        <aside className="hidden lg:flex flex-col w-64 bg-[#0F172A] border-r border-gray-800 p-4 flex-shrink-0">
          <div className="mb-4 px-2 flex justify-between items-center">
            <span className="text-[10px] font-mono tracking-widest text-gray-500 uppercase">
              SOC OPERATIONS
            </span>
            <Volume2 className="w-3.5 h-3.5 text-gray-600 hover:text-[#00D4FF] cursor-pointer" title="Synthesized Alarms Active" />
          </div>

          <nav className="flex-1 space-y-1">
            {allowedItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium tracking-wide transition-all border ${isActive
                      ? 'bg-[#00D4FF]/10 text-[#00D4FF] border-[#00D4FF]/20 font-bold'
                      : 'text-gray-400 border-transparent hover:text-gray-100 hover:bg-gray-800'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 flex-shrink-0" />
                  <span>{item.name}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-2 border-t border-gray-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-gray-400 hover:text-white cursor-pointer animate-pulse" onClick={playAlertSound}>
              <Volume2 className="w-4 h-4 text-emerald-500" />
              <span className="text-[10px] font-mono text-emerald-500 uppercase tracking-widest">Siren Speaker Test</span>
            </div>
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        {isMobileMenuOpen && (
          <>
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm z-30 lg:hidden"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <aside className="fixed top-16 left-0 bottom-0 w-64 bg-[#0F172A] border-r border-gray-800 p-6 z-30 lg:hidden flex flex-col animate-in slide-in-from-left duration-200">
              <div className="flex flex-col mb-4 bg-[#111827] p-3 rounded-lg border border-gray-800">
                <span className="text-sm font-bold text-white mb-0.5">{user.username}</span>
                <span className="text-xs font-mono text-gray-400 mb-2">Dept: {user.department || 'SecOps'}</span>
                <div className="flex flex-wrap gap-1.5">
                  <RoleBadge role={user.role} />
                </div>
              </div>

              <span className="text-[10px] font-mono tracking-widest text-gray-500 uppercase mb-4 block">
                SOC OPERATIONS
              </span>

              <nav className="flex-1 space-y-1 overflow-y-auto">
                {allowedItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium tracking-wide transition-all border ${isActive
                          ? 'bg-[#00D4FF]/10 text-[#00D4FF] border-[#00D4FF]/20 font-bold'
                          : 'text-gray-400 border-transparent hover:text-gray-100 hover:bg-gray-800'
                        }`
                      }
                    >
                      <Icon className="w-5 h-5 flex-shrink-0" />
                      <span>{item.name}</span>
                    </NavLink>
                  );
                })}
              </nav>

              <div className="pt-6 border-t border-gray-800 text-center">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-1.5 py-2.5 bg-red-950/40 hover:bg-red-950/60 border border-red-900/40 text-red-400 rounded-lg text-xs font-mono tracking-wider uppercase transition-all"
                >
                  <LogOut className="w-4 h-4" />
                  Disconnect
                </button>
              </div>
            </aside>
          </>
        )}

        {/* Content & Footer wrapper */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Main Scrollable Content Area */}
          <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 w-full max-w-7xl mx-auto">
            <Outlet />
          </main>

          {/* Footer Info Bar */}
          <footer className="bg-[#0F172A] border-t border-gray-800 px-6 py-2.5 flex justify-between items-center text-[10px] text-gray-500 flex-shrink-0">
            <div className="flex items-center gap-6">
              <span>API STATUS: <span className="text-emerald-500 font-bold">CONNECTED</span></span>
              <span>TELEMETRY STREAM: <span className="text-[#00D4FF] font-bold">WEB_SOCKET_LIVE</span></span>
              <span className="hidden sm:inline">CIPHER: <span className="text-[#00D4FF] font-mono">TLS_AES_256_GCM_SHA384</span></span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-mono tracking-wide uppercase">ENCRYPTED OPERATOR CHANNEL</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
};
