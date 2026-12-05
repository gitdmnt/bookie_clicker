import type { ReactNode } from "react";
import { useMemo, useRef, useState, useEffect } from "react";
import { Temporal } from "temporal-polyfill";
import { LinePath } from "@visx/shape";
import { scaleTime, scaleLinear } from "@visx/scale";
import { AxisBottom, AxisLeft } from "@visx/axis";
import { GridRows } from "@visx/grid";
import { curveMonotoneX } from "@visx/curve";
import { generateCumulativeData, CumulativeDataPoint } from "./utils";

// tailwind.config.js の色（SVG の属性にはクラスが使えないので値で書く）
const ink = "#1B1F24";
const inkSoft = "#59616B";
const rule = "#E4E7EB";

interface BaseChartProps {
  books: Book[];
  allLogs: { readingLog: ReadingLog; laps: Lap[] }[];
  periodDays?: number;
  title: ReactNode;
  color: string;
  unit: string;
  getMetricValue: (d: CumulativeDataPoint) => number;
}

export const BaseChart = ({
  books,
  allLogs,
  periodDays = 30,
  title,
  color,
  unit,
  getMetricValue,
}: BaseChartProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);

  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        setWidth(containerRef.current.offsetWidth);
      }
    };

    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  const data = useMemo(
    () => generateCumulativeData(books, allLogs, periodDays),
    [books, allLogs, periodDays],
  );

  const height = 300;
  const top = 20;
  const bottom = 40;
  const innerHeight = height - top - bottom;

  const yScale = useMemo(() => {
    const values = data.map(getMetricValue);
    const maxValue = Math.max(...values);
    return scaleLinear<number>({
      domain: [0, maxValue * 1.1],
      range: [innerHeight, 0],
      nice: true,
    });
  }, [data, innerHeight, getMetricValue]);

  // 左は縦軸の目盛り（「350ページ」など）が切れない幅にする。11px の字で数字は約 7px、単位の字は約 11px
  const labelWidth =
    Math.max(...yScale.ticks().map((v) => String(v).length)) * 7 +
    unit.length * 11;
  const margin = { top, right: 30, bottom, left: Math.max(60, labelWidth + 16) };
  const innerWidth = width - margin.left - margin.right;

  const xScale = useMemo(
    () =>
      scaleTime<number>({
        domain: [
          data[0].date.toZonedDateTime("UTC").toInstant().epochMilliseconds,
          data[data.length - 1].date.toZonedDateTime("UTC").toInstant()
            .epochMilliseconds,
        ],
        range: [0, innerWidth],
      }),
    [data, innerWidth],
  );

  // 期間の終わりまで値が 0 のままなら、0 の線を引かずに「データなし」と書く
  const isEmpty = data.every((d) => getMetricValue(d) === 0);

  const getX = (d: CumulativeDataPoint) =>
    xScale(d.date.toZonedDateTime("UTC").toInstant().epochMilliseconds);
  const getY = (d: CumulativeDataPoint) => yScale(getMetricValue(d));

  const xTickValues = useMemo(() => {
    const firstDate = data[0].date
      .toZonedDateTime("UTC")
      .toInstant().epochMilliseconds;
    const lastDate = data[data.length - 1].date
      .toZonedDateTime("UTC")
      .toInstant().epochMilliseconds;
    const midDate = (firstDate + lastDate) / 2;
    return [firstDate, midDate, lastDate];
  }, [data]);

  return (
    <div ref={containerRef}>
      <h2 className="text-xl font-black mb-4">{title}</h2>
      <svg width={width} height={height}>
        <g transform={`translate(${margin.left},${margin.top})`}>
          {isEmpty ? (
            <text
              x={innerWidth / 2}
              y={innerHeight / 2}
              fill={inkSoft}
              fontSize={14}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              データなし
            </text>
          ) : (
            <>
              <GridRows scale={yScale} width={innerWidth} stroke={rule} />
              <LinePath
                data={data}
                x={getX}
                y={getY}
                stroke={color}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                curve={curveMonotoneX}
              />
            </>
          )}

          <AxisBottom
            top={innerHeight}
            scale={xScale}
            tickValues={xTickValues}
            tickFormat={(value) => {
              const date = Temporal.Instant.fromEpochMilliseconds(
                value as number,
              )
                .toZonedDateTimeISO("UTC")
                .toPlainDate();
              return `${date.month}/${date.day}`;
            }}
            stroke={ink}
            tickStroke={ink}
            tickLabelProps={() => ({
              fill: inkSoft,
              fontSize: 11,
              fontWeight: 600,
              textAnchor: "middle",
            })}
          />

          <AxisLeft
            scale={yScale}
            stroke={ink}
            tickStroke={ink}
            tickFormat={(value) => `${value}${unit}`}
            tickLabelProps={() => ({
              fill: inkSoft,
              fontSize: 11,
              fontWeight: 600,
              textAnchor: "end",
              dx: -4,
            })}
          />
        </g>
      </svg>
    </div>
  );
};
