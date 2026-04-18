import React, { useState, useEffect } from 'react';
import {
  CheckCircle2, XCircle, ExternalLink, RefreshCw, Loader2,
  FileText, Calendar, Settings, AlertCircle
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../contexts/ToastContext';

interface TallyConfig {
  company_name: string;
  server_url: string;
  sync_mode: 'MANUAL' | 'AUTO_DAILY' | 'AUTO_REALTIME';
  sales_ledger: string;
  cgst_ledger: string;
  sgst_ledger: string;
  igst_ledger: string;
}

interface SyncLog {
  id: string;
  timestamp: string;
  type: 'EXPORT' | 'SYNC';
  status: 'SUCCESS' | 'FAILED';
  records_count: number;
  error_message?: string;
}

const inp = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid var(--card-border)',
  fontSize: '13px',
  background: 'var(--card-bg)'
};

const cardStyle = {
  background: 'var(--card-bg)',
  border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)',
  boxShadow: 'var(--shadow)',
  padding: '20px'
};

export default function TallyIntegration() {
  const [config, setConfig] = useState<TallyConfig>({
    company_name: '',
    server_url: '',
    sync_mode: 'MANUAL',
    sales_ledger: 'Sales @ 18% GST',
    cgst_ledger: 'CGST Output',
    sgst_ledger: 'SGST Output',
    igst_ledger: 'IGST Output'
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportDate, setExportDate] = useState(new Date().toISOString().split('T')[0]);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    loadConfig();
    loadSyncLogs();
  }, []);

  const loadConfig = async () => {
    try {
      const data = await api.integrations?.tally?.getConfig?.();
      if (data) {
        setConfig(prev => ({ ...prev, ...data }));
      }
    } catch (e) {
      console.error('Failed to load Tally config');
    } finally {
      setLoading(false);
    }
  };

  const loadSyncLogs = async () => {
    try {
      const logs = await api.integrations?.tally?.getSyncLogs?.() || [];
      setSyncLogs(logs);
    } catch (e) {
      console.error('Failed to load sync logs');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.integrations?.tally?.saveConfig?.(config);
      success('Tally configuration saved');
    } catch (e: any) {
      toastError('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api.integrations?.tally?.testConnection?.(config);
      setTestResult({ 
        success: true, 
        message: result?.message || 'Connection successful! Tally server responded.' 
      });
    } catch (e: any) {
      setTestResult({ 
        success: false, 
        message: e.message || 'Connection failed. Please check server URL and ensure Tally is running with ODBC/HTTP enabled.' 
      });
    } finally {
      setTesting(false);
    }
  };

  const handleExportDayBook = async () => {
    setExporting(true);
    try {
      const blob = await api.integrations?.tally?.exportDayBook?.(exportDate);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tally-daybook-${exportDate}.xml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      success(`Day Book exported for ${exportDate}`);
      loadSyncLogs();
    } catch (e: any) {
      toastError('Export failed', e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleTriggerSync = async () => {
    try {
      await api.integrations?.tally?.triggerSync?.();
      success('Sync triggered successfully');
      loadSyncLogs();
    } catch (e: any) {
      toastError('Sync failed', e.message);
    }
  };

  const generateSampleXML = () => {
    const sampleXML = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <EXPORTDATA>
      <REQUESTDESC>
        <STATICVARIABLES>
          <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
          <SVFROMDATE>${exportDate}</SVFROMDATE>
          <SVTODATE>${exportDate}</SVTODATE>
        </STATICVARIABLES>
        <REPORTNAME>Day Book</REPORTNAME>
      </REQUESTDESC>
    </EXPORTDATA>
  </BODY>
</ENVELOPE>`;
    
    const blob = new Blob([sampleXML], { type: 'application/xml' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tally-request-sample.xml`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
        <Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Connection Status */}
      <div style={{ ...cardStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '10px',
            background: testResult?.success ? 'rgba(34,197,94,0.1)' : 'var(--cream-2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Settings size={20} style={{ color: testResult?.success ? 'var(--green)' : 'var(--text-muted)' }} />
          </div>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Tally ERP Integration</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {testResult?.success ? 'Connected and ready' : 'Configure your Tally server connection'}
            </p>
          </div>
        </div>

        {testResult && (
          <div style={{
            padding: '12px 16px',
            borderRadius: '8px',
            background: testResult.success ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
            border: `1px solid ${testResult.success ? 'var(--green)' : 'var(--red)'}`,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '16px'
          }}>
            {testResult.success ? (
              <CheckCircle2 size={18} color="var(--green)" />
            ) : (
              <AlertCircle size={18} color="var(--red)" />
            )}
            <span style={{ fontSize: '13px' }}>{testResult.message}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Tally Company Name
            </label>
            <input
              value={config.company_name}
              onChange={e => setConfig({ ...config, company_name: e.target.value })}
              placeholder="e.g. Acme Traders Pvt Ltd"
              style={inp}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Tally Server URL
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '8px' }}>
                (Tally must be running with ODBC/HTTP enabled on port 9000)
              </span>
            </label>
            <input
              value={config.server_url}
              onChange={e => setConfig({ ...config, server_url: e.target.value })}
              placeholder="http://192.168.1.100:9000"
              style={inp}
            />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Sync Mode
            </label>
            <select
              value={config.sync_mode}
              onChange={e => setConfig({ ...config, sync_mode: e.target.value as any })}
              style={inp}
            >
              <option value="MANUAL">Manual Export (download Day Book XML)</option>
              <option value="AUTO_DAILY">Auto-sync daily at 11 PM</option>
              <option value="AUTO_REALTIME">Real-time (on invoice generate)</option>
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Sales Ledger</label>
              <input
                value={config.sales_ledger}
                onChange={e => setConfig({ ...config, sales_ledger: e.target.value })}
                placeholder="Sales @ 18% GST"
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>CGST Ledger</label>
              <input
                value={config.cgst_ledger}
                onChange={e => setConfig({ ...config, cgst_ledger: e.target.value })}
                placeholder="CGST Output"
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>SGST Ledger</label>
              <input
                value={config.sgst_ledger}
                onChange={e => setConfig({ ...config, sgst_ledger: e.target.value })}
                placeholder="SGST Output"
                style={inp}
              />
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>IGST Ledger</label>
              <input
                value={config.igst_ledger}
                onChange={e => setConfig({ ...config, igst_ledger: e.target.value })}
                placeholder="IGST Output"
                style={inp}
              />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
          <button
            onClick={handleTest}
            disabled={testing || !config.server_url}
            style={{
              padding: '10px 16px',
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: testing || !config.server_url ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: testing || !config.server_url ? 0.6 : 1
            }}
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Test Connection
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '10px 20px',
              background: 'var(--orange)',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginLeft: 'auto'
            }}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            Save Configuration
          </button>
        </div>
      </div>

      {/* Export Controls */}
      <div style={{ ...cardStyle }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={18} style={{ color: 'var(--orange)' }} />
          Manual Export
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>
              Export Date
            </label>
            <div style={{ display: 'flex', gap: '12px' }}>
              <input
                type="date"
                value={exportDate}
                onChange={e => setExportDate(e.target.value)}
                style={{ ...inp, maxWidth: '200px' }}
              />
              <button
                onClick={handleExportDayBook}
                disabled={exporting}
                style={{
                  padding: '10px 16px',
                  background: 'var(--card-bg)',
                  border: '1px solid var(--card-border)',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {exporting ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
                Export Day Book XML
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button
              onClick={handleTriggerSync}
              style={{
                padding: '10px 16px',
                background: 'var(--card-bg)',
                border: '1px solid var(--card-border)',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <RefreshCw size={14} />
              Trigger Sync Now
            </button>
            <button
              onClick={generateSampleXML}
              style={{
                padding: '10px 16px',
                background: 'var(--cream)',
                border: '1px solid var(--card-border)',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Download Sample XML
            </button>
          </div>
        </div>
      </div>

      {/* Sync History */}
      <div style={{ ...cardStyle }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Calendar size={18} style={{ color: 'var(--orange)' }} />
          Sync History
        </h3>

        {syncLogs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
            <p>No sync history available</p>
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--card-border)' }}>
                <th style={{ textAlign: 'left', padding: '10px', fontWeight: 600, color: 'var(--text-muted)' }}>Date</th>
                <th style={{ textAlign: 'left', padding: '10px', fontWeight: 600, color: 'var(--text-muted)' }}>Type</th>
                <th style={{ textAlign: 'left', padding: '10px', fontWeight: 600, color: 'var(--text-muted)' }}>Records</th>
                <th style={{ textAlign: 'left', padding: '10px', fontWeight: 600, color: 'var(--text-muted)' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {syncLogs.map(log => (
                <tr key={log.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
                  <td style={{ padding: '10px' }}>
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td style={{ padding: '10px' }}>
                    <span style={{
                      fontSize: '11px',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      background: log.type === 'EXPORT' ? 'rgba(59,130,246,0.1)' : 'rgba(139,92,246,0.1)',
                      color: log.type === 'EXPORT' ? 'var(--blue)' : 'var(--purple)'
                    }}>
                      {log.type}
                    </span>
                  </td>
                  <td style={{ padding: '10px' }}>{log.records_count}</td>
                  <td style={{ padding: '10px' }}>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: log.status === 'SUCCESS' ? 'var(--green)' : 'var(--red)'
                    }}>
                      {log.status === 'SUCCESS' ? '✓ Success' : '✗ Failed'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
