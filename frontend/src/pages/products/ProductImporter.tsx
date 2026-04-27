import { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, Download, Search, Loader2, CheckCircle, AlertCircle, X, RefreshCw } from 'lucide-react';
import { productImport } from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UploadResult {
  id: string;
  preview_rows: Record<string, any>[];
  field_mapping: Record<string, string | null>;
  detected_columns: string[];
}

interface JobStatus {
  status: 'PENDING' | 'PROCESSING' | 'DONE' | 'PARTIAL' | 'FAILED';
  progress_pct: number;
  processed_count: number;
  success_count: number;
  error_count: number;
  errors_json: { row: number; field?: string; message: string }[];
}

interface GtinResult {
  found: boolean;
  name?: string;
  brand?: string;
  category?: string;
  description?: string;
  image_url?: string;
  barcode?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MODEL_FIELDS = [
  'name', 'sku', 'description', 'brand', 'hsn_code', 'weight', 'category',
  'status', 'warranty_months', 'gtin', 'variant_sku', 'price', 'compare_price',
  'cost_price', 'stock_status',
];

const TABS = ['Upload & Map', 'Progress', 'GTIN Lookup'] as const;
type Tab = typeof TABS[number];

// ─── Shared Styles ────────────────────────────────────────────────────────────

const card: React.CSSProperties = {
  background: 'var(--bg)',
  border: '1px solid #e8e4f0',
  borderRadius: 12,
  boxShadow: '0 2px 8px rgba(80,60,120,0.06)',
  padding: '20px 24px',
};

const btn = (primary?: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 16px',
  borderRadius: 8,
  border: primary ? 'none' : '1px solid #e8e4f0',
  background: primary ? 'var(--purple)' : '#fff',
  color: primary ? '#fff' : 'var(--text)',
  fontWeight: 600,
  fontSize: 13,
  cursor: 'pointer',
});

const inp: React.CSSProperties = {
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid #e8e4f0',
  fontSize: 13,
  width: '100%',
  boxSizing: 'border-box',
};

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: JobStatus['status'] }) {
  const map: Record<string, { bg: string; color: string; label: string }> = {
    PENDING:    { bg: '#f1f0f4', color: '#666', label: 'Pending' },
    PROCESSING: { bg: '#e8f0fe', color: '#1a73e8', label: 'Processing' },
    DONE:       { bg: '#e6f4ea', color: '#1e8e3e', label: 'Done' },
    PARTIAL:    { bg: '#fef3e2', color: '#e37400', label: 'Partial' },
    FAILED:     { bg: '#fce8e6', color: '#d93025', label: 'Failed' },
  };
  const s = map[status] || map.PENDING;
  return (
    <span style={{ background: s.bg, color: s.color, borderRadius: 20, padding: '3px 12px', fontSize: 12, fontWeight: 700 }}>
      {s.label}
    </span>
  );
}

// ─── Tab 1: Upload & Map ──────────────────────────────────────────────────────

function UploadMapTab({ onJobStarted }: { onJobStarted: (id: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [starting, setStarting] = useState(false);
  const [dryRun, setDryRun] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [skipErrors, setSkipErrors] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const { success, error: toastError } = useToast();

  const acceptFile = (f: File) => {
    if (!f.name.match(/\.(csv|xlsx)$/i)) { toastError('Only .csv and .xlsx files are accepted'); return; }
    setFile(f);
    setUploadResult(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) acceptFile(f);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const res: any = await productImport.upload(file);
      setUploadResult(res);
      const initial: Record<string, string> = {};
      Object.entries(res.field_mapping || {}).forEach(([col, field]) => {
        if (field) initial[col] = field as string;
      });
      setMapping(initial);
      success('File uploaded — review the field mapping below');
    } catch {
      toastError('Upload failed — check the file format and try again');
    } finally {
      setUploading(false);
    }
  };

  const handleTemplate = async () => {
    try {
      const blob: any = await productImport.template();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'products_template.csv';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch { toastError('Failed to download template'); }
  };

  const handleStart = async () => {
    if (!uploadResult) return;
    setStarting(true);
    try {
      await productImport.start(uploadResult.id, mapping);
      success('Import queued — check the Progress tab');
      onJobStarted(uploadResult.id);
    } catch { toastError('Failed to start import'); }
    finally { setStarting(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Drag-drop zone */}
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Select File</div>
          <button style={btn()} onClick={handleTemplate}>
            <Download size={13} /> Download Template
          </button>
        </div>
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `2px dashed ${dragOver ? 'var(--purple)' : '#c8c0d8'}`,
            borderRadius: 10,
            padding: '40px 20px',
            textAlign: 'center',
            cursor: 'pointer',
            background: dragOver ? 'rgba(100,60,180,0.04)' : '#faf9fc',
            transition: 'border-color 0.15s, background 0.15s',
          }}
        >
          <Upload size={28} style={{ color: 'var(--purple)', marginBottom: 10 }} />
          {file ? (
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{file.name}</div>
              <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                {(file.size / 1024).toFixed(1)} KB — click to change
              </div>
            </div>
          ) : (
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>Drag & drop or click to browse</div>
              <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>Accepts .csv and .xlsx files</div>
            </div>
          )}
          <input ref={inputRef} type="file" accept=".csv,.xlsx" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) acceptFile(f); }} />
        </div>
        {file && !uploadResult && (
          <button style={{ ...btn(true), marginTop: 16, width: '100%', justifyContent: 'center' }}
            onClick={handleUpload} disabled={uploading}>
            {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploading ? 'Uploading…' : 'Upload & Preview'}
          </button>
        )}
      </div>

      {/* Preview + Mapping */}
      {uploadResult && (
        <>
          {/* Preview table */}
          <div style={card}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>
              Preview (first {uploadResult.preview_rows.length} rows)
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr>
                    {uploadResult.detected_columns.map(col => (
                      <th key={col} style={{ textAlign: 'left', padding: '6px 10px', background: '#f7f5fc', borderBottom: '1px solid #e8e4f0', whiteSpace: 'nowrap' }}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {uploadResult.preview_rows.map((row, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f0edf8' }}>
                      {uploadResult.detected_columns.map(col => (
                        <td key={col} style={{ padding: '5px 10px', color: '#444', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {String(row[col] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Field mapping */}
          <div style={card}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>Field Mapping</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '6px 0', borderBottom: '1px solid #e8e4f0', color: '#888', fontWeight: 600 }}>CSV Column</th>
                  <th style={{ textAlign: 'left', padding: '6px 0 6px 12px', borderBottom: '1px solid #e8e4f0', color: '#888', fontWeight: 600 }}>Maps to Field</th>
                </tr>
              </thead>
              <tbody>
                {uploadResult.detected_columns.map(col => (
                  <tr key={col} style={{ borderBottom: '1px solid #f5f3fa' }}>
                    <td style={{ padding: '6px 0', fontFamily: 'monospace', fontSize: 12 }}>{col}</td>
                    <td style={{ padding: '6px 0 6px 12px' }}>
                      <select
                        value={mapping[col] || ''}
                        onChange={e => setMapping(m => ({ ...m, [col]: e.target.value }))}
                        style={{ ...inp, padding: '5px 8px', background: 'var(--bg)' }}
                      >
                        <option value="">— Skip —</option>
                        {MODEL_FIELDS.map(f => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Options */}
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 16, padding: '12px 0', borderTop: '1px solid #f0edf8' }}>
              {([
                [dryRun, setDryRun, 'Dry run (preview only, don\'t save)'],
                [updateExisting, setUpdateExisting, 'Update existing products (match by SKU)'],
                [skipErrors, setSkipErrors, 'Skip rows with errors'],
              ] as [boolean, (v: boolean) => void, string][]).map(([val, setter, label]) => (
                <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={val} onChange={e => setter(e.target.checked)} />
                  {label}
                </label>
              ))}
            </div>

            <button style={{ ...btn(true), marginTop: 12, width: '100%', justifyContent: 'center' }}
              onClick={handleStart} disabled={starting}>
              {starting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {starting ? 'Starting…' : 'Start Import'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Tab 2: Progress ──────────────────────────────────────────────────────────

function ProgressTab({ jobId, onReset }: { jobId: string | null; onReset: () => void }) {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const [errorsOpen, setErrorsOpen] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const poll = useCallback(async () => {
    if (!jobId) return;
    try {
      const res: any = await productImport.status(jobId);
      setStatus(res);
      if (res.status === 'DONE' || res.status === 'PARTIAL' || res.status === 'FAILED') {
        if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
      }
    } catch { /* keep polling */ }
  }, [jobId]);

  useEffect(() => {
    if (!jobId) return;
    poll();
    intervalRef.current = setInterval(poll, 2000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [jobId, poll]);

  if (!jobId) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: '60px 24px' }}>
        <Upload size={36} style={{ color: '#c8c0d8', marginBottom: 12 }} />
        <div style={{ fontWeight: 600, color: '#888' }}>No import in progress</div>
        <div style={{ fontSize: 12, color: '#aaa', marginTop: 6 }}>Upload a file in the Upload & Map tab to begin</div>
      </div>
    );
  }

  const isDone = status?.status === 'DONE' || status?.status === 'PARTIAL' || status?.status === 'FAILED';
  const pct = status?.progress_pct ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Import Job</div>
          {status && <StatusBadge status={status.status} />}
        </div>

        {/* Progress bar */}
        <div style={{ background: '#f0edf8', borderRadius: 4, height: 10, marginBottom: 16, overflow: 'hidden' }}>
          <div style={{
            background: 'var(--purple)', height: '100%', borderRadius: 4,
            width: `${pct}%`, transition: 'width 0.4s ease',
          }} />
        </div>

        {/* Counts */}
        {status && (
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            {([
              ['Processed', status.processed_count, '#555'],
              ['Succeeded', status.success_count, '#1e8e3e'],
              ['Errors', status.error_count, '#d93025'],
            ] as [string, number, string][]).map(([label, val, color]) => (
              <div key={label}>
                <div style={{ fontSize: 11, color: '#888', marginBottom: 2 }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color }}>{val}</div>
              </div>
            ))}
            <div>
              <div style={{ fontSize: 11, color: '#888', marginBottom: 2 }}>Progress</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--purple)' }}>{pct}%</div>
            </div>
          </div>
        )}

        {!status && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#888' }}>
            <Loader2 size={14} className="animate-spin" /> Waiting for job status…
          </div>
        )}

        {isDone && (
          <button style={{ ...btn(), marginTop: 20 }} onClick={onReset}>
            <RefreshCw size={13} /> Import Another File
          </button>
        )}
      </div>

      {/* Errors */}
      {status && status.error_count > 0 && (
        <div style={card}>
          <button style={{ ...btn(), width: '100%', justifyContent: 'space-between' }}
            onClick={() => setErrorsOpen(o => !o)}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertCircle size={14} style={{ color: '#d93025' }} /> {status.error_count} row error(s)
            </span>
            <span>{errorsOpen ? '▲' : '▼'}</span>
          </button>
          {errorsOpen && (
            <div style={{ overflowX: 'auto', marginTop: 12 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr>
                    {['Row #', 'Field', 'Error'].map(h => (
                      <th key={h} style={{ textAlign: 'left', padding: '6px 8px', background: '#fce8e6', borderBottom: '1px solid #f5c6c2' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(status.errors_json || []).map((e, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f9f0ef' }}>
                      <td style={{ padding: '5px 8px', fontFamily: 'monospace' }}>{e.row}</td>
                      <td style={{ padding: '5px 8px', color: '#888' }}>{e.field || '—'}</td>
                      <td style={{ padding: '5px 8px', color: '#d93025' }}>{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {status?.status === 'DONE' && status.error_count === 0 && (
        <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 10, color: '#1e8e3e' }}>
          <CheckCircle size={20} /> Import completed successfully with no errors.
        </div>
      )}
    </div>
  );
}

// ─── Tab 3: GTIN Lookup ───────────────────────────────────────────────────────

function GtinTab() {
  const [gtin, setGtin] = useState('');
  const [lookupResult, setLookupResult] = useState<GtinResult | null>(null);
  const [looking, setLooking] = useState(false);
  const [queue, setQueue] = useState<string[]>([]);
  const [bulkText, setBulkText] = useState('');
  const [bulkJobId, setBulkJobId] = useState<string | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { success, error: toastError } = useToast();

  // Debounced auto-lookup for 8-14 digit numeric input
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const digits = gtin.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 14 && digits === gtin) {
      debounceRef.current = setTimeout(() => doLookup(gtin), 500);
    }
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [gtin]);

  const doLookup = async (code: string) => {
    if (!code) return;
    setLooking(true);
    setLookupResult(null);
    try {
      const res: any = await productImport.gtinLookup(code);
      setLookupResult(res);
    } catch { toastError('Lookup failed'); }
    finally { setLooking(false); }
  };

  const handleBulk = async () => {
    const gtins = bulkText.split('\n').map(s => s.trim()).filter(Boolean);
    if (!gtins.length) return;
    setBulkLoading(true);
    try {
      const res: any = await productImport.gtinBulk(gtins);
      setBulkJobId(res.job_id);
      success(`Bulk GTIN job queued: ${res.job_id}`);
    } catch { toastError('Bulk import failed'); }
    finally { setBulkLoading(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Single lookup */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 14 }}>Single GTIN / Barcode Lookup</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <input
            value={gtin}
            onChange={e => setGtin(e.target.value)}
            placeholder="Enter GTIN / EAN / UPC (auto-detects 8-14 digits)"
            style={{ ...inp, flex: 1 }}
          />
          <button style={btn(true)} onClick={() => doLookup(gtin)} disabled={looking || !gtin}>
            {looking ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            Lookup
          </button>
        </div>

        {lookupResult && (
          <div style={{ marginTop: 16, padding: 16, background: '#faf9fc', borderRadius: 10, border: '1px solid #e8e4f0' }}>
            {lookupResult.found ? (
              <div style={{ display: 'flex', gap: 16 }}>
                {lookupResult.image_url && (
                  <img src={lookupResult.image_url} alt={lookupResult.name}
                    style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 8, flexShrink: 0, border: '1px solid #e8e4f0' }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{lookupResult.name || '—'}</div>
                  <div style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>
                    {lookupResult.brand && <span style={{ marginRight: 12 }}>Brand: <b>{lookupResult.brand}</b></span>}
                    {lookupResult.category && <span>Category: <b>{lookupResult.category}</b></span>}
                  </div>
                  {lookupResult.description && (
                    <div style={{ fontSize: 12, color: '#555', lineHeight: 1.5, marginBottom: 12 }}>
                      {lookupResult.description.slice(0, 200)}{lookupResult.description.length > 200 ? '…' : ''}
                    </div>
                  )}
                  <button style={btn(true)} onClick={() => {
                    if (lookupResult.barcode && !queue.includes(lookupResult.barcode!)) {
                      setQueue(q => [...q, lookupResult.barcode!]);
                      success('Added to import queue');
                    }
                  }}>
                    + Add to Import Queue
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#888' }}>
                <X size={16} /> No product found for this GTIN.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Queue */}
      {queue.length > 0 && (
        <div style={card}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Import Queue ({queue.length})</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {queue.map(g => (
              <span key={g} style={{ background: '#f0edf8', borderRadius: 20, padding: '3px 10px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                {g}
                <button onClick={() => setQueue(q => q.filter(x => x !== g))}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#888', padding: 0, lineHeight: 1 }}>
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Bulk input */}
      <div style={card}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Bulk GTIN Import</div>
        <div style={{ fontSize: 12, color: '#888', marginBottom: 10 }}>Enter one GTIN per line</div>
        <textarea
          value={bulkText}
          onChange={e => setBulkText(e.target.value)}
          placeholder={'0012345678905\n5901234123457\n4006381333931'}
          rows={6}
          style={{ ...inp, resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }}
        />
        <button style={{ ...btn(true), marginTop: 12 }} onClick={handleBulk} disabled={bulkLoading || !bulkText.trim()}>
          {bulkLoading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          {bulkLoading ? 'Queuing…' : 'Import All'}
        </button>
        {bulkJobId && (
          <div style={{ marginTop: 12, fontSize: 12, color: '#1e8e3e', display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle size={14} /> Job queued: <code style={{ fontFamily: 'monospace' }}>{bulkJobId}</code>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProductImporter() {
  const [activeTab, setActiveTab] = useState<Tab>('Upload & Map');
  const [jobId, setJobId] = useState<string | null>(null);

  const handleJobStarted = (id: string) => {
    setJobId(id);
    setActiveTab('Progress');
  };

  const handleReset = () => {
    setJobId(null);
    setActiveTab('Upload & Map');
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 8 }}>
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '8px 18px',
              borderRadius: 20,
              border: 'none',
              background: activeTab === tab ? 'var(--purple)' : '#f0edf8',
              color: activeTab === tab ? '#fff' : 'var(--text)',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === 'Upload & Map' && <UploadMapTab onJobStarted={handleJobStarted} />}
      {activeTab === 'Progress' && <ProgressTab jobId={jobId} onReset={handleReset} />}
      {activeTab === 'GTIN Lookup' && <GtinTab />}
    </div>
  );
}
