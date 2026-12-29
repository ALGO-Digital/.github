import fs from 'node:fs';
import path from 'node:path';

const token = process.env.METRICS_TOKEN;
const username = process.env.GITHUB_USERNAME || 'GracianoALGO';

if (!token) {
  console.error('Erro: METRICS_TOKEN não configurado.');
  process.exit(1);
}

const query = `
  query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'ALGO-Digital-Metrics',
  },
  body: JSON.stringify({ query, variables: { login: username } }),
});

if (!response.ok) {
  console.error(`Erro HTTP ${response.status}:`, await response.text());
  process.exit(1);
}

const json = await response.json();
if (json.errors) {
  console.error('Erro GraphQL:', JSON.stringify(json.errors, null, 2));
  process.exit(1);
}

const calendar = json.data.user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks.slice(-53);
const days = weeks.flatMap((w) => w.contributionDays);
const total = calendar.totalContributions;

let bestStreak = 0;
let tempStreak = 0;
let highestDay = 0;

for (const day of days) {
  if (day.contributionCount > highestDay) highestDay = day.contributionCount;
  if (day.contributionCount > 0) {
    tempStreak += 1;
    if (tempStreak > bestStreak) bestStreak = tempStreak;
  } else {
    tempStreak = 0;
  }
}

let idx = days.length - 1;
if (idx >= 0 && days[idx].contributionCount === 0) idx -= 1;
let currentStreak = 0;
while (idx >= 0 && days[idx].contributionCount > 0) {
  currentStreak += 1;
  idx -= 1;
}

const avgPerDay = days.length > 0 ? (total / days.length).toFixed(2).replace('.', ',') : '0,00';
const totalFormatted = new Intl.NumberFormat('pt-BR').format(total);

const monthsPT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const themes = {
  dark: {
    bg: '#0d1117',
    kpiBg: '#161b22',
    border: '#30363d',
    emptyStroke: '#21262d',
    textPrimary: '#f0f6fc',
    textSecondary: '#8b949e',
    accent: '#818cf8',
    levels: {
      NONE: '#161b22',
      FIRST_QUARTILE: '#312e81',
      SECOND_QUARTILE: '#4338ca',
      THIRD_QUARTILE: '#6366f1',
      FOURTH_QUARTILE: '#a5b4fc',
    },
  },
  light: {
    bg: '#ffffff',
    kpiBg: '#f6f8fa',
    border: '#d0d7de',
    emptyStroke: '#e1e4e8',
    textPrimary: '#1f2328',
    textSecondary: '#656d76',
    accent: '#4f46e5',
    levels: {
      NONE: '#ebedf0',
      FIRST_QUARTILE: '#c7d2fe',
      SECOND_QUARTILE: '#818cf8',
      THIRD_QUARTILE: '#4f46e5',
      FOURTH_QUARTILE: '#312e81',
    },
  },
};

function renderSVG(theme) {
  const kpis = [
    {
      label: 'CONTRIBUIÇÕES (12M)',
      value: totalFormatted,
      sub: 'Públicos e privados',
    },
    {
      label: 'SEQUÊNCIA ATUAL',
      value: `${currentStreak} ${currentStreak === 1 ? 'dia' : 'dias'}`,
      sub: `Recorde: ${bestStreak} dias`,
    },
    {
      label: 'MAIOR PICO DIÁRIO',
      value: `${highestDay}`,
      sub: 'Commits em um único dia',
    },
    {
      label: 'MÉDIA DIÁRIA',
      value: `~${avgPerDay}`,
      sub: `Nos últimos ${days.length} dias`,
    },
  ];

  const kpiCards = kpis
    .map((kpi, i) => {
      const x = 28 + i * 209;
      return `
    <g>
      <rect x="${x}" y="24" width="197" height="78" rx="8" fill="${theme.kpiBg}" stroke="${theme.border}" stroke-width="1" />
      <text x="${x + 14}" y="44" class="kpi-label" fill="${theme.textSecondary}">${kpi.label}</text>
      <text x="${x + 14}" y="71" class="kpi-value" fill="${i === 0 ? theme.accent : theme.textPrimary}">${kpi.value}</text>
      <text x="${x + 14}" y="90" class="kpi-sub" fill="${theme.textSecondary}">${kpi.sub}</text>
    </g>`;
    })
    .join('');

  const gridStartX = 60;
  const gridStartY = 162;
  const cellSize = 12;
  const step = 15;

  let monthLabels = '';
  let lastMonth = -1;
  let lastLabelX = -100;

  let cells = '';

  weeks.forEach((week, wIndex) => {
    const x = gridStartX + wIndex * step;
    const firstDay = week.contributionDays[0];
    if (firstDay) {
      const monthIdx = Number(firstDay.date.split('-')[1]) - 1;
      if (monthIdx !== lastMonth) {
        if (x - lastLabelX >= 34) {
          monthLabels += `<text x="${x}" y="152" class="axis-label" fill="${theme.textSecondary}">${monthsPT[monthIdx]}</text>`;
          lastLabelX = x;
        }
        lastMonth = monthIdx;
      }
    }

    week.contributionDays.forEach((day, dIndex) => {
      const y = gridStartY + dIndex * step;
      const fill = theme.levels[day.contributionLevel] || theme.levels.NONE;
      const strokeAttr =
        day.contributionLevel === 'NONE'
          ? ` stroke="${theme.emptyStroke}" stroke-width="0.75"`
          : '';
      cells += `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${fill}"${strokeAttr} />`;
    });
  });

  const legendLevels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  const legendStartX = 748;
  const legendRects = legendLevels
    .map((lvl, idx) => {
      const lx = legendStartX + idx * 14;
      const strokeAttr = lvl === 'NONE' ? ` stroke="${theme.emptyStroke}" stroke-width="0.75"` : '';
      return `<rect x="${lx}" y="275" width="10" height="10" rx="2" fill="${theme.levels[lvl]}"${strokeAttr} />`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="304" viewBox="0 0 880 304" role="img" aria-label="Atividade de desenvolvimento da ALGO Digital">
  <style>
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
    .kpi-label { font-size: 10px; font-weight: 600; letter-spacing: 0.6px; }
    .kpi-value { font-size: 21px; font-weight: 700; }
    .kpi-sub { font-size: 10.5px; font-weight: 400; }
    .section-title { font-size: 12.5px; font-weight: 600; }
    .axis-label { font-size: 10.5px; font-weight: 400; }
  </style>

  <rect x="0.5" y="0.5" width="879" height="303" rx="12" fill="${theme.bg}" stroke="${theme.border}" stroke-width="1" />

  ${kpiCards}

  <text x="28" y="130" class="section-title" fill="${theme.textPrimary}">Calendário de Contribuições</text>
  <text x="852" y="130" text-anchor="end" class="axis-label" fill="${theme.textSecondary}">Últimos 12 meses</text>

  ${monthLabels}

  <text x="28" y="${gridStartY + 1 * step + 9.5}" class="axis-label" fill="${theme.textSecondary}">Seg</text>
  <text x="28" y="${gridStartY + 3 * step + 9.5}" class="axis-label" fill="${theme.textSecondary}">Qua</text>
  <text x="28" y="${gridStartY + 5 * step + 9.5}" class="axis-label" fill="${theme.textSecondary}">Sex</text>

  ${cells}

  <text x="28" y="284" class="axis-label" fill="${theme.textSecondary}">Atualizado diariamente via GitHub Actions</text>
  <text x="${legendStartX - 8}" y="284" text-anchor="end" class="axis-label" fill="${theme.textSecondary}">Menos</text>
  ${legendRects}
  <text x="852" y="284" text-anchor="end" class="axis-label" fill="${theme.textSecondary}">Mais</text>
</svg>`;
}

fs.mkdirSync('profile', { recursive: true });
fs.writeFileSync(path.join('profile', 'metrics-dark.svg'), renderSVG(themes.dark), 'utf8');
fs.writeFileSync(path.join('profile', 'metrics-light.svg'), renderSVG(themes.light), 'utf8');
console.log('SVGs gerados com sucesso.');
