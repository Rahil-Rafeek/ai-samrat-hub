import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import logoImg from '../assets/logo.png';
import {
  Lock,
  Mail,
  ArrowRight,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  UserCheck
} from 'lucide-react';

interface LoginPageProps {
  portal?: 'employee' | 'admin';
  onSwitchPortal?: (portal: 'employee' | 'admin') => void;
  onVerifyClick?: () => void;
  onActivateClick?: () => void;
  onBackToLanding?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  portal = 'employee',
  onSwitchPortal,
  onVerifyClick,
  onActivateClick,
  onBackToLanding
}) => {
  const { login, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isAdminPortal = portal === 'admin';

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const loggedInUser = await login(email.trim(), password);
      if (isAdminPortal && loggedInUser.role === 'EMPLOYEE') {
        logout();
        setError('This account is an Employee account. Please sign in from the Employee Login page.');
      } else if (!isAdminPortal && (loggedInUser.role === 'SUPER_ADMIN' || loggedInUser.role === 'EVALUATOR')) {
        logout();
        setError('This account is an Administrator account. Please sign in from the Admin Login page.');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please check your email ID and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBFBFA] flex flex-col justify-center items-center px-4 py-10 selection:bg-blue-100 selection:text-blue-900">
      <div className="w-full max-w-[460px] space-y-6">
        <div className="flex items-center justify-between">
          {onBackToLanding ? (
            <button
              onClick={onBackToLanding}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 transition flex items-center space-x-1"
            >
              <span>← Back to Public Portal</span>
            </button>
          ) : (
            <span />
          )}

          {onSwitchPortal && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setEmail('');
                setPassword('');
                onSwitchPortal(isAdminPortal ? 'employee' : 'admin');
              }}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline transition"
            >
              {isAdminPortal ? 'Go to Employee Login →' : 'Go to Admin Login →'}
            </button>
          )}
        </div>

        {/* Top Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center justify-center space-x-3 mb-4">
            <img
              src={logoImg}
              alt="AI SAMRAT PRIVATE LIMITED"
              className="h-16 md:h-20 max-w-[320px] w-auto object-contain"
            />
          </div>

          <span
            className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider mb-3 border ${
              isAdminPortal
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-blue-50 text-blue-700 border-blue-200'
            }`}
          >
            {isAdminPortal ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <UserCheck className="w-3.5 h-3.5" />
            )}
            <span>{isAdminPortal ? 'Admin Portal' : 'Employee Portal'}</span>
          </span>

          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {isAdminPortal ? 'Administrator Sign In' : 'Employee Sign In'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAdminPortal
              ? 'Sign in with your administrator email ID and password'
              : 'Sign in with your registered employee email ID and password'}
          </p>
        </div>

        {/* Dedicated Login Box */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-7 md:p-8 shadow-xs space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2.5 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                {isAdminPortal ? 'Admin Email ID' : 'Employee Email ID'}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder={isAdminPortal ? 'admin@company.com' : 'employee@company.com'}
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[13px] font-semibold text-slate-700">
                  Password
                </label>
                {!isAdminPortal && onActivateClick && (
                  <button
                    type="button"
                    onClick={onActivateClick}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                  >
                    Set Password / Activate
                  </button>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className={`w-full py-3 px-4 rounded-xl font-bold text-sm text-white shadow-xs flex items-center justify-center space-x-2 transition disabled:opacity-50 ${
                  isAdminPortal
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <span>{isAdminPortal ? 'Sign In to Admin Console' : 'Sign In to Employee Portal'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Action Links */}
        <div className="flex flex-col items-center space-y-2 text-xs">
          {!isAdminPortal && onActivateClick && (
            <button
              onClick={onActivateClick}
              className="text-blue-600 hover:text-blue-800 font-semibold flex items-center space-x-1 hover:underline"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Received an activation invitation? Activate Account Here</span>
            </button>
          )}

          {onVerifyClick && (
            <button
              onClick={onVerifyClick}
              className="text-slate-500 hover:text-slate-800 flex items-center space-x-1 hover:underline pt-0.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Verify Employee Certificate Authenticity</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
