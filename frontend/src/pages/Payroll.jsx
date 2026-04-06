import { useState, useEffect, useRef } from 'react';
import { createPayroll, getPayrollStatus } from '../api';
import { useAuth } from '../AuthContext';
import { v4 as uuidv4 } from 'uuid';
import { Users, Search, Plus, Trash2, RefreshCw, CheckCircle2, XCircle, Loader } from 'lucide-react';

export default function Payroll() {
  const { user } = useAuth();
  const [tab, setTab] = useState('create');

  // Create payroll state
  const [employerId, setEmployerId] = useState(user?.userId || '');
  const [employees, setEmployees] = useState([{ id: '', amount: '' }]);
  const [createLoading, setCreateLoading] = useState(false);
  const [createResult, setCreateResult] = useState(null);
  const [createError, setCreateError] = useState('');

  // Status check state
  const [jobId, setJobId] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusResult, setStatusResult] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [polling, setPolling] = useState(false);
  const pollRef = useRef(null);

  const addEmployee = () => setEmployees([...employees, { id: '', amount: '' }]);
  const removeEmployee = (i) => setEmployees(employees.filter((_, idx) => idx !== i));
  const updateEmployee = (i, field, val) => {
    const arr = [...employees];
    arr[i] = { ...arr[i], [field]: val };
    setEmployees(arr);
  };

  const handleCreatePayroll = async (e) => {
    e.preventDefault();
    setCreateLoading(true);
    setCreateResult(null);
    setCreateError('');
    try {
      const formattedEmployees = employees.map(e => ({ id: e.id, amount: parseFloat(e.amount) }));
      const res = await createPayroll(employerId, formattedEmployees, uuidv4());
      setCreateResult(res.data);
      setJobId(res.data.jobId);
      setTab('status');
    } catch (err) {
      setCreateError(err.response?.data?.error || 'Failed to create payroll job');
    } finally {
      setCreateLoading(false);
    }
  };

  const fetchStatus = async () => {
    if (!jobId) return;
    setStatusLoading(true);
    setStatusError('');
    try {
      const res = await getPayrollStatus(jobId);
      setStatusResult(res.data);
      return res.data;
    } catch (err) {
      setStatusError(err.response?.data?.error || 'Job not found');
      return null;
    } finally {
      setStatusLoading(false);
    }
  };

  const handleStatusCheck = async (e) => {
    e.preventDefault();
    await fetchStatus();
  };

  const startPolling = () => {
    setPolling(true);
    pollRef.current = setInterval(async () => {
      const data = await fetchStatus();
      if (data?.status === 'COMPLETED' || data?.status === 'COMPLETED_WITH_ERRORS') {
        stopPolling();
      }
    }, 2000);
  };

  const stopPolling = () => {
    setPolling(false);
    clearInterval(pollRef.current);
  };

  useEffect(() => () => clearInterval(pollRef.current), []);

  const totalAmount = employees.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);

  const statusBadge = (status) => {
    const map = {
      QUEUED: 'badge-neutral',
      PROCESSING: 'badge-warn',
      COMPLETED: 'badge-success',
      COMPLETED_WITH_ERRORS: 'badge-warn',
      FAILED: 'badge-error',
    };
    return <span className={`badge ${map[status] || 'badge-neutral'}`}>{status}</span>;
  };

  return (
    <div className="fade-in">
      <div className="page-header">
        <h2>👥 Payroll</h2>
        <p>Async payroll disbursement powered by BullMQ + Redis queue</p>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === 'create' ? 'active' : ''}`} onClick={() => setTab('create')}>Create Payroll Job</button>
        <button className={`tab ${tab === 'status' ? 'active' : ''}`} onClick={() => setTab('status')}>Check Status</button>
      </div>

      {tab === 'create' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><Users size={16} style={{ display: 'inline', marginRight: '8px' }} />New Payroll Job</div>
            <span className="badge badge-info">BullMQ Queue</span>
          </div>

          <form onSubmit={handleCreatePayroll}>
            <div className="form-group mb-4">
              <label>Employer ID</label>
              <input className="form-control" id="payroll-employer-id" value={employerId} onChange={e => setEmployerId(e.target.value)} placeholder="Employer User ID" required style={{ maxWidth: '300px' }} />
            </div>

            <div className="section-header mb-4" style={{ marginTop: '20px' }}>
              <div className="section-title" style={{ fontSize: '13px' }}>Employees ({employees.length})</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={addEmployee}>
                <Plus size={13} />Add Employee
              </button>
            </div>

            {employees.map((emp, i) => (
              <div key={i} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', marginBottom: '10px' }}>
                <div className="form-group" style={{ flex: 2 }}>
                  {i === 0 && <label>Employee ID</label>}
                  <input className="form-control" id={`payroll-emp-id-${i}`} value={emp.id} onChange={e => updateEmployee(i, 'id', e.target.value)} placeholder="Employee User ID" required />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  {i === 0 && <label>Amount (USD)</label>}
                  <input className="form-control" id={`payroll-emp-amount-${i}`} type="number" min="0.01" step="0.01" value={emp.amount} onChange={e => updateEmployee(i, 'amount', e.target.value)} placeholder="0.00" required />
                </div>
                {employees.length > 1 && (
                  <button type="button" className="btn btn-danger btn-sm" style={{ marginBottom: '0' }} onClick={() => removeEmployee(i)}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}

            <div style={{ background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: '8px', padding: '12px 16px', marginTop: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Total Payout</span>
              <span style={{ fontSize: '20px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#c4b5fd' }}>${totalAmount.toFixed(2)} USD</span>
            </div>

            <button className="btn btn-primary" id="create-payroll-btn" type="submit" disabled={createLoading}>
              {createLoading ? <><span className="spinner" />Queuing job...</> : <><Users size={14} />Dispatch Payroll</>}
            </button>
          </form>

          {createError && <div className="alert alert-error mt-4"><XCircle size={16} />{createError}</div>}
          {createResult && (
            <div className="result-panel">
              <div className="alert alert-success mt-4"><CheckCircle2 size={16} />Job queued! Switching to status view...</div>
            </div>
          )}
        </div>
      )}

      {tab === 'status' && (
        <div className="card slide-up">
          <div className="section-header mb-4">
            <div className="section-title"><Search size={16} style={{ display: 'inline', marginRight: '8px' }} />Job Status</div>
            {polling && <span className="badge badge-warn animate-pulse">● Polling...</span>}
          </div>

          <form onSubmit={handleStatusCheck}>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', marginBottom: '16px' }}>
              <div className="form-group" style={{ flex: 1 }}>
                <label>Job ID</label>
                <input className="form-control" id="payroll-job-id" value={jobId} onChange={e => setJobId(e.target.value)} placeholder="Payroll Job UUID" required />
              </div>
              <button className="btn btn-secondary btn-sm" id="check-payroll-status-btn" type="submit" disabled={statusLoading} style={{ marginBottom: '0' }}>
                {statusLoading ? <span className="spinner" /> : <Search size={13} />} Check
              </button>
              {!polling
                ? <button type="button" className="btn btn-primary btn-sm" style={{ marginBottom: '0' }} onClick={startPolling} disabled={!jobId}>
                    <RefreshCw size={13} />Auto-Refresh
                  </button>
                : <button type="button" className="btn btn-danger btn-sm" style={{ marginBottom: '0' }} onClick={stopPolling}>Stop</button>
              }
            </div>
          </form>

          {statusError && <div className="alert alert-error mt-4">{statusError}</div>}

          {statusResult && (
            <div className="result-panel slide-up">
              <div className="card mt-4">
                <div className="info-row"><span className="info-label">Job ID</span><span className="info-value font-mono text-xs">{statusResult.jobId}</span></div>
                <div className="info-row"><span className="info-label">Employer</span><span className="info-value">{statusResult.employerId}</span></div>
                <div className="info-row"><span className="info-label">Status</span>{statusBadge(statusResult.status)}</div>
                <div className="info-row"><span className="info-label">Total Amount</span><span className="info-value">${statusResult.totalAmount?.toFixed(2)} USD</span></div>
                <div className="info-row"><span className="info-label">Employees</span><span className="info-value">{statusResult.employeeCount}</span></div>
                <div className="info-row"><span className="info-label">Processed</span>
                  <span className="info-value">{statusResult.processedCount || 0} / {statusResult.employeeCount}</span>
                </div>
              </div>

              {statusResult.processedCount > 0 && (
                <div style={{ marginTop: '8px' }}>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${((statusResult.processedCount || 0) / statusResult.employeeCount) * 100}%` }} />
                  </div>
                </div>
              )}

              {statusResult.results?.length > 0 && (
                <div className="table-wrapper" style={{ marginTop: '16px' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Status</th>
                        <th>Transaction ID</th>
                        <th>Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {statusResult.results.map((r, i) => (
                        <tr key={i}>
                          <td className="font-mono">{r.id}</td>
                          <td><span className={`badge ${r.status === 'SUCCESS' ? 'badge-success' : 'badge-error'}`}>{r.status}</span></td>
                          <td className="font-mono text-xs truncate" style={{ maxWidth: '160px' }}>{r.transactionId || '-'}</td>
                          <td style={{ color: 'var(--accent-danger)', fontSize: '12px' }}>{r.error || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
