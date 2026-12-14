'use client';
import { useState } from 'react';
import { Search } from 'lucide-react';
import type { DataRecord } from '@/lib/types';
export function RecordList({ rows }: { rows: DataRecord[] }) {
  const [query,setQuery]=useState('');
  const filtered=rows.filter(row=>`${row.name} ${row.description} ${row.status}`.includes(query));
  return <section className="panel"><div className="panel-title gap-4"><div className="flex items-center gap-2"><Search size={16}/><input aria-label="搜索记录" className="field max-w-80" placeholder="搜索名称、描述或状态" value={query} onChange={event=>setQuery(event.target.value)}/></div><span className="help">{filtered.length} 条记录</span></div>{filtered.length ? <div className="table-wrap"><table><thead><tr><th>名称</th><th>说明</th><th>状态</th><th>标识</th></tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td>{row.name}</td><td><p className="muted">{row.description}</p></td><td><span className="status">{row.status}</span></td><td className="muted">{row.id}</td></tr>)}</tbody></table></div>:<div className="empty">{query ? '没有匹配记录，请调整搜索条件。' : '暂无记录，后续业务模块将在这里写入数据。'}</div>}</section>;
}
