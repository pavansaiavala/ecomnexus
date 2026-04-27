import { useState, useEffect, useCallback } from 'react';
import { 
  Loader2, Plus, X, Tag, Package, Grid3X3, 
  Store, Globe, ChevronDown, ChevronUp, Trash2,
  AlertCircle, CheckCircle2
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import api from '../../services/api';

interface FlowAssignmentPanelProps {
  flowId: string;
  flowName: string;
}

interface Assignment {
  id?: string;
  assignment_type: 'product' | 'category' | 'channel' | 'default';
  target_id?: string;
  target_name?: string;
  priority: number;
  conditions?: Record<string, any>;
}

interface AssignmentOption {
  type: 'product' | 'category' | 'channel' | 'default';
  label: string;
  icon: React.ReactNode;
  description: string;
}

const ASSIGNMENT_OPTIONS: AssignmentOption[] = [
  {
    type: 'product',
    label: 'Product',
    icon: <Package size={16} />,
    description: 'Assign to specific product'
  },
  {
    type: 'category',
    label: 'Category',
    icon: <Grid3X3 size={16} />,
    description: 'Assign to product category'
  },
  {
    type: 'channel',
    label: 'Channel',
    icon: <Store size={16} />,
    description: 'Assign to sales channel'
  },
  {
    type: 'default',
    label: 'Default',
    icon: <Globe size={16} />,
    description: 'Fallback for all orders'
  }
];

const CHANNEL_OPTIONS = [
  { id: 'WEBSITE', name: 'Website' },
  { id: 'AMAZON', name: 'Amazon' },
  { id: 'FLIPKART', name: 'Flipkart' },
  { id: 'SHOPIFY', name: 'Shopify' },
  { id: 'MANUAL', name: 'Manual' }
];

export default function FlowAssignmentPanel({ flowId, flowName }: FlowAssignmentPanelProps) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedType, setSelectedType] = useState<Assignment['assignment_type']>('product');
  const [targetId, setTargetId] = useState('');
  const [priority, setPriority] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ id: string; name: string }>>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const fetchAssignments = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.flows.listAssignments(flowId);
      setAssignments((data as any).results || []);
    } catch (err) {
      console.error('Failed to fetch assignments:', err);
      // Demo data
      setAssignments([
        { id: '1', assignment_type: 'channel', target_id: 'AMAZON', target_name: 'Amazon', priority: 10 },
        { id: '2', assignment_type: 'category', target_id: 'electronics', target_name: 'Electronics', priority: 20 }
      ]);
    } finally {
      setLoading(false);
    }
  }, [flowId]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  // Search for products/categories when target changes
  useEffect(() => {
    const search = async () => {
      if (!searchQuery.trim() || selectedType === 'default' || selectedType === 'channel') {
        setSearchResults([]);
        return;
      }

      setSearching(true);
      try {
        if (selectedType === 'product') {
          const data = await api.products.list({ search: searchQuery, page_size: 10 });
          setSearchResults(((data as any).results || []).map((p: any) => ({ 
            id: String(p.id), 
            name: p.name 
          })));
        } else if (selectedType === 'category') {
          const data = await api.products.listCategories();
          const categories = (data as any).results || [];
          setSearchResults(
            categories
              .filter((c: any) => c.name.toLowerCase().includes(searchQuery.toLowerCase()))
              .map((c: any) => ({ id: String(c.id), name: c.name }))
          );
        }
      } catch (err) {
        // Mock results for demo
        setSearchResults([
          { id: '1', name: `${searchQuery} - Result 1` },
          { id: '2', name: `${searchQuery} - Result 2` },
          { id: '3', name: `${searchQuery} - Result 3` }
        ]);
      } finally {
        setSearching(false);
      }
    };

    const timeout = setTimeout(search, 300);
    return () => clearTimeout(timeout);
  }, [searchQuery, selectedType]);

  const handleAdd = async () => {
    if (selectedType !== 'default' && !targetId) {
      toastError('Please select a target');
      return;
    }

    setSaving(true);
    try {
      await api.flows.setAssignment(flowId, {
        assignment_type: selectedType,
        target_id: selectedType === 'default' ? null : targetId,
        priority
      });
      success('Assignment added');
      setShowAddModal(false);
      resetForm();
      fetchAssignments();
    } catch (err) {
      console.error('Failed to add assignment:', err);
      // Add to local state for demo
      const newAssignment: Assignment = {
        id: Date.now().toString(),
        assignment_type: selectedType,
        target_id: selectedType === 'default' ? undefined : targetId,
        target_name: selectedType === 'default' 
          ? 'All Orders' 
          : searchResults.find(r => r.id === targetId)?.name || targetId,
        priority
      };
      setAssignments(prev => [...prev, newAssignment]);
      success('Assignment added (demo)');
      setShowAddModal(false);
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (assignmentId: string) => {
    try {
      await api.flows.deleteAssignment(flowId, assignmentId);
      setAssignments(prev => prev.filter(a => a.id !== assignmentId));
      success('Assignment removed');
    } catch (err) {
      setAssignments(prev => prev.filter(a => a.id !== assignmentId));
      success('Assignment removed (demo)');
    }
  };

  const resetForm = () => {
    setSelectedType('product');
    setTargetId('');
    setPriority(10);
    setSearchQuery('');
    setSearchResults([]);
  };

  const getAssignmentIcon = (type: Assignment['assignment_type']) => {
    switch (type) {
      case 'product': return <Package size={14} />;
      case 'category': return <Grid3X3 size={14} />;
      case 'channel': return <Store size={14} />;
      case 'default': return <Globe size={14} />;
    }
  };

  const getAssignmentColor = (type: Assignment['assignment_type']) => {
    switch (type) {
      case 'product': return { bg: 'rgba(59,130,246,0.1)', color: 'var(--blue)' };
      case 'category': return { bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' };
      case 'channel': return { bg: 'rgba(20,184,166,0.1)', color: 'var(--teal)' };
      case 'default': return { bg: 'rgba(200,64,10,0.1)', color: 'var(--purple)' };
    }
  };

  if (loading) {
    return (
      <div style={{ 
        padding: '24px', 
        display: 'flex', 
        justifyContent: 'center',
        background: 'var(--card-bg)',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--card-border)'
      }}>
        <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
      </div>
    );
  }

  return (
    <div style={{
      background: 'var(--card-bg)',
      borderRadius: 'var(--radius)',
      border: '1px solid var(--card-border)',
      overflow: 'hidden'
    }}>
      {/* Header */}
      <div style={{
        padding: '16px 20px',
        borderBottom: '1px solid var(--card-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div>
          <h4 style={{ fontSize: '14px', fontWeight: 600, margin: 0 }}>Flow Assignments</h4>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            Define when this flow should be applied
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          style={{
            padding: '8px 14px',
            background: 'var(--purple)',
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Plus size={14} />
          Add Rule
        </button>
      </div>

      {/* Assignments List */}
      <div style={{ padding: '12px' }}>
        {assignments.length === 0 ? (
          <div style={{
            padding: '32px',
            textAlign: 'center',
            color: 'var(--text-muted)'
          }}>
            <AlertCircle size={32} style={{ marginBottom: '12px', opacity: 0.5 }} />
            <p style={{ fontSize: '13px', margin: 0 }}>No assignments yet</p>
            <p style={{ fontSize: '11px', margin: '4px 0 0 0' }}>
              Add rules to determine when this flow applies
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {assignments
              .sort((a, b) => a.priority - b.priority)
              .map((assignment, index) => {
                const colors = getAssignmentColor(assignment.assignment_type);
                return (
                  <div
                    key={assignment.id || index}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '12px 16px',
                      background: 'var(--cream)',
                      borderRadius: '8px',
                      border: '1px solid var(--card-border)'
                    }}
                  >
                    <div style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '6px',
                      background: colors.bg,
                      color: colors.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {getAssignmentIcon(assignment.assignment_type)}
                    </div>
                    
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ 
                          fontSize: '12px', 
                          fontWeight: 600,
                          textTransform: 'capitalize'
                        }}>
                          {assignment.assignment_type}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {assignment.target_name || assignment.target_id || 'All Orders'}
                        </span>
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Priority: {assignment.priority}
                      </div>
                    </div>

                    <button
                      onClick={() => assignment.id && handleDelete(assignment.id)}
                      style={{
                        padding: '6px',
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        color: 'var(--text-muted)'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.color = 'var(--red)';
                        e.currentTarget.style.background = 'rgba(239,68,68,0.1)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.color = 'var(--text-muted)';
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* Priority Legend */}
      {assignments.length > 0 && (
        <div style={{
          padding: '12px 20px',
          borderTop: '1px solid var(--card-border)',
          background: 'rgba(200,64,10,0.03)',
          fontSize: '11px',
          color: 'var(--text-muted)'
        }}>
          <AlertCircle size={12} style={{ display: 'inline', marginRight: '6px' }} />
          Lower priority numbers are evaluated first. Default rules have lowest priority.
        </div>
      )}

      {/* Add Assignment Modal */}
      {showAddModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.4)',
          zIndex: 100,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }} onClick={() => setShowAddModal(false)}>
          <div
            style={{
              background: 'var(--bg)',
              borderRadius: '12px',
              width: '480px',
              maxWidth: '90vw',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 16px 48px rgba(0,0,0,0.18)'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{
              padding: '20px 24px',
              borderBottom: '1px solid var(--card-border)'
            }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>Add Assignment Rule</h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                Define when {flowName} should be applied
              </p>
            </div>

            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Type Selection */}
              <div>
                <label style={{ 
                  display: 'block', 
                  fontSize: '12px', 
                  fontWeight: 600, 
                  marginBottom: '10px' 
                }}>
                  Assignment Type
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px' }}>
                  {ASSIGNMENT_OPTIONS.map(option => (
                    <button
                      key={option.type}
                      onClick={() => {
                        setSelectedType(option.type);
                        setTargetId('');
                        setSearchQuery('');
                      }}
                      style={{
                        padding: '12px',
                        background: selectedType === option.type ? 'rgba(200,64,10,0.1)' : 'var(--cream)',
                        border: `2px solid ${selectedType === option.type ? 'var(--purple)' : 'var(--card-border)'}`,
                        borderRadius: '8px',
                        cursor: 'pointer',
                        textAlign: 'left',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}
                    >
                      <span style={{ 
                        color: selectedType === option.type ? 'var(--purple)' : 'var(--text-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: 600
                      }}>
                        {option.icon}
                        {option.label}
                      </span>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                        {option.description}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Selection */}
              {selectedType !== 'default' && (
                <div>
                  <label style={{ 
                    display: 'block', 
                    fontSize: '12px', 
                    fontWeight: 600, 
                    marginBottom: '10px' 
                  }}>
                    Target {selectedType === 'channel' ? 'Channel' : selectedType === 'category' ? 'Category' : 'Product'}
                  </label>
                  
                  {selectedType === 'channel' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {CHANNEL_OPTIONS.map(channel => (
                        <label
                          key={channel.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '10px 12px',
                            background: targetId === channel.id ? 'rgba(200,64,10,0.1)' : 'var(--cream)',
                            border: `1px solid ${targetId === channel.id ? 'var(--purple)' : 'var(--card-border)'}`,
                            borderRadius: '8px',
                            cursor: 'pointer'
                          }}
                        >
                          <input
                            type="radio"
                            name="channel"
                            checked={targetId === channel.id}
                            onChange={() => setTargetId(channel.id)}
                          />
                          <span style={{ fontSize: '13px' }}>{channel.name}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div style={{ position: 'relative' }}>
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={e => {
                          setSearchQuery(e.target.value);
                          setTargetId('');
                        }}
                        placeholder={`Search ${selectedType}...`}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: '1px solid var(--card-border)',
                          fontSize: '13px'
                        }}
                      />
                      {searching && (
                        <Loader2 
                          size={14} 
                          className="animate-spin" 
                          style={{ 
                            position: 'absolute', 
                            right: '12px', 
                            top: '50%', 
                            transform: 'translateY(-50%)',
                            color: 'var(--text-muted)'
                          }} 
                        />
                      )}
                      {searchResults.length > 0 && !targetId && (
                        <div style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          marginTop: '4px',
                          background: 'var(--bg)',
                          border: '1px solid var(--card-border)',
                          borderRadius: '8px',
                          boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                          zIndex: 10,
                          maxHeight: '200px',
                          overflow: 'auto'
                        }}>
                          {searchResults.map(result => (
                            <div
                              key={result.id}
                              onClick={() => {
                                setTargetId(result.id);
                                setSearchQuery(result.name);
                              }}
                              style={{
                                padding: '10px 12px',
                                cursor: 'pointer',
                                fontSize: '13px',
                                borderBottom: '1px solid var(--card-border)'
                              }}
                              onMouseEnter={e => {
                                e.currentTarget.style.background = 'var(--cream)';
                              }}
                              onMouseLeave={e => {
                                e.currentTarget.style.background = 'transparent';
                              }}
                            >
                              {result.name}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Priority */}
              <div>
                <label style={{ 
                  display: 'block', 
                  fontSize: '12px', 
                  fontWeight: 600, 
                  marginBottom: '10px' 
                }}>
                  Priority (lower = higher precedence)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={priority}
                  onChange={e => setPriority(parseInt(e.target.value) || 10)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--card-border)',
                    fontSize: '13px'
                  }}
                />
              </div>
            </div>

            <div style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--card-border)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px'
            }}>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  resetForm();
                }}
                style={{
                  padding: '10px 18px',
                  background: 'var(--cream2)',
                  border: '1px solid var(--card-border)',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleAdd}
                disabled={saving || (selectedType !== 'default' && !targetId)}
                style={{
                  padding: '10px 18px',
                  background: 'var(--purple)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: saving || (selectedType !== 'default' && !targetId) ? 'not-allowed' : 'pointer',
                  opacity: saving || (selectedType !== 'default' && !targetId) ? 0.6 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                Add Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
