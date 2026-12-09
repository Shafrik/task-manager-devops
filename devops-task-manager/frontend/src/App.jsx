import { useEffect, useMemo, useState } from 'react';
import { Check, Circle, ClipboardList, Plus, Trash2, RefreshCw } from 'lucide-react';

const API = '/api/tasks/';
export default function App() {
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [filter, setFilter] = useState('ALL');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadTasks() {
    try { const r = await fetch(API); if (!r.ok) throw new Error('API request failed'); setTasks(await r.json()); setError(''); }
    catch { setError('Cannot reach the API. Check that the backend and database are running.'); }
  }
  useEffect(() => { loadTasks(); }, []);
  const visible = useMemo(() => tasks.filter(t => filter === 'ALL' || (filter === 'DONE' ? t.completed : !t.completed)), [tasks, filter]);
  const completed = tasks.filter(t => t.completed).length;

  async function addTask(e) {
    e.preventDefault(); if (!title.trim()) return;
    setBusy(true);
    try { const r = await fetch(API, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({title, description, priority}) }); if (!r.ok) throw new Error(); setTitle(''); setDescription(''); setPriority('MEDIUM'); await loadTasks(); }
    catch { setError('Could not create task. Please try again.'); }
    finally { setBusy(false); }
  }
  async function toggleTask(task) {
    await fetch(`${API}${task.id}/`, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({completed:!task.completed})}); loadTasks();
  }
  async function deleteTask(id) { await fetch(`${API}${id}/`, {method:'DELETE'}); loadTasks(); }

  return <main className="shell">
    <header className="topbar"><div className="brand"><span className="brand-icon"><ClipboardList size={21}/></span><span>Task<span className="accent">Flow</span></span></div><span className="status"><i/> API-connected app</span></header>
    <section className="hero"><div><p className="eyebrow">YOUR PERSONAL WORKSPACE</p><h1>Make room for<br/><span>great work.</span></h1><p className="sub">A simple space to capture tasks, stay focused, and get things done.</p></div><div className="hero-card"><span>COMPLETION RATE</span><strong>{tasks.length ? Math.round(completed/tasks.length*100) : 0}%</strong><div className="progress"><i style={{width:`${tasks.length ? completed/tasks.length*100 : 0}%`}}/></div><small>{completed} of {tasks.length} tasks completed</small></div></section>
    <section className="content"><div className="section-heading"><div><p className="eyebrow">STAY ON TRACK</p><h2>Your tasks</h2></div><button className="refresh" onClick={loadTasks}><RefreshCw size={16}/> Refresh</button></div>
      <form className="create-card" onSubmit={addTask}><div className="form-title"><Plus size={19}/><strong>Add a new task</strong></div><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="What needs to get done?" maxLength={160}/><textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Add a note (optional)" rows="2"/><div className="form-bottom"><select value={priority} onChange={e=>setPriority(e.target.value)}><option value="LOW">Low priority</option><option value="MEDIUM">Medium priority</option><option value="HIGH">High priority</option></select><button className="primary" disabled={busy || !title.trim()} type="submit">{busy?'Adding...':'Add task'} <Plus size={16}/></button></div></form>
      {error && <p className="error">{error}</p>}
      <div className="filters"><div className="counts"><span>{tasks.length} total</span><span>{tasks.length-completed} active</span><span>{completed} done</span></div><div className="tabs">{['ALL','ACTIVE','DONE'].map(x=><button key={x} className={filter===x?'selected':''} onClick={()=>setFilter(x)}>{x==='ALL'?'All':x==='ACTIVE'?'Active':'Completed'}</button>)}</div></div>
      <div className="task-list">{visible.map(task=><article className={`task ${task.completed?'is-done':''}`} key={task.id}><button className="check" onClick={()=>toggleTask(task)} aria-label="Toggle task">{task.completed?<Check size={17}/>:<Circle size={18}/>}</button><div className="task-copy"><h3>{task.title}</h3>{task.description&&<p>{task.description}</p>}<span className={`priority ${task.priority.toLowerCase()}`}>{task.priority} PRIORITY</span></div><button className="delete" onClick={()=>deleteTask(task.id)} aria-label="Delete task"><Trash2 size={17}/></button></article>)}
      {visible.length===0&&<div className="empty"><ClipboardList size={30}/><strong>{filter==='DONE'?'No completed tasks yet':'Nothing here yet'}</strong><span>Add a task above and it will appear here.</span></div>}</div>
    </section><footer>Built with React · Django REST · Docker · Kubernetes · AWS</footer>
  </main>;
}
