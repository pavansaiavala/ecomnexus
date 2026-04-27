import { useState, useEffect, useCallback } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap,
  useNodesState, useEdgesState, addEdge,
  type Node, type Edge, type Connection, type OnConnect,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import StatusNode from '../../components/flow/StatusNode';
import StatusEditPanel from '../../components/flow/StatusEditPanel';
import TransitionEditPanel from '../../components/flow/TransitionEditPanel';
import FlowPropertiesPanel from '../../components/flow/FlowPropertiesPanel';
import StatusLibrary from '../../components/flow/StatusLibrary';
import FlowTestModal from '../../components/flow/FlowTestModal';

const nodeTypes = { statusNode: StatusNode };

interface FlowData {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  is_default: boolean;
  statuses: FlowStatusT[];
  transitions: FlowTransitionT[];
}

export interface FlowStatusT {
  id: string;
  code: string;
  label: string;
  description: string;
  status_type: 'INITIAL' | 'ACTIVE' | 'TERMINAL_SUCCESS' | 'TERMINAL_FAIL' | 'WAITING';
  color: string;
  sla_hours: number | null;
  sla_warning_hours: number | null;
  allowed_actions: any[];
  auto_notify: boolean;
  notification_template_code: string;
  position_x: number;
  position_y: number;
}

export interface FlowTransitionT {
  id: string;
  from_status_id: string;
  to_status_id: string;
  label: string;
  role_required: string;
  requires_note: boolean;
  requires_reason: boolean;
  reason_choices: string[];
  trigger_workflow_event: string;
}

export default function FlowBuilder({ flowId, onBack }: { flowId: string; onBack: () => void }) {
  const { success, error: showError } = useToast();
  const [flow, setFlow] = useState<FlowData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<any>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [showTestModal, setShowTestModal] = useState(false);

  // Load flow
  useEffect(() => {
    api.flows.get(flowId).then((data: FlowData) => {
      setFlow(data);

      const initialNodes: Node[] = (data.statuses || []).map(s => ({
        id: s.id,
        type: 'statusNode',
        position: { x: s.position_x ?? 100, y: s.position_y ?? 100 },
        data: {
          label: s.label,
          code: s.code,
          status_type: s.status_type,
          color: s.color,
          sla_hours: s.sla_hours,
        },
      }));
      setNodes(initialNodes);

      const initialEdges: Edge[] = (data.transitions || []).map(t => ({
        id: t.id,
        source: t.from_status_id,
        target: t.to_status_id,
        label: t.label,
        type: 'smoothstep',
        markerEnd: { type: MarkerType.ArrowClosed, color: '#6b7280' },
        labelStyle: { fill: '#374151', fontWeight: 600, fontSize: 11 },
        labelBgStyle: { fill: '#fff' },
        labelBgPadding: [6, 4] as [number, number],
      }));
      setEdges(initialEdges);

      setLoading(false);
    }).catch(() => {
      showError('Failed to load flow');
      onBack();
    });
  }, [flowId, onBack, setNodes, setEdges, showError]);

  const markDirty = useCallback(() => setDirty(true), []);

  // Create transition when edge drawn
  const onConnect: OnConnect = useCallback(async (connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;

    try {
      const newTransition = await api.flows.createTransition(flowId, {
        from_status_id: connection.source,
        to_status_id:   connection.target,
        label: 'Transition',
      });

      const newEdge: Edge = {
        id: newTransition.id,
        source: connection.source,
        target: connection.target,
        label: 'Transition',
        type: 'smoothstep',
        markerEnd: { type: MarkerType.ArrowClosed, color: '#6b7280' },
      };
      setEdges(eds => addEdge(newEdge, eds));
      setSelectedEdgeId(newTransition.id);
    } catch {
      showError('Failed to create transition');
    }
  }, [flowId, setEdges, showError]);

  const onNodeClick = useCallback((_: any, node: Node) => {
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  }, []);

  const onEdgeClick = useCallback((_: any, edge: Edge) => {
    setSelectedEdgeId(edge.id);
    setSelectedNodeId(null);
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  }, []);

  // Drop new status from library
  const onDrop = useCallback(async (event: React.DragEvent) => {
    event.preventDefault();
    const statusType = event.dataTransfer.getData('application/reactflow/type');
    if (!statusType) return;

    const bounds = (event.target as HTMLElement).getBoundingClientRect();
    const position = {
      x: event.clientX - bounds.left - 90,
      y: event.clientY - bounds.top - 40,
    };

    try {
      const newStatus = await api.flows.createStatus(flowId, {
        code: `STATUS_${Date.now()}`,
        label: 'New Status',
        status_type: statusType,
        color: statusType === 'INITIAL' ? '#22c55e'
             : statusType === 'TERMINAL_SUCCESS' ? '#15803d'
             : statusType === 'TERMINAL_FAIL' ? '#ef4444'
             : statusType === 'WAITING' ? '#eab308'
             : '#6b7280',
        position_x: position.x,
        position_y: position.y,
      });

      const newNode: Node = {
        id: newStatus.id,
        type: 'statusNode',
        position,
        data: {
          label: newStatus.label,
          code: newStatus.code,
          status_type: newStatus.status_type,
          color: newStatus.color,
        },
      };
      setNodes(nds => [...nds, newNode]);
      setSelectedNodeId(newStatus.id);
    } catch {
      showError('Failed to create status');
    }
  }, [flowId, setNodes, showError]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  // Save only node positions (transitions/statuses auto-save on edit)
  const savePositions = async () => {
    if (!flow) return;
    setSaving(true);
    try {
      await Promise.all(nodes.map(n =>
        api.flows.updateStatus(flow.id, n.id, {
          position_x: Math.round(n.position.x),
          position_y: Math.round(n.position.y),
        })
      ));
      success('Layout saved');
      setDirty(false);
    } catch {
      showError('Save failed');
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (!flow) return;
    const initialCount = nodes.filter(n => n.data.status_type === 'INITIAL').length;
    const terminalCount = nodes.filter(n =>
      n.data.status_type === 'TERMINAL_SUCCESS' || n.data.status_type === 'TERMINAL_FAIL'
    ).length;

    if (initialCount === 0) { showError('Flow needs at least one INITIAL status'); return; }
    if (terminalCount === 0) { showError('Flow needs at least one TERMINAL status'); return; }
    if (initialCount > 1) { showError('Flow can only have one INITIAL status'); return; }

    try {
      await api.flows.publish(flow.id);
      success('Flow published — new orders can now use this flow');
      setFlow({ ...flow, is_active: true });
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Publish failed');
    }
  };

  // Update node when edited via StatusEditPanel
  const handleStatusUpdate = useCallback((statusId: string, updates: Partial<FlowStatusT>) => {
    setNodes(nds => nds.map(n => n.id === statusId
      ? { ...n, data: { ...n.data, ...updates } }
      : n
    ));
  }, [setNodes]);

  const handleStatusDelete = useCallback(async (statusId: string) => {
    if (!confirm('Delete this status? All transitions connected to it will also be removed.')) return;
    if (!flow) return;
    try {
      await api.flows.deleteStatus(flow.id, statusId);
      setNodes(nds => nds.filter(n => n.id !== statusId));
      setEdges(eds => eds.filter(e => e.source !== statusId && e.target !== statusId));
      setSelectedNodeId(null);
      success('Status deleted');
    } catch {
      showError('Delete failed');
    }
  }, [flow, setNodes, setEdges, success, showError]);

  const handleTransitionUpdate = useCallback((tId: string, updates: any) => {
    setEdges(eds => eds.map(e => e.id === tId
      ? { ...e, label: updates.label ?? e.label }
      : e
    ));
  }, [setEdges]);

  const handleTransitionDelete = useCallback(async (tId: string) => {
    if (!confirm('Delete this transition?')) return;
    if (!flow) return;
    try {
      await api.flows.deleteTransition(flow.id, tId);
      setEdges(eds => eds.filter(e => e.id !== tId));
      setSelectedEdgeId(null);
      success('Transition deleted');
    } catch {
      showError('Delete failed');
    }
  }, [flow, setEdges, success, showError]);

  if (loading || !flow) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Loading flow...</div>;
  }

  const selectedNode  = nodes.find(n => n.id === selectedNodeId);
  const selectedEdge  = edges.find(e => e.id === selectedEdgeId);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--cream)' }}>
      {/* Top toolbar */}
      <div style={{
        padding: '12px 20px', background: 'var(--bg)',
        borderBottom: '1px solid var(--cream3)',
        display: 'flex', alignItems: 'center', gap: '12px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
      }}>
        <button onClick={onBack}
          style={{ padding: '6px 12px', background: 'none', border: '1px solid var(--cream3)',
            borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >← Back to Flows</button>
        
        <div style={{ height: '24px', width: '1px', background: 'var(--cream3)' }} />
        
        <div>
          <div style={{ fontSize: '15px', fontWeight: 700 }}>{flow.name}</div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            {nodes.length} status{nodes.length !== 1 ? 'es' : ''} · {edges.length} transition{edges.length !== 1 ? 's' : ''}
            {dirty && <span style={{ color: 'var(--amber)', marginLeft: '8px' }}>• Unsaved changes</span>}
          </div>
        </div>

        <div style={{ flex: 1 }} />

        <span style={{
          padding: '3px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: 700,
          background: flow.is_active ? 'rgba(34,197,94,0.1)' : 'rgba(107,114,128,0.1)',
          color: flow.is_active ? '#15803d' : '#374151',
        }}>{flow.is_active ? 'PUBLISHED' : 'DRAFT'}</span>

        <button onClick={savePositions} disabled={saving || !dirty}
          style={{ padding: '8px 14px', background: 'var(--bg)', border: '1px solid var(--cream3)',
            borderRadius: '6px', fontSize: '12px', fontWeight: 600,
            cursor: (saving || !dirty) ? 'not-allowed' : 'pointer',
            opacity: (saving || !dirty) ? 0.5 : 1 }}
        >{saving ? 'Saving...' : 'Save Layout'}</button>

        <button
          onClick={() => setShowTestModal(true)}
          style={{ padding: '8px 14px', background: 'var(--bg)', border: '1px solid var(--cream3)',
            borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >Test</button>

        <button onClick={publish}
          style={{ padding: '8px 14px', background: 'var(--purple)', color: '#fff',
            border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >{flow.is_active ? 'Republish' : 'Publish'}</button>
      </div>

      {/* Main layout: library | canvas | properties */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Left: Status Library */}
        <StatusLibrary />

        {/* Center: Canvas */}
        <div style={{ flex: 1, position: 'relative' }} onDrop={onDrop} onDragOver={onDragOver}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={(changes) => {
              onNodesChange(changes);
              if (changes.some(c => c.type === 'position' && 'dragging' in c && c.dragging === false)) {
                markDirty();
              }
            }}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onEdgeClick={onEdgeClick}
            onPaneClick={onPaneClick}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.2 }}
          >
            <Background color="#e4dfd7" gap={20} />
            <Controls />
            <MiniMap pannable zoomable nodeColor={(n: any) => n.data?.color ?? '#6b7280'} />
          </ReactFlow>
        </div>

        {/* Right: Properties Panel */}
        <div style={{
          width: '340px', background: 'var(--bg)',
          borderLeft: '1px solid var(--cream3)',
          overflow: 'auto',
        }}>
          {selectedNode ? (
            <StatusEditPanel
              flowId={flow.id}
              statusId={selectedNode.id}
              onUpdate={handleStatusUpdate}
              onDelete={() => handleStatusDelete(selectedNode.id)}
            />
          ) : selectedEdge ? (
            <TransitionEditPanel
              flowId={flow.id}
              transitionId={selectedEdge.id}
              onUpdate={handleTransitionUpdate}
              onDelete={() => handleTransitionDelete(selectedEdge.id)}
            />
          ) : (
            <FlowPropertiesPanel
              flow={flow}
              onUpdate={(updates) => setFlow({ ...flow, ...updates })}
            />
          )}
        </div>
      </div>

      {showTestModal && (
        <FlowTestModal
          flowId={flow.id}
          flowName={flow.name}
          onClose={() => setShowTestModal(false)}
        />
      )}
    </div>
  );
}
