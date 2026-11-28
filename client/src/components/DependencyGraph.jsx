import React, { useMemo, useState } from 'react';
import { Badge } from './Badges';

/**
 * Interactive Explainable Impact DAG layered by BFS depth (0 = Root, 1..N = Indirect).
 * Clicking any node highlights its exact prerequisite -> dependent path from root.
 */
export function DependencyGraph({ detail }) {
  const [selectedWorkId, setSelectedWorkId] = useState(null);

  const layout = useMemo(() => {
    if (!detail || !detail.affectedNodes || detail.affectedNodes.length === 0) {
      return { nodes: [], edges: [], width: 760, height: 260 };
    }

    const byDepth = new Map();
    for (const n of detail.affectedNodes) {
      if (!byDepth.has(n.depth)) byDepth.set(n.depth, []);
      byDepth.get(n.depth).push(n);
    }

    const depths = Array.from(byDepth.keys()).sort((a, b) => a - b);
    const colGap = 220;
    const rowGap = 96;
    const padX = 32;
    const padY = 36;
    const nodeW = 176;
    const nodeH = 68;

    const maxRows = Math.max(...depths.map((d) => byDepth.get(d).length), 1);
    const width = Math.max(760, padX * 2 + depths.length * colGap - (colGap - nodeW));
    const height = Math.max(260, padY * 2 + maxRows * rowGap);

    const posMap = new Map();
    const nodes = [];

    depths.forEach((depth, colIdx) => {
      const colNodes = byDepth.get(depth);
      const totalColH = colNodes.length * nodeH + (colNodes.length - 1) * (rowGap - nodeH);
      const startY = (height - totalColH) / 2;

      colNodes.forEach((n, rowIdx) => {
        const x = padX + colIdx * colGap;
        const y = startY + rowIdx * rowGap;
        posMap.set(n.work_id, { x, y, w: nodeW, h: nodeH });
        nodes.push({ ...n, x, y, w: nodeW, h: nodeH });
      });
    });

    const edges = (detail.edges || [])
      .map((e) => {
        const from = posMap.get(e.source);
        const to = posMap.get(e.target);
        if (!from || !to) return null;
        return { ...e, from, to };
      })
      .filter(Boolean);

    return { nodes, edges, width, height };
  }, [detail]);

  const activeNode = useMemo(() => {
    if (!detail?.affectedNodes?.length) return null;
    return (
      detail.affectedNodes.find((n) => n.work_id === selectedWorkId) ||
      detail.affectedNodes[0]
    );
  }, [detail, selectedWorkId]);

  const highlightedPathSet = useMemo(() => {
    return new Set(activeNode?.path || []);
  }, [activeNode]);

  if (!detail?.triggered) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center text-sm text-amber-800">
        {detail?.reason || 'No dependency propagation triggered for this decision.'}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-indigo-600 inline-block" /> Root (Direct)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Open (Notified)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-slate-400 inline-block" /> Closed (Traversed, Not Notified)
          </span>
        </div>
        {activeNode && (
          <div className="font-mono bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200 text-slate-700">
            Path: {activeNode.path.join(' → ')}
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <svg
          width={layout.width}
          height={layout.height}
          className="block min-w-full"
        >
          <defs>
            <marker
              id="arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
            </marker>
            <marker
              id="arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#4f46e5" />
            </marker>
          </defs>

          {layout.edges.map((e, idx) => {
            const x1 = e.from.x + e.from.w;
            const y1 = e.from.y + e.from.h / 2;
            const x2 = e.to.x;
            const y2 = e.to.y + e.to.h / 2;
            const mx = (x1 + x2) / 2;
            const onPath =
              highlightedPathSet.has(e.source) && highlightedPathSet.has(e.target);

            return (
              <path
                key={`${e.source}-${e.target}-${idx}`}
                d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke={onPath ? '#4f46e5' : '#cbd5e1'}
                strokeWidth={onPath ? 2.5 : 1.5}
                markerEnd={onPath ? 'url(#arrow-active)' : 'url(#arrow)'}
              />
            );
          })}

          {layout.nodes.map((n) => {
            const isRoot = n.depth === 0;
            const isClosed = n.status !== 'Open';
            const isSelected = activeNode?.work_id === n.work_id;
            const onPath = highlightedPathSet.has(n.work_id);

            let stroke = '#cbd5e1';
            let fill = '#ffffff';
            let accent = '#10b981';

            if (isRoot) accent = '#4f46e5';
            else if (isClosed) {
              accent = '#94a3b8';
              fill = '#f8fafc';
            }

            if (isSelected) stroke = '#4f46e5';
            else if (onPath) stroke = '#818cf8';

            return (
              <g
                key={n.work_id}
                transform={`translate(${n.x}, ${n.y})`}
                onClick={() => setSelectedWorkId(n.work_id)}
                className="cursor-pointer"
              >
                <rect
                  width={n.w}
                  height={n.h}
                  rx="10"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                <rect width="6" height={n.h} rx="3" fill={accent} />
                <text
                  x="14"
                  y="20"
                  className="text-[11px] font-bold fill-slate-900"
                >
                  {n.work_id} · {n.team}
                </text>
                <text
                  x="14"
                  y="37"
                  className="text-[11px] fill-slate-600"
                >
                  {n.deliverable}
                </text>
                <text
                  x="14"
                  y="54"
                  className="text-[10px] fill-slate-500 font-mono"
                >
                  {n.owner_id} · {n.status} · D{n.depth}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {activeNode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">
              Selected: {activeNode.work_id} ({activeNode.deliverable})
            </span>
            <Badge label={activeNode.impact_type} />
            <Badge label={activeNode.status} />
            <Badge label={activeNode.visibility} />
          </div>
          <div className="text-slate-600">
            Owner: <span className="font-medium text-slate-900">{activeNode.owner_id}</span> ({activeNode.team},{' '}
            {activeNode.owner?.clearance || 'Internal'} clearance) · Due {activeNode.due_date}
          </div>
        </div>
      )}
    </div>
  );
}
