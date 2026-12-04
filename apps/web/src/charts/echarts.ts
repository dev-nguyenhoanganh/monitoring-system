// Import ECharts theo module (tree-shaking): chỉ đăng ký chart/component dashboard dùng,
// thay vì `import * as echarts from 'echarts'` (kéo cả thư viện ~1 MB).
import { BarChart, CustomChart, LineChart, PieChart } from 'echarts/charts';
import {
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart,
  CustomChart,
  LineChart,
  PieChart,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export { echarts };
export type { EChartsCoreOption, EChartsType, SetOptionOpts } from 'echarts/core';

/** Màu categorical theo thứ tự cố định (không cycle): blue, orange, aqua. Tối đa 3 series cùng lúc. */
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894'] as const;

/** Mực chữ / lưới dùng chung, khớp styles/_tokens.scss. */
export const CHART_INK = {
  text: '#1c2733',
  muted: '#66727f',
  grid: '#e9edf2',
  axis: '#c9d1da',
  surface: '#ffffff',
} as const;

/** Tooltip / text style chung để các chart cùng một "hệ". */
export const BASE_OPTION = {
  textStyle: { fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif", color: CHART_INK.text },
  tooltip: {
    backgroundColor: '#ffffff',
    borderColor: '#e2e6ec',
    borderWidth: 1,
    textStyle: { color: CHART_INK.text, fontSize: 12 },
    extraCssText: 'box-shadow: 0 4px 14px rgba(22,32,44,.12); border-radius: 6px;',
  },
  animationDuration: 300,
  animationDurationUpdate: 300,
} as const;
