module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        graphite: '#171714',
        panel: '#1D1D1A',
        sidebar: '#141412',
        bubble: '#262622',
        gold: '#F2C94C',
        line: 'rgba(255,255,255,0.06)',
        muted: '#a4a39a',
        online: '#67d79b',
      },
      fontFamily: { sans: ['Inter Variable', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'] },
    },
  },
  plugins: [],
}
