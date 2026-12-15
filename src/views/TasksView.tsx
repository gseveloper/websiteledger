import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Columns,
  Edit3,
  List,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useErpData } from '../context/ErpDataContext';
import {
  createWebsiteTask,
  deleteWebsiteTask,
  updateWebsiteTask,
} from '../lib/erpService';
import { formatDuration } from '../lib/khataEngine';
import {
  canEditTasks,
  isAdminRole,
  type TaskPriority,
  type TaskStatus,
  type WebsiteTask,
} from '../types/erp';

interface TasksViewProps {
  openCreateModalSignal: number;
  onGoToTimeTracker: () => void;
}

const TASK_CATEGORIES = [
  'SEO',
  'Content',
  'Technical',
  'Design',
  'Monetization',
  'Maintenance',
];

const STATUS_COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'review', label: 'In Review' },
  { id: 'done', label: 'Done' },
];

export function TasksView({
  openCreateModalSignal,
  onGoToTimeTracker,
}: TasksViewProps) {
  const { account } = useAuth();
  const { websites, tasks, members, startTimer, refreshData } = useErpData();

  const canWriteTasks = canEditTasks(account?.role);
  const isAdmin = isAdminRole(account?.role);

  const [layoutMode, setLayoutMode] = useState<'list' | 'board'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterWebsiteId, setFilterWebsiteId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WebsiteTask | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    websiteId: '',
    title: '',
    description: '',
    category: 'SEO',
    priority: 'medium' as TaskPriority,
    status: 'todo' as TaskStatus,
    assigneeUid: '',
    dueDate: '',
    estimatedMinutes: 60,
  });

  useEffect(() => {
    if (openCreateModalSignal > 0 && canWriteTasks) {
      setEditingTask(null);
      setForm({
        websiteId: websites[0]?.id || '',
        title: '',
        description: '',
        category: 'SEO',
        priority: 'medium',
        status: 'todo',
        assigneeUid: account?.uid || '',
        dueDate: '',
        estimatedMinutes: 60,
      });
      setFormError(null);
      setModalOpen(true);
    }
  }, [openCreateModalSignal, canWriteTasks, websites, account?.uid]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (filterWebsiteId !== 'all' && t.websiteId !== filterWebsiteId) return false;
      if (filterStatus !== 'all' && t.status !== filterStatus) return false;
      if (filterPriority !== 'all' && t.priority !== filterPriority) return false;
      if (q) {
        const hay = `${t.title} ${t.description} ${t.websiteName} ${t.assigneeName} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, filterWebsiteId, filterStatus, filterPriority, searchQuery]);

  const openEdit = (task: WebsiteTask) => {
    setEditingTask(task);
    setForm({
      websiteId: task.websiteId,
      title: task.title,
      description: task.description,
      category: task.category,
      priority: task.priority,
      status: task.status,
      assigneeUid: task.assigneeUid,
      dueDate: task.dueDate,
      estimatedMinutes: task.estimatedMinutes,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const site = websites.find((w) => w.id === form.websiteId);
    if (!editingTask && !site) {
      setFormError('Please select a website first (create a website if none exist).');
      return;
    }

    const assignee = members.find((m) => m.uid === form.assigneeUid);
    setSaving(true);
    setFormError(null);
    try {
      if (editingTask) {
        await updateWebsiteTask(editingTask.id, {
          title: form.title,
          description: form.description,
          category: form.category,
          priority: form.priority,
          status: form.status,
          assigneeUid: assignee?.uid || '',
          assigneeName: assignee?.displayName || 'Unassigned',
          dueDate: form.dueDate,
          estimatedMinutes: form.estimatedMinutes,
        });
      } else if (site) {
        await createWebsiteTask({
          websiteId: site.id,
          websiteName: site.name,
          title: form.title,
          description: form.description,
          category: form.category,
          priority: form.priority,
          status: form.status,
          assigneeUid: assignee?.uid || '',
          assigneeName: assignee?.displayName || 'Unassigned',
          dueDate: form.dueDate,
          estimatedMinutes: form.estimatedMinutes,
        });
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (task: WebsiteTask, nextStatus: TaskStatus) => {
    if (!canWriteTasks) return;
    if (task.status === 'done' && !isAdmin) return;
    await updateWebsiteTask(task.id, { status: nextStatus });
    await refreshData();
  };

  const priorityColor = (p: TaskPriority) => {
    if (p === 'urgent') return 'text-red-600 dark:text-red-400 font-semibold';
    if (p === 'high') return 'text-amber-600 dark:text-amber-400 font-medium';
    if (p === 'medium') return 'text-slate-700 dark:text-slate-300';
    return 'text-slate-500';
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              className="pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg w-48 focus:outline-none focus:border-teal-600"
            />
          </div>
          <select
            value={filterWebsiteId}
            onChange={(e) => setFilterWebsiteId(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">All Websites</option>
            {websites.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">All Statuses</option>
            {STATUS_COLUMNS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            value={filterPriority}
            onChange={(e) => setFilterPriority(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setLayoutMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              layoutMode === 'list'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('board')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              layoutMode === 'board'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Columns className="w-3.5 h-3.5" />
            Board
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
          <CheckSquare className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700" />
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {tasks.length === 0 ? 'No tasks assigned yet' : 'No tasks match your current filter'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Assign SEO audits, content publishing, speed optimization, or monetization tasks per website and track hours against each task.
          </p>
          {canWriteTasks && websites.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setForm({
                  websiteId: websites[0].id,
                  title: '',
                  description: '',
                  category: 'SEO',
                  priority: 'medium',
                  status: 'todo',
                  assigneeUid: account?.uid || '',
                  dueDate: '',
                  estimatedMinutes: 60,
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Create First Task
            </button>
          )}
        </div>
      ) : layoutMode === 'list' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Task & Website</th>
                  <th className="py-3 px-4">Assignee</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Time</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredTasks.map((task) => {
                  const locked = task.status === 'done' && !isAdmin;
                  return (
                    <tr key={task.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-6">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {task.title}
                        </div>
                        <div className="text-slate-500">
                          {task.websiteName} · {task.category}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
                        {task.assigneeName}
                      </td>
                      <td className={`py-3.5 px-4 capitalize ${priorityColor(task.priority)}`}>
                        {task.priority}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {task.dueDate || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          disabled={!canWriteTasks || locked}
                          value={task.status}
                          onChange={(e) => void handleQuickStatus(task, e.target.value as TaskStatus)}
                          className="px-2.5 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md disabled:opacity-60"
                        >
                          {STATUS_COLUMNS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatDuration(task.loggedMinutes)} / {formatDuration(task.estimatedMinutes)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              startTimer({
                                websiteId: task.websiteId,
                                websiteName: task.websiteName,
                                taskId: task.id,
                                taskTitle: task.title,
                                workSummary: task.title,
                              });
                              onGoToTimeTracker();
                            }}
                            title="Start timer on this task"
                            className="p-1.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 rounded-md"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          {canWriteTasks && !locked && (
                            <button
                              type="button"
                              onClick={() => openEdit(task)}
                              title="Edit task"
                              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteWebsiteTask(task.id);
                                await refreshData();
                              }}
                              title="Delete task"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {STATUS_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                className="bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>{col.label}</span>
                  <span className="font-mono tabular-nums text-slate-500">{colTasks.length}</span>
                </div>
                <div className="space-y-3">
                  {colTasks.map((task) => {
                    const locked = task.status === 'done' && !isAdmin;
                    return (
                      <div
                        key={task.id}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2.5"
                      >
                        <div className="text-xs text-slate-500 truncate">
                          {task.websiteName} · {task.category}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {task.title}
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className={`capitalize ${priorityColor(task.priority)}`}>
                            {task.priority}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(task.loggedMinutes)}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 truncate">{task.assigneeName}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                startTimer({
                                  websiteId: task.websiteId,
                                  websiteName: task.websiteName,
                                  taskId: task.id,
                                  taskTitle: task.title,
                                  workSummary: task.title,
                                });
                                onGoToTimeTracker();
                              }}
                              className="p-1 text-slate-400 hover:text-teal-700"
                              title="Start timer"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            {canWriteTasks && !locked && (
                              <button
                                type="button"
                                onClick={() => openEdit(task)}
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                title="Edit task"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingTask ? 'Edit Website Task' : 'Create Website Task'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium">Website *</label>
                <select
                  required
                  disabled={Boolean(editingTask)}
                  value={form.websiteId}
                  onChange={(e) => setForm((f) => ({ ...f, websiteId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                >
                  <option value="">Select website...</option>
                  {websites.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.domain})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Task Title *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Publish 5 pillar articles & internal links"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as TaskPriority }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Assign To</label>
                  <select
                    value={form.assigneeUid}
                    onChange={(e) => setForm((f) => ({ ...f, assigneeUid: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">Unassigned</option>
                    {members
                      .filter((m) => m.status === 'active')
                      .map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.displayName}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {STATUS_COLUMNS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Due Date</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Estimated Minutes</label>
                  <input
                    type="number"
                    min="0"
                    value={form.estimatedMinutes}
                    onChange={(e) => setForm((f) => ({ ...f, estimatedMinutes: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Details / Instructions</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Describe exact deliverables for this website..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingTask ? 'Update Task' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
