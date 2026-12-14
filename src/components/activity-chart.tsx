'use client';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
export function ActivityChart({ data }: { data: { name: string; count: number }[] }) {
  return <div className="h-48 w-full" role="img" aria-label={data.map(row=>`${row.name}：${row.count} 条`).join('，')}><ResponsiveContainer width="100%" height="100%" minWidth={0}><BarChart data={data} margin={{top:10,right:15,left:-25,bottom:0}}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name" tick={{fontSize:11}} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{fontSize:11}} axisLine={false} tickLine={false}/><Tooltip/><Bar name="记录数" dataKey="count" fill="#c7774e" radius={[4,4,0,0]} maxBarSize={32}/></BarChart></ResponsiveContainer></div>;
}
