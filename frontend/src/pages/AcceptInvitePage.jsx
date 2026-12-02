import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { AlertCircle, ArrowRight, CheckCircle2, MailCheck } from 'lucide-react';
import api from '../api/axios';
import { logout } from '../store/slices/authSlice';

export default function AcceptInvitePage() {
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { isAuthenticated, loading: authLoading, user } = useSelector((state) => state.auth);

  const [status, setStatus] = useState('loading'); // 'loading' | 'success' | 'error'
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const attemptedTokenRef = useRef(null);

  useEffect(() => {
    if (authLoading || !isAuthenticated || !user || !token) return;
    if (attemptedTokenRef.current === token) return;
    attemptedTokenRef.current = token;

    setStatus('loading');
    api
      .post(`/invites/${token}/accept`)
      .then((res) => {
        setResult(res.data?.data || null);
        setStatus('success');
      })
      .catch((err) => {
        setErrorMessage(
          err.response?.data?.message || 'Unable to accept this invitation. It may have expired.'
        );
        setStatus('error');
      });
  }, [authLoading, isAuthenticated, user, token]);

  const handleSwitchAccount = () => {
    dispatch(logout());
    navigate('/login', { state: { from: location }, replace: true });
  };

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md card-aesthetic p-7 bg-white text-center space-y-4">
        {status === 'loading' && (
          <>
            <div className="w-10 h-10 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto" />
            <h1 className="font-heading text-lg font-bold text-slate-900">
              Accepting Invitation...
            </h1>
            <p className="text-xs text-slate-500">
              Verifying your invite token and adding you to the trip.
            </p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="font-heading text-xl font-bold text-slate-900">
                Invitation Accepted
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                You joined{' '}
                <span className="font-semibold text-slate-900">
                  {result?.tripTitle || 'the trip'}
                </span>{' '}
                as <span className="font-semibold uppercase text-indigo-700">{result?.role}</span>.
              </p>
            </div>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              {result?.tripId && (
                <Link
                  to={`/trips/${result.tripId}`}
                  className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold w-full sm:w-auto"
                >
                  <span>Open Trip</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}
              <Link
                to="/"
                className="btn-secondary inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs w-full sm:w-auto"
              >
                Go to Dashboard
              </Link>
            </div>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="font-heading text-lg font-bold text-slate-900">
                Could Not Accept Invite
              </h1>
              <p className="text-xs sm:text-sm text-rose-700">{errorMessage}</p>
            </div>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold w-full sm:w-auto cursor-pointer"
              >
                <MailCheck className="w-4 h-4" />
                <span>Switch Account</span>
              </button>
              <Link
                to="/"
                className="btn-secondary inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs w-full sm:w-auto"
              >
                Dashboard
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
