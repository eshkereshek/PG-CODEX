module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        graphite: 'var(--bg-app)',
        panel: 'var(--panel)',
        sidebar: 'var(--sidebar)',
        bubble: 'var(--surface)',
        gold: 'var(--accent-color)',
        line: 'var(--line)',
        muted: 'var(--dim)',
        online: '#67d79b',
      },
      fontFamily: { sans: ['var(--font-ui)'] },
    },
  },
  plugins: [],
}
