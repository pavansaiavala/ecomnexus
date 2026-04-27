import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Zap,
  Star,
  Clock,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Key,
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowRight,
  X,
  Plug,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import Modal from '../../components/ui/Modal';

// ─── Types ─────────────────────────────────────────────────────────────────

interface CredentialField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'select' | 'textarea';
  required: boolean;
  placeholder?: string;
  help_text?: string;
  options?: { value: string; label: string }[];
}

interface ChannelCapabilities {
  orders: boolean;
  products: boolean;
  inventory: boolean;
  customers: boolean;
  webhooks: boolean;
  fulfillment: boolean;
  pricing: boolean;
}

interface Channel {
  code: string;
  name: string;
  description: string;
  auth_type: 'oauth' | 'api_key' | 'basic' | 'bearer';
  icon: string;
  capabilities: ChannelCapabilities;
  credential_fields: CredentialField[];
  is_bridge_connection: boolean;
  bridge_url: string;
  default_sync_interval_minutes: number;
  supports_realtime: boolean;
  oauth?: { authorize_url: string; token_url: string; scopes: string[] } | null;
}

interface Connection {
  id: string;
  channel_code: string;
  connection_name: string;
  status: 'ACTIVE' | 'PAUSED' | 'ERROR' | 'REAUTH_NEEDED';
  health_status?: { healthy?: boolean; status?: string; latency_ms?: number; checked_at?: string };
  last_sync_at?: string;
  last_webhook_at?: string;
  webhook_endpoint_url?: string;
  created_at: string;
}

interface ChannelSummary {
  channel: Channel;
  status: 'connected' | 'not_connected';
  connections: Connection[];
  has_errors: boolean;
}

// ─── Constants ─────────────────────────────────────────────────────────────

const BRAND_BLUE = '#0066CC';
const BRAND_BLUE_DARK = '#0052A3';
const SUCCESS_GREEN = '#10B981';
const ERROR_RED = '#EF4444';
const TEXT_PRIMARY = '#1F2937';
const TEXT_SECONDARY = '#6B7280';
const TEXT_TERTIARY = '#9CA3AF';
const BORDER_COLOR = '#E5E7EB';
const BG_WHITE = '#FFFFFF';
const BG_HOVER = '#F3F4F6';
const RECOMMENDED_BG = 'rgba(0, 102, 204, 0.05)';
const RECOMMENDED_BORDER = '#0066CC';
const STAR_GOLD = '#F59E0B';

const CHANNEL_CATEGORIES = [
  { id: 'all' as const, label: 'All' },
  { id: 'ecommerce' as const, label: 'E-Commerce' },
  { id: 'marketplaces' as const, label: 'Marketplaces' },
  { id: 'social' as const, label: 'Social' },
];

const CATEGORY_CHANNELS: Record<string, string[]> = {
  ecommerce: ['shopify', 'webflow', 'wix', 'hostinger', 'dukaan'],
  marketplaces: ['amazon', 'flipkart', 'meesho', 'jiomart', 'myntra', 'ebay'],
  social: ['facebook', 'instagram', 'whatsapp'],
};

const CHANNEL_ICONS: Record<string, string> = {
  shopify: 'S', webflow: 'W', wix: 'Wi', hostinger: 'H', dukaan: 'D',
  amazon: 'A', flipkart: 'F', meesho: 'M', jiomart: 'J', myntra: 'My', ebay: 'eB',
  facebook: 'FB', instagram: 'IG', whatsapp: 'WA',
};

const CHANNEL_COLORS: Record<string, string> = {
  shopify: '#96bf48', webflow: '#4353ff', wix: '#faad4d', hostinger: '#673de6', dukaan: '#2563eb',
  amazon: '#ff9900', flipkart: '#047bd5', meesho: '#f43397', jiomart: '#0066b3', myntra: '#f13c3c', ebay: '#e53238',
  facebook: '#1877f2', instagram: '#e4405f', whatsapp: '#25d366',
};

const SETUP_TIMES: Record<string, number> = {
  shopify: 3, webflow: 5, wix: 3, hostinger: 4, dukaan: 5,
  amazon: 8, flipkart: 8, meesho: 6, jiomart: 7, myntra: 8, ebay: 5,
  facebook: 4, instagram: 4, whatsapp: 3,
};

// ─── Helpers ───────────────────────────────────────────────────────────────

function getActiveSyncLabels(capabilities: ChannelCapabilities): string[] {
  const labels: string[] = [];
  if (capabilities.orders) labels.push('Orders');
  if (capabilities.products) labels.push('Products');
  if (capabilities.inventory) labels.push('Inventory');
  if (capabilities.customers) labels.push('Customers');
  return labels;
}

function isRecommended(icon: string): boolean {
  return ['shopify', 'amazon', 'whatsapp'].includes(icon);
}

// ─── Skeleton Card ─────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div
      className="rounded-lg p-4 animate-pulse"
      style={{ background: BG_WHITE, border: `1px solid ${BORDER_COLOR}`, boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}
    >
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-gray-200 flex-shrink-0" />
        <div className="h-4 bg-gray-200 rounded w-24" />
      </div>
      <div className="h-px bg-gray-100 my-3" />
      <div className="h-3 bg-gray-200 rounded w-32" />
      <div className="h-px bg-gray-100 my-3" />
      <div className="flex justify-between">
        <div className="h-3 bg-gray-200 rounded w-16" />
        <div className="h-3 bg-gray-200 rounded w-20" />
      </div>
      <div className="h-8 bg-gray-200 rounded-md mt-3" />
    </div>
  );
}

// ─── Connect Modal ─────────────────────────────────────────────────────────

interface ConnectModalProps {
  open: boolean;
  channel: Channel | null;
  onClose: () => void;
  onConnect: (credentials: Record<string, string>) => void;
  isLoading: boolean;
}

function ConnectModal({ open, channel, onClose, onConnect, isLoading }: ConnectModalProps) {
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setFormData({});
      setShowSecrets({});
      setErrors({});
    }
  }, [open]);

  if (!channel) return null;
  const color = CHANNEL_COLORS[channel.icon] || '#6b7280';
  const syncLabels = getActiveSyncLabels(channel.capabilities);
  const setupTime = SETUP_TIMES[channel.icon] || 5;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: Record<string, string> = {};
    channel.credential_fields.forEach((f) => {
      if (f.required && !formData[f.key]) newErrors[f.key] = 'Required';
    });
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }
    onConnect(formData);
  };

  return (
    <Modal open={open} onClose={onClose} size="md" ariaLabel={`Connect ${channel.name}`}>
      <div className="space-y-5">
        <div className="flex items-start gap-4">
          <div
            className="w-14 h-14 rounded-lg flex items-center justify-center text-xl font-bold flex-shrink-0"
            style={{ backgroundColor: `${color}18`, color, border: `1px solid ${color}30` }}
          >
            {CHANNEL_ICONS[channel.icon] || channel.name[0]}
          </div>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: TEXT_PRIMARY, lineHeight: 1.4 }}>{channel.name}</h2>
            <p style={{ fontSize: 14, color: TEXT_SECONDARY, lineHeight: 1.6, marginTop: 4 }}>{channel.description}</p>
            <div className="flex items-center gap-3 mt-2" style={{ fontSize: 13, color: TEXT_SECONDARY }}>
              <span className="flex items-center gap-1"><Clock size={12} /> ~{setupTime} min setup</span>
              <span className="flex items-center gap-1"><Plug size={12} /> {syncLabels.length} sync types</span>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 13, color: TEXT_SECONDARY }}>
          <span style={{ fontWeight: 500 }}>Syncs:</span> {syncLabels.join(' • ')}
        </div>

        {channel.is_bridge_connection ? (
          <div className="space-y-4">
            <div className="p-4 rounded-md border text-sm" style={{ background: '#FFFBEB', borderColor: '#FEF3C7', color: '#92400E' }}>
              This channel requires bridge authentication. You&apos;ll be redirected to complete the connection.
            </div>
            <a
              href={channel.bridge_url}
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-md font-semibold text-white text-sm transition-all hover:opacity-90 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              style={{ backgroundColor: BRAND_BLUE }}
            >
              <ExternalLink size={16} /> Connect via Bridge
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {channel.credential_fields.map((field) => (
              <div key={field.key}>
                <label className="block text-sm font-medium mb-1.5" style={{ color: TEXT_PRIMARY }}>
                  {field.label}{field.required && <span style={{ color: ERROR_RED }} className="ml-1">*</span>}
                </label>
                {field.type === 'select' ? (
                  <select
                    value={formData[field.key] || ''}
                    onChange={(e) => { setFormData((p) => ({ ...p, [field.key]: e.target.value })); setErrors((p) => ({ ...p, [field.key]: '' })); }}
                    className="w-full px-3 py-2 rounded-md border text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                    style={{ borderColor: BORDER_COLOR, background: BG_WHITE, color: TEXT_PRIMARY }}
                  >
                    <option value="">Select...</option>
                    {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea
                    value={formData[field.key] || ''}
                    onChange={(e) => { setFormData((p) => ({ ...p, [field.key]: e.target.value })); setErrors((p) => ({ ...p, [field.key]: '' })); }}
                    placeholder={field.placeholder}
                    rows={3}
                    className="w-full px-3 py-2 rounded-md border text-sm outline-none resize-none transition-all focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                    style={{ borderColor: BORDER_COLOR, background: BG_WHITE, color: TEXT_PRIMARY }}
                  />
                ) : (
                  <div className="relative">
                    <input
                      type={field.type === 'password' && !showSecrets[field.key] ? 'password' : 'text'}
                      value={formData[field.key] || ''}
                      onChange={(e) => { setFormData((p) => ({ ...p, [field.key]: e.target.value })); setErrors((p) => ({ ...p, [field.key]: '' })); }}
                      placeholder={field.placeholder}
                      className="w-full px-3 py-2 rounded-md border text-sm outline-none pr-10 transition-all focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                      style={{ borderColor: BORDER_COLOR, background: BG_WHITE, color: TEXT_PRIMARY }}
                    />
                    {field.type === 'password' && (
                      <button
                        type="button"
                        onClick={() => setShowSecrets((p) => ({ ...p, [field.key]: !p[field.key] }))}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                        style={{ color: TEXT_TERTIARY }}
                        aria-label={showSecrets[field.key] ? 'Hide password' : 'Show password'}
                      >
                        {showSecrets[field.key] ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    )}
                  </div>
                )}
                {field.help_text && <p className="text-xs mt-1" style={{ color: TEXT_TERTIARY }}>{field.help_text}</p>}
                {errors[field.key] && <p className="text-xs mt-1" style={{ color: ERROR_RED }}>{errors[field.key]}</p>}
              </div>
            ))}
            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="flex-1 px-4 py-2 rounded-md font-semibold text-white text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                style={{ backgroundColor: BRAND_BLUE }}
                onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = BRAND_BLUE_DARK; }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = BRAND_BLUE; }}
              >
                {isLoading ? <><Loader2 size={16} className="animate-spin" /> Connecting...</> : <><Key size={16} /> Connect Now</>}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="px-4 py-2 rounded-md text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                style={{ color: TEXT_SECONDARY }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

// ─── Grid Card ─────────────────────────────────────────────────────────────

interface GridCardProps {
  channel: Channel;
  summary?: ChannelSummary;
  onConnect: () => void;
  index: number;
}

function GridCard({ channel, summary, onConnect, index }: GridCardProps) {
  const isConnected = summary?.status === 'connected';
  const color = CHANNEL_COLORS[channel.icon] || '#6b7280';
  const syncLabels = getActiveSyncLabels(channel.capabilities);
  const setupTime = SETUP_TIMES[channel.icon] || 5;
  const recommended = isRecommended(channel.icon);

  const displayText = syncLabels.slice(0, 3).join(', ');
  const remaining = syncLabels.length - 3;
  const metadata = `Syncs ${displayText}${remaining > 0 ? ` +${remaining} more` : ''}`;

  // Card background/border based on state
  let cardBg = BG_WHITE;
  let cardBorder = `1px solid ${BORDER_COLOR}`;
  if (recommended && !isConnected) {
    cardBg = RECOMMENDED_BG;
    cardBorder = `2px solid ${RECOMMENDED_BORDER}`;
  }

  // Handle keyboard interaction for the card
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isConnected) {
        onConnect();
      }
    }
  };

  return (
    <motion.article
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, delay: index * 0.03 }}
      className="rounded-lg p-4 transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
      style={{
        background: cardBg,
        border: cardBorder,
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
      }}
      tabIndex={isConnected ? 0 : 0}
      onKeyDown={handleKeyDown}
      role="button"
      aria-pressed={isConnected ? 'true' : 'false'}
      aria-label={`${channel.name} - ${isConnected ? 'Connected' : 'Click to connect'}`}
    >
      {/* Row 1: Icon + Name + Star */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0"
            style={{ backgroundColor: `${color}18`, color, border: `1px solid ${color}25` }}
          >
            {CHANNEL_ICONS[channel.icon] || channel.name[0]}
          </div>
          <h3 className="truncate" style={{ fontSize: 16, fontWeight: 600, color: TEXT_PRIMARY, lineHeight: 1.5 }}>
            {channel.name}
          </h3>
        </div>
        {recommended && !isConnected && (
          <span className="flex-shrink-0 ml-2">
            <Star size={16} style={{ color: STAR_GOLD }} className="fill-amber-500" />
          </span>
        )}
        {isConnected && (
          <span className="flex-shrink-0 ml-2">
            <CheckCircle2 size={16} style={{ color: SUCCESS_GREEN }} />
          </span>
        )}
      </div>

      {/* Divider */}
      <div className="my-3" style={{ height: 1, background: BORDER_COLOR }} />

      {/* Row 2: Description */}
      <p style={{ fontSize: 13, color: TEXT_SECONDARY, lineHeight: 1.5 }} className="line-clamp-2">
        {channel.description}
      </p>

      {/* Divider */}
      <div className="my-3" style={{ height: 1, background: BORDER_COLOR }} />

      {/* Row 3: Sync capabilities */}
      <div style={{ fontSize: 12, color: TEXT_TERTIARY, lineHeight: 1.5 }}>
        {metadata}
      </div>

      {/* Row 4: Setup time + Status */}
      <div className="flex items-center justify-between mt-2" style={{ fontSize: 12, lineHeight: 1.5 }}>
        <span className="flex items-center gap-1" style={{ color: TEXT_SECONDARY }}>
          <Clock size={11} /> ~{setupTime} min
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full flex-shrink-0"
            style={{ backgroundColor: isConnected ? SUCCESS_GREEN : TEXT_TERTIARY }}
          />
          <span style={{ color: isConnected ? SUCCESS_GREEN : TEXT_SECONDARY }}>
            {isConnected ? 'Connected' : 'Not connected'}
          </span>
        </span>
      </div>

      {/* Row 5: Action Button */}
      <div className="mt-3">
        {isConnected ? (
          <button
            disabled
            className="w-full py-2 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            style={{
              background: 'transparent',
              color: SUCCESS_GREEN,
              border: `1px solid ${SUCCESS_GREEN}`,
            }}
            aria-label="Already connected"
          >
            <CheckCircle2 size={14} /> Connected
          </button>
        ) : (
          <button
            onClick={onConnect}
            className="w-full py-2 rounded-md text-sm font-semibold text-white transition-all flex items-center justify-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            style={{ backgroundColor: BRAND_BLUE }}
            onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = BRAND_BLUE_DARK; }}
            onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = BRAND_BLUE; }}
            aria-label={`Connect to ${channel.name}`}
          >
            <ArrowRight size={14} /> Connect
          </button>
        )}
      </div>
    </motion.article>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────

export default function IntegrationsMarketplace() {
  const { success, error: toastError } = useToast();

  // State Management as specified
  const [channels, setChannels] = useState<Channel[]>([]);
  const [summaries, setSummaries] = useState<Record<string, ChannelSummary>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | 'ecommerce' | 'marketplaces' | 'social'>('all');
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connecting, setConnecting] = useState(false);

  // Load data on mount
  useEffect(() => {
    loadData();
  }, []);

  // Load channels and connection summaries
  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      // Load available channels
      const catalogData = await api.get('/channels/catalog/');
      setChannels(catalogData.channels || []);

      // Load connection summaries
      const summaryData = await api.get('/channels/connections-summary/');
      const map: Record<string, ChannelSummary> = {};
      summaryData.channels?.forEach((s: ChannelSummary) => {
        map[s.channel.code] = s;
      });
      setSummaries(map);
    } catch (err: any) {
      const errorMessage = err.message || 'Failed to load integrations';
      setError(errorMessage);
      toastError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  // Retry loading data
  const handleRetry = () => {
    loadData();
  };

  // Handle connect with validation and creation
  const handleConnect = async (credentials: Record<string, string>) => {
    if (!selectedChannel) return;

    setConnecting(true);
    try {
      // Validate credentials first
      await api.post('/channels/connections/validate/', {
        channel_code: selectedChannel.code,
        credentials_plain: credentials,
      });

      // Create the connection
      await api.post('/channels/app-connections/', {
        channel_code: selectedChannel.code,
        connection_name: `${selectedChannel.name} Connection`,
        credentials_plain: credentials,
        status: 'ACTIVE',
      });

      success(`Connected to ${selectedChannel.name}. Syncing data...`);
      setShowConnectModal(false);
      setSelectedChannel(null);
      loadData();
    } catch (err: any) {
      toastError(err.message || 'Failed to connect');
    } finally {
      setConnecting(false);
    }
  };

  // Derived values as specified
  const totalConnected = useMemo(() =>
    Object.values(summaries).filter(s => s.status === 'connected').length,
    [summaries]
  );

  const progressPercentage = useMemo(() =>
    Math.round((totalConnected / 14) * 100),
    [totalConnected]
  );

  // Filtering logic as specified
  const filteredChannels = useMemo(() => {
    let filtered = channels;

    // Category filter
    if (activeCategory !== 'all') {
      const categoryCodes = CATEGORY_CHANNELS[activeCategory] || [];
      filtered = filtered.filter(c => categoryCodes.includes(c.icon));
    }

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(c =>
        c.name.toLowerCase().includes(query) ||
        c.description.toLowerCase().includes(query)
      );
    }

    // Sort: Recommended first
    return filtered.sort((a, b) => {
      const aRecommended = ['shopify', 'amazon', 'whatsapp'].includes(a.icon);
      const bRecommended = ['shopify', 'amazon', 'whatsapp'].includes(b.icon);
      if (aRecommended && !bRecommended) return -1;
      if (!aRecommended && bRecommended) return 1;
      return 0;
    });
  }, [channels, activeCategory, searchQuery]);

  // Loading state
  if (loading) {
    return (
      <div className="min-h-full pb-20" style={{ background: '#F9FAFB' }}>
        {/* Header skeleton */}
        <div className="sticky top-0 z-30" style={{ background: 'rgba(255,255,255,0.9)', borderBottom: `1px solid ${BORDER_COLOR}`, backdropFilter: 'blur(8px)' }}>
          <div className="max-w-[1200px] mx-auto px-4 py-3">
            <div className="flex items-center gap-3 animate-pulse">
              <div className="w-8 h-8 rounded-md bg-gray-200" />
              <div className="h-5 bg-gray-200 rounded w-32" />
              <div className="ml-auto h-9 bg-gray-200 rounded-md w-28" />
            </div>
          </div>
        </div>
        <div className="max-w-[1200px] mx-auto px-4 py-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        </div>
      </div>
    );
  }

  // Error state with retry
  if (error && channels.length === 0) {
    return (
      <div className="min-h-full pb-20" style={{ background: '#F9FAFB' }}>
        <div className="max-w-[1200px] mx-auto px-4 py-16 text-center">
          <div className="w-14 h-14 rounded-lg flex items-center justify-center mx-auto mb-4" style={{ background: '#FEE2E2' }}>
            <AlertTriangle size={24} style={{ color: ERROR_RED }} />
          </div>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: TEXT_PRIMARY, marginBottom: 4 }}>
            Failed to load integrations
          </h3>
          <p style={{ fontSize: 14, color: TEXT_SECONDARY, marginBottom: 16 }}>
            {error}
          </p>
          <button
            onClick={handleRetry}
            className="px-4 py-2 rounded-md text-sm font-semibold text-white transition-colors flex items-center gap-2 mx-auto outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            style={{ background: BRAND_BLUE }}
          >
            <RefreshCw size={14} /> Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Skip Link for Accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-slate-900 focus:text-white focus:rounded-md focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
      >
        Skip to main content
      </a>

    <div className="min-h-full pb-20" style={{ background: '#F9FAFB' }}>
      {/* Sticky Header */}
      <header className="sticky top-0 z-30" style={{ background: 'rgba(255,255,255,0.9)', borderBottom: `1px solid ${BORDER_COLOR}`, backdropFilter: 'blur(8px)' }}>
        <div className="max-w-[1200px] mx-auto px-4 py-3">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: TEXT_PRIMARY }} aria-hidden="true">
              <Zap size={16} className="text-white" />
            </div>
            <h1 className="hidden sm:block" style={{ fontSize: 18, fontWeight: 700, color: TEXT_PRIMARY }}>Integrations Marketplace</h1>

            <div className="flex-1 max-w-md">
              <div className="relative">
                <label htmlFor="search-input" className="sr-only">Search platforms</label>
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: TEXT_TERTIARY }} aria-hidden="true" />
                <input
                  id="search-input"
                  type="text"
                  placeholder="Search platforms..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-md border text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                  style={{ borderColor: BORDER_COLOR, background: BG_WHITE, color: TEXT_PRIMARY }}
                />
              </div>
            </div>

            {/* Progress indicator */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <div className="hidden sm:block text-right">
                <div style={{ fontSize: 12, color: TEXT_SECONDARY }}>
                  {totalConnected}/14 connected
                </div>
                <div style={{ fontSize: 11, color: TEXT_TERTIARY }}>
                  {progressPercentage}% complete
                </div>
              </div>
              <div className="w-12 h-12 relative" role="progressbar" aria-valuenow={progressPercentage} aria-valuemin={0} aria-valuemax={100} aria-label="Connection progress">
                <svg className="w-full h-full transform -rotate-90" aria-hidden="true">
                  <circle
                    cx="24"
                    cy="24"
                    r="20"
                    stroke={BORDER_COLOR}
                    strokeWidth="4"
                    fill="none"
                  />
                  <circle
                    cx="24"
                    cy="24"
                    r="20"
                    stroke={BRAND_BLUE}
                    strokeWidth="4"
                    fill="none"
                    strokeDasharray={`${progressPercentage * 1.26} 126`}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold" style={{ color: TEXT_PRIMARY }}>
                  {progressPercentage}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" className="max-w-[1200px] mx-auto px-4 pt-6">
        {/* Filter & Category Bar */}
        <nav aria-label="Filter categories" className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
          {/* Category pills */}
          <ul className="flex items-center gap-2 flex-wrap" role="tablist">
            {CHANNEL_CATEGORIES.map((cat) => {
              const isActive = activeCategory === cat.id;
              return (
                <li key={cat.id} role="presentation">
                  <button
                    role="tab"
                    aria-selected={isActive}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setActiveCategory(cat.id)}
                    className="px-4 py-2 rounded-md text-sm font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                    style={{
                      background: isActive ? BRAND_BLUE : BG_WHITE,
                      color: isActive ? '#fff' : TEXT_SECONDARY,
                      border: isActive ? 'none' : `1px solid ${BORDER_COLOR}`,
                    }}
                  >
                    {cat.label}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Results count */}
          <span style={{ fontSize: 13, color: TEXT_SECONDARY }}>
            {filteredChannels.length} result{filteredChannels.length !== 1 ? 's' : ''}
          </span>
        </nav>

        {/* Grid */}
        {filteredChannels.length === 0 ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-16">
            <div className="w-14 h-14 rounded-lg flex items-center justify-center mx-auto mb-4" style={{ background: '#F3F4F6' }}>
              <Search size={24} style={{ color: TEXT_TERTIARY }} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: TEXT_PRIMARY, marginBottom: 4 }}>No integrations found</h3>
            <p style={{ fontSize: 14, color: TEXT_SECONDARY, marginBottom: 16 }}>
              {searchQuery || activeCategory !== 'all' ? 'Try adjusting your search or filters.' : 'No platforms available.'}
            </p>
            {(searchQuery || activeCategory !== 'all') && (
              <button
                onClick={() => { setSearchQuery(''); setActiveCategory('all'); }}
                className="px-4 py-2 rounded-md text-sm font-semibold text-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                style={{ background: TEXT_PRIMARY }}
              >
                Clear filters
              </button>
            )}
          </motion.div>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 list-none p-0 m-0" role="list">
            <AnimatePresence mode="popLayout">
              {filteredChannels.map((channel, idx) => (
                <li key={channel.code} className="m-0 p-0" role="listitem">
                  <GridCard
                    channel={channel}
                    summary={summaries[channel.code]}
                    onConnect={() => { setSelectedChannel(channel); setShowConnectModal(true); }}
                    index={idx}
                  />
                </li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </main>

      {/* Connect Modal */}
      <ConnectModal
        open={showConnectModal}
        channel={selectedChannel}
        onClose={() => { setShowConnectModal(false); setSelectedChannel(null); }}
        onConnect={handleConnect}
        isLoading={connecting}
      />
    </div>
    </>
  );
}
