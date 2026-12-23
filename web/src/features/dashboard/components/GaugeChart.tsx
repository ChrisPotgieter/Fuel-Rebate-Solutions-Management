import { PieChart, Pie, Cell } from 'recharts';
import type { ReactNode } from 'react';

const RADIAN = Math.PI / 180;

type ChartData = { name: string; value: number; color: string }[];

interface NeedleProps {
  value: number;
  data: ChartData;
  cx: number;
  cy: number;
  iR: number;
  oR: number;
  color: string;
}

const renderNeedle = ({
  value,
  data,
  cx,
  cy,
  iR,
  oR,
  color,
}: NeedleProps): ReactNode[] => {
  const total = data.reduce((sum, entry) => sum + entry.value, 0);
  const ang = 180 * (1 - value / total);
  const length = (iR + 2 * oR) / 3;
  const sin = Math.sin(-RADIAN * ang);
  const cos = Math.cos(-RADIAN * ang);
  const r = 5;

  const x0 = cx;
  const y0 = cy;
  const xba = x0 + r * sin;
  const yba = y0 - r * cos;
  const xbb = x0 - r * sin;
  const ybb = y0 + r * cos;
  const xp = x0 + length * cos;
  const yp = y0 + length * sin;

  return [
    <circle key="needle-circle" cx={x0} cy={y0} r={r} fill={color} />,
    <path
      key="needle-path"
      d={`M${xba},${yba} L${xbb},${ybb} L${xp},${yp} Z`}
      fill={color}
    />,
  ];
};

const chartData: ChartData = [
  { name: 'Low', value: 20, color: '#EF4444' },
  { name: 'Medium', value: 30, color: '#F59E0B' },
  { name: 'High', value: 50, color: '#10B981' },
];

interface GaugeChartProps {
  percentage?: number;
}

export default function GaugeChart({ percentage = 0 }: GaugeChartProps) {
  const cx = 110;
  const cy = 120; // move center up so needle stays visible
  const iR = 50;
  const oR = 90;
  
  // Clamp percentage to 0-100
  const clampedValue = Math.min(100, Math.max(0, percentage));

  return (
     <PieChart width={220} height={140}>
      <Pie
        dataKey="value"
        startAngle={180}
        endAngle={0}
        data={chartData}
        cx={cx}
        cy={cy}
        innerRadius={iR}
        outerRadius={oR}
        stroke="none"
      >
        {chartData.map((entry) => (
          <Cell key={entry.name} fill={entry.color} />
        ))}
      </Pie>
      {renderNeedle({
        value: clampedValue,
        data: chartData,
        cx,
        cy,
        iR,
        oR,
        color: '#111827',
      })}
    </PieChart>
  );
}
