import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { FeaturePermission } from '../../types';
import {
  LayoutDashboard,
  BookOpen,
  Award,
  Video,
  FileCheck,
  Users,
  ShieldCheck,
  ShieldAlert,
  Code,
  Sparkles,
  Layers,
  Search,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface SidebarProps {
  currentView: string;
  onSelectView: (view: string) => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  badgeColor?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentView, onSelectView }) => {
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  if (!user) return null;

  const role = user.role;

  const employeeLinks: NavItem[] = [
    { id: 'dashboard', label: 'My Assessments', icon: LayoutDashboard },
    { id: 'skillmatrix', label: 'Skill Passport & Matrix', icon: Sparkles, badge: 'NEW', badgeColor: 'bg-blue-600 text-white' },
    { id: 'coding', label: 'Coding Assessment Lab', icon: Code, badge: 'PRO', badgeColor: 'bg-emerald-600 text-white' },
    { id: 'certificates', label: 'Earned Certificates', icon: Award },
    { id: 'verify', label: 'Verify Credential', icon: ShieldCheck },
  ];

  const evaluatorLinks: NavItem[] = [
    { id: 'dashboard', label: 'Command Center', icon: LayoutDashboard },
    { id: 'students', label: 'Student Management', icon: Users },
    { id: 'examinations', label: 'Exam Management', icon: Layers },
    { id: 'proctoring', label: 'Live Proctoring Wall', icon: Video },
    { id: 'submissions', label: 'Answer-Sheet Review', icon: FileCheck },
    { id: 'coding', label: 'Coding Assessment Lab', icon: Code },
    { id: 'questions', label: 'Question Bank', icon: BookOpen },
    { id: 'certificates', label: 'Certificates Registry', icon: Award },
    { id: 'auditLogs', label: 'Audit Logs', icon: ShieldAlert },
    { id: 'verify', label: 'Verify Credential', icon: ShieldCheck },
  ];

  const adminLinks: NavItem[] = [
    { id: 'dashboard', label: 'Command Center', icon: LayoutDashboard },
    { id: 'students', label: 'Student Management', icon: Users },
    { id: 'examinations', label: 'Exam Management', icon: Layers },
    { id: 'proctoring', label: 'Live Proctoring Wall', icon: Video, badge: 'LIVE', badgeColor: 'bg-rose-600 text-white' },
    { id: 'submissions', label: 'Answer-Sheet Review', icon: FileCheck },
    { id: 'coding', label: 'Coding Assessment Lab', icon: Code, badge: 'IDE', badgeColor: 'bg-slate-700 text-white' },
    { id: 'questions', label: 'Question Bank', icon: BookOpen },
    { id: 'certificates', label: 'Certificates Registry', icon: Award },
    { id: 'auditLogs', label: 'Audit Logs', icon: ShieldAlert },
    { id: 'verify', label: 'Verify Credential', icon: ShieldCheck },
    { id: 'teamAccess', label: 'Team Access', icon: Users },
  ];

  const permissionByView: Record<string, FeaturePermission> = {
    dashboard: 'DASHBOARD_VIEW',
    students: 'CANDIDATES_MANAGE',
    examinations: 'EXAMS_MANAGE',
    proctoring: 'PROCTORING_VIEW',
    submissions: 'SUBMISSIONS_REVIEW',
    coding: 'CODING_ASSESSMENT',
    questions: 'QUESTION_BANK_MANAGE',
    certificates: 'CERTIFICATES_MANAGE',
    auditLogs: 'AUDIT_LOGS_VIEW',
    verify: 'CREDENTIAL_VERIFY',
  };

  let links = employeeLinks;
  if (role === 'SUPER_ADMIN') links = adminLinks;
  else if (role === 'EVALUATOR') {
    const permissions = user.permissions || ['SUBMISSIONS_REVIEW', 'CODING_ASSESSMENT', 'CREDENTIAL_VERIFY'];
    links = evaluatorLinks.filter((item) => {
      const permission = permissionByView[item.id];
      return !!permission && permissions.includes(permission);
    });
  }

  const filteredLinks = searchQuery.trim()
    ? links.filter((item) =>
        item.label.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : links;

  return (
    <aside
      className={`${
        collapsed ? 'w-20' : 'w-64'
      } sticky top-16 h-[calc(100vh-4rem)] shrink-0 bg-white/85 backdrop-blur-xl shadow-[inset_-1px_0_0_rgba(226,232,240,0.9)] pl-3 pr-0 py-4 flex flex-col justify-between transition-all duration-300 z-20 select-none`}
    >
      <div className="flex flex-col min-h-0 flex-1 space-y-3">
        {/* Top Controls: Search & Collapse Toggle */}
        <div className="pr-3 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            {!collapsed && (
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Main Navigation
              </p>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              className="ml-auto w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 flex items-center justify-center text-slate-500 hover:text-slate-800 transition"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {!collapsed && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full pl-8 pr-3 py-1.5 rounded-full bg-slate-100/80 border border-slate-200/80 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition"
              />
            </div>
          )}
        </div>

        {/* Navigation Links with Connected Cutout Active Tab */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden py-2 space-y-1">
          {filteredLinks.map((item) => {
            const Icon = item.icon;
            const active = currentView === item.id;

            return (
              <div key={item.id} className={`relative ${active ? 'my-1' : 'pr-3'}`}>
                {/* Top-right concave fillet bridging active pill to main content */}
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-4 right-0 w-4 h-4 z-10"
                    style={{
                      background:
                        'radial-gradient(circle at 0 0, transparent 16px, #FBFBFA 16.5px)',
                    }}
                  />
                )}

                <button
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`relative w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                  } py-2.5 text-sm font-medium transition-all duration-200 text-left ${
                    active
                      ? 'bg-[#FBFBFA] text-blue-700 font-semibold rounded-l-full shadow-[-4px_2px_10px_rgba(15,23,42,0.04)] z-20'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 rounded-full'
                  }`}
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        active ? 'text-blue-700' : 'text-slate-400'
                      }`}
                    />
                    {!collapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </div>
                  {!collapsed && item.badge && (
                    <span
                      className={`ml-2 shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        item.badgeColor || 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>

                {/* Bottom-right concave fillet bridging active pill to main content */}
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-4 right-0 w-4 h-4 z-10"
                    style={{
                      background:
                        'radial-gradient(circle at 0 100%, transparent 16px, #FBFBFA 16.5px)',
                    }}
                  />
                )}
              </div>
            );
          })}
        </nav>
      </div>

    </aside>
  );
};
