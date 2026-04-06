import { useState, useEffect, useCallback, useRef } from 'react';
import { Brain, Send, Loader2, Cpu, Zap } from 'lucide-react';
import api from '../../services/api';
import type { ZeronTask, ZeronUsage } from '../../types';
import Button from '../ui/Button';
import { Card, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

export default function AIChat() {
  const [prompt, setPrompt] = useState('');
  const [taskType, setTaskType] = useState('general');
  const [tasks, setTasks] = useState<ZeronTask[]>([]);
  const [usage, setUsage] = useState<ZeronUsage | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();
  const bottomRef = useRef<HTMLDivElement>(null);

  const fetchUsage = useCallback(async () => {
    try {
      const data = await api.zeron.getUsage();
      setUsage(data);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchUsage(); }, [fetchUsage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [tasks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setSubmitting(true);
    try {
      const task = await api.zeron.submitTask({ task_type: taskType, prompt: prompt.trim() });
      setTasks((prev) => [...prev, task]);
      setPrompt('');
      fetchUsage();
    } catch {
      toast.error('Failed to submit task to Zeron AI');
    } finally {
      setSubmitting(false);
    }
  };

  const usagePercent = usage ? Math.round((usage.monthly_used / usage.monthly_limit) * 100) : 0;

  return (
    <div className="animate-fade-in space-y-6 flex flex-col h-[calc(100vh-8rem)]">
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Brain className="h-6 w-6 text-primary-600" />
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Zeron AI</h2>
            <p className="text-sm text-slate-500">AI-powered assistant for your operations</p>
          </div>
        </div>
        {usage && (
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <p className="text-slate-500">Today: {usage.tasks_today} tasks | {usage.tokens_today.toLocaleString()} tokens</p>
              <div className="flex items-center gap-2 mt-1">
                <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${usagePercent > 80 ? 'bg-red-500' : 'bg-primary-500'}`} style={{ width: `${Math.min(usagePercent, 100)}%` }} />
                </div>
                <span className="text-xs text-slate-500">{usagePercent}% monthly</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {usage && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
          <Card><CardBody className="p-3 text-center">
            <p className="text-xl font-bold text-slate-900">{usage.total_tasks}</p>
            <p className="text-xs text-slate-500">Total Tasks</p>
          </CardBody></Card>
          <Card><CardBody className="p-3 text-center">
            <p className="text-xl font-bold text-slate-900">{usage.total_tokens.toLocaleString()}</p>
            <p className="text-xs text-slate-500">Total Tokens</p>
          </CardBody></Card>
          <Card><CardBody className="p-3 text-center">
            <p className="text-xl font-bold text-slate-900">{usage.tasks_today}</p>
            <p className="text-xs text-slate-500">Tasks Today</p>
          </CardBody></Card>
          <Card><CardBody className="p-3 text-center">
            <p className="text-xl font-bold text-slate-900">{usage.monthly_used.toLocaleString()} / {usage.monthly_limit.toLocaleString()}</p>
            <p className="text-xs text-slate-500">Monthly Usage</p>
          </CardBody></Card>
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-4 min-h-0">
        {tasks.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-slate-400">
            <Brain className="h-16 w-16 mb-4 text-slate-200" />
            <p className="text-lg font-medium">Ask Zeron anything</p>
            <p className="text-sm mt-1">Get AI-powered insights about your orders, inventory, and operations</p>
            <div className="flex flex-wrap gap-2 mt-6 max-w-lg justify-center">
              {['Analyze today\'s order trends', 'Suggest slow-moving inventory actions', 'Draft a promotional SMS', 'Summarize pending returns'].map((s) => (
                <button
                  key={s}
                  onClick={() => setPrompt(s)}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {tasks.map((task) => (
          <div key={task.id} className="space-y-3">
            <div className="flex justify-end">
              <div className="bg-primary-600 text-white rounded-2xl rounded-br-md px-4 py-2.5 max-w-lg text-sm">
                {task.prompt}
              </div>
            </div>
            <div className="flex justify-start">
              <div className="bg-slate-100 rounded-2xl rounded-bl-md px-4 py-2.5 max-w-lg text-sm text-slate-700">
                {task.status === 'COMPLETED' && task.result ? (
                  <div>
                    <pre className="whitespace-pre-wrap font-sans">{typeof task.result === 'string' ? task.result : JSON.stringify(task.result, null, 2)}</pre>
                    <div className="flex items-center gap-2 mt-2 text-xs text-slate-400">
                      <Cpu className="h-3 w-3" />
                      <span>{task.tokens_used} tokens</span>
                    </div>
                  </div>
                ) : task.status === 'FAILED' ? (
                  <p className="text-red-600">Task failed. Please try again.</p>
                ) : (
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Processing...</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="shrink-0 flex items-end gap-3 border-t border-slate-100 pt-4">
        <select
          value={taskType}
          onChange={(e) => setTaskType(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white"
        >
          <option value="general">General</option>
          <option value="analytics">Analytics</option>
          <option value="content">Content</option>
          <option value="recommendation">Recommendation</option>
        </select>
        <div className="flex-1">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask Zeron AI..."
            rows={2}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit(e); } }}
          />
        </div>
        <Button type="submit" loading={submitting} icon={<Send className="h-4 w-4" />} disabled={!prompt.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
