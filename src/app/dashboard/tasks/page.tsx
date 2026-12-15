'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckSquare, Circle, Clock, Plus, Trash2 } from 'lucide-react';

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  dueDate: string | null;
  contact?: { id: string; name: string } | null;
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/crm/tasks?limit=100');
      if (!res.ok) throw new Error('Failed to load tasks');
      setTasks((await res.json()) as Task[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load tasks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      try {
        const res = await fetch('/api/crm/tasks?limit=100');
        if (!res.ok) throw new Error('Failed to load tasks');
        const data = (await res.json()) as Task[];
        if (!cancelled) setTasks(data);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load tasks');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/crm/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          ...(dueDate ? { dueDate: new Date(dueDate).toISOString() } : {}),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || 'Failed to create task');
      }
      setTitle('');
      setDueDate('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task');
    } finally {
      setCreating(false);
    }
  };

  const updateStatus = async (task: Task, status: Task['status']) => {
    const prev = tasks;
    setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, status } : t)));
    const res = await fetch('/api/crm/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id, status }),
    });
    if (!res.ok) setTasks(prev);
  };

  const remove = async (task: Task) => {
    const prev = tasks;
    setTasks((ts) => ts.filter((t) => t.id !== task.id));
    const res = await fetch(`/api/crm/tasks?id=${task.id}`, { method: 'DELETE' });
    if (!res.ok) setTasks(prev);
  };

  const isOverdue = (t: Task) =>
    t.status !== 'COMPLETED' && t.dueDate && new Date(t.dueDate) < new Date();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Tasks</h1>
        <p className="text-zinc-400 text-sm mt-1">Follow-ups created by you, automations, and the AI agent.</p>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-500/20 bg-red-500/5 text-red-400 text-xs font-medium">{error}</div>
      )}

      <form
        onSubmit={create}
        className="flex flex-wrap gap-3 items-end p-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 backdrop-blur"
      >
        <div className="flex-1 min-w-56">
          <label htmlFor="task-title" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">New task</label>
          <input
            id="task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="Follow up with lead…"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label htmlFor="task-due" className="block text-zinc-400 text-xs font-semibold uppercase tracking-wider mb-2">Due</label>
          <input
            id="task-due"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 text-zinc-200 text-sm focus:outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 py-2.5 px-4 bg-gradient-to-r from-blue-500 to-indigo-600 text-white text-sm font-semibold rounded-lg disabled:opacity-60"
        >
          <Plus className="w-4 h-4" /> Add task
        </button>
      </form>

      {loading ? (
        <p className="text-zinc-400 text-sm">Loading tasks…</p>
      ) : tasks.length === 0 ? (
        <div className="p-10 text-center rounded-2xl border border-dashed border-zinc-800 text-zinc-500 text-sm">
          No tasks yet. Create one above, or ask the AI agent to create one.
        </div>
      ) : (
        <ul className="space-y-3">
          {tasks.map((task) => (
            <li
              key={task.id}
              className="flex items-start gap-3 p-4 rounded-xl border border-zinc-800 bg-zinc-900/40 backdrop-blur"
            >
              <button
                type="button"
                aria-label={task.status === 'COMPLETED' ? 'Reopen task' : 'Complete task'}
                onClick={() => void updateStatus(task, task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED')}
                className="mt-0.5 text-zinc-400 hover:text-emerald-400"
              >
                {task.status === 'COMPLETED' ? (
                  <CheckSquare className="w-5 h-5 text-emerald-400" />
                ) : (
                  <Circle className="w-5 h-5" />
                )}
              </button>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium ${task.status === 'COMPLETED' ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}>
                  {task.title}
                </p>
                {task.description && <p className="text-xs text-zinc-500 mt-1 whitespace-pre-line">{task.description}</p>}
                <p className="text-xs text-zinc-500 mt-2 flex items-center gap-3 flex-wrap">
                  <span className="uppercase">{task.status.replace('_', ' ')}</span>
                  {task.contact && <span>Contact: {task.contact.name}</span>}
                  {task.dueDate && (
                    <span className={`inline-flex items-center gap-1 ${isOverdue(task) ? 'text-red-400 font-semibold' : ''}`}>
                      <Clock className="w-3 h-3" />
                      {isOverdue(task) ? 'Overdue · ' : 'Due '}
                      {new Date(task.dueDate).toLocaleDateString()}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-label="Delete task"
                onClick={() => void remove(task)}
                className="text-zinc-500 hover:text-red-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
